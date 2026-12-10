import * as T from 'three'
import type { Obstacle, ObstacleGrid } from './obstacles'
import { StorageWorld } from './storage'
import type { HomesteadSave, ContainerSave } from './saveData'
import type { HomePlan } from './homeGeneration'
import { pieceMesh } from './constructionModels'
import { buildCost, claimHint, contains, footprintSamples, doorHeight, doorWidth, edges, floor, foundation, foundationDepth, grades, joins, local, near, onEdge, overlap, parts, platform, rise, side, supports, toolCost, triangular, upright, vertices, world, type Cost, type Part, type Piece, type Pose, type XZ } from './constructionRules'
import { items, type SurvivalInventory } from './survival'

export type ConstructionTerrain = {
  height:(x:number,z:number)=>number
  groundIssue:(x:number,z:number)=>string
  occupied:(x:number,z:number,y:number,r:number,h:number)=>boolean
}
type Box = {x:number;z:number;y:number; w:number;d:number;h:number}
type Home={state:HomesteadSave;group:T.Group}
type Entry = {p:Piece;mesh:T.Mesh;pick:T.Mesh;solids:Obstacle[]}
const center=new T.Vector2(), reach=5
const proxyMat=new T.MeshBasicMaterial({side:T.DoubleSide})
const proxies=new Map<string,T.BufferGeometry>()
function boxes(p:Pose):Box[] {
  const box=(x:number,y:number,z:number,w:number,h:number,d:number)=>({x,y,z,w,h,d})
  if(p.kind==='door')return [box(0,0,0,doorWidth-.035,doorHeight,.17)]
  if(p.kind==='wall')return [box(0,0,0,side,rise,.19)]
  if(p.kind==='frame'){
    const w=(side-doorWidth)/2
    return [box(-(side-w)/2,0,0,w,doorHeight,.19),box((side-w)/2,0,0,w,doorHeight,.19),box(0,doorHeight,0,side,rise-doorHeight,.19)]
  }
  const count=p.kind==='stairs'?15:triangular(p.kind)?20:1
  const poly=vertices({...p,x:0,z:0,yaw:0}),lo=poly[0].z,hi=poly[2].z
  const depth=foundation(p.kind)?foundationDepth:.15
  return Array.from({length:count},(_,i)=>{
    const t=(i+.5)/count,z=lo+(hi-lo)*t
    const y=p.kind==='stairs'?rise*(count-i)/count:0
    return box(0,y-depth,z,triangular(p.kind)?side*(1-t):side,depth,(hi-lo)/count)
  })
}
function doorPose(p:Piece,angle=p.open?Math.PI/2:0):Pose {
  if(p.kind!=='door')return p
  const hinge=world(p,-doorWidth/2,0),yaw=p.yaw+angle
  return {...p,...world({...hinge,yaw},doorWidth/2,0),yaw}
}
function pickGeometry(kind:Part){
  let geo=proxies.get(kind)
  if(geo)return geo
  const p:Pose={kind,x:0,z:0,y:0,yaw:0},positions:number[]=[]
  if(platform(kind)){
    const v=vertices(p),depth=foundation(kind)?foundationDepth:.15
    for(let i=1;i<v.length-1;i++)for(const h of [0,-depth])for(const q of [v[0],v[i],v[i+1]])positions.push(q.x,h,q.z)
    for(let i=0;i<v.length;i++){
      const a=v[i],b=v[(i+1)%v.length]
      positions.push(a.x,0,a.z,b.x,0,b.z,b.x,-depth,b.z,a.x,0,a.z,b.x,-depth,b.z,a.x,-depth,a.z)
    }
  }else for(const b of boxes(p)){
    const geom=new T.BoxGeometry(b.w,b.h,b.d).translate(b.x,b.y+b.h/2,b.z).toNonIndexed()
    positions.push(...Array.from(geom.attributes.position.array))
  }
  geo=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(positions,3))
  proxies.set(kind,geo);return geo
}
export type Builder = {camera:T.PerspectiveCamera;body:T.Object3D;spawn:T.Vector3}
export class ConstructionWorld {
  readonly group=new T.Group()
  readonly ghost=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({transparent:true,opacity:.48,depthWrite:false,side:T.DoubleSide}))
  private entries=new Map<number,Entry>()
  private cells=new Map<string,Set<Entry>>()
  private own=new WeakSet<Obstacle>()
  private ray=new T.Raycaster()
  readonly storage:StorageWorld
  private components=new Map<number,Set<Piece>>()
  private homes:Home[]=[]
  private homeByPiece=new Map<number,Home>()
  get nextId(){return this.next}
  private next=1
  kind:Part='foundation'
  rotation=0
  action:'upgrade'|'repair'|'remove'='upgrade'
  constructor(private grid:ObstacleGrid,private terrain:ConstructionTerrain,readonly free:boolean,private invalidate:()=>void){
    this.storage=new StorageWorld(this,grid,terrain,invalidate)
    this.ghost.visible=false;this.group.add(this.ghost,this.storage.group)
  }
  private cell(p:XZ){return Math.floor(p.x/8)+','+Math.floor(p.z/8)}
  private nearby(p:XZ,r=6){
    const entries:Entry[]=[]
    for(let x=Math.floor((p.x-r)/8);x<=Math.floor((p.x+r)/8);x++)
      for(let z=Math.floor((p.z-r)/8);z<=Math.floor((p.z+r)/8);z++)
        for(const e of this.cells.get(x+','+z)??[])entries.push(e)
    return entries
  }
  piecesNear(p:XZ){return this.nearby(p).map(e=>e.p)}
  joinedNeighbors(p:Pose){return this.piecesNear(p).filter(b=>joins(p,b))}
  component(id:number){
    const known=this.components.get(id)
    if(known)return known
    const group=new Set<Piece>(),seed=this.entries.get(id)
    if(!seed)return group
    group.add(seed.p)
    for(const p of group){
      this.components.set(p.id,group)
      for(const neighbor of this.joinedNeighbors(p))group.add(neighbor)
    }
    return group
  }
  piece(id:number){return this.entries.get(id)?.p}
  unclaimed(id:number){
    const home=this.homeByPiece.get(id)
    return home && !home.state.claimed ? home.state : undefined
  }
  private registerHome(state:HomesteadSave){
    const group=new T.Group(),home={state,group}
    for(const id of state.pieces){
      const entry=this.entries.get(id)
      if(!entry || this.homeByPiece.has(id))throw new Error('存档中的基地产权与构件不匹配')
      this.homeByPiece.set(id,home);group.add(entry.mesh)
    }
    this.storage.groupModels(state.pieces,group)
    this.group.add(group);this.homes.push(home)
  }
  installHomes(plans:HomePlan[]){
    for(const plan of plans){
      for(const p of plan.pieces)this.install(p)
      for(const c of plan.containers)this.storage.add(c)
      this.registerHome(structuredClone(plan.home))
    }
  }
  homeSnapshot(){return this.homes.map(h=>structuredClone(h.state))}
  visitHomes(position:T.Vector3){
    let found=false
    for(const {state,group} of this.homes){
      const distance=Math.hypot(position.x-state.entry.x,position.z-state.entry.z)
      group.visible=distance<800
      if(!state.discovered && distance<=60){
        const base=this.entries.get(state.pieces[0])!.p
        if(Math.hypot(distance,position.y-base.y)<=60){state.discovered=true;found=true}
      }
    }
    return found
  }
  homePins(){
    return this.homes.filter(h=>h.state.discovered).map(({state})=>{
      const owned=state.claimed && this.storage.cupboardFor(this.component(state.pieces[0]))
      const label=!state.claimed?'无主基地':owned?'我的基地':'已发现基地'
      return {x:state.entry.x,z:state.entry.z,yaw:state.yaw,label}
    })
  }
  private install(p:Piece){
    const mesh=pieceMesh(p.kind,p.grade,p.id),pick=new T.Mesh(pickGeometry(p.kind),proxyMat)
    const e={p,mesh,pick,solids:[] as Obstacle[]}
    pick.userData.entry=e
    this.components.clear();this.entries.set(p.id,e)
    const key=this.cell(p)
    if(!this.cells.has(key))this.cells.set(key,new Set())
    this.cells.get(key)!.add(e)
    this.group.add(mesh);this.pose(e);this.next=Math.max(this.next,p.id+1);this.invalidate()
  }
  private pose(e:Entry){
    for(const o of e.solids)this.grid.remove(o)
    e.solids.length=0
    const p=doorPose(e.p)
    for(const mesh of [e.mesh,e.pick]){
      mesh.position.set(p.x,p.y,p.z);mesh.rotation.y=p.yaw;mesh.updateMatrixWorld()
    }
    for(const b of boxes(p)){
      const q=world(p,b.x,b.z),o=this.grid.addBox(q.x,q.z,b.w,b.d,p.yaw,b.h,p.y+b.y)
      o.walkableTop=platform(p.kind)||p.kind==='stairs'
      o.stairTread=p.kind==='stairs'
      o.landing=floor(p.kind)
      e.solids.push(o);this.own.add(o)
    }
  }
  private erase(e:Entry){
    this.components.clear();this.entries.delete(e.p.id);this.cells.get(this.cell(e.p))?.delete(e)
    for(const o of e.solids)this.grid.remove(o)
    const home=this.homeByPiece.get(e.p.id)
    if(home){
      this.homeByPiece.delete(e.p.id)
      home.state.pieces=home.state.pieces.filter(id=>id!==e.p.id)
      if(!home.state.pieces.length){
        this.homes=this.homes.filter(h=>h!==home);home.group.removeFromParent()
      }
    }
    e.mesh.removeFromParent();this.invalidate()
  }
  snapshot(){return Array.from(this.entries.values(),e=>({...e.p}))}
  restore(pieces:Piece[]=[], containers:ContainerSave[]=[],homes:HomesteadSave[]=[]){
    for(const e of this.entries.values())this.erase(e)
    this.cells.clear();this.ghost.visible=false;this.next=1
    for(const p of pieces)this.install({...p})
    for(const {p} of this.entries.values())
      if(!foundation(p.kind) && !this.nearby(p).some(e=>supports(e.p,p)))throw new Error('存档中的建筑缺少支撑。')
    this.storage.restore(containers)
    for(const home of homes)this.registerHome(structuredClone(home))
  }
  height(x:number,z:number,limit:number,above=false){
    let best=above?Infinity:-Infinity
    if(!this.entries.size)return best
    for(const {p} of this.nearby({x,z},2.3)){
      if(!(platform(p.kind)||p.kind==='stairs') || !contains(p,{x,z},.0001))continue
      let h=p.y
      if(p.kind==='stairs')h+=rise*(.5-local(p,{x,z}).z/side)
      if(above){if(h>limit && h<best)best=h}
      else if(h<=limit+.0001 && h>best)best=h
    }
    return best
  }
  private outsideBlocked(x:number,z:number,r:number,y:number,top:number){
    return this.grid.blocked(x,z,r,y,top,o=>this.own.has(o)) || this.terrain.occupied(x,z,y,r,top-y)
  }
  aim(player:Builder,range=reach){
    player.camera.updateMatrixWorld()
    this.ray.setFromCamera(center,player.camera);this.ray.far=range
    const ray=this.ray.ray,hit=this.ray.intersectObjects(this.nearby(ray.origin,reach+3).map(e=>e.pick),false)[0]
    const end=hit?hit.distance:range,probe=new T.Vector3()
    for(let d=.05;d<end-.025;d+=.075){
      ray.at(d,probe)
      if(probe.y<=this.terrain.height(probe.x,probe.z))return {point:probe,ground:true}
      if(this.outsideBlocked(probe.x,probe.z,.018,probe.y,probe.y+.025))return {point:probe,blocked:true}
    }
    if(hit)return {point:hit.point,entry:hit.object.userData.entry as Entry}
    ray.at(range,probe)
    return {point:probe,ground:probe.y<=this.terrain.height(probe.x,probe.z)+.025}
  }
  target(player:Builder){return this.nearby(player.camera.position,reach+3).length?this.aim(player).entry?.p:undefined}
  private frameThroughOpening(point:T.Vector3){
    const ray=this.ray.ray,limit=ray.origin.distanceTo(point)+.02
    let closest=limit,frame:Piece|undefined
    for(const {p} of this.nearby(ray.origin,reach+2)){
      if(p.kind!=='frame')continue
      const nx=Math.sin(p.yaw),nz=Math.cos(p.yaw),dot=ray.direction.x*nx+ray.direction.z*nz
      if(Math.abs(dot)<.0001)continue
      const d=((p.x-ray.origin.x)*nx+(p.z-ray.origin.z)*nz)/dot
      if(d<=0 || d>=closest)continue
      const hit=ray.at(d,new T.Vector3())
      if(hit.y<p.y || hit.y>p.y+doorHeight || Math.abs(local(p,hit).x)>doorWidth/2)continue
      frame=p;closest=d
    }
    return frame
  }
  private candidate(player:Builder){
    const aim=this.aim(player),q=aim.point,kind=this.kind
    const frame=kind==='door'?this.frameThroughOpening(q):undefined
    const base=frame??aim.entry?.p
    const blank:Pose={kind,x:q.x,y:q.y,z:q.z,yaw:this.rotation*Math.PI/12}
    if(base && this.unclaimed(base.id))return {p:blank,issue:claimHint}
    if(aim.blocked && !frame)return {p:blank,issue:'视线被遮挡'}
    if(foundation(kind)){
      const sockets=this.nearby(q).filter(e=>foundation(e.p.kind)).flatMap(e=>edges(e.p).map(edge=>({edge,y:e.p.y})))
      sockets.sort((a,b)=>Math.hypot(q.x-a.edge.x,q.z-a.edge.z,q.y-a.y)-Math.hypot(q.x-b.edge.x,q.z-b.edge.z,q.y-b.y))
      const s=sockets[0]
      if(s && near(s.edge,q,1.05) && Math.abs(q.y-s.y)<.8)return {p:onEdge(kind,s.edge,s.y,true)}
      if(!aim.ground)return {p:blank,issue:'瞄准地面或地基边缘'}
      blank.y=Math.max(...footprintSamples(blank).map(v=>this.terrain.height(v.x,v.z)))+.12
      return {p:blank}
    }
    if(!base)return {p:blank,issue:kind==='door'?'请瞄准门框':'请瞄准支撑构件'}
    if(upright(kind) && platform(base.kind)){
      const edge=edges(base).sort((a,b)=>Math.hypot(q.x-a.x,q.z-a.z)-Math.hypot(q.x-b.x,q.z-b.z))[0]
      return {p:{kind,...edge,y:base.y,yaw:edge.yaw+this.rotation*Math.PI}}
    }
    if(kind==='door' && base.kind==='frame')return {p:{...base,kind,yaw:base.yaw+this.rotation*Math.PI}}
    if(kind==='stairs' && (base.kind==='foundation'||base.kind==='floor'))
      return {p:{...base,kind,yaw:base.yaw+this.rotation*Math.PI/2}}
    if(floor(kind)){
      if(upright(base.kind)){
        const flip=(local(base,player.body.position).z<0)!==!!(this.rotation%2)
        return {p:onEdge(kind,base,base.y+rise,flip)}
      }
      if(base.kind==='stairs')return {p:onEdge(kind,{...world(base,0,-side/2),yaw:base.yaw},base.y+rise,true)}
      if(floor(base.kind)){
        const edge=edges(base).sort((a,b)=>Math.hypot(q.x-a.x,q.z-a.z)-Math.hypot(q.x-b.x,q.z-b.z))[0]
        return {p:onEdge(kind,edge,base.y,true)}
      }
    }
    return {p:blank,issue:kind==='door'?'门只能装在门框上':floor(kind)?'瞄准墙、楼梯或楼板边缘':'此处没有兼容的接口'}
  }
  private placementIssue(p:Pose,player:Builder) {
    const others=this.nearby(p),pad=platform(p.kind)
    if(others.some(e=>this.unclaimed(e.p.id) && joins(p,e.p)))return claimHint
    if(foundation(p.kind)){
      for(const q of footprintSamples(p)){
        const ground=this.terrain.height(q.x,q.z),issue=this.terrain.groundIssue(q.x,q.z)
        if(issue)return issue
        if(ground>p.y-.025 || p.y-ground>foundationDepth-.015)return '地面过陡或基础悬空'
      }
    }else if(!others.some(e=>supports(e.p,p)))return '缺少支撑'
    for(const {p:b} of others){
      if(Math.abs(b.y-p.y)<.45 && ((pad && platform(b.kind) && overlap(vertices(p),vertices(b))) ||
          (near(p,b) && ((upright(p.kind)&&upright(b.kind)) || p.kind===b.kind))))return '接口已占用'
      const stairs=p.kind==='stairs'?p:b.kind==='stairs'?b:undefined
      const roof=stairs===p?b:p
      if(stairs && upright(roof.kind) && Math.abs(roof.y-stairs.y)<.035 &&
        near(roof,world(stairs,0,-side/2)))return '请留出楼梯上端的出口'
      if(stairs && floor(roof.kind) && Math.abs(roof.y-stairs.y-rise)<.05 && overlap(vertices(stairs),vertices(roof)))return '请留出梯口'
      // Independently oriented foundations can intersect existing rooms at another elevation.
      if(pad && platform(b.kind) && Math.abs(p.y-b.y)<1.9 && overlap(vertices(p),vertices(b)))return '与已有楼层重叠'
    }
    const feet=player.body.position
    const actor=(x:number,z:number,r:number,y:number,h:number)=>Math.hypot(x-feet.x,z-feet.z)<r+.3 && feet.y<y+h-.01 && feet.y+1.8>y+.01
    // Sample the actual solid volume, leaving the open doorway and adjoining sockets clear.
    for(const b of boxes(p)){
      const nx=Math.ceil(b.w/.32),nz=Math.ceil(b.d/.32)
      for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
        const q=world(p,b.x+b.w*((i+.5)/nx-.5),b.z+b.d*((j+.5)/nz-.5))
        const y=p.y+b.y,r=Math.min(.2,Math.max(b.w/nx,b.d/nz)*.54)
        if(actor(q.x,q.z,r,y,b.h) || (near(q,player.spawn,r+.4) && y<player.spawn.y+1.85 && y+b.h>player.spawn.y))return '角色或出生点占用了位置'
        if(!foundation(p.kind) && this.terrain.height(q.x,q.z)>y+.08)return '构件与地面重叠'
        if(this.outsideBlocked(q.x,q.z,r,y+.01,y+b.h-.01))return '位置有障碍物'
      }
    }
    return this.storage.mergeIssue(p)
  }
  price(c:Cost){return this.free?'免费':c.count+' '+items[c.material].name}
  private afford(inv:SurvivalInventory,c:Cost){return this.free || inv.count(c.material)>=c.count}
  private pay(inv:SurvivalInventory,c:Cost){return this.free || inv.spend(c.material,c.count)}
  preview(player:Builder,inv:SurvivalInventory){
    const {p,issue}=this.candidate(player),cost=buildCost(this.kind)
    const reason=issue || this.placementIssue(p,player) || (!this.afford(inv,cost)?'缺少'+items[cost.material].name:'')
    this.ghost.geometry=pickGeometry(p.kind);this.ghost.rotation.y=p.yaw;this.ghost.position.set(p.x,p.y,p.z)
    this.ghost.visible=true;this.ghost.material.color.set(reason?0xf16a52:0x8ae7ac)
    return {p,reason,label:parts[p.kind]+' · '+(reason || '左键放置 · '+this.price(cost))+' · 右键选件 · R 旋转'}
  }
  place(player:Builder,inv:SurvivalInventory){
    const {p,reason}=this.preview(player,inv)
    if(reason)return reason
    const grade=p.kind==='door'?1:0
    if(!this.pay(inv,buildCost(p.kind)))return '材料不足'
    this.install({...p,id:this.next,grade,hp:grades[grade].hp,open:false})
    return '已搭建'+parts[p.kind]
  }
  private removeIssue(p:Piece){
    for(const {p:child} of this.nearby(p)){
      if(supports(p,child) && !this.nearby(child).some(e=>e.p!==p && supports(e.p,child)))
        return '请先拆除依赖的'+parts[child.kind]
    }
    return this.storage.removalIssue(p.id)
  }
  toolLabel(p:Piece){
    const info=grades[p.grade].name+parts[p.kind]+' · '+p.hp+'/'+grades[p.grade].hp
    if(this.unclaimed(p.id))return info+' · '+claimHint
    const price=this.action==='remove'?'拆除':this.action==='repair'?'修复 · '+(p.hp===grades[p.grade].hp?'耐久已满':this.price(toolCost(p,true))):
      p.grade===3?'已达最高等级':'升级为'+grades[p.grade+1].name+' · '+this.price(toolCost(p,false))
    return info+' · 左键'+price+' · 右键选操作'
  }
  strike(p:Piece,inv:SurvivalInventory,damage=false){
    const e=this.entries.get(p.id)
    if(!e)return '请重新瞄准构件'
    if(this.unclaimed(p.id))return claimHint
    if(damage && p.hp>10){p.hp-=10;return parts[p.kind]+' · 耐久 '+p.hp+'/'+grades[p.grade].hp}
    if(damage || this.action==='remove'){
      const issue=this.removeIssue(p)
      if(issue)return issue
      this.erase(e);return '已拆除'+parts[p.kind]
    }
    const repair=this.action==='repair'
    if(repair && p.hp===grades[p.grade].hp)return '耐久已满'
    if(!repair && p.grade===3)return '已达最高等级'
    const cost=toolCost(p,repair)
    if(!this.pay(inv,cost))return '缺少'+items[cost.material].name
    if(!repair){
      p.grade++
      const next=pieceMesh(p.kind,p.grade,p.id)
      e.mesh.geometry=next.geometry;e.mesh.material=next.material;this.invalidate()
    }
    p.hp=grades[p.grade].hp
    return repair?'构件已修复':'已升级为'+grades[p.grade].name
  }
  toggle(p:Piece,player:Builder){
    const e=this.entries.get(p.id)
    if(!e || p.kind!=='door')return ''
    for(let i=0;i<=10;i++){
      const leaf=doorPose(p,Math.PI/2*i/10)
      for(let t=-.5;t<=.5;t+=.1){
        const q=world(leaf,t*doorWidth,0),feet=player.body.position
        if((feet.y<p.y+doorHeight && feet.y+1.8>p.y && near(q,feet,.34)) ||
          this.outsideBlocked(q.x,q.z,.04,p.y+.03,p.y+doorHeight-.03))return '门被挡住了'
        for(const other of this.nearby(q,2.3)){
          if(other===e || supports(other.p,p))continue
          if(other.solids.some(o=>p.y+.04<(o.base??0)+o.height && p.y+doorHeight-.03>(o.base??0) &&
            Math.abs((q.x-o.east)*o.cos-(q.z-o.north)*o.sin)<o.halfWidth+.035 &&
            Math.abs((q.x-o.east)*o.sin+(q.z-o.north)*o.cos)<o.halfDepth+.035))return '门被挡住了'
        }
      }
    }
    p.open=!p.open;this.pose(e);this.invalidate();return ''
  }
  overlaps(x:number,z:number,y:number,r:number,h:number){
    return this.nearby({x,z},r+3).some(e=>e.solids.some(o=>{
      const base=o.base!,dx=x-o.east,dz=z-o.north
      if(y>=base+o.height || y+h<=base)return false
      return Math.hypot(Math.max(0,Math.abs(dx*o.cos-dz*o.sin)-o.halfWidth),
        Math.max(0,Math.abs(dx*o.sin+dz*o.cos)-o.halfDepth))<=r
    }))
  }
}
