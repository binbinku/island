import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { seeded } from './terrain'

export type Point = [number,number,number]
export type Section = [z:number,halfWidth:number,bottom:number,top:number]
const up = new T.Vector3(0,1,0)

function finishes() {
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=128
  const ctx=canvas.getContext('2d')!, random=seeded(471)
  ctx.fillStyle='#f3f1e9'
  ctx.fillRect(0,0,128,128)
  for(let i=0;i<420;i++) {
    ctx.fillStyle=i%5?'#584b352a':'#c2ac805c'
    ctx.fillRect(random()*128,random()*128,.4+random()*2,.4+random()*1.1)
  }
  for(let i=0;i<28;i++) {
    ctx.fillStyle='#6e5b4280'
    ctx.fillRect(random()*126,i%2 ? random()*3 : 125+random()*3,1+random()*6,.8)
  }
  const wear = new T.CanvasTexture(canvas)
  wear.colorSpace=T.SRGBColorSpace
  const metal=(color:string,metalness:number,roughness:number,map:T.Texture|null=null)=>
    new T.MeshStandardMaterial({color,metalness,roughness,map})
  const lens=(name:string,color:string)=>new T.MeshStandardMaterial({name,color,emissive:color,emissiveIntensity:0,roughness:.24})
  return {
    teal:metal('#457c78',.32,.55,wear), ivory:metal('#e1d6b6',.28,.55,wear),
    orange:metal('#c46037',.29,.56,wear), ochre:metal('#dca643',.25,.55,wear),
    iron:metal('#394242',.58,.56), alloy:metal('#a3afa7',.66,.39), dark:metal('#263332',.34,.72),
    rubber:metal('#292b28',.01,.94), tread:metal('#363934',.01,.96), fabric:metal('#655e49',0,.96),
    red:lens('red lens','#ed301c'), green:lens('green lens','#24df77'), white:lens('white lens','#f0f5ff'),
    amber:metal('#eba344',0,.25), lamp:lens('forward lens','#fff0d2'),
    glass:new T.MeshStandardMaterial({color:'#78a6ad',metalness:.16,roughness:.16,transparent:true,
      opacity:.42,depthWrite:false,side:T.DoubleSide}),
  }
}
let palette: ReturnType<typeof finishes> | undefined

export function workshop() {
  const hull = new T.Group()
  const paint = palette ??= finishes()
  function mesh(g:T.BufferGeometry, mat:T.Material,x=0,y=0,z=0,parent:T.Group=hull) {
    const part=new T.Mesh(g,mat)
    part.position.set(x,y,z)
    parent.add(part)
    return part
  }
  function box(x:number,y:number,z:number,w:number,h:number,d:number,mat:T.Material,parent=hull) {
    return mesh(new T.BoxGeometry(w,h,d),mat,x,y,z,parent)
  }
  function rounded(x:number,y:number,z:number,w:number,h:number,d:number,r:number,mat:T.Material,parent=hull) {
    return mesh(new RoundedBoxGeometry(w,h,d,1,r),mat,x,y,z,parent)
  }
  function rod(a:Point,b:Point,r:number,mat:T.Material,parent=hull,rEnd=r,sides=8) {
    const start=new T.Vector3(...a), end=new T.Vector3(...b), direction=end.clone().sub(start)
    const mid=start.lerp(end,.5)
    const part=mesh(new T.CylinderGeometry(rEnd,r,direction.length(),sides),mat,mid.x,mid.y,mid.z,parent)
    part.quaternion.setFromUnitVectors(up,direction.normalize())
    return part
  }
  function rail(points:Point[],r:number,mat:T.Material,parent=hull) {
    for(let i=1;i<points.length;i++) rod(points[i-1],points[i],r,mat,parent)
  }
  // Rows run from nose to tail. Each cross-section runs counterclockwise in XY.
  function skin(rows:Point[][],mat:T.Material,closed=false,parent=hull) {
    const positions:number[]=[], uvs:number[]=[], indices:number[]=[]
    const n=rows[0].length
    rows.forEach((row,j)=>row.forEach((p,i)=>{
      positions.push(...p)
      uvs.push(i/(n-1),j/(rows.length-1))
    }))
    for(let j=1;j<rows.length;j++) for(let i=0;i<(closed?n:n-1);i++) {
      const a=(j-1)*n+i,b=(j-1)*n+(i+1)%n
      indices.push(a,b,b+n,a,b+n,a+n)
    }
    if(closed) for(let i=1;i<n-1;i++) {
      const last=(rows.length-1)*n
      indices.push(0,i+1,i,last,last+i,last+i+1)
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2))
    g.setIndex(indices)
    g.computeVertexNormals()
    return mesh(g,mat,0,0,0,parent)
  }
  // Shallow bevels leave broad faces to catch light on folded sheet metal.
  function shell(stations:Section[],mat:T.Material,parent=hull) {
    return skin(stations.map(([z,w,b,t])=>{
      const dy=(t-b)*.18
      return [[w*.83,b,z],[w,b+dy,z],[w,t-dy,z],[w*.83,t,z],
        [-w*.83,t,z],[-w,t-dy,z],[-w,b+dy,z],[-w*.83,b,z]] as Point[]
    }),mat,true,parent)
  }
  function seat(x:number,y:number,z:number,w:number) {
    rounded(x,y,z,w,.14,.48,.06,paint.fabric)
    rounded(x,y+.26,z+.20,w,.50,.13,.06,paint.fabric).rotation.x=.12
    rounded(x,y+.55,z+.24,w*.57,.16,.12,.045,paint.fabric)
    for(const side of [-1,1]) {
      const sx=x+side*w*.26
      rail([[sx,y+.47,z+.16],[sx,y+.12,z+.12],[x+side*.06,y+.08,z-.09]],.021,paint.dark)
    }
  }
  // Bake fixed parts once per material in each independently animated group.
  function finish() {
    function batch(group:T.Group) {
      const byMaterial=new Map<T.Material,T.BufferGeometry[]>()
      for(const part of [...group.children]) {
        if(part instanceof T.Group) {batch(part);continue}
        if(!(part instanceof T.Mesh)) continue
        const source=part.geometry as T.BufferGeometry
        const g=source.index?source.toNonIndexed():source
        part.updateMatrix()
        g.applyMatrix4(part.matrix)
        if(!byMaterial.has(part.material)) byMaterial.set(part.material,[])
        byMaterial.get(part.material)!.push(g)
        group.remove(part)
      }
      for(const [mat,parts] of byMaterial) {
        const merged=mergeGeometries(parts)!
        merged.computeBoundingSphere()
        const part=new T.Mesh(merged,mat)
        part.name=mat.name
        part.receiveShadow=true
        part.castShadow=!mat.transparent
        group.add(part)
      }
    }
    batch(hull)
    return hull
  }
  return {hull,paint,mesh,box,rounded,rod,rail,skin,shell,seat,finish}
}
export type Workshop=ReturnType<typeof workshop>
