import * as T from 'three'
import { ObstacleGrid, type Obstacle } from './obstacles'
import { items, type Item, type SurvivalInventory } from './survival'
import type { ResourceSave } from './saveData'
import type { GroundItems } from './groundItems'

export const resources = {
  branch: {name:'碎木头', material:'wood', tools:[], hits:1, action:'拾取'},
  pebble: {name:'碎石头', material:'stone', tools:[], hits:1, action:'拾取'},
  tree: {name:'树木', material:'wood', tools:['stoneAxe'], hits:5, action:'砍伐'},
  boulder: {name:'石矿', material:'stone', tools:['stonePickaxe'], hits:5, action:'开采'},
  ore: {name:'金属矿', material:'metalOre', tools:['stonePickaxe'], hits:4, action:'开采'},
  oilBarrel: {name:'油桶', material:'fuel', tools:['stoneAxe','stonePickaxe'], hits:3, action:'敲击'},
} as const
export type ResourceKind = keyof typeof resources
type Instance = { mesh:T.InstancedMesh; index:number; near:boolean; original?:T.Matrix4 }
export type ResourceNode = {
  kind:ResourceKind; x:number; z:number; base:number; radius:number; height:number
  remaining:number; parts:Instance[]; obstacle?:Obstacle
}
const reach=3, cellSize=16, regeneration=30*60
const hidden=new T.Matrix4().makeScale(0,0,0)
const center=new T.Vector2()

export function resourcePrompt(node:ResourceNode, equipped:Item|null) {
  const resource=resources[node.kind], {name,tools}=resource
  if (!tools.length) return 'E  拾取'+name
  const action=tools.some(t=>t===equipped) ? '左键'+resource.action : '需要'+tools.map(t=>items[t].name).join('或')
  return name+' · '+action+' · 剩余 '+node.remaining+' 次'
}

export class HarvestWorld {
  private cells=new Map<string,ResourceNode[]>()
  private dormant=new Map<ResourceNode,number>()
  private changed=new Set<ResourceNode>()
  private clock=0
  private readonly ray=new T.Raycaster(new T.Vector3(),new T.Vector3(),0,reach)
  private readonly probe=new T.Mesh()
  private readonly hits:T.Intersection[]=[]
  private readonly point=new T.Vector3()
  private readonly matrix=new T.Matrix4()
  private readonly pickupRay=new T.Ray()
  private readonly pickupBox=new T.Box3()
  private maxRadius=0
  constructor(readonly obstacles:ObstacleGrid, private readonly invalidateShadows:()=>void) {}

  add(kind:ResourceKind,x:number,z:number,base:number,radius:number,height:number) {
    const node:ResourceNode={kind,x,z,base,radius,height,remaining:resources[kind].hits,parts:[]}
    if (resources[kind].tools.length) node.obstacle=this.obstacles.add(x,z,radius,height,kind==='oilBarrel' ? base : undefined)
    this.maxRadius=Math.max(this.maxRadius,radius)
    const key=Math.floor(x/cellSize)+','+Math.floor(z/cellSize)
    let cell=this.cells.get(key)
    if (!cell) this.cells.set(key,cell=[])
    cell.push(node)
    return node
  }

  nearby(position:T.Vector3, range:number, result:ResourceNode[]) {
    result.length=0
    const {x,y,z}=position
    for (let col=Math.floor((x-range)/cellSize);col<=Math.floor((x+range)/cellSize);col++) {
      for (let row=Math.floor((z-range)/cellSize);row<=Math.floor((z+range)/cellSize);row++) {
        const cell=this.cells.get(col+','+row)
        if (!cell) continue
        for (const node of cell) {
          const distanceSq=(x-node.x)**2+(y-node.base)**2+(z-node.z)**2
          if (node.remaining && distanceSq<=range*range) result.push(node)
        }
      }
    }
  }

  // Include depleted nodes when selecting permanent building lots.
  resourceInLot(x:number,z:number,radius:number){
    const range=radius+this.maxRadius
    for(let col=Math.floor((x-range)/cellSize);col<=Math.floor((x+range)/cellSize);col++)
      for(let row=Math.floor((z-range)/cellSize);row<=Math.floor((z+range)/cellSize);row++)
        if(this.cells.get(col+','+row)?.some(n=>Math.hypot(n.x-x,n.z-z)<=radius+n.radius))return true
    return false
  }
  pickupAt(x:number,z:number,y:number,radius:number,top:number) {
    const range=radius+.6
    for(let col=Math.floor((x-range)/cellSize);col<=Math.floor((x+range)/cellSize);col++)
      for(let row=Math.floor((z-range)/cellSize);row<=Math.floor((z+range)/cellSize);row++)
        if(this.cells.get(col+','+row)?.some(n=>n.remaining>0 && !resources[n.kind].tools.length && n.base<top &&
          n.base+n.height>y && Math.hypot(n.x-x,n.z-z)<radius+n.radius))return true
    return false
  }

  private hitDistance(node:ResourceNode) {
    let nearest=Infinity
    for (const part of node.parts) {
      if (!part.near) continue
      part.mesh.updateWorldMatrix(true,false)
      part.mesh.getMatrixAt(part.index,this.matrix)
      this.probe.geometry=part.mesh.geometry
      this.probe.material=part.mesh.material
      this.probe.matrixWorld.multiplyMatrices(part.mesh.matrixWorld,this.matrix)
      if (!resources[node.kind].tools.length) {
        // Give the slender sticks a few centimetres of aiming tolerance.
        const geometry=this.probe.geometry
        if (!geometry.boundingBox) geometry.computeBoundingBox()
        this.pickupBox.copy(geometry.boundingBox!).expandByScalar(.045)
        this.pickupRay.copy(this.ray.ray).applyMatrix4(this.matrix.copy(this.probe.matrixWorld).invert())
        if (this.pickupRay.intersectBox(this.pickupBox,this.point)) {
          const point=this.point.applyMatrix4(this.probe.matrixWorld)
          nearest=Math.min(nearest,point.distanceTo(this.ray.ray.origin))
        }
      } else {
        this.hits.length=0
        this.probe.raycast(this.ray,this.hits)
        for (const hit of this.hits) nearest=Math.min(nearest,hit.distance)
      }
    }
    return nearest
  }

  target(camera:T.PerspectiveCamera, surface:(x:number,z:number)=>number, vehicleAt:(x:number,z:number,y:number)=>boolean) {
    camera.updateMatrixWorld()
    this.ray.setFromCamera(center,camera)
    const {origin}=this.ray.ray, search=reach+this.maxRadius
    let nearest:ResourceNode|undefined, distance=reach
    for (let col=Math.floor((origin.x-search)/cellSize);col<=Math.floor((origin.x+search)/cellSize);col++) {
      for (let row=Math.floor((origin.z-search)/cellSize);row<=Math.floor((origin.z+search)/cellSize);row++) {
        const cell=this.cells.get(col+','+row)
        if (!cell) continue
        for (const node of cell) {
          if (!node.remaining || (origin.x-node.x)**2+(origin.z-node.z)**2>(reach+node.radius)**2) continue
          const hit=this.hitDistance(node)
          if (hit<=distance) { nearest=node; distance=hit }
        }
      }
    }
    if (nearest && this.visible(this.ray.ray,distance,surface,vehicleAt,nearest.obstacle)) return {node:nearest,distance}
  }

  visible(ray:T.Ray,distance:number,surface:(x:number,z:number)=>number,blockedAt:(x:number,z:number,y:number)=>boolean,ignore?:Obstacle) {
    for (let d=.045;d<distance-.025;d+=.055) {
      const p=ray.at(d,this.point)
      if (surface(p.x,p.z)>p.y+.015 || blockedAt(p.x,p.z,p.y) ||
          this.obstacles.blocked(p.x,p.z,.02,p.y,p.y+.02,ignore)) return false
    }
    return true
  }

  gather(node:ResourceNode, tool:Item|null, inventory:SurvivalInventory, drops:GroundItems) {
    const resource=resources[node.kind]
    if (!node.remaining || (resource.tools.length ? !resource.tools.some(t=>t===tool) : tool!==null)) return
    if (node.kind==='oilBarrel') {
      if (node.remaining===1) drops.spawnAt(resource.material,{x:node.x,y:node.base,z:node.z})
    } else if (!inventory.receive(resource.material)) return '背包已满'
    this.changed.add(node)
    if (--node.remaining===0) this.deplete(node,regeneration)
    if (node.kind==='oilBarrel') return node.remaining ? '油桶 · 剩余 '+node.remaining+' 次' : '油桶已敲碎 · 掉落燃油'
    return items[resource.material].name+' +1'
  }

  private deplete(node:ResourceNode, delay:number) {
    if (node.obstacle) this.obstacles.remove(node.obstacle)
    for (const part of node.parts) {
      part.original=new T.Matrix4()
      part.mesh.getMatrixAt(part.index,part.original)
      part.mesh.setMatrixAt(part.index,hidden)
      part.mesh.instanceMatrix.needsUpdate=true
    }
    this.dormant.set(node,this.clock+delay)
    this.invalidateShadows()
  }

  snapshot():ResourceSave[] {
    return Array.from(this.changed,node=>({kind:node.kind,x:node.x,z:node.z,remaining:node.remaining,
      regrowIn:Math.min(regeneration,Math.max(0,(this.dormant.get(node) ?? this.clock)-this.clock))}))
  }

  waitForSpace(nodes:ResourceNode[],occupied:(node:ResourceNode)=>boolean) {
    // Older saves can already have a building or vehicle on a new resource site.
    for (const node of nodes) {
      if (this.changed.has(node) || !occupied(node)) continue
      node.remaining=0
      this.changed.add(node)
      this.deplete(node,0)
    }
  }

  restore(saved:ResourceSave[]) {
    for (const entry of saved) {
      const key=Math.floor(entry.x/cellSize)+','+Math.floor(entry.z/cellSize)
      const node=this.cells.get(key)?.find(n=>n.x===entry.x && n.z===entry.z && n.kind===entry.kind)
      if (!node || this.changed.has(node) || entry.remaining>=resources[node.kind].hits)
        throw new Error('存档中的资源与当前岛屿不匹配。')
      this.changed.add(node)
      node.remaining=entry.remaining
      if (!node.remaining) this.deplete(node,entry.regrowIn)
    }
  }

  advance(seconds:number, occupied:(node:ResourceNode)=>boolean) {
    this.clock+=seconds
    for (const [node,due] of this.dormant) {
      if (this.clock<due || occupied(node)) continue
      for (const part of node.parts) {
        part.mesh.setMatrixAt(part.index,part.original!)
        part.mesh.instanceMatrix.needsUpdate=true
        part.original=undefined
      }
      if (node.obstacle) node.obstacle=this.obstacles.add(node.x,node.z,node.radius,node.height,node.obstacle.base)
      node.remaining=resources[node.kind].hits
      this.dormant.delete(node)
      this.changed.delete(node)
      this.invalidateShadows()
    }
  }
}
