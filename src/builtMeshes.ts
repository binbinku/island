import * as THREE from 'three'
import { seeded } from './terrain'
import type { ObstacleGrid } from './obstacles'

export type Finish = 'mineral' | 'metal' | 'wood' | 'glass' | 'brick'
export type Shape = 'box' | 'gable' | 'saw' | 'vault' | 'stack' | 'tube' | 'blade' | 'cooling'
type Part = { matrix: THREE.Matrix4; color: THREE.Color }

function prism(points: number[][]) {
  const outline = new THREE.Shape()
  points.forEach(([x,y],i) => i ? outline.lineTo(x,y) : outline.moveTo(x,y))
  outline.closePath()
  return new THREE.ExtrudeGeometry(outline,{depth:1,bevelEnabled:false}).translate(0,0,-0.5)
}
const shapes: Record<Shape,THREE.BufferGeometry> = {
  box:new THREE.BoxGeometry(1,1,1), gable:prism([[-0.5,0],[0,1],[0.5,0]]),
  saw:prism([[-0.5,0],[-0.36,1],[0.5,0]]),
  vault:prism(Array.from({length:17},(_,i) => [Math.cos(i*Math.PI/16)*0.5,Math.sin(i*Math.PI/16)])),
  stack:new THREE.CylinderGeometry(0.34,0.5,1,16), tube:new THREE.CylinderGeometry(0.5,0.5,1,16),
  blade:new THREE.ConeGeometry(0.5,1,3),
  cooling:new THREE.LatheGeometry([[0.50,0],[0.45,0.12],[0.35,0.36],[0.285,0.64],[0.292,0.86],[0.32,1],[0.30,1],[0.273,0.85]].map(([r,y]) => new THREE.Vector2(r,y)),40),
}

function weathered(finish: Finish) {
  const material = new THREE.MeshStandardMaterial({ roughness:finish === 'metal' ? 0.81 : 0.97, metalness:finish === 'metal' ? 0.18 : 0 })
  material.customProgramCacheKey = () => 'settlement-'+finish
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 builtWorld;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nbuiltWorld = (modelMatrix * instanceMatrix * vec4(position,1.0)).xyz;')
    shader.fragmentShader = `
      varying vec3 builtWorld;
      float wornHash(vec2 p) {return fract(sin(dot(mod(p,251.0),vec2(27.3,57.7)))*4375.51);}
      float wash(vec2 p) {
        vec2 cell=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(wornHash(cell),wornHash(cell+vec2(1,0)),f.x),
                   mix(wornHash(cell+vec2(0,1)),wornHash(cell+vec2(1,1)),f.x),f.y);
      }
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 uv = vec2(builtWorld.x + builtWorld.z, builtWorld.y + builtWorld.z*0.07);
      float stains=wash(uv*vec2(.41,.18))*.63 + wash(uv*1.5)*.37;
      diffuseColor.rgb *= .78 + .29*stains + .10*wash(uv*9.0);
      ${finish === 'metal' ? `
        float rust=smoothstep(.64,.85,stains)*.73;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.23,.094,.043),rust);
        float phase=(builtWorld.x+builtWorld.z)*29.0;
        diffuseColor.rgb *= 1.0+.045*cos(phase)*(1.0-smoothstep(.6,3.0,fwidth(phase)));` : ''}
      ${finish === 'brick' ? `
        vec2 courses=vec2((builtWorld.x+builtWorld.z)*2.85,builtWorld.y*7.0);
        courses.x+=mod(floor(courses.y),2.0)*.5;
        vec2 edge=min(fract(courses),1.0-fract(courses));
        vec2 aa=clamp(fwidth(courses),.008,.32);
        vec2 mortar=1.0-smoothstep(vec2(.02,.04)-aa,vec2(.02,.04)+aa,edge);
        float detail=1.0-smoothstep(.22,.9,max(aa.x,aa.y));
        diffuseColor.rgb*=.84+.20*wornHash(floor(courses));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.34,.30,.245),max(mortar.x,mortar.y)*detail*.65);` : ''}
      ${finish === 'wood' ? `
        float board=builtWorld.y*4.8;
        float seam=1.0-smoothstep(.0,.065+fwidth(board),abs(fract(board+.5)-.5));
        diffuseColor.rgb *= 1.0-.21*seam*(1.0-smoothstep(.05,.5,fwidth(board)));` : ''}
    `)
  }
  return material
}


const materials = { brick:weathered('brick'), glass:new THREE.MeshStandardMaterial({color:0xd3e4dc,transparent:true,opacity:.29,depthWrite:false,roughness:.28,metalness:.16}), mineral:weathered('mineral'), wood:weathered('wood'), metal:weathered('metal') }

export class SiteMeshes {
  readonly solids: THREE.Mesh[] = []
  private readonly batches = new Map<string,{shape:Shape; finish:Finish; parts:Part[]}>()
  private readonly object = new THREE.Object3D()

  constructor(readonly obstacles: ObstacleGrid) {}

  part(shape: Shape, finish: Finish, color: string, x: number,y: number,z: number, w: number,h: number,d: number, yaw=0, tilt=0) {
    this.object.position.set(x,y,z)
    this.object.rotation.set(0,yaw,tilt,'YXZ')
    this.object.scale.set(w,h,d)
    this.object.updateMatrix()
    this.store(shape,finish,color)
  }

  member(finish: Finish,color: string,start: THREE.Vector3,end: THREE.Vector3,width: number,depth=width,shape: 'box'|'tube'='box') {
    const delta = end.clone().sub(start)
    this.object.position.copy(start).lerp(end,0.5)
    this.object.scale.set(width,delta.length(),depth)
    this.object.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize())
    this.object.updateMatrix()
    this.store(shape,finish,color)
  }

  private store(shape: Shape, finish: Finish, color: string) {
    const key=shape+finish
    if (!this.batches.has(key)) this.batches.set(key,{shape,finish,parts:[]})
    this.batches.get(key)!.parts.push({matrix:this.object.matrix.clone(),color:new THREE.Color(color)})
  }

  sign(text: string, x: number, y: number, z: number, yaw: number, width: number, height: number, paint: string) {
    const canvas = document.createElement('canvas')
    canvas.height = 128; canvas.width = Math.round(canvas.height*width/height)
    const pixels=canvas.width
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = paint; ctx.fillRect(0,0,pixels,128)
    ctx.strokeStyle = '#c5b694'; ctx.lineWidth = 3; ctx.strokeRect(9,9,pixels-18,110)
    ctx.fillStyle = '#e1d9b9'; ctx.textAlign='center'; ctx.textBaseline='middle'
    ctx.font = 'bold 66px "PingFang SC", sans-serif'; ctx.fillText(text,pixels/2,66,pixels-40)
    const rng = seeded(Math.round(Math.abs(x*z)))
    for (let i=0; i<370; i++) {
      ctx.fillStyle = i%3 ? '#504a393b' : '#cdc4a844'
      ctx.fillRect(rng()*pixels,rng()*128,rng()*9+1,rng()*2+0.5)
    }
    this.placard(canvas,x,y,z,yaw,width,height)
  }

  placard(canvas: HTMLCanvasElement, x:number, y:number, z:number, yaw:number, width:number, height:number) {
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 4
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width,height),new THREE.MeshStandardMaterial({map:texture,roughness:1}))
    mesh.position.set(x,y,z); mesh.rotation.y=yaw
    this.solids.push(mesh)
  }

  finish() {
    for (const {shape, finish, parts} of this.batches.values()) {
      const mesh = new THREE.InstancedMesh(shapes[shape],materials[finish],parts.length)
      parts.forEach((part,i) => {mesh.setMatrixAt(i,part.matrix); mesh.setColorAt(i,part.color)})
      mesh.receiveShadow = true; mesh.castShadow = finish!=='glass'
      mesh.computeBoundingSphere()
      this.solids.push(mesh)
    }
    return this.solids
  }
}

