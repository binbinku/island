import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Obstacle, ObstacleGrid } from './obstacles'
import type { DoorSave } from './saveData'

const width=1.45, height=2.35, thickness=.085, swing=Math.PI*.52
export const doorOpening={width:width+.06,height:height+.06}

function panelGeometry() {
  const pieces:T.BufferGeometry[]=[]
  function board(x:number,y:number,z:number,w:number,h:number,d:number,color:string) {
    const geometry=new T.BoxGeometry(w,h,d).translate(x,y,z)
    const colors=[], tint=new T.Color(color)
    for(let i=0;i<geometry.attributes.position.count;i++) colors.push(tint.r,tint.g,tint.b)
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    pieces.push(geometry)
  }
  board(width/2,height/2,0,width,height,thickness,'#acaa93')
  for(const side of [-1,1]) {
    for(const y of [.5,1.65]) board(width/2,y,side*.045,width-.25,.69,.02,'#949582')
    board(width-.18,1.04,side*.056,.09,.22,.028,'#514d40')
    board(width-.23,1.06,side*.102,.18,.045,.08,'#bcb6a3')
    for(const y of [.28,1.93]) board(.10,y,side*.048,.19,.085,.026,'#646259')
  }
  return mergeGeometries(pieces)
}
const panel=panelGeometry(), paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.86})
type Door={hinge:T.Vector3; yaw:number; angle:number; goal:number; initial:number; obstacle:Obstacle; mesh:T.InstancedMesh; index:number}
export class BuildingDoors {
  readonly meshes:T.InstancedMesh[]=[]
  private readonly banks=new Map<T.InstancedMesh,Door[]>()
  private readonly doors:Door[]=[]
  private readonly active=new Set<Door>()
  private readonly transform=new T.Object3D()
  private readonly ray=new T.Raycaster()
  private readonly center=new T.Vector2()
  constructor(private readonly grid:ObstacleGrid) {}

  addBank(entries:{hinge:T.Vector3; yaw:number; open:boolean; color:string}[]) {
    if(!entries.length)return
    const mesh=new T.InstancedMesh(panel,paint,entries.length)
    mesh.castShadow=mesh.receiveShadow=true
    const doors=entries.map(({hinge,yaw,open,color},index)=>{
      const angle=open?swing:0
      const door={hinge,yaw,angle,goal:angle,initial:angle,index,mesh,obstacle:this.collider(hinge,yaw+angle)}
      this.doors.push(door)
      this.pose(door); mesh.setColorAt(index,new T.Color(color))
      return door
    })
    mesh.computeBoundingSphere()
    mesh.boundingSphere!.radius+=width*2
    this.banks.set(mesh,doors);this.meshes.push(mesh)
  }

  private collider(p:T.Vector3,yaw:number) {
    return this.grid.addBox(p.x+width*.5*Math.cos(yaw),p.z-width*.5*Math.sin(yaw),width,thickness,yaw,height,p.y)
  }
  private pose(door:Door) {
    this.transform.position.copy(door.hinge)
    this.transform.rotation.y=door.yaw+door.angle
    this.transform.updateMatrix()
    door.mesh.setMatrixAt(door.index,this.transform.matrix)
    door.mesh.instanceMatrix.needsUpdate=true
  }
  target(camera:T.PerspectiveCamera, maxDistance=2.9) {
    camera.updateMatrixWorld()
    this.ray.setFromCamera(this.center,camera)
    this.ray.far=Math.min(2.9,maxDistance)
    const hit=this.ray.intersectObjects(this.meshes,false)[0]
    if(!hit || hit.instanceId===undefined)return
    const door=this.banks.get(hit.object as T.InstancedMesh)![hit.instanceId]
    // A wall between the eye and a door must hide its interaction prompt.
    const {origin,direction}=this.ray.ray
    for(let d=.1;d<hit.distance-.12;d+=.10) {
      const y=origin.y+direction.y*d
      if(this.grid.blocked(origin.x+direction.x*d,origin.z+direction.z*d,.025,y,y+.03)) return
    }
    return door
  }
  toggle(door:Door) {
    door.goal=door.goal===0?swing:0
    this.active.add(door)
  }
  snapshot():DoorSave[] {
    return this.doors.flatMap((d,id)=>d.angle===d.initial && d.goal===d.initial ? [] : [{id,angle:d.angle,opening:d.goal===swing}])
  }
  restore(saved:DoorSave[]) {
    const seen=new Set<number>()
    for(const entry of saved) {
      const door=this.doors[entry.id]
      if (!door || seen.has(entry.id) || entry.angle>swing+1e-6) throw new Error('存档中的房门与当前岛屿不匹配。')
      seen.add(entry.id)
      door.angle=entry.angle
      door.goal=entry.opening?swing:0
      this.applyPose(door)
      if (door.angle!==door.goal) this.active.add(door)
    }
  }
  private applyPose(door:Door) {
    this.grid.remove(door.obstacle)
    door.obstacle=this.collider(door.hinge,door.yaw+door.angle)
    this.pose(door)
  }
  update(dt:number,player:T.Vector3,vehicleAt:(x:number,z:number,y:number)=>boolean) {
    for(const door of this.active) {
      const before=door.angle
      const step=T.MathUtils.clamp(door.goal-door.angle,-dt*2.5,dt*2.5)
      // Sweep in small increments, including the outer end of the leaf.
      const steps=Math.max(1,Math.ceil(Math.abs(step)/.035))
      for(let n=0;n<steps;n++) {
        const next=door.angle+step/steps, yaw=door.yaw+next, p=door.hinge
        const cs=Math.cos(yaw),sn=Math.sin(yaw)
        let blocked=false
        for(let s=.04;s<width+.05;s+=.11) {
          const x=p.x+s*cs,z=p.z-s*sn
          if ((player.y+1.8>p.y && player.y<p.y+height && Math.hypot(player.x-x,player.z-z)<.36) || vehicleAt(x,z,p.y)) {blocked=true;break}
        }
        if(blocked)break
        door.angle=next
      }
      if(door.angle===before && Math.abs(door.angle-door.goal)>.0001)continue
      if(Math.abs(door.angle-door.goal)<.0001)door.angle=door.goal
      this.applyPose(door)
      if(Math.abs(door.angle-door.goal)<.0001)this.active.delete(door)
    }
  }
}
