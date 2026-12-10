import { dominantBiome, sampleBiome } from './biomes'
import { mainlandCoast } from './coast'
import { edges, footprintSamples, foundation, foundationDepth, grades, near, onEdge, rise, side, world, type Piece, type Pose, type XZ } from './constructionRules'
import { routes } from './places'
import type { ContainerSave, HomesteadSave } from './saveData'
import { storageTypes } from './survival'
import { heightAt, inlandWaterAt, seeded, slopeAt } from './terrain'

type Size='cabin'|'house'|'loft'
export type HomePlan={pieces:Piece[];containers:ContainerSave[];home:HomesteadSave}
type Lot=XZ & {yaw:number}
const turn=2*Math.PI

// Walls use platform edges. Leave the stair tile open and enclose the upper landing.
export function homeLayout(size:Size,variant:number,lot:Lot,firstId:number,random:()=>number) {
  const pieces:Piece[]=[],containers:ContainerSave[]=[]
  function part(p:Pose,grade:number){
    const piece={...p,id:firstId+pieces.length,grade,hp:grades[grade].hp,open:false}
    pieces.push(piece);return piece
  }
  const stone=size==='loft' || variant%3===2
  const baseGrade=stone?2:1
  const cells=size==='loft'?[[0,0],[1,0],[0,-1],[1,-1],[0,-2],[1,-2]]:
    size==='house'?[[0,0],[1,0],[0,-1],...(variant%2?[[1,-1]]:[])]:variant%3===1?[[0,0],[0,-1]]:[[0,0]]
  const pads=cells.map(([x,z])=>part({kind:'foundation',...world(lot,x*side,z*side),yaw:lot.yaw,y:0},baseGrade))
  const front=pads[0],porch=variant%3===0 && size!=='loft'
  let doorway=edges(front)[2]
  if(porch){
    const triangle=part(onEdge('triangle',doorway,0,true),baseGrade)
    pads.push(triangle);doorway=edges(triangle)[variant%2?1:2]
  }
  const stair=size==='loft'?pads[3]:undefined
  if(stair)part({...stair,kind:'stairs'},1)
  const stairsExit=stair && world(stair,0,-side/2)
  function enclose(pads:Piece[],upper:boolean){
    const seams=pads.flatMap(p=>edges(p))
    for(const pad of pads){
      for(const e of edges(pad)){
        if(seams.filter(o=>near(o,e)).length>1)continue
        if(upper && stairsExit && near(e,stairsExit))continue
        const door=!upper && near(e,doorway)
        part({...e,y:pad.y,kind:door?'frame':'wall'},upper?1:baseGrade)
        if(door)part({...e,y:pad.y,kind:'door'},1)
      }
    }
  }
  enclose(pads,false)
  if(size==='house'){
    const partition=edges(front)[0]
    part({...partition,y:0,kind:'frame'},1)
    part({...partition,y:0,kind:'door'},1)
  }
  const deck=pads.filter(p=>p!==stair).map(p=>part({...p,kind:p.kind==='triangle'?'wedge':'floor',y:rise},1))
  if(stair){
    const rear=deck.slice(-2)
    enclose(rear,true)
    for(const p of rear)part({...p,kind:'floor',y:2*rise},1)
  }
  function furnish(kind:ContainerSave['kind'],pad:Piece,x:number,z:number){
    const slots:ContainerSave['slots']=Array(storageTypes[kind].capacity).fill(null)
    if(kind!=='cupboard' && random()<.72){
      const goods=['wood','stone','water','ration'] as const
      const i=Math.floor(random()*4)
      slots[0]={item:goods[i],count:i<2?2+Math.floor(random()*4):1}
      if(random()<.4)slots[4]={item:goods[(i+1)%4],count:1}
    }
    containers.push({kind,position:{...world(pad,x,z),y:pad.y},yaw:lot.yaw,supports:[pad.id],slots})
  }
  furnish('cupboard',front,-.89,-.90)
  const store=size==='cabin'?pads[cells.length-1]:pads[2]
  furnish(size==='cabin'?'smallBox':'largeBox',store,size==='cabin'?.75:0,-.90)
  const entry=world(doorway,0,-2.5)
  const home={entry,yaw:doorway.yaw+Math.PI,pieces:pieces.map(p=>p.id),discovered:false,claimed:false}
  return {pieces,containers,home,doorway,extension:onEdge('foundation',edges(front)[3],0,true)}
}

type Land={
  clear:(x:number,z:number,radius:number)=>boolean
  reserved:(x:number,z:number,radius:number)=>boolean
}
function fit(plan:ReturnType<typeof homeLayout>,land:Land){
  const pads=plan.pieces.filter(p=>foundation(p.kind))
  // Include a full square outside a free socket, and the route up to the door.
  const samples=[...pads,plan.extension].flatMap(footprintSamples)
  samples.push(plan.home.entry)
  const xs=samples.map(p=>p.x),zs=samples.map(p=>p.z)
  const x=(Math.min(...xs)+Math.max(...xs))/2,z=(Math.min(...zs)+Math.max(...zs))/2
  const radius=Math.max(...samples.map(p=>Math.hypot(x-p.x,z-p.z)))+.65
  if(!land.clear(x,z,radius) || land.reserved(x,z,radius))return false
  const heights=samples.map(q=>heightAt(q.x,q.z))
  if(heights.some((y,i)=>y<.5 || inlandWaterAt(samples[i].x,samples[i].z,y)))return false
  const level=Math.max(...heights)+.045
  if(level-Math.min(...heights)>foundationDepth-.04)return false
  for(const dx of [-.5,0,.5]){
    const threshold=world(plan.doorway,dx,-.3)
    if(level-heightAt(threshold.x,threshold.z)>.17)return false
  }
  for(const p of plan.pieces)p.y+=level
  for(const c of plan.containers)c.position.y+=level
  return true
}
function dryWalk(from:XZ,to:XZ,land:Land){
  const length=Math.hypot(to.x-from.x,to.z-from.z),steps=Math.ceil(length/1.5)
  for(let i=1;i<steps;i++){
    const t=i/steps,x=from.x+(to.x-from.x)*t,z=from.z+(to.z-from.z)*t,y=heightAt(x,z)
    if(y<.4 || inlandWaterAt(x,z,y) || slopeAt(x,z)>.85 || !land.clear(x,z,.33))return false
  }
  return true
}

export function generateHomes(seed:number,spawn:XZ,firstId:number,land:Land){
  const random=seeded(seed),result:HomePlan[]=[]
  const sizes:Size[]=[...Array(11).fill('cabin'),...Array(8).fill('house'),...Array(4).fill('loft')]
  for(let i=sizes.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[sizes[i],sizes[j]]=[sizes[j],sizes[i]]}
  sizes.unshift('cabin')
  const biomes=['temperate','desert','snow'] as const
  const remaining:Record<Size,number>={cabin:12,house:8,loft:4}
  function tryLot(lot:Lot,size:Size,starter=false){
    if(mainlandCoast(lot.x,lot.z)<8 || heightAt(lot.x,lot.z)<.5 ||
      result.some(h=>near(h.home.entry,lot,25)))return false
    const plan=homeLayout(size,Math.floor(random()*6),lot,firstId,random)
    if(!fit(plan,land) || (starter && !dryWalk(spawn,plan.home.entry,land)))return false
    firstId+=plan.pieces.length;result.push(plan);remaining[size]--;return true
  }
  for(let n=0;n<450;n++){
    const a=random()*turn,r=70+random()*(n<280?145:250)
    if(tryLot({x:spawn.x+r*Math.sin(a),z:spawn.z+r*Math.cos(a),yaw:random()*turn},'cabin',true))break
  }
  // Four roadside clusters, each on one stretch of road. Try a new stretch
  // if a settlement, lake, or an old save occupies the first choice.
  const segments=routes.flatMap(road=>road.points.slice(1).flatMap(([x,z],i)=>{
    const [ax,az]=road.points[i],dx=x-ax,dz=z-az,len=Math.hypot(dx,dz)
    return len>=200?[{ax,az,dx:dx/len,dz:dz/len,len}]:[]
  }))
  for(let cluster=0;cluster<4;cluster++){
    let placed=0
    for(let region=0;region<12 && placed<3;region++){
      const road=segments[Math.floor(random()*segments.length)],along=65+random()*(road.len-130)
      const cx=road.ax+road.dx*along,cz=road.az+road.dz*along
      if(!placed && result.some(h=>near(h.home.entry,{x:cx,z:cz},130)))continue
      for(let attempt=0;attempt<50 && placed<3;attempt++){
        const t=along+(random()-.5)*128,s=(random()<.5?-1:1)*(22+random()*28)
        const lot={x:road.ax+road.dx*t-road.dz*s,z:road.az+road.dz*t+road.dx*s,
          yaw:Math.atan2(road.dz*Math.sign(s),-road.dx*Math.sign(s))+(random()-.5)*.4}
        if(tryLot(lot,sizes[1+cluster*3+placed]))placed++
      }
      if(placed)break
    }
  }
  let index=0
  for(const size of ['cabin','house','loft'] as const){
    const count=remaining[size]
    for(let i=0;i<count;i++,index++){
      for(let n=0;n<450;n++){
        const x=(random()-.5)*5600,z=(random()-.5)*5600
        if(result.some(h=>near(h.home.entry,{x,z},180)))continue
        if(n<350 && dominantBiome(sampleBiome(x,z,heightAt(x,z)))!==biomes[index%3])continue
        if(tryLot({x,z,yaw:random()*turn},size))break
      }
    }
  }
  return result
}
