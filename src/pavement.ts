import * as THREE from 'three'
import { apron, docks, dockApronLength, footprint, places, roads, routes, runway, type Plot, type Point } from './places'
import { busStops, roadside } from './infrastructureLayout'
import { heightAt, seeded, span, step } from './terrain'

function wornSurface() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')!
  const random = seeded(3507), grain = ctx.createImageData(256,256)
  for (let i = 0; i < grain.data.length; i += 4) {
    const value = Math.floor(202 + random()*51)
    grain.data.set([value,value,value,255],i)
  }
  ctx.putImageData(grain,0,0)
  ctx.lineWidth = 0.85
  for (let i = 0; i < 4; i++) {
    let x = random()*256, y = random()*256
    ctx.strokeStyle = 'rgba(50,47,40,0.35)'
    ctx.beginPath(); ctx.moveTo(x,y)
    for (let segment = 0; segment < 6; segment++) {
      x += random()*14-2; y += random()*14-5
      ctx.lineTo(x,y)
    }
    ctx.stroke()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 4
  return texture
}

function corners(p: Plot): Point[] {
  const a = p.width/2, b = p.depth/2
  return [[p.x-a,p.z-b],[p.x-a,p.z+b],[p.x+a,p.z+b],[p.x+a,p.z-b]]
}

function chippedPaint() {
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=256
  const brush=canvas.getContext('2d')!, random=seeded(5229)
  brush.fillStyle='white'; brush.fillRect(0,0,256,256)
  brush.fillStyle='#242424'
  for (let i=0;i<520;i++) {
    const x=random()*256,y=random()*256
    brush.beginPath()
    brush.ellipse(x,y,0.5+random()**3*8,0.4+random()*1.7,random()*Math.PI,0,2*Math.PI)
    brush.fill()
  }
  const tex=new THREE.CanvasTexture(canvas)
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping
  return tex
}

// Clip paving to both triangles of every terrain cell. The paving and walking
// height then agree even along narrow shoulders and changes of slope.
function clip(poly: Point[], nx: number, nz: number, limit: number) {
  const result: Point[] = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i+1)%poly.length]
    const da = a[0]*nx+a[1]*nz-limit, db = b[0]*nx+b[1]*nz-limit
    if (da <= 0) result.push(a)
    if ((da < 0 && db > 0) || (db < 0 && da > 0)) {
      const t = da/(da-db)
      result.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t])
    }
  }
  return result
}

export function createPavement() {
  const texture = wornSurface(), group = new THREE.Group()
  const layers = Array.from({length:5}, () => ({positions:[] as number[], colors:[] as number[], uvs:[] as number[]}))
  const color = new THREE.Color()
  function pave(poly: Point[], tint: string, layer: number) {
    const batch = layers[layer]
    color.set(tint)
    const first = (n: number) => Math.floor((n+span/2)/step)*step-span/2
    const xs = poly.map(p => p[0]), zs = poly.map(p => p[1])
    const endX = Math.max(...xs), endZ = Math.max(...zs)
    for (let x = first(Math.min(...xs)); x < endX; x += step) {
      const strip = clip(clip(poly,-1,0,-x),1,0,x+step)
      if (strip.length < 3) continue
      const lastZ = Math.min(endZ, Math.max(...strip.map(p => p[1])))
      for (let z = first(Math.min(...strip.map(p => p[1]))); z < lastZ; z += step) {
        const cell = clip(clip(strip,0,-1,-z),0,1,z+step)
        if (cell.length < 3) continue
        for (const half of [clip(cell,1,1,x+z+step),clip(cell,-1,-1,-x-z-step)]) {
          for (let i = 1; i+1 < half.length; i++) {
            const [a,b,c] = [half[0],half[i],half[i+1]]
            const cross = (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
            if (Math.abs(cross) < 1e-8) continue
            for (const [px,pz] of cross < 0 ? [a,b,c] : [c,b,a]) {
              batch.positions.push(px,heightAt(px,pz),pz)
              batch.uvs.push(px/7,pz/7)
              batch.colors.push(color.r,color.g,color.b)
            }
          }
        }
      }
    }
  }
  const rng=seeded(65212)
  for (const road of roads) {
    const {points,width}=road, highway=routes.includes(road)
    const portRoad=docks.some(dock=>dock.access===road)
    const tint=width<6 ? '#777772' : '#53585a'
    for (let i = 1; i < points.length; i++) {
      const [x,z] = points[i-1], [bx,bz] = points[i]
      const dx = bx-x, dz = bz-z, segment = Math.hypot(dx,dz)
      const length = portRoad && i===points.length-1 ? segment-dockApronLength : segment
      const pos={x,z,dx:dx/segment,dz:dz/segment,yaw:0}
      function strip(from:number,to:number,left:number,right:number,tone:string,layer:number) {
        pave([roadside(pos,from,left),roadside(pos,to,left),roadside(pos,to,right),roadside(pos,from,right)],tone,layer)
      }
      strip(0,length,-width/2-0.7,width/2+0.7,'#a7a18d',0)
      strip(0,length,-width/2,width/2,tint,1)
      if (!highway) continue
      for (let s=8;s+9<length;s+=11) {
        if (rng()>0.13) strip(s,s+2.8+rng()*1.2,-0.068,0.068,rng()<0.4 ? '#a49b78' : '#c2b58b',4)
      }
      for (let s=5;s+22<length;s+=28+rng()*19) {
        const side=rng()<0.5 ? -1 : 1, lane=side*width/4
        const start=s+2, end=start+2+rng()*4
        pave([roadside(pos,start,lane-0.63),roadside(pos,start+0.35,lane+0.71),
          roadside(pos,end,lane+0.81),roadside(pos,end+0.4,lane-0.61)],rng()<0.5 ? '#424a4c' : '#646764',2)
        for (const wheel of [-0.72,0.72]) {
          const track=lane+wheel
          strip(s+8,s+14+rng()*7,track-0.09,track+0.09,'#484e50',2)
        }
        for (const edge of [-1,1]) {
          const v=edge*(width/2-0.24)
          strip(s,s+18+rng()*4,v-0.06,v+0.06,'#b9bab0',4)
        }
      }
    }
    for (const [x,z] of points.slice(1,-1)) {
      const disk: Point[] = Array.from({length:12},(_,i) => [x+Math.cos(i*Math.PI/6)*width/2,z+Math.sin(i*Math.PI/6)*width/2])
      pave(disk,tint,1)
    }
  }
  for (const site of places) {
    for (const yard of site.yards) pave(corners(yard), yard === runway ? '#565d5e' : yard === apron ? '#95958a' : '#a8a08e',2)
    for (const b of site.buildings) if (b.interior) pave(corners(footprint(b)),'#897f70',3)
  }
  for (const stop of busStops) {
    const p=(along:number,offset:number) => roadside(stop,along,stop.shoulder+offset)
    pave([p(-17,-0.15),p(-10,3.1),p(10,3.1),p(17,-0.15)],'#626668',1)
    pave([p(-9,3.1),p(-9,7.6),p(9,7.6),p(9,3.1)],'#aeaa98',2)
    for (let s=-9;s<9;s+=3) pave([p(s,2.85),p(s+1.8,2.85),p(s+1.8,3.05),p(s,3.05)],'#c5ae70',4)
  }
  const paint = (x: number, z: number, width: number, depth: number, tint = '#d4d1bc') =>
    pave(corners({x,z,width,depth}),tint,4)
  for (let dx = -420; dx <= 420; dx += 40) paint(runway.x+dx,runway.z,19,0.85)
  for (const end of [-1,1]) {
    for (const offset of [-13,-9,-5,5,9,13]) paint(runway.x+end*482,runway.z+offset,19,1.5)
    paint(runway.x+end*386,runway.z-10,23,3)
    paint(runway.x+end*386,runway.z+10,23,3)
  }
  for (const offset of [-17.5,17.5]) paint(runway.x,runway.z+offset,986,0.35)
  for (const x of [1405,1465,1525]) {
    paint(x,apron.z,0.32,43,'#cead63'); paint(x,apron.z-21,15,0.32,'#cead63')
  }
  layers.forEach((batch,index) => {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(batch.positions,3))
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(batch.colors,3))
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(batch.uvs,2))
    geometry.computeVertexNormals()
    const material = new THREE.MeshStandardMaterial({vertexColors:true,map:texture,roughness:0.98,polygonOffset:true,
      polygonOffsetFactor:-1-index,polygonOffsetUnits:-2-index*2})
    if (index===4) {material.alphaMap=chippedPaint(); material.alphaTest=0.48}
    const mesh = new THREE.Mesh(geometry,material)
    mesh.receiveShadow = true
    mesh.renderOrder = index+1
    group.add(mesh)
  })
  return group
}
