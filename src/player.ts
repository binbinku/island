import * as THREE from 'three'
import { heightAt, inlandWaterAt, slopeAt, span } from './terrain'
import { chooseCoastalSpawn } from './coastalSpawn'
import { dockFloorAt } from './dockDeck'
import { ObstacleGrid } from './obstacles'
import type { Outcrops } from './outcrops'
import { viewDistance } from './visibility'

const eyeHeight = 1.68
const walkSpeed = 1.65
const runSpeed = 4.5

function hikingLeg(offset: number) {
  const leg = new THREE.Group()
  leg.position.set(offset, 0.83, 0.10)
  const trousers = new THREE.Mesh(new THREE.CapsuleGeometry(0.10, 0.48, 4, 8),
    new THREE.MeshStandardMaterial({ color: 0x62644d, roughness: 0.96 }))
  trousers.position.y = -0.34
  const boot = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.15, 4, 8),
    new THREE.MeshStandardMaterial({ color: 0x4b3b2b, roughness: 0.82 }))
  boot.rotation.x = -Math.PI / 2
  boot.position.set(0, -0.73, -0.045)
  leg.add(trousers, boot)
  return leg
}

export class IslandPlayer {
  readonly camera = new THREE.PerspectiveCamera(76, 1, 0.06, viewDistance)
  readonly body = new THREE.Group()
  readonly keys = new Set<string>()
  readonly spawn: THREE.Vector3
  private readonly spawnYaw: number
  private readonly legs = [hikingLeg(-0.13), hikingLeg(0.13)]
  private verticalSpeed = 0
  private grounded = true
  private pitch = 0
  yaw = 0
  distance = 0

  constructor(private readonly obstacles: ObstacleGrid, private readonly rocks: Outcrops['surfaces'],
    private readonly vehicleBlocks = (_x:number,_z:number)=>false) {
    const beach = chooseCoastalSpawn(obstacles, rocks)
    this.spawn = new THREE.Vector3(beach.x, beach.y, beach.z)
    this.spawnYaw = beach.yaw
    this.body.add(...this.legs)
    this.camera.rotation.order = 'YXZ'
    this.reset()
  }

  reset() {
    this.keys.clear()
    this.body.position.copy(this.spawn)
    this.distance = this.verticalSpeed = 0
    this.pitch = THREE.MathUtils.degToRad(7)
    this.grounded = true
    this.yaw = this.spawnYaw
    this.update(0)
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

  teleport(east: number, south: number, rockTop?: number, facing?: number) {
    if (!Number.isFinite(east) || !Number.isFinite(south) || Math.max(Math.abs(east), Math.abs(south)) >= span / 2 - 0.3) return false
    const ground = heightAt(east, south)
    const water = inlandWaterAt(east, south, ground)
    const rock = this.rocks.clearance(east,south,0.3)
    const deck=dockFloorAt(east,south)
    const floor = rockTop ?? Math.max(ground,deck ?? -Infinity,water?.level ?? -Infinity)
    if ((ground <= 0 && deck === undefined) || this.obstacles.blocked(east,south) || this.vehicleBlocks(east,south) || rock > floor + (rockTop === undefined ? 0.02 : 0.3)) return false
    if (rockTop !== undefined) {
      if (Math.abs(this.rocks.at(east,south) - rockTop) > 0.03 || rockTop < ground) return false
    } else if (deck === undefined && (water ? water.kind !== 'ice' : slopeAt(east,south) > 1.05)) return false
    this.keys.clear()
    this.verticalSpeed = 0
    this.grounded = true
    if (facing !== undefined) { this.yaw = facing; this.pitch = 0 }
    this.body.position.set(east, Math.max(rock,floor), south)
    this.update(0)
    return true
  }

  private canStep(east: number, north: number, length: number) {
    if (Math.max(Math.abs(east), Math.abs(north)) >= span / 2 - 0.3 || (this.obstacles.blocked(east, north) || this.vehicleBlocks(east,north))) return false
    const bed = heightAt(east, north)
    const water = inlandWaterAt(east, north, bed)
    if (water && water.kind !== 'ice' && water.level - bed > 0.35) return false
    const floor = Math.max(water?.kind === 'ice' ? water.level : bed, dockFloorAt(east,north) ?? -Infinity, this.rocks.clearance(east,north,0.3))
    return floor >= -0.35 && floor <= this.body.position.y + length * 1.05 + 0.002
  }

  update(delta: number) {
    const position = this.body.position
    const forward = Number(this.keys.has('KeyW')) - Number(this.keys.has('KeyS'))
    const side = Number(this.keys.has('KeyD')) - Number(this.keys.has('KeyA'))
    const speed = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? runSpeed : walkSpeed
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
      const bed = heightAt(position.x, position.z)
      const water = inlandWaterAt(position.x, position.z, bed)
      const floor = Math.max(water?.kind === 'ice' ? water.level : bed, dockFloorAt(position.x,position.z) ?? -Infinity, this.rocks.clearance(position.x,position.z,0.3))
      if (this.grounded && position.y - floor > Math.hypot(position.x-initialX,position.z-initialZ)*1.05 + 0.012) {
        this.grounded = false
        this.verticalSpeed = 0
      }
      if (this.grounded) position.y = floor
      else {
        this.verticalSpeed -= 9.81 * interval
        position.y += this.verticalSpeed * interval
        if (position.y <= floor) {
          position.y = floor
          this.verticalSpeed = 0
          this.grounded = true
        }
      }
    }
    const swing = this.grounded && this.distance !== initialDistance ? Math.sin(this.distance * 4.4) * 0.35 : 0
    this.legs[0].rotation.x = swing
    this.legs[1].rotation.x = -swing
    this.body.rotation.y = this.yaw
    this.camera.position.copy(position)
    this.camera.position.y += eyeHeight
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ')
  }
}
