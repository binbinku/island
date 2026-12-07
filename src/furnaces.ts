import * as T from 'three'
import { furnaceFire, furnaceModel } from './furnaceModel'
import type { HarvestWorld, ResourceNode } from './harvesting'
import type { IslandPlayer } from './player'
import type { GroundItems } from './groundItems'
import type { Outcrops } from './outcrops'
import type { Obstacle } from './obstacles'
import type { FurnaceSave, Point } from './saveData'
import { point } from './saveData'
import { bagSize, type SurvivalInventory } from './survival'
import { heightAt, inlandWaterAt, slopeAt, span } from './terrain'
import { dockFloorAt } from './dockDeck'

export const furnaceSlots=['metalOre','wood','metalFragments'] as const
export const smeltSeconds=4
export type FurnaceSlot=typeof furnaceSlots[number]
const radius=.60, height=1.39, reach=3

export class Furnace {
  readonly model=furnaceModel()
  readonly fire=furnaceFire()
  constructor(readonly state:FurnaceSave, readonly obstacle:Obstacle) {
    this.model.position.copy(state.position);this.model.rotation.y=state.yaw
    this.model.add(this.fire);this.fire.visible=state.burning
  }
  toggle() {
    const s=this.state
    s.burning=!s.burning && s.wood>0 && s.metalOre>0
    s.elapsed=0
    this.fire.visible=s.burning
  }
  advance(dt:number) {
    const s=this.state
    if (!s.burning) return
    s.elapsed+=dt
    const done=Math.min(Math.floor(s.elapsed/smeltSeconds),s.metalOre,s.wood)
    s.metalOre-=done;s.wood-=done;s.metalFragments+=done;s.elapsed-=done*smeltSeconds
    if (!s.metalOre || !s.wood) this.toggle()
    this.fire.scale.y=.95+.10*Math.sin(s.elapsed*12)+.06*Math.sin(s.elapsed*29)
  }
  transfer(inventory:SurvivalInventory, index:number, slot:FurnaceSlot, deposit:boolean) {
    const stack=inventory.slots[index],s=this.state
    if (stack===undefined) return
    if (deposit) {
      if (slot==='metalFragments' || stack?.item!==slot) return
      s[slot]+=stack.count
      inventory.slots[index]=null
    } else {
      if (!s[slot] || (stack && stack.item!==slot)) return
      inventory.slots[index]={item:slot,count:(stack?.count ?? 0)+s[slot]}
      s[slot]=0
      if (s.burning && (!s.metalOre || !s.wood)) this.toggle()
    }
  }
}

export class FurnaceWorld {
  readonly group=new T.Group()
  private readonly stations=new Set<Furnace>()
  private readonly ghost=furnaceModel()
  private readonly ghostMaterial=new T.MeshBasicMaterial({transparent:true,opacity:.46,depthWrite:false})
  private readonly light=new T.PointLight(0xff893a,0,4)
  private readonly nearby:ResourceNode[]=[]
  private readonly probe=new T.Vector3()
  private readonly aim=new T.Raycaster()
  private readonly center=new T.Vector2()
  private readonly intersections:T.Intersection[]=[]

  constructor(private readonly resources:HarvestWorld,private readonly rocks:Outcrops,
    private readonly drops:GroundItems,private readonly vehicleOverlaps:(x:number,z:number,y:number,r:number,h:number)=>boolean,
    private readonly invalidate:()=>void) {
    this.ghost.traverse(o=>{if(o instanceof T.Mesh){o.material=this.ghostMaterial;o.castShadow=o.receiveShadow=false}})
    this.ghost.visible=false
    this.group.add(this.ghost,this.light)
    this.aim.far=reach
  }
  private add(s:FurnaceSave) {
    const {x,y,z}=s.position
    const obstacle=this.resources.obstacles.add(x,z,radius,height)
    obstacle.base=y
    const furnace=new Furnace(s,obstacle)
    this.group.add(furnace.model);this.stations.add(furnace);this.invalidate()
    return furnace
  }
  private place(position:Point,yaw:number,isPublic:boolean) {
    return this.add({position:point(position),yaw,public:isPublic,metalOre:0,wood:0,metalFragments:0,burning:false,elapsed:0})
  }
  private clear(p:Point) {
    const {x,y,z}=p
    if (Math.max(Math.abs(x),Math.abs(z))>=span/2-1 || y<.35 || slopeAt(x,z)>.32 ||
        this.vehicleOverlaps(x,z,y,radius,height) || this.drops.overlaps(x,z,radius) ||
        this.resources.obstacles.blocked(x,z,radius+.08,y-.05,y+height)) return false
    for(const [dx,dz] of [[0,0],[radius,0],[-radius,0],[0,radius],[0,-radius]]) {
      const bed=heightAt(x+dx,z+dz)
      if (bed<.25 || Math.abs(bed-y)>.16 || inlandWaterAt(x+dx,z+dz,bed) ||
          this.rocks.surfaces.at(x+dx,z+dz)>bed+.025 || dockFloorAt(x+dx,z+dz)!==undefined) return false
    }
    this.resources.nearby(this.probe.set(x,y,z),1, this.nearby)
    return !this.nearby.length
  }
  load(saved:FurnaceSave[]|undefined,player:IslandPlayer, beachYaw:number) {
    if (saved) {
      for (const s of saved) this.add({...s,position:point(s.position)})
      return
    }
    const start=player.spawn
    const nodes:ResourceNode[]=[]
    this.resources.nearby(start,48,nodes)
    const routes=nodes.filter(n=>n.kind==='boulder' || n.kind==='ore')
    const ends=[...player.starterSpots,...routes]
    // At the edge of the starting view, leave the path to each pickup and ore open.
    for (const spread of [36,85,180]) for (const d of [8,11,14,18,23,28,34,5]) {
      for(let angle=0;angle<=spread;angle+=4) for(const side of [-1,1]) {
        const yaw=beachYaw+(spread-angle)*side*Math.PI/180
        const dx=-Math.sin(yaw), dz=-Math.cos(yaw), x=start.x+dx*d,z=start.z+dz*d
        const p={x,y:heightAt(x,z),z}
        if (!this.clear(p) || Math.hypot(x-player.body.position.x,z-player.body.position.z)<1.1) continue
        if (ends.some(end=>{
          const ex=end.x-start.x,ez=end.z-start.z
          const t=T.MathUtils.clamp(d*(dx*ex+dz*ez)/(ex*ex+ez*ez || 1),0,1)
          return Math.hypot(dx*d-ex*t,dz*d-ez*t)<1.15
        })) continue
        let walkable=true
        for(let step=.5;step<d;step+=.5) {
          const ax=start.x+dx*step,az=start.z+dz*step,bed=heightAt(ax,az)
          if (bed<.35 || slopeAt(ax,az)>.65 || inlandWaterAt(ax,az,bed) ||
              bed>start.y+1.68+(p.y+1-start.y-1.68)*step/d ||
              this.resources.obstacles.blocked(ax,az,.4) || this.rocks.surfaces.clearance(ax,az,.4)>bed+.02) {walkable=false;break}
        }
        if (walkable) {this.place(p,yaw,true);return}
      }
    }
    throw new Error('出生海滩没有可用的公共熔炉位置')
  }
  preview(player:IslandPlayer,show:boolean,visible:(ray:T.Ray,distance:number)=>boolean) {
    this.ghost.visible=show
    if (!show) return false
    player.camera.updateMatrixWorld()
    this.aim.setFromCamera(this.center,player.camera)
    const ray=this.aim.ray, p=this.ghost.position
    let distance=0
    for(;distance<reach;distance+=.05) {
      ray.at(distance,p)
      if (p.y<=heightAt(p.x,p.z)) break
    }
    ray.at(Math.min(distance,reach),p)
    const hit=p.y<=heightAt(p.x,p.z)+.001
    p.y=heightAt(p.x,p.z)
    this.ghost.rotation.y=player.yaw
    const valid=hit && ray.origin.distanceTo(p)<=reach+.001 &&
      Math.hypot(p.x-player.body.position.x,p.z-player.body.position.z)>radius+.35 && this.clear(p) &&
      visible(ray,ray.origin.distanceTo(p))
    this.ghostMaterial.color.set(valid?0x92d8a5:0xe46956)
    return valid
  }
  deploy(inventory:SurvivalInventory) {
    const index=bagSize+inventory.selected
    if (inventory.slots[index]?.item!=='furnace') return
    this.place(this.ghost.position,this.ghost.rotation.y,false)
    inventory.slots[index]=null;this.ghost.visible=false
  }
  stow(f:Furnace,inventory:SurvivalInventory) {
    const s=f.state
    if (!this.stations.has(f) || s.public || s.burning || furnaceSlots.some(k=>s[k]>0)) return false
    if (!inventory.receive('furnace','bag')) return false
    this.resources.obstacles.remove(f.obstacle);this.stations.delete(f);this.group.remove(f.model);this.invalidate()
    return true
  }
  target(ray:T.Ray,max=reach) {
    this.aim.ray.copy(ray);this.aim.near=0;this.aim.far=max
    let found:Furnace|undefined, distance=max
    for (const f of this.stations) {
      if (f.model.position.distanceToSquared(ray.origin)>(reach+height)**2) continue
      f.model.updateWorldMatrix(true,true)
      this.intersections.length=0
      this.aim.intersectObjects(f.model.children.filter(o=>o!==f.fire),true,this.intersections)
      const hit=this.intersections[0]
      if (hit && hit.distance<=distance) {distance=hit.distance;found=f}
    }
    if (found) return {furnace:found,distance}
  }
  overlaps(node:ResourceNode) {
    for(const {state:s} of this.stations) {
      if (Math.abs(node.base-s.position.y)<height && Math.hypot(node.x-s.position.x,node.z-s.position.z)<node.radius+radius) return true
    }
    return false
  }
  advance(dt:number,listener:T.Vector3) {
    let nearest:Furnace|undefined, distance=18**2
    for (const furnace of this.stations) {
      furnace.advance(dt)
      if (!furnace.state.burning) continue
      const d=listener.distanceToSquared(furnace.model.position)
      if (d<distance) {nearest=furnace;distance=d}
    }
    this.light.intensity=nearest?2.7*nearest.fire.scale.y:0
    if (nearest) {
      this.light.position.set(0,.52,.54).applyQuaternion(nearest.model.quaternion).add(nearest.model.position)
    }
  }
  snapshot():FurnaceSave[] {
    return Array.from(this.stations,({state})=>({...state,position:point(state.position)}))
  }
}
