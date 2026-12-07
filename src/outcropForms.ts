export const formNames = {
  split: '裂岩', ridge: '层状岩脊', talus: '碎石坡', tor: '叠石塔', needles: '尖岩群', boulders: '圆砾群',
} as const
export type Form = keyof typeof formNames
export const profiles = ['block', 'plate', 'blade', 'dome', 'point'] as const
export type Profile = typeof profiles[number]
type Stone = {
  x: number; z: number; rx: number; rz: number; height: number; yaw: number
  profile: Profile; lift: number; lean: number
}

export function composeOutcrop(form: Form, size: number, random: () => number) {
  const between = (a: number, b: number) => a + (b-a)*random()
  const stones: Stone[] = []
  const mirror = form === 'split' || random() < 0.5 ? 1 : -1
  const relief = size * between(0.78,1.24)
  function rock(profile: Profile, x: number, z: number, rx: number, rz: number, h: number, yaw: number, lift = 0, lean = 0) {
    // Leave a walkable seam through the formation even for the smallest sites.
    const across = (Math.abs(Math.cos(yaw))*rx + Math.abs(Math.sin(yaw))*rz)*size
    const offset = Math.max(Math.abs(x)*size, 1.05 + 1.15*across)
    stones.push({profile, x: Math.sign(x)*mirror*offset, z:z*size, rx:rx*size, rz:rz*size,
      height:h*relief, lift:lift*relief, yaw:yaw*mirror, lean:lean*mirror})
  }

  switch (form) {
    case 'split': {
      const peak = between(5.5,9)
      rock('block',-4,-0.6,3.2,3.9,peak,-0.16,0,0.11)
      rock('blade',-3.1,2.5,1.2,2.3,peak*0.68,0.22,0,0.19)
      rock('block',-6.6,1.7,3,2.7,peak*0.48,0.25)
      rock('block',4.6,-2.5,3.2,3.8,peak*between(0.45,0.83),0.22,0,-0.08)
      rock('plate',5.5,0.7,2.6,2.2,1.4,-0.16)
      break
    }
    case 'ridge': {
      const fins = 4 + Math.floor(random()*4), direction = between(-0.32,0.16)
      for (let i = 0; i < fins; i++) {
        const t = i/(fins-1)
        rock('blade',-3.6-1.8*Math.sin(t*3.2), (t-0.5)*between(15,21), between(1.1,2.3),
          between(2.5,4.4), 2.3+4*Math.sin(0.2+t*2.8), direction,0,0.26)
      }
      rock('plate',4.4,-5.7,3.4,4.5,1.5,direction)
      rock('blade',3.1,-1.4,1.4,2.8,2.2,direction,0,0.12)
      break
    }
    case 'talus': {
      rock('block',-5,-5,3.1,2.9,between(2.8,4.6),0.28)
      const count = 17 + Math.floor(random()*10)
      for (let i = 0; i < count; i++) {
        const t = random(), radius = between(0.8,2.4)*(1.18-0.65*t)
        const x = -5 + between(-1,1)*(2.5+10*t)
        rock(random()<0.4?'plate':'block',x,-6+15*t,radius,radius*between(0.64,1.25),
          radius*between(0.6,1.55),between(-1.5,1.5))
      }
      break
    }
    case 'tor': {
      const tiers = 3 + Math.floor(random()*3), breadth = between(3.8,5)
      let level = 0
      for (let i=0; i<tiers; i++) {
        const taper = 1-i*0.085, h = i===0 ? between(2.6,3.8) : between(1.15,2.6)
        const shape = i===0 ? 'block' : i===tiers-1 ? 'dome' : 'plate'
        rock(shape,-6.8+between(-0.65,0.65),-1.5+between(-0.6,0.6),breadth*taper*between(0.88,1.08),
          3.6*taper*between(0.85,1.12),h,between(-0.36,0.36),level)
        level += h*0.79
      }
      rock('blade',-7.6,2.1,2.0,2.9,level*0.48,0.4,0,0.24)
      rock('dome',-8,2.6,2.8,2.5,2.9,0.61)
      rock('plate',3.8,-3.6,2.5,3,1.65,-0.35)
      break
    }
    case 'needles': {
      const teeth = 3 + Math.floor(random()*3)
      for (let i=0; i<teeth; i++) {
        const flank = i === 1 || i === 3 ? 1 : -1
        rock(i%3===2?'blade':'point',flank*between(3.5,7),-6+i*2.5,between(1.4,2.5),between(1.6,2.8),
          i===0 ? between(9,12) : between(3.6,8.4), between(-0.48,0.48),0,-flank*between(0.02,0.2))
      }
      rock('blade',-4.2,1.1,1.55,2.05,3.1,-0.46,0,0.30)
      break
    }
    case 'boulders': {
      const count = 5 + Math.floor(random()*5)
      for (let i=0; i<count; i++) {
        const radius = i===0 ? between(3.2,4.9) : between(1.2,3.5)
        rock('dome',(i%3===1?1:-1)*between(3.1,8),between(-6,4),radius,radius*between(0.76,1.3),
          radius*between(0.85,1.45),between(-1.4,1.4))
      }
      break
    }
  }

  const chips = 3 + Math.floor(random()*5)
  for (let i=0; i<chips; i++) {
    const r = between(0.38,1.2)
    rock(form==='boulders'?'dome':'plate',(i%2?1:-1)*between(4.8,9.4),between(-5.4,4.6),
      r,r*between(0.65,1.4),r*between(0.48,0.92),between(-1.5,1.5))
  }

  // Keep the two climbable ledges at human scale. Attach them to the exposed end
  // of a flank so their position follows each formation's individual footprint.
  const side = (form==='ridge' || form==='tor' ? -1 : 1)*mirror
  const flank = stones.filter(s => Math.sign(s.x)===side)
  const frontEdge = (s: Stone) => s.z + 1.14*(Math.abs(Math.cos(s.yaw))*s.rz + Math.abs(Math.sin(s.yaw))*s.rx)
  const front = flank.reduce((a,b) => frontEdge(a)>frontEdge(b) ? a : b)
  const steps = { x: side*Math.max(3,Math.abs(front.x)), z:frontEdge(front)+1.2 }
  const entryZ = Math.max(...stones.map(frontEdge),steps.z+4) + Math.max(3.1,size*4.1)
  const radius = Math.ceil(Math.max(entryZ+1, Math.hypot(steps.x,steps.z+4)+1,
    ...stones.map(s => Math.hypot(s.x,s.z)+1.2*Math.hypot(s.rx,s.rz)+Math.abs(s.lean)*s.height)))
  return { stones, steps, entryZ, radius }
}
