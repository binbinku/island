import * as T from 'three'
import { createHumanModel, forearmLength, upperArmLength } from './humanModel'
import { supplyModel } from './supplyModels'
import { isTool, type Item } from './survival'

export type PunchSide = 'left' | 'right'
export const walkGait = { speed: 1.65, stepsPerMinute: 120 } as const
export const runGait = { speed: 4.5, stepsPerMinute: 176 } as const
const extensionTime = 0.13, punchDuration = 0.35
type Limb = ReturnType<typeof createHumanModel>['limbs'][number]
// The blade projects along model +X. The handle crosses the curled fingers.
const toolInHand=new T.Quaternion().setFromEuler(new T.Euler(0,Math.PI/2,Math.PI/2,'ZYX'))

export class PlayerAvatar {
  private readonly model = createHumanModel()
  private readonly headParts = this.model.head.children.filter((part): part is T.Mesh => part instanceof T.Mesh)
    .map(mesh => ({mesh, material:mesh.material}))
  private readonly hiddenHead = new T.MeshBasicMaterial({colorWrite:false, depthWrite:false})
  readonly body = this.model.root
  private held: T.Group | null = null
  private equipment: Item | null = null
  private striking?: PunchSide
  private queued?: PunchSide
  private elapsed = 0
  private toolTime = .46
  private gaitSpeed = 0
  private tuck = 0
  private phase = 0
  private readonly reach = new T.Vector3()
  private readonly bend = new T.Vector3()
  private readonly upper = new T.Vector3()
  private readonly lower = new T.Vector3()
  private readonly x = new T.Vector3()
  private readonly y = new T.Vector3()
  private readonly z = new T.Vector3()
  private readonly basis = new T.Matrix4()
  private readonly rotation = new T.Quaternion()
  private readonly toolAngles=new T.Euler()
  private readonly toolOrientation=new T.Quaternion()
  private readonly wristToTool=new T.Quaternion()

  setView(onFoot: boolean, firstPerson: boolean) {
    this.body.visible = onFoot
    // Keep the full silhouette in the sunlight pass when the eye is inside the head.
    for (const {mesh,material} of this.headParts) mesh.material = firstPerson ? this.hiddenHead : material
  }

  equip(item: Item | null) {
    if (item === this.equipment) return
    this.equipment = item
    this.toolTime=.46
    this.held?.removeFromParent()
    this.held = item ? supplyModel(item) : null
    if (this.held) {
      const tool=isTool(item), limb=this.model.limbs[tool ? 1 : 0]
      this.held.position.set(tool ? -.008 : .008,-.051,-.078)
      if (tool) this.held.quaternion.copy(toolInHand)
      else this.held.rotation.set(-1.49,0,-.57)
      limb.hand.add(this.held)
      if (this.striking === (tool ? 'right':'left')) this.striking = undefined
      this.queued = undefined
    }
  }

  standForPreview(item: Item | null) {
    this.equip(item)
    for (const limb of this.model.limbs) {
      const holding = !!item && limb.side === (isTool(item) ? 1 : -1)
      limb.shoulder.rotation.set(.04,0,limb.side*.10)
      limb.elbow.rotation.set(holding ? .78 : .13,0,0)
      if (holding && isTool(item)) this.aimTool(limb,0,.58)
      else limb.wrist.rotation.set(0,holding ? 1.12 : -limb.side*.22,0)
      limb.poseHand(holding ? .65 : .10)
      limb.hip.rotation.z = limb.side*.035
    }
  }

  punch(side: PunchSide) {
    if (side==='right' && isTool(this.equipment)) return
    if (!this.striking) {
      this.striking = side
      this.elapsed = 0
    } else if (side !== this.striking && this.elapsed >= extensionTime) {
      this.queued = side
    }
  }

  swingTool() { this.toolTime=0 }

  // Solve the wrist in body space so turning or bending the elbow keeps the
  // same grip. Positive tilt points the cutting edge forward (-Z) and down.
  private aimTool(limb:Limb, pitch:number, tilt:number) {
    this.toolOrientation.setFromEuler(this.toolAngles.set(pitch,1.90,-tilt,'XYZ'))
    this.wristToTool.multiplyQuaternions(limb.hand.quaternion,toolInHand).invert()
    limb.wrist.quaternion.multiplyQuaternions(limb.shoulder.quaternion,limb.elbow.quaternion)
      .invert().multiply(this.toolOrientation).multiply(this.wristToTool)
  }

  resetPose(pitch: number) {
    this.toolTime=.46
    this.striking = this.queued = undefined
    this.elapsed = this.gaitSpeed = this.tuck = this.phase = 0
    this.update(0,pitch,0,true,1)
  }

  // Use the lateral axis to keep palm orientation stable even when aiming vertically.
  private along(direction: T.Vector3) {
    this.y.copy(direction).normalize().negate()
    this.x.set(1,0,0).addScaledVector(this.y,-this.y.x).normalize()
    this.z.crossVectors(this.x,this.y)
    return this.rotation.setFromRotationMatrix(this.basis.makeBasis(this.x,this.y,this.z))
  }

  update(delta: number, pitch: number, metres: number, grounded: boolean, strideSign: number) {
    this.toolTime=Math.min(.46,this.toolTime+delta)
    const raise=T.MathUtils.smootherstep(this.toolTime,0,.12)-T.MathUtils.smootherstep(this.toolTime,.12,.24)
    const strike=T.MathUtils.smootherstep(this.toolTime,.12,.24)-T.MathUtils.smootherstep(this.toolTime,.24,.46)
    const usingTool=isTool(this.equipment)
    if (this.striking) this.elapsed += delta
    if (this.elapsed >= punchDuration) {
      this.striking = this.queued
      this.queued = undefined
      this.elapsed -= punchDuration
    }
    const extension = this.elapsed < extensionTime
      ? T.MathUtils.smootherstep(this.elapsed,0,extensionTime)
      : 1-T.MathUtils.smootherstep(this.elapsed,extensionTime,punchDuration)
    const groundSpeed = grounded && delta > 0 ? strideSign*metres/delta : 0
    this.gaitSpeed = T.MathUtils.damp(this.gaitSpeed,groundSpeed,10,delta)
    const speed = Math.abs(this.gaitSpeed)
    const moving = Math.min(1,speed/walkGait.speed)
    const running = T.MathUtils.smoothstep(speed,walkGait.speed,runGait.speed)
    const cadence = T.MathUtils.lerp(walkGait.stepsPerMinute,runGait.stepsPerMinute,running)
    // Each half-cycle is one footfall; a full arm or leg swing takes two steps.
    if (grounded) this.phase += Math.sign(this.gaitSpeed)*moving*cadence*Math.PI/60*delta
    this.tuck = T.MathUtils.damp(this.tuck,grounded ? 0 : 1,14,delta)
    for (const limb of this.model.limbs) {
      const {side,hip,knee,ankle,shoulder,elbow,wrist} = limb
      const swing = side*Math.sin(this.phase)*moving
      const kneeLift = T.MathUtils.smoothstep(side*Math.cos(this.phase),0,1)*moving
      hip.rotation.x = swing*T.MathUtils.lerp(.44,.73,running) + this.tuck*(side===1?.44:.26)
      knee.rotation.x = -kneeLift*T.MathUtils.lerp(.70,1.25,running) - this.tuck*.67
      ankle.rotation.x = -(hip.rotation.x+knee.rotation.x)*.72

      const toolHand=usingTool && side===1
      const chop=toolHand ? strike : 0
      const punch = Math.max(chop,this.striking === (side===-1?'left':'right') ? extension : 0)
      const aim = pitch*(.74+.22*punch)
      // Solve the shoulder/elbow chain towards a wrist target in body space.
      const armSwing = -swing*(1-punch)
      const height = T.MathUtils.lerp(.032-side*.009,.181,punch) + T.MathUtils.lerp(.007,.014,running)*armSwing + (toolHand ? .19*raise-.20*chop : 0)
      const forward = T.MathUtils.lerp(.384-side*.012,.503,punch) + T.MathUtils.lerp(.012,.021,running)*armSwing
      this.reach.set(side*T.MathUtils.lerp(.015,-.138,punch),
        height*Math.cos(aim)+forward*Math.sin(aim), height*Math.sin(aim)-forward*Math.cos(aim))
      if (aim>0) {
        this.reach.y+=.228*(1-Math.cos(aim))-.098*Math.sin(aim)
        this.reach.z-=.098*(1-Math.cos(aim))+.228*Math.sin(aim)
      }
      const distance = Math.min(this.reach.length(),upperArmLength+forearmLength-.002)
      this.reach.normalize()
      // Lead a tool swing with the elbow out so the wrist follows the handle.
      if (toolHand) this.bend.set(side,.35,.30)
      else this.bend.set(side*.58,-1,.30)
      this.bend.addScaledVector(this.reach,-this.bend.dot(this.reach)).normalize()
      const along = (upperArmLength**2 - forearmLength**2 + distance**2)/(2*distance)
      this.upper.copy(this.reach).multiplyScalar(along)
        .addScaledVector(this.bend,Math.sqrt(Math.max(0,upperArmLength**2-along**2)))
      this.lower.copy(this.reach).multiplyScalar(distance).sub(this.upper)
      shoulder.quaternion.copy(this.along(this.upper))
      elbow.quaternion.copy(shoulder.quaternion).invert().multiply(this.along(this.lower))
      const wristTurn = T.MathUtils.smoothstep(punch,0,.62)
      const holding = !!this.held && side===(usingTool ? 1 : -1)
      if (toolHand) this.aimTool(limb,pitch,.58-.46*raise+.56*strike)
      else wrist.rotation.set(0,holding ? 1.19 : -side*T.MathUtils.lerp(.55,.17,wristTurn),0)
      limb.poseHand(holding ? .65 : 1)
    }
  }
}
