import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

function paint(mesh: THREE.BufferGeometry, tone: string) {
  const color = new THREE.Color(tone)
  const colors = new Float32Array(mesh.attributes.position.count * 3)
  for (let index = 0; index < mesh.attributes.position.count; index++) color.toArray(colors, index * 3)
  mesh.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return mesh
}

// Keep bark and branches neutral when the shared leaf-detail map is applied.
function plainWood(geometry: THREE.BufferGeometry) {
  const uv = geometry.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 2/128, 2/128)
  return geometry
}

function join(parts: THREE.BufferGeometry[]) {
  const geometry = mergeGeometries(parts)!
  parts.forEach(part => part.dispose())
  return geometry
}

type Point = [number, number, number]
function bough(base: Point, tip: Point, radius: number, endRadius: number, bark: string) {
  const start = new THREE.Vector3(...base), end = new THREE.Vector3(...tip)
  const axis = end.clone().sub(start)
  const wood = new THREE.CylinderGeometry(endRadius, radius, axis.length(), 6, 1, true).toNonIndexed()
  wood.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize()))
  const mid = start.lerp(end, 0.5)
  return paint(plainWood(wood.translate(mid.x, mid.y, mid.z)), bark)
}

function leafMass(center: Point, radii: Point, yaw: number, tone: string, detailed: boolean) {
  const shell = new THREE.IcosahedronGeometry(1, detailed ? 1 : 0)
  const p = shell.attributes.position
  const tint = new THREE.Color(tone), colors: number[] = []
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const ripple = Math.sin(7 * x + 4 * z + yaw) * Math.cos(6 * y - 3 * z)
    const radius = 1 + 0.18 * ripple
    p.setXYZ(i, x * radius, y * radius, z * radius)
    const light = 0.85 + y * 0.19 + ripple * 0.12
    colors.push(tint.r * light, tint.g * light, tint.b * light)
  }
  shell.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  shell.computeVertexNormals()
  return shell.scale(...radii).rotateY(yaw).translate(...center)
}

function leafSprays(center: Point, radius: number, height: number, angle: number, narrow: boolean, tone: string) {
  const vertices: number[] = [], uv: number[] = []
  for (let tip = 0; tip < 7; tip++) {
    const a = angle + tip*2.4, dx = Math.cos(a), dz = Math.sin(a)
    const y = center[1] + height * (0.38*Math.sin(tip*2.8) - 0.08)
    for (const side of [-1,1]) {
      const x = center[0] + dx*radius*0.58, z = center[2] + dz*radius*0.58
      const reach = radius * (0.57 + 0.12*Math.cos(a)), spread = side * radius * 0.22
      const bx = x + reach*dx - spread*dz, bz = z + reach*dz + spread*dx
      const width = radius * (narrow ? 0.066 : 0.135), drop = 0.22*height
      const root = [x,y,z], left = [(x+bx)/2-dz*width,y+0.055*height,(z+bz)/2+dx*width]
      const right = [(x+bx)/2+dz*width,y+0.085*height,(z+bz)/2-dx*width], end = [bx,y-drop,bz]
      vertices.push(...root,...left,...right,...left,...end,...right)
      uv.push(0,0.5,0.5,1,0.5,0,0.5,1,1,0.5,0.5,0)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geometry.computeVertexNormals()
  return paint(geometry,tone)
}

export type WoodlandTree = 'birch' | 'pine' | 'acacia'
export function woodlandTree(species: WoodlandTree, distant = false) {
  const birch = species === 'birch', pine = species === 'pine'
  const bark = birch ? '#d3cfb8' : pine ? '#806044' : '#695344'
  const foliage = birch ? ['#91ad58','#779a4c'] : pine ? ['#43644e','#365943'] : ['#88924c','#727f44']
  const trunkHeight = birch ? 10.8 : pine ? 12.2 : 4.5
  const radius = birch ? 0.22 : pine ? 0.36 : 0.34
  const parts = [bough([0,-0.12,0], [0,trunkHeight,0], radius, radius * 0.22, bark)]
  if (birch && !distant) {
    for (let i = 0; i < 13; i++) {
      const y = 0.55 + i * 0.64, r = radius * (1 - 0.78 * y / trunkHeight) + 0.007
      const scar = new THREE.CylinderGeometry(r, r, 0.045 + 0.015*(i%3), 7, 1, true, i*2.4, 1.9).toNonIndexed()
      parts.push(paint(plainWood(scar.translate(0,y,0)), '#615e51'))
    }
  }
  const branches = distant ? 4 : birch ? 9 : 7
  for (let i = 0; i < branches; i++) {
    const t = i / (branches - 1), angle = i * 2.4 + 0.33 * Math.sin(i * 1.97)
    const reach = (birch ? 1.7 : pine ? 2.8 : 3.65) * (1 - 0.7 * t) * (1 + 0.13*Math.sin(i*3.9))
    const x = Math.cos(angle) * reach, z = Math.sin(angle) * reach
    const y = birch ? 5.2 + 5.6*t : pine ? 7.4 + 5.4*t : 4.4 + 2.1*t
    const joint: Point = [x*0.54, y - (pine ? 0.22 : 0.8), z*0.54]
    const tip: Point = [x,y,z]
    if (!distant || !birch) {
      parts.push(bough([0,Math.min(trunkHeight, y - (pine ? 1.5 : 3.3)),0], joint, radius*0.57, radius*0.35,bark))
      parts.push(bough(joint,tip,radius*0.35,0.045,bark))
    }
    const width = (birch ? 1.23 : pine ? 1.92 : 2.1) * (1 - 0.26*t)
    const thickness = birch ? 1.9 : pine ? 1.03 : 0.76
    parts.push(leafMass(tip,[width,thickness,width*0.89],angle,foliage[i%2],!distant))
    if (!distant) {
      const fringe: Point = [x + 0.64*width*Math.cos(angle+0.7), y - thickness*0.35, z + 0.64*width*Math.sin(angle+0.7)]
      parts.push(leafMass(fringe,[width*0.72,thickness*0.82,width*0.65],angle+1,foliage[(i+1)%2],false))
      parts.push(leafSprays(fringe,width*0.83,thickness,angle,pine,foliage[i%2]))
    }
  }
  return join(parts)
}

export type Shrub = 'hazel' | 'willow' | 'juniper'
export function shrubClump(species: Shrub, distant = false) {
  const willow = species === 'willow', juniper = species === 'juniper'
  const tones = willow ? ['#889c68','#9baa73'] : juniper ? ['#526e63','#688275'] : ['#526f3a','#6f8749']
  const branches = distant ? 3 : willow ? 13 : 9
  const parts: THREE.BufferGeometry[] = []
  for (let i = 0; i < branches; i++) {
    const angle = i * 2.4
    const reach = (juniper ? 1.35 : 0.88) * Math.sqrt((i+0.5)/branches)
    const x = reach*Math.cos(angle), z = reach*Math.sin(angle)
    const y = (willow ? 1.45 : juniper ? 0.38 : 0.92) * (1.12 - 0.32*i/branches + 0.18*Math.sin(i*4.3))
    if (!distant) parts.push(bough([x*0.13,-0.05,z*0.13],[x,y,z],willow ? 0.025 : 0.042,0.012,'#756347'))
    const width = (willow ? 0.25 : juniper ? 0.66 : 0.55) * (distant ? 1.4 : 1)
    const thickness = willow ? 0.61 : juniper ? 0.27 : 0.49
    parts.push(leafMass([x,y,z],[width,thickness,width*0.81],angle,tones[i%2],false))
    if (!distant) parts.push(leafSprays([x,y,z],width*1.23,thickness,angle,willow || juniper,tones[(i+1)%2]))
  }
  return join(parts)
}

// Loaded spruce boughs sag towards their tips. Their upper surfaces carry a
// continuous mantle of snow while needles remain visible under each skirt.
function winterFirCrown(distant: boolean) {
  const positions: number[] = [], colors: number[] = [], uvs: number[] = [], indices: number[] = []
  const tint = new THREE.Color(), shades = ['#49615f','#9fb6c5','#dfebef','#f0f5f6']
  const tiers = distant ? 4 : 6, sides = distant ? 6 : 8
  // Distance along the bough, half-width and thickness at each cross-section.
  const sections = [[0.01,0.09,0.10],[0.32,0.47,0.46],[0.70,0.39,0.36],[0.93,0.20,0.22],[1.04,0.014,0.026]]
  for (let tier=0; tier<tiers; tier++) {
    const t = tier/(tiers-1), arms = (distant ? 6 : 8)-Math.round(3*t)
    const radius = 2.8-2.13*t, base = 1.75+7.6*t
    for (let arm=0; arm<arms; arm++) {
      const a = tier*2.4+arm*Math.PI*2/arms, dx = Math.cos(a), dz = Math.sin(a)
      const reach = radius*(1+0.12*Math.sin(arm*4.3+tier))
      const sag = (1.6-0.84*t)*(1+0.14*Math.cos(a*2.1))
      const first = positions.length/3
      for (const [ring,[along,span,thickness]] of sections.entries()) {
        const width = span*radius, depth = thickness*(1-0.45*t)
        const y = base+sag*(1.08-along)-0.16*along*along+0.13*Math.sin(a)
        const bend = Math.sin(along*2.6+a)*0.13*radius*along
        for (let side=0; side<sides; side++) {
          const theta = side/sides*Math.PI*2
          const up = Math.sin(theta), across = Math.cos(theta)*width+bend
          positions.push(dx*along*reach-dz*across,y+depth*up,dz*along*reach+dx*across)
          uvs.push(along,side/sides)
          const rim = up+0.15*Math.cos(a*3.7+ring)
          tint.set(shades[rim < -0.55 ? 0 : rim < -0.09 ? 1 : rim < 0.49 ? 2 : 3])
          tint.multiplyScalar(0.96+0.05*along).toArray(colors,colors.length)
          if (ring<4) {
            const i = first+ring*sides+side, j = first+ring*sides+(side+1)%sides
            indices.push(i,i+sides,j, j,i+sides,j+sides)
          }
        }
      }
      // Close the drooping outer tip.
      for (let side=1; side<sides-1; side++) indices.push(first+4*sides,first+4*sides+side+1,first+4*sides+side)
    }
  }
  const crown = new THREE.BufferGeometry()
  crown.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  crown.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  crown.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2))
  crown.setIndex(indices)
  crown.computeVertexNormals()
  return crown
}

export function fir(snowy: boolean, distant = false) {
  const sides = distant ? 5 : 11
  const parts = [paint(new THREE.CylinderGeometry(0.14, 0.38, 8, sides).translate(0, 4, 0), '#635347')]
  if (snowy) {
    parts.push(winterFirCrown(distant))
    const leader = new THREE.ConeGeometry(0.43,1.55,distant ? 5 : 8).translate(0,10.48,0)
    parts.push(paint(leader,'#e5eff1'))
    return join(parts)
  }
  const layers = distant ? 3 : 6
  for (let layer = 0; layer < layers; layer++) {
    const progress = layer / layers
    const radius = 2.65 * (1 - progress * 0.84)
    const base = 1.6 + 8.5 * progress
    const length = (distant ? 5.7 : 4.0) - progress * 1.1
    const skirt = new THREE.ConeGeometry(radius, length, sides, 2)
    const points = skirt.attributes.position
    for (let index = 0; index < points.count; index++) {
      const angle = Math.atan2(points.getX(index), points.getZ(index))
      const shear = 1 + 0.11 * Math.cos(angle * 3 + layer)
      points.setXYZ(index, points.getX(index) * shear, points.getY(index) - (points.getY(index) < 0 ? 0.24 * Math.cos(angle * 4) : 0), points.getZ(index) * shear)
    }
    skirt.rotateY(layer * 1.27).translate(0, base + length / 2, 0)
    skirt.computeVertexNormals()
    parts.push(paint(skirt, layer % 2 ? '#365845' : '#284c3c'))
  }
  return join(parts)
}

export function cactus() {
  function stem(radius: number, length: number) {
    return new THREE.CapsuleGeometry(radius, length, 3, 9).toNonIndexed()
  }
  const parts = [paint(stem(0.26, 2.45).translate(0, 1.48, 0), '#6a8653')]
  for (const side of [-1, 1]) {
    const base = side === 1 ? 1.24 : 0.79
    parts.push(paint(stem(0.14, 0.52).rotateZ(side * -1.23).translate(side * 0.35, base, 0), '#5e794d'))
    parts.push(paint(stem(0.15, 0.72).translate(side * 0.61, base + 0.46, 0), '#74905a'))
  }
  return join(parts)
}

export function oasisPalm() {
  const trunk = new THREE.CylinderGeometry(0.15, 0.29, 6.7, 8, 6).translate(0, 3.35, 0)
  const points = trunk.attributes.position
  for (let index = 0; index < points.count; index++) {
    points.setX(index, points.getX(index) + (points.getY(index) / 6.7) ** 2 * 0.65)
  }
  trunk.computeVertexNormals()
  const parts = [paint(trunk, '#82674b')]
  for (let frond = 0; frond < 13; frond++) {
    const vertices: number[] = [], indices: number[] = []
    const radius = frond < 9 ? 3.9 : 2.45
    for (let blade = 0; blade <= 16; blade++) {
      const along = blade / 16, rise = Math.sin(along * 2.65) * (frond < 9 ? 1.5 : 2.7) - along * along
      const width = (0.07 + Math.sin(Math.PI * along) * 0.69) * (blade % 2 ? 0.68 : 1)
      vertices.push(along * radius + width * 0.34, rise - width * 0.48, -width,
        along * radius, rise, 0, along * radius + width * 0.34, rise - width * 0.48, width)
      const start = blade * 3
      if (blade < 16) indices.push(start, start+1, start+3, start+1, start+4, start+3,
        start+1, start+2, start+4, start+2, start+5, start+4)
    }
    const leaf = new THREE.BufferGeometry()
    leaf.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    leaf.setIndex(indices)
    leaf.computeVertexNormals()
    leaf.rotateY(frond * 2.4).translate(0.65, 6.6, 0)
    parts.push(paint(leaf, frond % 3 ? '#5f8743' : '#8f9e50'))
  }
  trunk.deleteAttribute('uv')
  return join(parts)
}

export function dryShrub(distant = false) {
  if (distant) return leafMass([0,0.38,0],[0.83,0.39,0.72],0,'#96905c',false)
  const parts: THREE.BufferGeometry[] = []
  for (let branch = 0; branch < 8; branch++) {
    const angle = branch * 2.4
    const length = 0.48 + 0.23 * Math.sin(branch * 4.1)
    const stem = new THREE.CylinderGeometry(0.018, 0.055, length, 4).toNonIndexed()
    stem.translate(0, length / 2, 0).rotateZ(-0.9).rotateY(angle)
    parts.push(paint(stem, '#765b3c'))
    const leaves = new THREE.IcosahedronGeometry(0.32, 0).scale(1.35, 0.6, 0.75)
    leaves.translate(length * 0.78, length * 0.70, 0).rotateY(angle)
    parts.push(paint(leaves, branch % 2 ? '#969058' : '#827947'))
  }
  return join(parts)
}
