import * as T from 'three'
import { heightAt, inlandWaterAt, slopeAt, span, surfaceHeightAt } from './terrain'
import type { ObstacleGrid } from './obstacles'
import type { Outcrops } from './outcrops'
import type { IslandPlayer } from './player'
import type { createVehiclePhysics, Ride, VehicleKind } from './vehiclePhysics'
import { viewDistance } from './visibility'
import type { VehicleSave } from './saveData'

export type { Ride, VehicleKind } from './vehiclePhysics'
export type Fleet = ReturnType<typeof createVehicles>
const radius = (kind:VehicleKind) => kind==='car' ? 2 : 4.1

export function createVehicles(obstacles: ObstacleGrid, rocks: Outcrops['surfaces']) {
  const group = new T.Group(), rides: Ride[] = []
  type Physics = Awaited<ReturnType<typeof createVehiclePhysics>>
  let physics: Physics | undefined, loading: Promise<Physics> | undefined
  let nightLevel = 0
  function ground(x:number,z:number) { return Math.max(0,surfaceHeightAt(x,z),rocks.at(x,z)) }
  function prepare() {
    return loading ??= import('./vehiclePhysics').then(module=>module.createVehiclePhysics(obstacles,ground))
      .then(engine=>physics=engine).catch(error=>{loading=undefined;throw error})
  }

  function clearGround(x:number,z:number) {
    const bed=heightAt(x,z), water=inlandWaterAt(x,z,bed)
    return bed>0 && (!water || water.kind==='ice') && slopeAt(x,z)<.35 && rocks.at(x,z)<=bed+.15
  }
  function fits(x:number,z:number,kind:VehicleKind,player:T.Vector3,ignore?:Ride) {
    const reach=radius(kind)
    if (Math.max(Math.abs(x),Math.abs(z))+reach>=span/2-5 || obstacles.blocked(x,z,reach)) return false
    if (Math.hypot(x-player.x,z-player.z)<reach+.35 || !clearGround(x,z)) return false
    for (let i=0; i<8; i++) {
      const a=i*Math.PI/4
      if (!clearGround(x+reach*Math.cos(a),z+reach*Math.sin(a))) return false
    }
    const floor=ground(x,z)
    return rides.every(r=>r===ignore || Math.abs(r.hull.position.y-floor)>5 ||
      Math.hypot(x-r.hull.position.x,z-r.hull.position.z)>reach+radius(r.kind)+.4)
  }
  function spawn(kind:VehicleKind,origin:T.Vector3,yaw:number,player:T.Vector3) {
    if (!physics) throw Error('载具物理尚未就绪')
    const first=radius(kind)+.8
    for (let distance=first; distance<26; distance+=3) {
      for (let i=0; i<16; i++) {
        const angle=yaw+(i%2?1:-1)*Math.ceil(i/2)*Math.PI/8
        const x=origin.x-Math.sin(angle)*distance,z=origin.z-Math.cos(angle)*distance
        if (!fits(x,z,kind,player)) continue
        const ride=physics.add(kind,new T.Vector3(x,ground(x,z)+.18,z),yaw)
        return register(ride)
      }
    }
  }
  function register(ride:Ride) {
    ride.setNightLevel(nightLevel)
    rides.push(ride)
    group.add(ride.hull)
    return ride
  }
  async function restore(saved:VehicleSave[]) {
    if (!saved.length) return
    const engine=await prepare()
    for (const entry of saved) register(engine.add(entry.kind,new T.Vector3().copy(entry.position),entry.parkingYaw,entry))
  }
  function overlaps(x:number,z:number,feet:number|undefined,padding:number,height:number) {
    for(const r of rides){
      const p=r.hull.position, dx=x-p.x,dz=z-p.z
      if(Math.abs(dx)>4+padding || Math.abs(dz)>4+padding || (feet===undefined ? p.y-ground(x,z)>2.5 : feet>p.y+2.1 || feet+height<p.y-.15))continue
      const lateral=dx*Math.cos(r.yaw)-dz*Math.sin(r.yaw),along=dx*Math.sin(r.yaw)+dz*Math.cos(r.yaw)
      if(Math.abs(lateral)<(r.kind==='car'?1.16:.96)+padding && Math.abs(along)<(r.kind==='car'?1.82:1.65)+padding)return true
    }
    return false
  }
  const blocks=(x:number,z:number,feet?:number)=>overlaps(x,z,feet,0,1.9)
  function nearest(p:T.Vector3) {
    let best:Ride|undefined, distance=4.5**2
    for (const ride of rides) {
      const d=ride.hull.position.distanceToSquared(p)
      if (d<distance) {distance=d; best=ride}
    }
    return best
  }
  const camera = new T.PerspectiveCamera(67, 1, 0.13, viewDistance)
  function altitude(r:Ride) {
    const p=r.hull.position
    return Math.max(0,p.y-ground(p.x,p.z))
  }
  let orbit=0, elevation=0.22, followYaw=0, yawVelocity=0
  const pivot=new T.Vector3()
  function alignView(r:Ride) {
    pivot.copy(r.hull.position)
    followYaw=r.yaw
    yawVelocity=0
  }
  function view(r:Ride,dt:number) {
    if (r.kind==='car') {
      // A critically damped spring follows the shortest arc, including across ±π.
      const frequency=8, error=Math.atan2(Math.sin(followYaw-r.yaw),Math.cos(followYaw-r.yaw))
      const decay=Math.exp(-frequency*dt), travel=(yawVelocity+frequency*error)*dt
      followYaw=r.yaw+(error+travel)*decay
      yawVelocity=(yawVelocity-frequency*travel)*decay
      const p=r.hull.position, horizontal=1-Math.exp(-22*dt)
      pivot.x+=(p.x-pivot.x)*horizontal
      pivot.z+=(p.z-pivot.z)*horizontal
      pivot.y=T.MathUtils.damp(pivot.y,p.y,10,dt)
    } else alignView(r)
    const p=pivot, angle=followYaw+orbit, distance=r.kind==='car'?6:9
    const back=Math.cos(elevation)*distance
    camera.position.set(p.x+Math.sin(angle)*back,p.y+1.25+distance*Math.sin(elevation),p.z+Math.cos(angle)*back)
    camera.position.y=Math.max(camera.position.y,ground(camera.position.x,camera.position.z)+0.65)
    camera.lookAt(p.x,p.y+1.05,p.z)
    return camera
  }
  function leave(r:Ride,player:IslandPlayer) {
    const p=r.hull.position
    if(r.speed>2.5 || Math.abs(r.verticalSpeed())>1.5 || p.y-ground(p.x,p.z)>0.9) return false
    for(const radius of [2.1,3,4])for(let i=0;i<8;i++) {
      const angle=r.yaw+Math.PI*(i/4+0.5),x=p.x+Math.sin(angle)*radius,z=p.z+Math.cos(angle)*radius
      if(player.teleport(x,z,undefined,r.yaw)) {r.stop();return true}
    }
    return false
  }
  return {rides,group,blocks,overlaps,nearest,camera,view,leave,prepare,spawn,altitude,restore,
    viewSnapshot:()=>({orbit,elevation}),
    restoreView(r:Ride, saved:{orbit:number;elevation:number}) {
      orbit=saved.orbit
      elevation=saved.elevation
      alignView(r)
      view(r,0)
    },
    setNightLevel(level: number) {
      nightLevel = level
      for (const ride of rides) ride.setNightLevel(level)
    },
    update(ride:Ride|undefined,keys:ReadonlySet<string>,dt:number){physics?.advance(rides,ride,keys,dt)},
    park(r:Ride,player:T.Vector3){
      const p=r.parking
      const canReturn=r.kind==='heli' && altitude(r)>1 && fits(p.x,p.z,r.kind,player,r)
      r.stop(canReturn?p:undefined)
    },
    resetView(r:Ride){orbit=0;elevation=.22;alignView(r);view(r,0)},
    alignView,
    look(dx:number,dy:number){orbit-=dx*.003;elevation=T.MathUtils.clamp(elevation+dy*.003,-.08,1.14)},
  }
}
