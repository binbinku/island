import R from '@dimforge/rapier3d-compat'
import { MathUtils, Quaternion, Vector3 } from 'three'
import { scoutCar, scoutHelicopter } from './vehicleModels'
import type { ObstacleGrid } from './obstacles'
import { heightAt, inlandWaterAt, span } from './terrain'
import { vehicleTerrain } from './vehicleTerrain'
import { point, type VehicleSave } from './saveData'

export type VehicleKind = 'car' | 'heli'
export type Ride = ReturnType<Awaited<ReturnType<typeof createVehiclePhysics>>['add']>
const dt = 1/60, gravity = 9.81
const up = new Vector3(0,1,0), zero = new Vector3()
const halfMap = span/2-5

function wheels(world:R.World, body:R.RigidBody, model:ReturnType<typeof scoutCar>) {
  world.createCollider(R.ColliderDesc.cuboid(.83,.25,1.63).setTranslation(0,.65,0).setMass(740),body)
  world.createCollider(R.ColliderDesc.cuboid(.65,.32,.59).setTranslation(0,1.30,.16).setMass(30),body)
  const controller = world.createVehicleController(body)
  controller.indexUpAxis = 1
  controller.setIndexForwardAxis = 2
  const mount = .73, rest = .36
  for (const [i,wheel] of model.wheels.entries()) {
    controller.addWheel({x:wheel.position.x,y:mount,z:wheel.position.z},{x:0,y:-1,z:0},{x:1,y:0,z:0},rest,.42)
    controller.setWheelSuspensionStiffness(i,40)
    controller.setWheelSuspensionCompression(i,4.4)
    controller.setWheelSuspensionRelaxation(i,5)
    controller.setWheelMaxSuspensionTravel(i,.22)
    controller.setWheelFrictionSlip(i,2)
    wheel.rotation.order='YXZ'
  }
  return (gas:number,turn:number,brake:boolean,piloted:boolean,speed:number) => {
    if (body.isSleeping() && !piloted) return
    if (piloted) body.wakeUp()
    const limit=gas>0?24:8
    const drive=gas*1350*MathUtils.clamp(1-gas*speed/limit,0,1)
    for (const [i,wheel] of model.wheels.entries()) {
      const steering=wheel.position.z<0 ? turn*.46/(1+Math.abs(speed)*.065) : 0
      controller.setWheelSteering(i,steering)
      controller.setWheelEngineForce(i,brake?0:drive)
      controller.setWheelBrake(i,!piloted || brake ? 80 : gas ? 0 : 4)
    }
    controller.updateVehicle(dt,R.QueryFilterFlags.EXCLUDE_DYNAMIC)
    for (const [i,wheel] of model.wheels.entries()) {
      wheel.position.y=mount-(controller.wheelSuspensionLength(i)??rest)
      wheel.rotation.set(-(controller.wheelRotation(i)??0),controller.wheelSteering(i)??0,0,'YXZ')
    }
  }
}

function rotorcraft(world:R.World, body:R.RigidBody, model:ReturnType<typeof scoutHelicopter>) {
  world.createCollider(R.ColliderDesc.cuboid(.52,.55,1.03).setTranslation(0,1.05,0).setMass(540),body)
  for (const x of [-.73,.73]) {
    world.createCollider(R.ColliderDesc.cuboid(.075,.08,1.35).setTranslation(x,.11,0).setMass(12).setFriction(.9),body)
  }
  world.createCollider(R.ColliderDesc.cuboid(.1,.12,1.39).setTranslation(0,1.47,2.55).setMass(12),body)
  world.createCollider(R.ColliderDesc.cylinder(.04,3.45).setTranslation(0,2.52,.18).setMass(8),body)

  const forward=new Vector3(), lift=new Vector3(), targetUp=new Vector3(), torque=new Vector3()
  return (gas:number,turn:number,rise:number,altitude:number) => {
    const v=body.linvel(), spin=body.angvel(), mass=body.mass()
    const airborne = altitude>.25 || rise>0
    const heading = forward.set(0,0,-1).applyQuaternion(model.hull.quaternion)
    heading.y=0
    heading.normalize()
    const targetSpeed = airborne ? gas*(gas<0?8:46) : 0
    // The rotor tilts toward the requested acceleration. Vertical feedback
    // adjusts collective to hold a hover when the pilot releases the controls.
    const ax=MathUtils.clamp((heading.x*targetSpeed-v.x)*.8,-6,6)
    const az=MathUtils.clamp((heading.z*targetSpeed-v.z)*.8,-6,6)
    targetUp.set(ax,gravity,az).normalize()
    lift.copy(up).applyQuaternion(model.hull.quaternion)
    const climb = Math.min(rise*13,Math.max(0,1050-body.translation().y))
    const thrust = MathUtils.clamp((gravity+(climb-v.y)*2.4)/Math.max(.5,lift.y),0,32)
    torque.crossVectors(lift,targetUp).multiplyScalar(10)
    body.applyImpulse(lift.multiplyScalar(mass*thrust*dt),true)
    torque.x-=spin.x*4
    torque.z-=spin.z*4
    torque.y=(turn*1.25-spin.y)*3
    body.applyTorqueImpulse(torque.multiplyScalar(mass*dt),true)
    model.rotor.rotateY(31*dt)
    model.tail.rotateX(44*dt)
  }
}

export async function createVehiclePhysics(obstacles:ObstacleGrid, ground:(x:number,z:number)=>number) {
  await R.init()
  const world=new R.World({x:0,y:-gravity,z:0})
  world.timestep=dt
  const refresh=vehicleTerrain(world,ground,obstacles)
  function add(kind:VehicleKind, position:Vector3, yaw:number, saved?:VehicleSave) {
    const rotation=new Quaternion().setFromAxisAngle(up,yaw)
    const body=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(position.x,position.y,position.z)
      .setRotation(rotation).setLinearDamping(kind==='car'?.06:.08).setAngularDamping(.5).setCcdEnabled(true))
    const model=kind==='car'?scoutCar():scoutHelicopter()
    const car='wheels' in model?wheels(world,body,model):undefined
    const heli='rotor' in model?rotorcraft(world,body,model):undefined
    const name=kind==='car'?'拼装越野车':'轻型直升机'
    const hull=model.hull
    hull.name=name
    hull.position.copy(position)
    hull.quaternion.copy(rotation)
    const parts = [hull, ...('wheels' in model ? model.wheels : [model.rotor, model.tail])]
    const poses = parts.map(part => ({
      part, previousPosition:part.position.clone(), position:part.position.clone(),
      previousRotation:part.quaternion.clone(), rotation:part.quaternion.clone(),
    }))
    function present(alpha:number) {
      for (const pose of poses) {
        pose.part.position.lerpVectors(pose.previousPosition,pose.position,alpha)
        pose.part.quaternion.slerpQuaternions(pose.previousRotation,pose.rotation,alpha)
      }
    }
    let forwardSpeed = 0
    const lights = { running: false, night: 0, braking: false, reversing: false }
    function setDriving(running: boolean, gas = 0, brake = false) {
      const braking = running && kind === 'car' && (brake || gas * forwardSpeed < -0.4)
      // Opposite throttle slows the vehicle before it begins to drive in reverse.
      const reversing = running && kind === 'car' && gas <= 0 && forwardSpeed <= 0.4
        && (gas < 0 || (lights.reversing && forwardSpeed < -0.25))
      if (lights.running === running && lights.braking === braking && lights.reversing === reversing) return
      Object.assign(lights, { running, braking, reversing })
      model.updateLights(lights)
    }
    const ride={
      kind,name,hull,present,speed:0,parking:saved ? new Vector3().copy(saved.parking) : position.clone(),
      get yaw() {
        const heading = forward.set(0,0,-1).applyQuaternion(hull.quaternion)
        return Math.atan2(-heading.x,-heading.z)
      },
      snapshot():VehicleSave {
        const {x,y,z,w}=body.rotation()
        return {kind,position:point(body.translation()),rotation:{x,y,z,w},velocity:point(body.linvel()),
          spin:point(body.angvel()),parking:point(ride.parking),parkingYaw:yaw}
      },
      setDriving,
      setNightLevel(level: number) {
        lights.night = level
        model.updateLights(lights)
      },
      control(keys:ReadonlySet<string>,piloted:boolean) {
        const gas=Number(keys.has('KeyW'))-Number(keys.has('KeyS'))
        const turn=Number(keys.has('KeyA'))-Number(keys.has('KeyD'))
        const brake=keys.has('Space')
        setDriving(piloted,gas,brake)
        if (car) car(gas,turn,brake,piloted,forwardSpeed)
        else if (heli && piloted) heli(gas,turn,Number(keys.has('Space'))-Number(keys.has('KeyQ')),hull.position.y-ground(hull.position.x,hull.position.z))
      },
      sync(snap = false) {
        const p=body.translation(), v=body.linvel()
        const outside=Math.max(Math.abs(p.x),Math.abs(p.z))>=halfMap
        const water=car && inlandWaterAt(p.x,p.z)
        if (outside || (car && (heightAt(p.x,p.z)<=0 || (water && water.kind!=='ice')))) {
          // Keep the previous shoreline and chart limits while retaining suspension motion.
          p.x=hull.position.x; p.z=hull.position.z
          body.setTranslation(p,true)
          v.x=0; v.z=0
          body.setLinvel(v,true)
        }
        hull.position.copy(p)
        hull.quaternion.copy(body.rotation())
        const heading=forward.set(0,0,-1).applyQuaternion(hull.quaternion)
        forwardSpeed=heading.dot(v)
        ride.speed=Math.hypot(v.x,v.z)
        for (const pose of poses) {
          pose.previousPosition.copy(snap ? pose.part.position : pose.position)
          pose.previousRotation.copy(snap ? pose.part.quaternion : pose.rotation)
          pose.position.copy(pose.part.position)
          pose.rotation.copy(pose.part.quaternion)
        }
      },
      verticalSpeed:()=>body.linvel().y,
      stop(at?:Vector3) {
        setDriving(false)
        present(1)
        if (at) {
          body.setTranslation(at,true)
          body.setRotation(rotation,true)
        }
        body.setLinvel(zero,true)
        body.setAngvel(zero,true)
        ride.sync(true)
      },
    }
    if (saved) {
      body.setRotation(saved.rotation,true)
      body.setLinvel(saved.velocity,true)
      body.setAngvel(saved.spin,true)
      ride.sync(true)
    }
    return ride
  }
  const forward=new Vector3(), neutral=new Set<string>()
  let accumulator=0
  function advance(rides:ReturnType<typeof add>[], current:ReturnType<typeof add>|undefined, keys:ReadonlySet<string>, delta:number) {
    if (!rides.length) return
    accumulator+=delta
    // Controllers and terrain queries start from the last completed physics tick.
    if (accumulator>=dt) for (const ride of rides) ride.present(1)
    while (accumulator>=dt) {
      refresh(rides)
      for (const ride of rides) ride.control(ride===current?keys:neutral,ride===current)
      world.step()
      for (const ride of rides) ride.sync()
      accumulator-=dt
    }
    for (const ride of rides) ride.present(accumulator/dt)
  }
  return {add,advance}
}
