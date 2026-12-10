import * as THREE from 'three'
import { heightAt, inlandWaterAt, slopeAt, span } from './terrain'
import { chooseCoastalSpawn, type GroundSpot } from './coastalSpawn'
import { BuildingLevels } from './buildingLevels'
import { dockFloorAt } from './dockDeck'
import { ObstacleGrid } from './obstacles'
import type { Outcrops } from './outcrops'
import { viewDistance } from './visibility'
import { PlayerAvatar, runGait, walkGait, type PunchSide } from './playerAvatar'
import type { Item } from './survival'
import { point, type PlayerSave } from './saveData'

const eyeHeight = 1.68

export class IslandPlayer {
  readonly camera = new THREE.PerspectiveCamera(76, 1, 0.06, viewDistance)
  private readonly avatar = new PlayerAvatar()
  readonly body = this.avatar.body
  readonly keys = new Set<string>()
  readonly spawn: THREE.Vector3
  readonly starterSpots: GroundSpot[]
  // Keep the shoreline heading as the deterministic seed orientation when loading a save.
  private readonly beachYaw: number
  private spawnYaw: number
  private verticalSpeed = 0
  private grounded = true
  private pitch = 0
  yaw = 0
  distance = 0

  constructor(private readonly obstacles: ObstacleGrid, private readonly rocks: Outcrops['surfaces'],
    private readonly vehicleBlocks = (_x:number,_z:number,_y?:number)=>false, private readonly levels=new BuildingLevels(),
    savedBeach?:PlayerSave['beach'], private readonly yard=false) {
    const beach = savedBeach ?? chooseCoastalSpawn(obstacles, rocks)
    this.spawn = new THREE.Vector3(beach.x, beach.y, beach.z)
    this.beachYaw = this.spawnYaw = beach.yaw
    this.starterSpots=beach.starters
    this.setView(true,true)
    this.camera.rotation.order = 'YXZ'
    this.reset()
  }

  snapshot():PlayerSave {
    return {beach:{...point(this.spawn),yaw:this.beachYaw,starters:this.starterSpots.map(p=>({...p}))},
      position:point(this.body.position),yaw:this.yaw,pitch:this.pitch,distance:this.distance,
      grounded:this.grounded,verticalSpeed:this.verticalSpeed}
  }

  restore(saved:PlayerSave) {
    this.body.position.copy(saved.position)
    this.yaw=saved.yaw
    this.pitch=saved.pitch
    this.distance=saved.distance
    this.grounded=saved.grounded
    this.verticalSpeed=saved.verticalSpeed
    this.clearInput()
    this.update(0)
  }

  faceSpawn(yaw:number) {
    if (yaw===this.spawnYaw) return
    this.spawnYaw=yaw
    this.reset()
  }

  reset() {
    this.body.position.copy(this.spawn)
    this.distance = this.verticalSpeed = 0
    this.pitch = THREE.MathUtils.degToRad(this.yard?-25:7)
    this.clearInput()
    this.grounded = true
    this.yaw = this.spawnYaw
    this.update(0)
  }

  setView(onFoot: boolean, firstPerson: boolean) {
    this.avatar.setView(onFoot,firstPerson)
  }

  punch(side: PunchSide) {
    this.avatar.punch(side)
  }

  swingTool() { this.avatar.swingTool() }

  equip(item: Item | null) {
    this.avatar.equip(item)
  }

  clearInput() {
    this.keys.clear()
    this.avatar.resetPose(this.pitch)
  }

  look(horizontal: number, vertical: number) {
    this.yaw -= horizontal * 0.0021
    this.pitch = THREE.MathUtils.clamp(this.pitch - vertical * 0.0021, -1.48, 1.48)
  }

  jump() {
    if (this.grounded) {
      this.verticalSpeed = 4.5
      this.grounded = false
    }
  }

  get spawnDistance() {
    return Math.hypot(this.body.position.x - this.spawn.x, this.body.position.z - this.spawn.z)
  }

  private floorAt(x:number,z:number,limit:number,radius:number,terrainFloor?:number) {
    if (terrainFloor===undefined) {
      const bed=this.yard?1:heightAt(x,z), water=this.yard?undefined:inlandWaterAt(x,z,bed)
      terrainFloor=water?.kind==='ice' ? water.level : bed
    }
    return Math.max(terrainFloor, this.levels.height(x,z,limit,false,this.grounded ? .18 : 0),
      (this.yard?undefined:dockFloorAt(x,z)) ?? -Infinity, radius ? this.rocks.clearance(x,z,radius) : this.rocks.at(x,z))
  }

  dropSpot(available:(spot:THREE.Vector3)=>boolean) {
    const feet=this.body.position
    const base=this.floorAt(feet.x,feet.z,feet.y+.03,.3)
    for (const turn of [0,1,-1,2,-2,3,-3,4]) {
      const angle=this.yaw+turn*Math.PI/4
      const dx=-Math.sin(angle)*.8, dz=-Math.cos(angle)*.8
      const x=feet.x+dx, z=feet.z+dz
      if (!this.canStep(feet.x+dx/2,feet.z+dz/2,.4) || !this.canStep(x,z,.8)) continue
      const y=this.floorAt(x,z,base+.85,0)
      if (Math.abs(y-base)>.85 || this.obstacles.blocked(x,z,.2,y+.015,y+.35)) continue
      const spot=new THREE.Vector3(x,y,z)
      if (available(spot)) return spot
    }
    return new THREE.Vector3(feet.x,base,feet.z)
  }

  teleport(east: number, south: number, rockTop?: number, facing?: number, levelHit?:number) {
    if (!Number.isFinite(east) || !Number.isFinite(south) || Math.max(Math.abs(east), Math.abs(south)) >= span / 2 - 0.3) return false
    const ground = heightAt(east, south)
    const water = inlandWaterAt(east, south, ground)
    const rock = this.rocks.clearance(east,south,0.3)
    const deck=dockFloorAt(east,south)
    const level=levelHit===undefined ? undefined : this.levels.height(east,south,levelHit+.22)
    if(level!==undefined && Math.abs(level-levelHit!)>.22)return false
    const floor = level ?? rockTop ?? Math.max(ground,deck ?? -Infinity,water?.level ?? -Infinity)
    if(this.levels.height(east,south,floor+.3,true)<floor+1.94)return false
    if ((ground <= 0 && deck === undefined) || this.obstacles.blocked(east,south,.3,floor+.015,floor+1.8) || this.vehicleBlocks(east,south,floor) || rock > floor + (rockTop === undefined ? 0.02 : 0.3)) return false
    if (rockTop !== undefined) {
      if (Math.abs(this.rocks.at(east,south) - rockTop) > 0.03 || rockTop < ground) return false
    } else if (deck === undefined && level===undefined && (water ? water.kind !== 'ice' : slopeAt(east,south) > 1.05)) return false
    this.verticalSpeed = 0
    this.grounded = true
    if (facing !== undefined) { this.yaw = facing; this.pitch = 0 }
    this.clearInput()
    this.body.position.set(east, Math.max(rock,floor), south)
    this.update(0)
    return true
  }

  private canStep(east: number, north: number, length: number) {
    if (Math.max(Math.abs(east), Math.abs(north)) >= (this.yard?110:span / 2) - 0.3) return false
    const bed = this.yard?1:heightAt(east, north)
    const water = this.yard?undefined:inlandWaterAt(east, north, bed)
    if (water && water.kind !== 'ice' && water.level - bed > 0.35) return false
    const floor = this.floorAt(east,north,this.body.position.y+length*1.05+.003,.3,water?.kind==='ice' ? water.level : bed)
    const feet=Math.max(floor,this.body.position.y)
    if(this.obstacles.blocked(east,north,.3,feet+.015,feet+1.8,undefined,true) || this.vehicleBlocks(east,north,feet))return false
    if(this.levels.height(east,north,feet+.3,true)<feet+1.94)return false
    if(floor < -.35)return false
    if(floor <= this.body.position.y + length*1.05+.002)return true
    const step=this.body.position.y+.19
    return this.grounded && floor<=step && this.levels.built?.height(east,north,step)===floor
  }

  update(delta: number) {
    const position = this.body.position
    const forward = Number(this.keys.has('KeyW')) - Number(this.keys.has('KeyS'))
    const side = Number(this.keys.has('KeyD')) - Number(this.keys.has('KeyA'))
    const speed = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? runGait.speed : walkGait.speed
    const steps = Math.max(1, Math.ceil(delta * 90)), interval = delta / steps
    const stride = speed * interval / (Math.hypot(forward, side) || 1)
    const east = (side * Math.cos(this.yaw) - forward * Math.sin(this.yaw)) * stride
    const north = (-forward * Math.cos(this.yaw) - side * Math.sin(this.yaw)) * stride
    const initialDistance = this.distance
    for (let step = 0; step < steps; step++) {
      const initialX = position.x, initialZ = position.z
      if ((east || north) && this.canStep(initialX + east, initialZ + north, Math.hypot(east, north))) {
        position.x += east
        position.z += north
      } else if (east && this.canStep(initialX + east, initialZ, Math.abs(east))) {
        position.x += east
      } else if (north && this.canStep(initialX, initialZ + north, Math.abs(north))) {
        position.z += north
      }
      this.distance += Math.hypot(position.x - initialX, position.z - initialZ)
      const floor = this.floorAt(position.x,position.z,position.y+Math.hypot(east,north)*1.05+.003,.3)
      if (this.grounded && position.y - floor > Math.hypot(position.x-initialX,position.z-initialZ)*1.05 + 0.012) {
        this.grounded = false
        this.verticalSpeed = 0
      }
      if (this.grounded) position.y = floor
      else {
        this.verticalSpeed -= 9.81 * interval
        const ceiling=this.levels.height(position.x,position.z,position.y+.3,true)
        if(this.verticalSpeed>0 && position.y+1.95+this.verticalSpeed*interval>=ceiling) this.verticalSpeed=0
        position.y += this.verticalSpeed * interval
        if (position.y <= floor) {
          position.y = floor
          this.verticalSpeed = 0
          this.grounded = true
        }
      }
    }
    this.avatar.update(delta,this.pitch,this.distance-initialDistance,this.grounded,forward < 0 ? -1 : 1)
    this.body.rotation.y = this.yaw
    this.camera.position.copy(position)
    // Lean over the chest when looking down, within the existing 0.3 m footprint.
    const eyeForward = .095 + .168 * Math.max(0,-Math.sin(this.pitch))
    this.camera.position.x -= eyeForward*Math.sin(this.yaw)
    this.camera.position.z -= eyeForward*Math.cos(this.yaw)
    this.camera.position.y += eyeHeight
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ')
  }
}
