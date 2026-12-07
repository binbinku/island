import * as T from 'three'
import { mineralMaps, tileNoise } from './materials'
import { seeded } from './terrain'

// Following the grain across the boulder produces broad broken slabs. The
// pinched sections between them form real clefts on both the top and the sides.
export function mineralGeometry(metal:boolean) {
  const random=seeded(metal?16725:9021)
  const edges=metal?[-1.46,-.98,-.40,.08,.86,1.46]:[-1.46,-.86,-.12,.66,1.46]
  const outline=[[-.76,-.75],[-1,.12],[-.88,.55],[-.47,.91],[.12,1],
    [.67,.84],[.93,.53],[1,.13],[.80,-.75]]
  const rings:T.Vector3[][]=[], shades:number[]=[]
  function section(x:number, cleft:number, ridge:number) {
    const fullness=Math.sqrt(1-(x/1.53)**2)
    rings.push(outline.map(([length,level])=>{
      const z=length*(.24+1.14*fullness)*(1-cleft*.12)+.10*Math.sin(x*2.2)
      const y=level<0 ? level : level*(.10+1.62*fullness)*ridge*(1-cleft*.29)
        + .13*z*Math.sin(2*x+.8)
      return new T.Vector3(x+(metal?.36:.23)*y-.18*z+.065*Math.sin(z*3+x),y,z+.10*y)
    }))
    shades.push(1-.36*cleft)
  }
  section(edges[0],.25,.92)
  for (let i=1;i<edges.length;i++) {
    const left=edges[i-1], width=edges[i]-left, ridge=.88+.14*random()
    section(left+width*(.13+.09*random()),0,ridge)
    section(left+width*(.66+.13*random()),0,ridge+.065)
    section(edges[i],i===edges.length-1?.25:1,.95)
  }
  // Fit the entire silhouette inside the existing circular collision footprint.
  const radius=Math.max(...rings.flat().map(p=>Math.hypot(p.x,p.z)))
  for (const p of rings.flat()) {p.x*=1.78/radius;p.z*=1.78/radius}
  const positions:number[]=[],uvs:number[]=[],colors:number[]=[]
  const phase=(p:T.Vector3)=>Math.atan2(p.z,p.y-.15)/(2*Math.PI)
  function face(a:T.Vector3,b:T.Vector3,c:T.Vector3,sa:number,sb:number,sc:number,cap=false) {
    const start=phase(a)
    for (const [p,shade] of [[a,sa],[b,sb],[c,sc]] as const) {
      positions.push(p.x,p.y,p.z)
      colors.push(shade,shade,shade)
      if (cap) uvs.push(p.z*.75,p.y*.75)
      else {
        const arc=phase(p)
        uvs.push(p.x*.76+.12*p.z,3*(arc-Math.round(arc-start)))
      }
    }
  }
  for (let i=0;i<rings.length-1;i++) {
    const left=rings[i],right=rings[i+1],a=shades[i],b=shades[i+1]
    for (let j=0;j<outline.length;j++) {
      const k=(j+1)%outline.length
      face(left[j],left[k],right[j],a,a,b)
      face(left[k],right[k],right[j],a,b,b)
    }
  }
  for (const index of [0,rings.length-1]) {
    const ring=rings[index],center=new T.Vector3()
    for (const p of ring) center.add(p)
    center.divideScalar(ring.length)
    for (let j=0;j<ring.length;j++) {
      const k=(j+1)%ring.length
      face(center,ring[index===0?k:j],ring[index===0?j:k],.92,.85,.85,true)
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uvs,2))
  geometry.computeVertexNormals()
  return geometry
}

export function mineralMaterials() {
  const size=256, random=seeded(7162)
  const stone=new Uint8ClampedArray(size*size*4), metal=new Uint8ClampedArray(stone.length)
  const {lerp,smoothstep}=T.MathUtils
  for (let row=0;row<size;row++) for (let col=0;col<size;col++) {
    const u=col/size,v=row/size,i=(col+row*size)*4
    const bed=tileNoise(u,v,5,472), grit=tileNoise(u,v,42,613)
    const fracture=tileNoise(u+.08*bed,v+.06*grit,9,1371)
    const seam=(1-smoothstep(Math.abs(fracture-.52),.012,.067))*smoothstep(bed,.25,.65)
    const speckle=30*(grit-.5)+32*(random()-.5)
    const limestone=155+62*bed+speckle-64*seam
    stone.set([limestone+9,limestone+6,limestone,255],i)
    const oxide=smoothstep(.65*bed+.35*grit,.31,.70)
    const iron=seam*.85, edge=grit>.62?38:0
    metal.set([lerp(143+35*oxide,83+edge,iron)+speckle,lerp(136-22*oxide,96+edge,iron)+speckle,
      lerp(128-47*oxide,108+edge,iron)+speckle,255],i)
  }
  function albedo(pixels:Uint8ClampedArray<ArrayBuffer>) {
    const texture=new T.DataTexture(new Uint8Array(pixels.buffer),size,size)
    texture.colorSpace=T.SRGBColorSpace
    texture.wrapS=texture.wrapT=T.RepeatWrapping
    texture.magFilter=T.LinearFilter
    texture.minFilter=T.LinearMipmapLinearFilter
    texture.generateMipmaps=true
    texture.needsUpdate=true
    return texture
  }
  const maps=mineralMaps(1)
  const rockMaterial=new T.MeshStandardMaterial({...maps,map:albedo(stone),roughness:.94,vertexColors:true})
  const oreMaterial=new T.MeshStandardMaterial({...maps,map:albedo(metal),roughness:.77,metalness:.12,vertexColors:true})
  rockMaterial.normalScale.setScalar(.4)
  oreMaterial.normalScale.setScalar(.48)
  return {rockMaterial,oreMaterial}
}
