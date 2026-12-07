import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js'
import { MathUtils } from 'three'
import { acrossAt, rivers, riverCenter, stationAt } from './river'

export const biomeNames = { temperate: '温带', desert: '沙漠', snow: '雪地' } as const
export type Biome = keyof typeof biomeNames
const climateNoise = new ImprovedNoise()

function region(east: number, south: number, x: number, z: number, width: number, length: number) {
  const dx = (east - x) / width, dz = (south - z) / length
  return 1 - MathUtils.smoothstep(dx * dx + dz * dz, 0, 1)
}

export function sampleBiome(east: number, south: number, elevation: number) {
  const x = east + 680 * climateNoise.noise(east / 1150, south / 1150, 3.71)
  const z = south + 760 * climateNoise.noise(east / 1390, south / 1390, 8.37)
  const foothills = Math.max(0, elevation - 22)
  const local = climateNoise.noise(east / 85, south / 85, 21.6)
  const cold = -z + foothills * 4.1 + 490 * climateNoise.noise(x / 430, z / 430, 14.73) + 95 * local
    + 790 * region(x, z, -1910, -970, 1130, 1380)
    + 670 * region(x, z, 540, -1100, 880, 1190)
    - 610 * region(x, z, 1770, -1450, 790, 1200)
  const snow = MathUtils.smoothstep(cold, 1030, 1940)
  let floodplain = 0
  for (const r of rivers) {
    const station = stationAt(r,east,south)
    if (station < r.start || station > r.end) continue
    const distance = Math.abs(acrossAt(r,east,south) - riverCenter(r,station))
    const moisture = (1 - MathUtils.smoothstep(distance, 65, 540)) * MathUtils.smoothstep(station, r.start, r.start + 240)
      * (1 - MathUtils.smoothstep(station, r.tidalStart, r.end))
    floodplain = Math.max(floodplain, moisture)
  }
  const aridity = x + z * 0.28 - foothills * 1.4 - 590 * floodplain
    + 550 * climateNoise.noise(x / 510, z / 510, 7.25) - 100 * local
    + 720 * region(x, z, 780, -400, 1300, 1000)
    - 660 * region(x, z, 840, 1340, 950, 720)
  const desert = MathUtils.smoothstep(aridity, 490, 1480) * (1 - MathUtils.smoothstep(cold, 840, 1800))
  return { temperate: 1 - snow - desert, desert, snow }
}

export function dominantBiome(weights: ReturnType<typeof sampleBiome>, previous?: Biome): Biome {
  const warm = weights.desert > weights.temperate ? 'desert' : 'temperate'
  const dominant = weights.snow > weights[warm] ? 'snow' : warm
  return previous && weights[dominant] - weights[previous] < 0.1 ? previous : dominant
}
