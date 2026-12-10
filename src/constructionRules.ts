import type { Material } from './survival'

export const parts = {
  foundation:'方地基', triangle:'三角地基', wall:'墙', frame:'门框',
  door:'门', floor:'方楼板', wedge:'三角楼板', stairs:'楼梯',
} as const
export type Part = keyof typeof parts
export const grades = [
  {name:'枝条',hp:20,material:'wood',cost:1},
  {name:'木制',hp:80,material:'wood',cost:4},
  {name:'石砌',hp:180,material:'stone',cost:6},
  {name:'金属',hp:320,material:'metalFragments',cost:8},
] as const
export type Cost = {material:Material; count:number}
export type Pose = {kind:Part; x:number; y:number; z:number; yaw:number}
export type Piece = Pose & {id:number; grade:number; hp:number; open:boolean}
export type XZ = {x:number; z:number}
export const side=3, rise=2.7, foundationDepth=.88, doorWidth=1.34, doorHeight=2.18
export const foundation=(k:Part)=>k==='foundation' || k==='triangle'
export const floor=(k:Part)=>k==='floor' || k==='wedge'
export const platform=(k:Part)=>foundation(k) || floor(k)
export const triangular=(k:Part)=>k==='triangle' || k==='wedge'
export const upright=(k:Part)=>k==='wall' || k==='frame'
export const buildCost=(k:Part):Cost=>({material:'wood',count:platform(k)||k==='stairs'?3:2})
export function toolCost(p:Piece,repair:boolean):Cost {
  const grade=grades[Math.min(3,p.grade+(repair?0:1))]
  return {material:grade.material,count:repair?Math.max(1,Math.ceil((grade.hp-p.hp)/grade.hp*grade.cost)):grade.cost}
}
export function world(p:Pick<Pose,'x'|'z'|'yaw'>,x:number,z:number):XZ {
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  return {x:p.x+c*x+s*z,z:p.z-s*x+c*z}
}
export function local(p:Pose,q:XZ):XZ {
  return world({x:0,z:0,yaw:-p.yaw},q.x-p.x,q.z-p.z)
}
export const apothem=(k:Part)=>triangular(k)?side/Math.sqrt(12):side/2
export function vertices(p:Pose) {
  const a=apothem(p.kind), h=side/2
  const pts=triangular(p.kind)?[[-h,-a],[h,-a],[0,2*a]]:[[-h,-h],[h,-h],[h,h],[-h,h]]
  return pts.map(([x,z])=>world(p,x,z))
}
export function edges(p:Pose) {
  const points=vertices(p)
  return points.map((a,i)=>{
    const b=points[(i+1)%points.length]
    return {x:(a.x+b.x)/2,z:(a.z+b.z)/2,yaw:Math.atan2(a.z-b.z,b.x-a.x)}
  })
}
export const claimHint='请先到屋内领地柜认领基地'
export const footprintSamples=(p:Pose)=>{
  const corners=vertices(p),samples:XZ[]=[p,...corners,...edges(p)]
  for(const c of corners)samples.push({x:(p.x+c.x)/2,z:(p.z+c.z)/2})
  return samples
}
export function onEdge(kind:Part,edge:XZ & {yaw:number},y:number,flip=false):Pose {
  const yaw=edge.yaw+(flip?Math.PI:0)
  return {kind,...world({...edge,yaw},0,apothem(kind)),yaw,y}
}
export const near=(a:XZ,b:XZ,d=.035)=>Math.hypot(a.x-b.x,a.z-b.z)<d
const level=(a:number,b:number)=>Math.abs(a-b)<.035
export function contains(p:Pose,q:XZ,margin=0) {
  const {x,z}=local(p,q), h=side/2, a=apothem(p.kind)
  if(triangular(p.kind))return z>=-a-margin && Math.sqrt(3)*Math.abs(x)+z<=2*a+2*margin
  return Math.max(Math.abs(x),Math.abs(z))<=h+margin
}
// All support connections rise from a grounded platform. Shared edges can have
// multiple supporters, including independently placed modules at the same height.
export function supports(base:Pose,child:Pose) {
  if(upright(child.kind))return platform(base.kind) && level(base.y,child.y) && edges(base).some(e=>near(e,child) && Math.abs(Math.sin(e.yaw-child.yaw))<.02)
  if(child.kind==='door')return base.kind==='frame' && level(base.y,child.y) && near(base,child)
  if(child.kind==='stairs')return (base.kind==='foundation'||base.kind==='floor') && level(base.y,child.y) && near(base,child)
  if(floor(child.kind) && level(base.y+rise,child.y)) {
    if(upright(base.kind))return edges(child).some(e=>near(e,base) && Math.abs(Math.sin(e.yaw-base.yaw))<.02)
    if(base.kind==='stairs')return !contains(child,base) && edges(child).some(e=>near(e,world(base,0,-side/2)))
  }
  return false
}
// Strict separating-axis overlap lets snapped polygon edges touch.
export function overlap(a:XZ[],b:XZ[],tolerance=.025) {
  for(const poly of [a,b])for(let i=0;i<poly.length;i++){
    const p=poly[i],q=poly[(i+1)%poly.length],len=Math.hypot(q.x-p.x,q.z-p.z)
    const nx=(q.z-p.z)/len,nz=(p.x-q.x)/len
    const aa=a.map(v=>v.x*nx+v.z*nz),bb=b.map(v=>v.x*nx+v.z*nz)
    if(Math.min(Math.max(...aa),Math.max(...bb))-Math.max(Math.min(...aa),Math.min(...bb))<=tolerance)return false
  }
  return true
}

// A shared corner or a partial, offset seam does not join two territories.
export function joins(a:Pose,b:Pose) {
  if(supports(a,b) || supports(b,a))return true
  if(!platform(a.kind) || !platform(b.kind) || !level(a.y,b.y))return false
  const av=vertices(a),bv=vertices(b)
  return av.some((p,i)=>bv.some((q,j)=>near(p,bv[(j+1)%bv.length]) && near(av[(i+1)%av.length],q)))
}

// Area of a footprint covered by a convex, counterclockwise platform.
export function coveredArea(footprint:XZ[],platformCorners:XZ[]) {
  let polygon=footprint
  for(let i=0;i<platformCorners.length && polygon.length;i++){
    const a=platformCorners[i],b=platformCorners[(i+1)%platformCorners.length]
    const distance=(p:XZ)=>(b.x-a.x)*(p.z-a.z)-(b.z-a.z)*(p.x-a.x)
    const clipped:XZ[]=[]
    for(let j=0;j<polygon.length;j++){
      const p=polygon[j],q=polygon[(j+1)%polygon.length],d=distance(p),e=distance(q)
      if(d>=0)clipped.push(p)
      if((d>=0)!==(e>=0)){
        const t=d/(d-e)
        clipped.push({x:p.x+t*(q.x-p.x),z:p.z+t*(q.z-p.z)})
      }
    }
    polygon=clipped
  }
  return Math.abs(polygon.reduce((sum,p,i)=>{
    const q=polygon[(i+1)%polygon.length]
    return sum+p.x*q.z-q.x*p.z
  },0))/2
}
