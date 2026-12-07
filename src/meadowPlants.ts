import * as THREE from 'three'
import { seeded } from './terrain'
import { dryGrass } from './dryGrasses'

export const plantIndex = { fescue: 0, bentgrass: 1, oats: 2, daisy: 3, buttercup: 4, sage: 5,
  snowTussock: 6, snowSeedgrass: 7, duneNeedlegrass: 8, sandDropseed: 9 } as const
export type MeadowPlant = keyof typeof plantIndex
export const plantKinds = Object.keys(plantIndex) as MeadowPlant[]
type Point = [number, number, number]

export function meadowPlant(kind: MeadowPlant) {
  const seed = 13411 + plantIndex[kind] * 753
  if (kind === 'snowTussock' || kind === 'snowSeedgrass' || kind === 'duneNeedlegrass' || kind === 'sandDropseed') {
    return dryGrass(kind,seed)
  }
  const random = seeded(seed)
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const color = new THREE.Color()
  function vertex(p: Point, tone: string, light = 1) {
    positions.push(...p)
    color.set(tone).multiplyScalar(light)
    colors.push(color.r, color.g, color.b)
    return positions.length / 3 - 1
  }
  function ribbon(root: Point, middle: Point, tip: Point, angle: number, width: number, base: string, leaf: string) {
    const dx = -Math.sin(angle)*width, dz = Math.cos(angle)*width
    const edge = (p: Point, side: number, tone: string, light: number) =>
      vertex([p[0]+dx*side,p[1],p[2]+dz*side], tone, light)
    const a = edge(root, -0.62, base, 0.72), b = edge(root, 0.62, base, 0.83)
    const c = edge(middle, -1, leaf, 0.88), d = edge(middle, 1, leaf, 1)
    indices.push(a,b,c, c,b,d, c,d,vertex(tip,leaf,1.08))
  }
  function stem(root: Point, tip: Point, width: number, tone: string) {
    // Two faces keep the slender stem visible from any bearing.
    for (const a of [0, Math.PI/2]) {
      const dx = Math.cos(a)*width, dz = Math.sin(a)*width
      const i = vertex([root[0]-dx,root[1],root[2]-dz], tone, 0.75)
      vertex([root[0]+dx,root[1],root[2]+dz], tone)
      vertex([tip[0]-dx*0.5,tip[1],tip[2]-dz*0.5], tone)
      vertex([tip[0]+dx*0.5,tip[1],tip[2]+dz*0.5], tone)
      indices.push(i,i+1,i+2, i+2,i+1,i+3)
    }
  }
  function flower(x: number, y: number, z: number, daisy: boolean) {
    const petals = daisy ? 8 : 5, radius = (daisy ? 0.047 : 0.039)*(0.82+random()*0.35)
    const tone = daisy ? '#fff4dd' : '#ffc638', turn = random()*6.28
    const tiltX = (random()-0.5)*1.1, tiltZ = (random()-0.5)*1.1
    const point = (dx: number, dz: number, lift: number): Point => [x+dx,y+dx*tiltX+dz*tiltZ+lift,z+dz]
    const centre = vertex(point(0,0,radius*0.24), '#e59f2b')
    const rim: number[] = []
    for (let i=0; i<petals; i++) {
      const angle = turn+i*Math.PI*2/petals, dx = Math.cos(angle)*radius, dz = Math.sin(angle)*radius
      const w = daisy ? 0.22 : 0.40
      rim.push(vertex(point(dx*0.28,dz*0.28,radius*0.13), '#efb539'))
      const root = vertex(point(dx*0.17,dz*0.17,0), daisy ? '#d7cfaf' : '#e69819')
      const left = vertex(point(dx*0.73-dz*w,dz*0.73+dx*w,radius*0.09),tone)
      const tip = vertex(point(dx,dz,radius*(daisy ? 0.04 : 0.32)),tone)
      const right = vertex(point(dx*0.73+dz*w,dz*0.73-dx*w,radius*0.09),tone)
      indices.push(root,left,right, left,tip,right)
    }
    for (let i=0; i<petals; i++) indices.push(centre,rim[(i+1)%petals],rim[i])
  }

  const short = kind === 'fescue', arching = kind === 'bentgrass', oat = kind === 'oats'
  const base = short ? '#486434' : oat ? '#67733b' : '#456635'
  const tip = short ? '#899d50' : oat ? '#b8a15b' : '#96a957'
  const blades = short ? 20 : arching ? 19 : 12
  for (let b=0; b<blades; b++) {
    const a = b*2.4+random()*0.95, dx = Math.cos(a), dz = Math.sin(a), t = random()
    const offset = Math.sqrt(random())*(short ? 0.27 : 0.17)
    const x = dx*offset, z = dz*offset
    const h = (short ? 0.13 : 0.25) + t*(short ? 0.16 : 0.32)
    const reach = (arching ? 0.29 : short ? 0.14 : 0.08) + random()*0.19
    ribbon([x,-0.024,z], [x+dx*reach*0.34,h*0.78,z+dz*reach*0.34],
      [x+dx*reach,h*(arching ? 0.62 : 0.96),z+dz*reach], a, (short ? 0.009 : 0.015)*(0.65+random()),base,tip)
  }
  if (!short && !arching) {
    const count = oat ? 4 : kind === 'sage' ? 4 : 7
    for (let n=0; n<count; n++) {
      const a = n*2.4+random(), r = 0.12+random()*0.22, dx = Math.cos(a), dz = Math.sin(a)
      const x = dx*r, z = dz*r, y = (kind === 'buttercup' ? 0.33 : 0.49)+random()*0.26
      stem([x*0.48,-0.014,z*0.48],[x,y,z],oat ? 0.004 : 0.005, oat ? '#9f9557' : '#638047')
      ribbon([x*0.75,y*0.45,z*0.75],[x+dx*0.04,y*0.57,z+dz*0.04],
        [x+dx*0.11,y*0.62,z+dz*0.11],a,0.016,base,'#7e944d')
      if (kind === 'daisy' || kind === 'buttercup') flower(x,y,z,kind === 'daisy')
      else {
        // Paired oat spikelets hang outward; sage has stacked violet whorls.
        const tiers = oat ? 4 : 6, reach = oat ? 0.078 : 0.046
        for (let j=0; j<tiers; j++) {
          const level = y-0.016-j*(oat ? 0.024 : 0.022), size = reach*(0.52+0.48*j/tiers)
          const sides = oat ? 2 : 3
          for (let s=0; s<sides; s++) {
            const turn = a+j*1.8+s*2*Math.PI/sides, ex = Math.cos(turn)*size, ez = Math.sin(turn)*size
            ribbon([x,level,z],[x+ex*0.55,level+0.013,z+ez*0.55],
              [x+ex,level+(oat ? -0.013 : 0.028),z+ez],turn,oat ? 0.009 : 0.017,
              oat ? '#b4a263' : '#795699', oat ? '#d8bc77' : j%2 ? '#b894d1' : '#a483c3')
          }
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.name = kind
  return geometry
}
