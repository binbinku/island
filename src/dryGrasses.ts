import * as THREE from 'three'
import { seeded } from './terrain'

export type DryGrass = 'snowTussock' | 'snowSeedgrass' | 'duneNeedlegrass' | 'sandDropseed'
type Point = [number, number, number]

export function dryGrass(kind: DryGrass, seed: number) {
  const random = seeded(seed), positions: number[] = [], colors: number[] = [], indices: number[] = []
  const winter = kind === 'snowTussock' || kind === 'snowSeedgrass'
  const tall = kind === 'snowSeedgrass' || kind === 'sandDropseed'
  const color = new THREE.Color()
  function vertex(x: number, y: number, z: number, tone: string, light: number) {
    positions.push(x,y,z)
    color.set(tone).multiplyScalar(light)
    colors.push(color.r,color.g,color.b)
    return positions.length/3-1
  }

  // A folded blade has a shaded edge and a lit ridge. Reuse that cross-section
  // for snow resting on a blade, giving the snow a visible lip in silhouette.
  function strip(points: Point[], widths: number[], tones: string[], angle: number, ridge: number) {
    const nx = -Math.sin(angle), nz = Math.cos(angle)
    let first = positions.length/3
    for (let i=0; i<points.length; i++) {
      const [x,y,z] = points[i], w = widths[i], tone = tones[i]
      vertex(x+nx*w,y,z+nz*w,tone,0.81)
      vertex(x,y+w*ridge,z,tone,1.06)
      vertex(x-nx*w,y,z-nz*w,tone,0.93)
      if (i+1 < points.length) {
        indices.push(first,first+3,first+1, first+1,first+3,first+4,
          first+1,first+4,first+2, first+2,first+4,first+5)
      }
      first += 3
    }
  }
  const lerpPoint = (a: Point,b: Point,t: number, lift: number): Point =>
    [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t+lift,a[2]+(b[2]-a[2])*t]
  function snowLip(shoulder: Point, crown: Point, tip: Point, a: number, width: number) {
    const top: Point = [crown[0],crown[1]+0.015,crown[2]]
    strip([lerpPoint(shoulder,crown,0.12,0.004),top,lerpPoint(crown,tip,0.54,0.010),lerpPoint(crown,tip,0.91,0.003)],
      [0.003,width,width*0.77,0.0015],['#b9cdd8','#f3f6f5','#e3edf1','#c3d5df'],a,0.64)
  }

  const blades = winter ? (tall ? 13 : 23) : (tall ? 20 : 32)
  const dryTips = winter ? ['#ad9a7e','#c2b198','#ac9a83'] : ['#bd9c60','#d0af6b','#aa8e54']
  for (let i=0; i<blades; i++) {
    const a = i*2.4 + random()*0.86, dx = Math.cos(a), dz = Math.sin(a)
    const r = Math.sqrt(random())*(winter ? 0.12 : 0.074)
    const x = dx*r, z = dz*r, reach = (winter ? 0.17 : 0.12)+random()*(tall ? 0.22 : 0.27)
    const height = (winter ? 0.12 : 0.10)+random()*(tall ? 0.29 : 0.19)
    const wind = winter ? 0.10+random()*0.13 : random()*0.043
    const root: Point = [x,-0.023,z]
    const shoulder: Point = [x+dx*reach*0.25+wind*0.25,height*0.82,z+dz*reach*0.25]
    const crown: Point = [x+dx*reach*0.63+wind*0.65,height,z+dz*reach*0.63]
    const end: Point = [x+dx*reach+wind,height*(tall ? 0.66 : 0.39)+random()*0.059,z+dz*reach]
    const width = (winter ? 0.010 : 0.005)+random()*(winter ? 0.011 : 0.006)
    const straw = dryTips[i%dryTips.length]
    strip([root,shoulder,crown,end],[width*0.52,width,width*0.56,0.0007],
      [winter ? '#726451' : '#635b36',winter ? '#a49177' : '#817847',straw,straw],a,0.55)
    if (winter && random() < (tall ? 0.84 : 0.94)) snowLip(shoulder,crown,end,a,width*(1.7+random()*0.90))
  }
  if (tall) {
    for (let stalk=0; stalk<(winter ? 5 : 7); stalk++) {
      const a = stalk*2.4+random(), dx = Math.cos(a), dz = Math.sin(a)
      const h = (winter ? 0.38 : 0.32)+random()*0.30, r = 0.12+random()*0.16
      const elbow: Point = [dx*r,h*0.86,dz*r]
      const head: Point = [dx*r*1.35+0.025,h,dz*r*1.35]
      strip([[dx*r*0.17,-0.02,dz*r*0.17],elbow,head],[0.006,0.004,0.0025],
        [winter ? '#68593f' : '#726342','#99845e','#b39a69'],a,0.85)
      const branches = winter ? 4 : 6
      for (let k=0; k<branches; k++) {
        const b = a+k*2.4, span = (winter ? 0.043 : 0.078)*(0.68+random()*0.67)
        const from = lerpPoint(elbow,head,(k+1)/branches,0)
        const knee: Point = [from[0]+Math.cos(b)*span*0.62,from[1]+0.025,from[2]+Math.sin(b)*span*0.62]
        const end: Point = [from[0]+Math.cos(b)*span,from[1]+(winter ? 0.006 : 0.035),from[2]+Math.sin(b)*span]
        strip([from,knee,end],[0.002,winter ? 0.012 : 0.005,0.001],['#8b7250','#b4996e','#c6ad7d'],b,0.65)
        if (winter && k%3 !== 0) snowLip(from,knee,end,b,0.016)
      }
    }
  }
  const mesh = new THREE.BufferGeometry()
  mesh.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  mesh.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  mesh.setIndex(indices)
  mesh.computeVertexNormals()
  if (winter) mesh.translate(0,tall ? -0.095 : -0.115,0)
  mesh.name = kind
  return mesh
}
