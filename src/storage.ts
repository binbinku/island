import * as T from 'three'
import type { ConstructionWorld, ConstructionTerrain, Builder } from './construction'
import { claimHint, contains, coveredArea, grades, overlap, platform, vertices, world, type Piece, type Pose, type XZ } from './constructionRules'
import type { Obstacle, ObstacleGrid } from './obstacles'
import type { ContainerSave } from './saveData'
import { storageModel } from './storageModel'
import { acceptsStorage, bagSize, moveStack, storageTypes, type StorageKind, type SurvivalInventory } from './survival'

const reach=3
type Site={kind:StorageKind;position:T.Vector3;yaw:number}
export type Container={state:ContainerSave;model:T.Group;lid:T.Object3D;obstacle:Obstacle;bounds:T.Box3;inverse:T.Matrix4;opening:boolean;progress:number}

function corners(x:number,z:number,yaw:number,w:number,d:number){
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([dx,dz])=>world({x,z,yaw},dx*w/2,dz*d/2))
}
function circleTouches(p:Site,x:number,z:number,r:number){
  const spec=storageTypes[p.kind],dx=x-p.position.x,dz=z-p.position.z
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  return Math.hypot(Math.max(0,Math.abs(c*dx-s*dz)-spec.width/2),Math.max(0,Math.abs(s*dx+c*dz)-spec.depth/2))<r
}

export function transferStorage(container:ContainerSave,inv:SurvivalInventory,from:number,to:number){
  const offset=inv.slots.length
  const source=from>=offset?container.slots:inv.slots, dest=to>=offset?container.slots:inv.slots
  const a=from>=offset?from-offset:from,b=to>=offset?to-offset:to
  const moving=source[a],other=dest[b]
  if(!moving || other===undefined)return ''
  if((dest===container.slots && !acceptsStorage(container.kind,moving.item)) ||
    (source===container.slots && other && !acceptsStorage(container.kind,other.item)))return '领地柜只接收木头、石头和金属碎片'
  moveStack(source,a,dest,b)
  return ''
}

export class StorageWorld {
  readonly group=new T.Group()
  private readonly containers=new Set<Container>()
  private readonly cupboards=new Set<Container>()
  private readonly ghosts=new Map<StorageKind,T.Group>()
  private readonly ghostMaterial=new T.MeshBasicMaterial({transparent:true,opacity:.47,depthWrite:false})
  private readonly animating=new Set<Container>()
  private readonly probe=new T.Vector3()
  private readonly localRay=new T.Ray()
  rotation=0
  constructor(private buildings:ConstructionWorld,private grid:ObstacleGrid,private terrain:ConstructionTerrain,private invalidate:()=>void){}
  private anchors(site:Site,polygon:XZ[]){
    const {width,depth}=storageTypes[site.kind],p=site.position
    let area=0
    const bases=this.buildings.piecesNear(p).filter(b=>{
      if(!platform(b.kind) || Math.abs(b.y-p.y)>.005)return false
      const part=coveredArea(polygon,vertices(b))
      area+=part;return part>.000001
    })
    // Keep the centre support first as the cabinet's territory anchor.
    bases.sort((a,b)=>Number(contains(b,p))-Number(contains(a,p)) || a.id-b.id)
    return {ids:bases.map(p=>p.id),full:area>=width*depth-.00001}
  }
  cupboardFor(component:Set<Piece>){
    for(const c of this.cupboards){
      const anchor=this.buildings.piece(c.state.supports[0])
      if(anchor && component.has(anchor))return c
    }
  }
  unclaimed(c:Container){return this.buildings.unclaimed(c.state.supports[0])}
  claim(c:Container){
    const home=this.unclaimed(c)
    if(!this.cupboards.has(c) || !home)return false
    home.claimed=home.discovered=true
    return true
  }
  groupModels(ids:number[],group:T.Group){
    const supports=new Set(ids)
    for(const c of this.containers)if(supports.has(c.state.supports[0]))group.add(c.model)
  }
  mergeIssue(p:Pose){
    if(this.cupboards.size<2)return ''
    const owners=new Set<Container>()
    for(const neighbor of this.buildings.joinedNeighbors(p)){
      const owner=this.cupboardFor(this.buildings.component(neighbor.id))
      if(owner)owners.add(owner)
      if(owners.size>1)return '两边基地都有领地柜，请先收回其中一个'
    }
    return ''
  }
  removalIssue(id:number){
    for(const {state:s} of this.containers)if(s.supports.includes(id))return '请先移走上方的'+storageTypes[s.kind].name
    return ''
  }
  territory(c:Container){
    const pieces=this.buildings.component(c.state.supports[0]),counts=grades.map(()=>0)
    for(const p of pieces)counts[p.grade]++
    return {total:pieces.size,counts}
  }
  private issue(site:Site,polygon:XZ[],player:Builder,ground:boolean){
    const {kind,position:p,yaw}=site,spec=storageTypes[kind]
    const anchors=ground?{ids:[],full:false}:this.anchors(site,polygon)
    let issue=''
    if(!ground && !anchors.full)issue='容器底面需要完整支撑'
    else if(anchors.ids.some(id=>this.buildings.unclaimed(id)))issue=claimHint
    else if(kind==='cupboard'){
      if(!anchors.ids.length)issue='领地柜需要自建地基或楼板'
      else{
        const component=this.buildings.component(anchors.ids[0])
        if(this.cupboardFor(component))issue='这栋基地已有领地柜'
        else if(anchors.ids.some(id=>this.buildings.component(id)!==component))issue='请把领地柜放在同一栋基地上'
      }
    }
    if(issue)return {issue,supports:anchors.ids}
    const top=p.y+spec.height,obstacles=new Set<Obstacle>()
    this.grid.collect(p.x,p.z,Math.hypot(spec.width,spec.depth)/2+.03,obstacles)
    for(const o of obstacles){
      const bottom=o.base??this.terrain.height(o.east,o.north)
      if(bottom>=top-.001 || bottom+o.height<=p.y+.006)continue
      const intersects=o.radius?circleTouches(site,o.east,o.north,o.radius):
        overlap(polygon,corners(o.east,o.north,Math.atan2(o.sin,o.cos),o.halfWidth*2,o.halfDepth*2),.0001)
      if(intersects)return {issue:'位置有障碍物或净空不足',supports:anchors.ids}
    }
    for(const actor of [player.body.position,player.spawn]){
      if(actor.y+1.8>p.y && actor.y<top && circleTouches(site,actor.x,actor.z,.32))return {issue:'角色或出生点占用了位置',supports:anchors.ids}
    }
    const nx=Math.ceil(spec.width/.18),nz=Math.ceil(spec.depth/.18)
    for(let i=0;i<=nx;i++)for(let j=0;j<=nz;j++){
      const q=world({x:p.x,z:p.z,yaw},spec.width*(i/nx-.5),spec.depth*(j/nz-.5))
      const bed=this.terrain.height(q.x,q.z)
      if(ground){
        issue=this.terrain.groundIssue(q.x,q.z)
        if(!issue && Math.abs(bed-p.y)>.09)issue='需要平坦地面'
      }else if(bed>p.y+.03)issue='底部与地形重叠'
      if(!issue && this.terrain.occupied(q.x,q.z,p.y-.01,.10,spec.height+.01))issue='位置已被占用'
      if(issue)return {issue,supports:anchors.ids}
    }
    return {issue:'',supports:anchors.ids}
  }
  hidePreview(){for(const ghost of this.ghosts.values())ghost.visible=false}
  preview(player:Builder,kind:StorageKind){
    this.hidePreview()
    const aim=this.buildings.aim(player,reach),point=aim.point.clone(),base=aim.entry?.p
    const ground=!!aim.ground,surface=base && platform(base.kind) && Math.abs(point.y-base.y)<.001
    if(ground)point.y=this.terrain.height(point.x,point.z)
    const yaw=player.body.rotation.y+this.rotation*Math.PI/12
    const site={kind,position:point,yaw},spec=storageTypes[kind]
    const polygon=corners(point.x,point.z,yaw,spec.width,spec.depth)
    let result={issue:'瞄准 3 米内的平地或自建楼面',supports:[] as number[]}
    if(!aim.blocked && (ground||surface) && player.camera.position.distanceTo(point)<=reach+.001)result=this.issue(site,polygon,player,ground)
    let ghost=this.ghosts.get(kind)
    if(!ghost){
      ghost=storageModel(kind)
      ghost.traverse(o=>{if(o instanceof T.Mesh){o.material=this.ghostMaterial;o.castShadow=o.receiveShadow=false}})
      this.ghosts.set(kind,ghost);this.group.add(ghost)
    }
    ghost.visible=true;ghost.position.copy(point);ghost.rotation.y=yaw
    this.ghostMaterial.color.set(result.issue?0xf16a52:0x8ae7ac)
    return {...result,site,label:spec.name+' · '+(result.issue || '左键放置')+' · R 旋转'}
  }
  deploy(player:Builder,kind:StorageKind,inv:SurvivalInventory){
    if(inv.equipped!==kind)return '请从快捷栏选中容器'
    const {issue,site,supports}=this.preview(player,kind)
    if(issue)return issue
    this.add({...site,position:{x:site.position.x,y:site.position.y,z:site.position.z},supports,slots:Array(storageTypes[kind].capacity).fill(null)})
    inv.slots[bagSize+inv.selected]=null;this.hidePreview()
    return '已放置'+storageTypes[kind].name
  }
  add(state:ContainerSave){
    const {position:p,kind,yaw}=state,{width:w,depth:d,height:h}=storageTypes[kind]
    const model=storageModel(kind);model.position.copy(p);model.rotation.y=yaw;model.updateMatrixWorld()
    const c:Container={state,model,lid:model.getObjectByName('hinged-panel')!,opening:false,progress:0,
      obstacle:this.grid.addBox(p.x,p.z,w,d,yaw,h,p.y),
      bounds:new T.Box3(new T.Vector3(-w/2,0,-d/2),new T.Vector3(w/2,h,d/2)),inverse:model.matrixWorld.clone().invert()}
    this.group.add(model);this.containers.add(c);if(kind==='cupboard')this.cupboards.add(c)
    this.invalidate()
  }
  target(ray:T.Ray,max=reach){
    let found:Container|undefined,distance=Math.min(reach,max)
    for(const c of this.containers){
      if(c.model.position.distanceToSquared(ray.origin)>25)continue
      this.localRay.copy(ray).applyMatrix4(c.inverse)
      if(!this.localRay.intersectBox(c.bounds,this.probe))continue
      const d=this.probe.distanceTo(this.localRay.origin)
      if(d<=distance){distance=d;found=c}
    }
    if(found)return {container:found,distance}
  }
  setOpen(c:Container,open:boolean){
    if(this.containers.has(c)){c.opening=open;this.animating.add(c)}
  }
  animate(dt:number){
    const changed=this.animating.size>0
    for(const c of this.animating){
      c.progress=T.MathUtils.clamp(c.progress+(c.opening?1:-1)*dt*4.8,0,1)
      const angle=-T.MathUtils.smoothstep(c.progress,0,1)*Math.PI*.48
      if(c.state.kind==='cupboard')c.lid.rotation.y=angle
      else c.lid.rotation.x=angle
      if(c.progress===(c.opening?1:0))this.animating.delete(c)
    }
    if(changed)this.invalidate()
    return changed
  }
  private remove(c:Container){
    this.containers.delete(c);this.cupboards.delete(c);this.animating.delete(c)
    c.model.removeFromParent();this.grid.remove(c.obstacle);this.invalidate()
  }
  stow(c:Container,inv:SurvivalInventory){
    if(!this.containers.has(c) || this.unclaimed(c) || c.state.slots.some(Boolean) || !inv.receive(c.state.kind,'bag'))return false
    this.remove(c);return true
  }
  overlaps(x:number,z:number,y:number,r:number,h:number){
    for(const c of this.containers){
      const s=c.state
      if(y+h>s.position.y && y<s.position.y+storageTypes[s.kind].height &&
        circleTouches({kind:s.kind,position:c.model.position,yaw:s.yaw},x,z,r))return true
    }
    return false
  }
  snapshot(){return Array.from(this.containers,c=>structuredClone(c.state))}
  restore(saved:ContainerSave[]=[]){
    for(const c of this.containers)this.remove(c)
    this.hidePreview();this.rotation=0
    for(const source of saved){
      const s=structuredClone(source)
      if(s.supports.length || s.kind==='cupboard'){
        const spec=storageTypes[s.kind],p=s.position,site={...s,position:new T.Vector3(p.x,p.y,p.z)}
        const check=this.anchors(site,corners(p.x,p.z,s.yaw,spec.width,spec.depth))
        if(!check.full || check.ids.length!==s.supports.length || !check.ids.every(id=>s.supports.includes(id)))throw new Error('存档中的容器缺少支撑')
        s.supports=check.ids
        if(s.kind==='cupboard' && this.cupboardFor(this.buildings.component(s.supports[0])))throw new Error('存档中的领地柜归属冲突')
      }
      this.add(s)
    }
  }
}
