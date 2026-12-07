import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { tileNoise } from './materials'

function clayTexture() {
  const side=128, pixels=new Uint8Array(side*side*4)
  for (let y=0;y<side;y++) for (let x=0;x<side;x++) {
    const u=x/side,v=y/side
    const value=188+38*tileNoise(u,v,6,814)+25*tileNoise(u,v,41,28)
    pixels.set([value+3,value,value-3,255],(y*side+x)*4)
  }
  const map=new T.DataTexture(pixels,side,side)
  map.colorSpace=T.SRGBColorSpace;map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true;map.needsUpdate=true
  return map
}

// The gap in each pottery ring narrows into an arch above the firebox.
function firedClay() {
  const profile=[
    [.20,.48,.56],[.32,.53,.56],[.52,.52,.54],[.62,.50,.43],[.69,.49,.24],[.72,.48,0],
    [.81,.46,0],[.98,.37,0],[1.12,.25,0],[1.22,.22,0],[1.29,.25,0],[1.33,.30,0],
    [1.37,.30,0],[1.385,.255,0],[1.34,.21,0],[1.24,.17,0],[1.08,.17,0],
  ]
  const positions:number[]=[],colors:number[]=[],uvs:number[]=[],indices:number[]=[]
  const color=new T.Color('#ad7353'), steps=40
  function vertex(x:number,y:number,z:number,shade:number,u:number) {
    positions.push(x,y,z);colors.push(color.r*shade,color.g*shade,color.b*shade);uvs.push(u,y*1.25)
  }
  for (const [row,[y,r,gap]] of profile.entries()) {
    for (let j=0;j<=steps;j++) {
      const a=gap+(2*Math.PI-2*gap)*j/steps
      const radius=r*(1+.026*Math.sin(3*a+.7)+.018*Math.cos(5*a+y*3))
      const shade=(row>=14?.48:1)*(.94+.06*Math.sin(a*4+y*7)+.025*Math.cos(a*9-y*14))
      const soot=Math.max(0,Math.cos(a))**10*Math.exp(-((y-.70)**2)/.046)
      vertex(Math.sin(a)*radius,y+.009*Math.cos(a*3+y),Math.cos(a)*radius,shade*(1-.49*soot),a/Math.PI)
      if (!row || !j) continue
      const d=row*(steps+1)+j, b=d-steps-1
      indices.push(b-1,b,d-1,b,d,d-1)
    }
  }
  // A dark reveal around the opening gives the wall a visible thickness.
  for (const side of [0,steps]) for(let row=0;row<5;row++) {
    const a=row*(steps+1)+side,b=a+steps+1, inset=positions.length/3
    for(const i of [a,b])vertex(positions[i*3]*.84,positions[i*3+1],positions[i*3+2]*.84,.48,uvs[i*2])
    indices.push(a,b,inset,b,inset+1,inset)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2))
  g.setIndex(indices);g.computeVertexNormals()
  const normals=g.attributes.normal, merged=new T.Vector3(),other=new T.Vector3()
  for(let row=5;row<profile.length;row++) {
    const left=row*(steps+1),right=left+steps
    merged.fromBufferAttribute(normals,left).add(other.fromBufferAttribute(normals,right)).normalize()
    for (const i of [left,right]) normals.setXYZ(i,merged.x,merged.y,merged.z)
  }
  return new T.Mesh(g,new T.MeshStandardMaterial({map:clayTexture(),vertexColors:true,roughness:.95,side:T.DoubleSide}))
}

let template:T.Group|undefined
export function furnaceModel() {
  if (template) return template.clone()
  const group=new T.Group()
  group.add(firedClay())
  const stones:T.BufferGeometry[]=[]
  const tint=new T.Color()
  for (let row=0;row<2;row++) for (let i=0;i<11;i++) {
    const a=(i+row*.48)*Math.PI*2/11
    const stone=new RoundedBoxGeometry(.30+.018*Math.sin(i*9),.185,.21,1,.045)
    stone.rotateZ(.035*Math.sin(i*6+row)).rotateY(a).translate(.47*Math.sin(a),row*.15+.07,.47*Math.cos(a))
    tint.set(['#75716a','#858078','#716c65','#928779'][(i+2*row)%4])
    const colors=new Float32Array(stone.attributes.position.count*3)
    for (let j=0;j<colors.length;j+=3) tint.toArray(colors,j)
    stone.setAttribute('color',new T.BufferAttribute(colors,3));stones.push(stone)
  }
  group.add(new T.Mesh(mergeGeometries(stones),new T.MeshStandardMaterial({vertexColors:true,roughness:1})))
  const inside=new T.MeshStandardMaterial({color:0x302925,roughness:1})
  const hearth=new T.Mesh(new T.CylinderGeometry(.45,.48,.12,24),inside)
  hearth.position.y=.23;group.add(hearth)
  const wall=new T.Mesh(new T.SphereGeometry(.42,24,12,Math.PI,Math.PI),inside)
  wall.scale.set(1,1.6,.75);wall.position.y=.52
  wall.material.side=T.DoubleSide
  group.add(wall)
  for (const side of [-1,1]) {
    const log=new T.Mesh(new T.CylinderGeometry(.042,.058,.4,9),inside)
    log.rotation.set(1.3,0,side*.32);log.position.set(side*.09,.32,.27);group.add(log)
  }
  group.traverse(o=>{if(o instanceof T.Mesh)o.castShadow=o.receiveShadow=true})
  template=group
  return group.clone()
}

let flameTemplate:T.Group|undefined
export function furnaceFire() {
  if (flameTemplate) return flameTemplate.clone()
  const fire=new T.Group()
  const ember=new T.Mesh(new T.SphereGeometry(.19,12,6),new T.MeshBasicMaterial({color:0xff6b1e}))
  ember.scale.set(1,.23,.78);ember.position.set(0,0,.01);fire.add(ember)
  for(const [x,z,h,r,color] of [[0,-.02,.36,.10,0xff8824],[-.09,.03,.23,.07,0xffaa32],[.07,.06,.19,.065,0xffdc69]]) {
    const flame=new T.Mesh(new T.ConeGeometry(r,h,9),new T.MeshBasicMaterial({color}))
    flame.position.set(x,h*.47,z);flame.rotation.z=x*2;fire.add(flame)
  }
  fire.position.set(0,.33,.26)
  fire.visible=false
  flameTemplate=fire
  return fire.clone()
}
