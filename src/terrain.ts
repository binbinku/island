import * as THREE from 'three'
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js'
import { mineralMaps } from './materials'
import { createMeadowSurface, meadowColorFragment } from './meadowSurface'
import { landArea } from './mapArea'
import { sampleBiome, type Biome } from './biomes'
import { basinAt, basinRadius, inlandRelief } from './landforms'
import { acrossAt, carveRiver, channelAt, groundStep, riverLevel, stationAt } from './river'
import { mainlandCoast, offshoreCoast } from './coast'
import { apron, footprint, places, runway, type Plot } from './places'

const noise = new ImprovedNoise()
export const mainIslandSpan = 6000
export const span = 7500
const cells = span / groundStep
const stride = cells + 1
export const step = span / cells
const samples = new Float32Array(stride * stride)
const clamp = THREE.MathUtils.clamp
export function smooth(low: number, high: number, value: number) {
  const fraction = clamp((value - low) / (high - low), 0, 1)
  return fraction * fraction * (3 - 2 * fraction)
}
export function seeded(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
export const grain = (east: number, north: number, scale: number) =>
  noise.noise(east * scale + 37.1, north * scale + 9.3, 14.71)

function relief(east: number, north: number) {
  const warp = grain(east, north, 0.0025) * 80
  const warpZ = grain(north - 410, east + 380, 0.0031) * 85
  const x = east + warp, z = north + warpZ
  let coast = mainlandCoast(x, z)
  if (Math.max(Math.abs(x), Math.abs(z)) > 2250) coast = offshoreCoast(x, z, coast)
  coast += grain(east, north, 0.012) * 29 + grain(east, north, 0.027) * 10
  if (coast < 0) {
    return Math.max(-46, coast * (0.12 + 0.37 * smooth(14, 100, -coast))
      + grain(east, north, 0.042) * smooth(0, 20, -coast) * 1.9)
  }
  const beach = 0.148 * Math.min(coast, 85)
  const plains = 18 + grain(east, north, 0.0011) * 16 + grain(east, north, 0.0035) * 4
  const ground = beach + 3 * (1 - Math.exp(-Math.max(0, coast - 85) / 90)) + smooth(85, 480, coast) * plains
  return inlandRelief(east, north, ground, warp)
}

// Build the banks from the actual waterline on the height grid. Overlapping
// profiles take the lower height, so the inside of a meander grades smoothly too.
function gradeBanks(wetVertices: number[], clearance: Float32Array) {
  const ceiling = new Float32Array(samples.length).fill(Infinity)
  const toeGrade = 0.07, curvature = 0.00085, rounding = 3
  let summit = 0
  for (const height of samples) summit = Math.max(summit, height)

  function limitBankHeight(x: number, z: number, level: number) {
    // Beyond this distance the profile is above even the highest terrain.
    const radius = (Math.sqrt(toeGrade ** 2 + 4 * curvature * (summit + rounding - level)) - toeGrade) / (2 * curvature * step)
    for (let row = Math.max(0, Math.ceil(z - radius)); row <= Math.min(cells, z + radius); row++) {
      const dz2 = (row - z) ** 2, halfWidth = Math.sqrt(radius ** 2 - dz2)
      const end = Math.min(cells, Math.floor(x + halfWidth))
      for (let col = Math.max(0, Math.ceil(x - halfWidth)); col <= end; col++) {
        const i = row * stride + col
        const distanceSq = ((col - x) ** 2 + dz2) * step ** 2
        const bank = level + toeGrade * Math.sqrt(distanceSq) + curvature * distanceSq
        if (bank < ceiling[i]) ceiling[i] = bank
      }
    }
  }

  for (const index of wetVertices) {
    const col = index % stride, row = Math.floor(index / stride)
    const water = samples[index] - clearance[index]
    const river = channelAt(col * step - span / 2, row * step - span / 2)?.river
    for (const offset of [-1, 1, -stride, stride]) {
      const next = index + offset
      if (clearance[next] <= 0) continue
      // Interpolate the crossing along the terrain edge, including river fall.
      const nextCol = next % stride, nextRow = Math.floor(next / stride)
      const nextLevel = river ? riverLevel(river, stationAt(river, nextCol * step - span / 2, nextRow * step - span / 2)) : water
      const dryHeight = samples[next] - nextLevel
      if (dryHeight <= 0) continue
      const t = -clearance[index] / (dryHeight - clearance[index])
      const x = col + t * (nextCol - col), z = row + t * (nextRow - row)
      limitBankHeight(x, z, THREE.MathUtils.lerp(water, nextLevel, t))
    }
  }
  for (let i = 0; i < samples.length; i++) {
    const ground = samples[i]
    // Protect the shallow lip of the bank where an upstream and a downstream
    // profile overlap. Beyond it, round off the join with the original terrain.
    const level = ground - clearance[i]
    const bank = Math.max(ceiling[i], level + 0.25)
    if (clearance[i] <= 0 || ground + rounding <= bank) continue
    const join = Math.min(rounding, bank - level)
    const blend = Math.max(0, join - Math.abs(ground - bank))
    samples[i] = Math.min(ground, bank) - blend ** 2 / (4 * join)
    clearance[i] = samples[i] - level
  }
}

function generateTerrain() {
  const shorelineOffset = 1.75
  const clearance = new Float32Array(samples.length)
  const inlandWet: number[] = []
  for (let row = 0; row <= cells; row++) {
    const south = row * step - span / 2
    for (let col = 0; col <= cells; col++) {
      const east = col * step - span / 2, index = row * stride + col
      const ground = relief(east, south) + shorelineOffset
      const section = channelAt(east, south)
      samples[index] = carveRiver(east, south, ground, section)
      const lake = basinAt(east, south)
      const level = section?.level ?? lake?.level ?? 0
      clearance[index] = samples[index] - level
      // Follow the channel through its tidal reach without grading the open coast.
      if (clearance[index] >= 0) continue
      const inChannel = section && (stationAt(section.river, east, south) < section.river.tidalStart ||
        Math.abs(acrossAt(section.river, east, south) - section.center) < section.width * section.scale + step)
      if (lake || inChannel) inlandWet.push(index)
    }
  }
  gradeBanks(inlandWet, clearance)
  // Grade inland construction pads. Work on the same heightfield used by
  // the rendered triangles, footsteps, field map and teleportation.
  const pads: { bounds: Plot; level: number }[] = []
  for (const site of places) {
    if (site.kind === 'airfield') {
      const level = heightAt(apron.x,apron.z)
      pads.push({ bounds:runway, level }, { bounds:{ ...apron, width:apron.width+60, depth:apron.depth+68 }, level })
      for (const b of site.buildings) pads.push({ bounds:footprint(b), level })
    } else {
      for (const b of [...site.buildings].sort((a,b) => Number(!!a.interior)-Number(!!b.interior))) {
        pads.push({ bounds:footprint(b), level:heightAt(b.x,b.z) })
      }
    }
  }
  for (const { bounds: p, level } of pads) {
    const reachX = p.width/2 + step*3, reachZ = p.depth/2 + step*3
    for (let row = Math.ceil((p.z-reachZ+span/2)/step); row <= (p.z+reachZ+span/2)/step; row++) {
      for (let col = Math.ceil((p.x-reachX+span/2)/step); col <= (p.x+reachX+span/2)/step; col++) {
        const distance = Math.max(Math.abs(col*step-span/2-p.x)-p.width/2, Math.abs(row*step-span/2-p.z)-p.depth/2)
        const i = row*stride+col, previous = samples[i]
        samples[i] = THREE.MathUtils.lerp(level,previous,smooth(step,step*3,distance))
        clearance[i] += samples[i]-previous
      }
    }
  }
  return landArea(clearance, cells, step, 0)
}

export const landAreaM2 = generateTerrain()
function findSouthBay() {
  const east = -180
  for (let south = 2700; south > 1200; south -= 2) {
    if (heightAt(east, south) >= 2) return { east, south }
  }
  throw new Error('South bay beach not found')
}
export const southBay = findSouthBay()

function interpolateGrid(east: number, north: number, values: Float32Array, channels: number, channel: number) {
  const col = clamp((east + span / 2) / step, 0, cells - 0.00001)
  const row = clamp((north + span / 2) / step, 0, cells - 0.00001)
  const first = (Math.floor(row) * stride + Math.floor(col)) * channels + channel
  const across = col % 1
  const down = row % 1
  const top = values[first]
  const bottom = values[first + (stride + 1) * channels]
  return across + down <= 1
    ? top + across * (values[first + channels] - top) + down * (values[first + stride * channels] - top)
    : bottom + (1 - across) * (values[first + stride * channels] - bottom) + (1 - down) * (values[first + channels] - bottom)
}
export function heightAt(east: number, north: number) {
  return interpolateGrid(east, north, samples, 1, 0)
}
export const slopeAt = (east: number, north: number) => Math.hypot(
  heightAt(east + 1, north) - heightAt(east - 1, north),
  heightAt(east, north + 1) - heightAt(east, north - 1),
) / 2

export function lakeAt(east: number, south: number, bed = heightAt(east, south)) {
  const lake = basinAt(east, south)
  return lake && bed < lake.level ? lake : undefined
}

export function inlandWaterAt(east: number, south: number, bed = heightAt(east, south)) {
  const lake = lakeAt(east, south, bed)
  if (lake) return lake
  const section = channelAt(east, south)
  if (!section) return
  const r = section.river, station = stationAt(r,east,south)
  if (station >= r.tidalStart) return
  const row = Math.floor(station / step) * step
  const level = THREE.MathUtils.lerp(riverLevel(r,row), riverLevel(r,row + step), (station - row) / step)
  if (bed < level) return { kind: r.kind, name: r.name, level }
}

export function surfaceHeightAt(east: number, south: number) {
  const bed = heightAt(east, south)
  return inlandWaterAt(east, south, bed)?.level ?? bed
}

export function elevationMap() {
  const bytes = Uint8Array.from(samples, elevation => Math.round(clamp((elevation + 48) / 64, 0, 1) * 255))
  const texture = new THREE.DataTexture(bytes, stride, stride, THREE.RedFormat)
  texture.magFilter = texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return { texture, uvScale: cells / (stride * span) }
}

export function createTerrain() {
  const meadowSurface = createMeadowSurface(seeded(2547))
  const geometry = new THREE.PlaneGeometry(span, span, cells, cells).rotateX(-Math.PI / 2)
  const positions = geometry.attributes.position
  const colors = new Float32Array(positions.count * 3)
  const surfaceMix = new Float32Array(positions.count * 3)
  const sand = new THREE.Color('#e3cc95')
  const wet = new THREE.Color('#a4976c')
  const grass = new THREE.Color('#728448')
  const forest = new THREE.Color('#485f34')
  const stone = new THREE.Color('#77786a')
  const lightRock = new THREE.Color('#a89880')
  const color = new THREE.Color()
  const other = new THREE.Color()
  const desertSand = new THREE.Color('#dfb177'), sandstone = new THREE.Color('#ae7350')
  const powder = new THREE.Color('#e1eaf0'), granite = new THREE.Color('#74808a')
  const meadow = new THREE.Color('#819859'), dampSand = new THREE.Color('#aeab74')
  const dryGrass = new THREE.Color('#b39f66'), tundra = new THREE.Color('#878971')
  const riverGravel = new THREE.Color('#948c75')
  const drySurface = new THREE.Color(), coldSurface = new THREE.Color()
  for (let index = 0; index < positions.count; index++) {
    const east = positions.getX(index), north = positions.getZ(index), height = samples[index]
    const patches = grain(east, north, 0.053)
    const grade = slopeAt(east, north)
    const biome = sampleBiome(east, north, height)
    const inland = smooth(0.6, 3.8, height)
    const rock = smooth(0.32, 0.98, grade + patches * 0.18)
    const snowCover = 1 - smooth(0.59, 1.32, grade + patches * 0.32)
    const sandAmount = biome.desert * inland * (1 - rock)
    const snowAmount = biome.snow * inland * snowCover
    const mixIndex = index * 3
    surfaceMix[mixIndex] = sandAmount
    surfaceMix[mixIndex + 1] = snowAmount
    let meadowWeight = biome.temperate * smooth(2.6, 5.6, height + patches) * (1 - rock)
    positions.setY(index, height)
    color.copy(wet).lerp(sand, smooth(0.2, 1.35, height))
      .lerp(other.copy(grass).lerp(forest, smooth(6, 22, height) * 0.86), smooth(2, 5.2, height + patches * 3))
      .lerp(other.copy(stone).lerp(lightRock, 0.5 + patches * 0.7),
        Math.max(smooth(0.56, 1.28, grade), smooth(246, 351, height + patches * 27)) * smooth(2, 7, height))
    color.lerp(dryGrass, 3.6 * biome.desert * biome.temperate * inland * (1 - rock))
      .lerp(tundra, 3.4 * biome.snow * biome.temperate * inland * (1 - rock))
    drySurface.copy(desertSand).lerp(sandstone, rock * 0.83 + 0.12)
    coldSurface.copy(granite).lerp(powder, snowCover)
    color.multiplyScalar(1 - inland * (biome.desert + biome.snow))
      .add(drySurface.multiplyScalar(inland * biome.desert))
      .add(coldSurface.multiplyScalar(inland * biome.snow))
      .multiplyScalar(0.94 + 0.2 * patches + 0.13 * grain(east, north, 0.16))
    const basin = basinAt(east, north)
    if (basin && basin.kind !== 'ice') {
      const bank = 1 - smooth(1.04, basin.kind === 'oasis' ? 1.48 : 1.22, basinRadius(basin, east, north))
      other.copy(dampSand).lerp(meadow, smooth(0.1, 2.6, height - basin.level + patches * 0.45))
      color.lerp(other, bank * 0.9)
      surfaceMix[mixIndex] *= 1 - bank
    }
    if (basin) meadowWeight *= smooth(0.2, 1.1, height - basin.level)
    const channel = channelAt(east, north)
    if (channel && stationAt(channel.river,east,north) < channel.river.tidalStart) {
      const bank = 1 - smooth(0.3, 2.1, height - channel.level)
      color.lerp(riverGravel, bank * (0.79 + 0.12 * patches))
      surfaceMix[mixIndex] *= 1 - bank
      meadowWeight *= 1 - bank
    }
    surfaceMix[mixIndex + 2] = meadowWeight
    color.toArray(colors, index * 3)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geometry.setAttribute('surfaceMix', new THREE.BufferAttribute(surfaceMix, 3))
  geometry.computeVertexNormals()
  const maps = mineralMaps(span / 23)
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 1, ...maps })
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec3 surfaceMix; varying vec3 climateSurface; varying vec3 groundPos;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ngroundPos = position; climateSurface = surfaceMix;')
    shader.uniforms.strata = { value: maps.roughnessMap }
    shader.uniforms.meadowPatches = { value: meadowSurface.patches }
    shader.uniforms.meadowDetail = { value: meadowSurface.detail }
    shader.fragmentShader = 'varying vec3 climateSurface; varying vec3 groundPos; uniform sampler2D strata, meadowPatches, meadowDetail;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float ridge = smoothstep(6.0, 32.0, groundPos.y);
      vec2 mineralUV = (groundPos.xz + vec2(0.45,0.85)*groundPos.y) * 0.036;
      float veins = texture2D(strata,mineralUV).r * texture2D(strata,mineralUV*0.37).r;
      diffuseColor.rgb *= mix(mix(0.88+0.21*veins, 0.44+veins*0.88,ridge), 1.0, max(climateSurface.x,climateSurface.y));
      float sandPhase = dot(groundPos.xz,vec2(6.1,12.4)) + 2.8*sin(groundPos.x*0.83 + groundPos.z*0.27) + 5.0*veins;
      float ripple = cos(sandPhase) * (1.0 - smoothstep(0.4,2.8,fwidth(sandPhase))) * climateSurface.x;
      diffuseColor.rgb *= 1.0 + 0.045*ripple;
      vec3 cell = floor(groundPos * 5.0);
      float grit = fract(sin(dot(mod(cell, 149.0), vec3(12.989, 78.233, 18.41))) * 4375.85);
      diffuseColor.rgb *= 1.0 + (grit - 0.5) * 0.13 * (1.0-climateSurface.y) * (1.0 - smoothstep(0.05, 0.6, fwidth(groundPos.x) + fwidth(groundPos.z)));
      vec2 snowSlope = vec2(0.0);
      if (climateSurface.y > 0.001) {
        vec2 p = groundPos.xz;
        // Broad wind-packed ridges taper into softer, blue-grey hollows.
        vec2 wind = vec2(0.85,0.53), crosswind = vec2(-wind.y,wind.x);
        vec2 warp = texture2D(meadowPatches,p/125.0).rg;
        vec2 uv = vec2(dot(p,wind)/83.0,dot(p,crosswind)/25.0) + warp*0.21;
        float bank = texture2D(meadowPatches,uv).r;
        float crest = smoothstep(0.24,0.74,bank);
        vec3 powder = mix(vec3(0.78,0.89,1.03),vec3(1.11,1.09,1.06),crest);
        diffuseColor.rgb *= mix(vec3(1.0),powder,climateSurface.y);
        vec2 relief = bank - vec2(texture2D(meadowPatches,uv+vec2(0.006,0.0)).r,
                                  texture2D(meadowPatches,uv+vec2(0.0,0.008)).r);
        vec2 slope = wind*relief.x*0.28 + crosswind*relief.y*0.63;
        snowSlope = vec2(slope.x,-slope.y)*climateSurface.y;
      }
      ${meadowColorFragment}
    `).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor,0.94,climateSurface.x),0.78,climateSurface.y) * mix(0.42,1.0,smoothstep(0.2,1.6,groundPos.y));')
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * (1.0 - 0.78 * climateSurface.x - 0.90 * climateSurface.y) * (1.0 - 0.7 * meadow); mapN.xy += vec2(0.11,-0.21)*ripple + snowSlope;'))
  }
  const terrain = new THREE.Mesh(geometry, material)
  terrain.receiveShadow = terrain.castShadow = true
  return Object.assign(terrain, {
    meadowSurface,
    meadowWeightAt: (x: number, z: number) => interpolateGrid(x, z, surfaceMix, 3, 2),
    groundCoverBiomeAt(x: number, z: number, roll: number): Biome | undefined {
      // Use the rendered triangle's sand, snow and meadow weights. Thin out
      // green meadow plants where a snowfield or sand sheet takes over.
      const sand = interpolateGrid(x,z,surfaceMix,3,0)
      if (roll < sand) return 'desert'
      const snow = interpolateGrid(x,z,surfaceMix,3,1)
      if (roll < sand+snow) return 'snow'
      const grass = interpolateGrid(x,z,surfaceMix,3,2) * (1-smooth(0.34,0.79,Math.max(sand,snow)))
      if (roll < sand+snow+grass) return 'temperate'
    },
  })
}
