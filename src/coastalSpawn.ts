import { dominantBiome, sampleBiome, type Biome } from './biomes'
import { mainlandCoast } from './coast'
import { placeAt } from './places'
import { basinAt } from './landforms'
import type { ObstacleGrid } from './obstacles'
import type { Outcrops } from './outcrops'
import { channelAt } from './river'
import { heightAt, mainIslandSpan, slopeAt } from './terrain'

type Beach = { x: number; y: number; z: number; yaw: number }

export function chooseCoastalSpawn(obstacles: ObstacleGrid, rocks: Outcrops['surfaces'], random = Math.random) {
  const beaches: Record<Biome, Beach[]> = { temperate: [], desert: [], snow: [] }
  const directions = 144
  const turn = 2 * Math.PI / directions
  const offset = random() * turn

  for (let i = 0; i < directions; i++) {
    const angle = offset + i * turn
    const dx = Math.cos(angle), dz = Math.sin(angle)
    // Trace out from the mainland and stop at the first water crossing, before any offshore islet.
    let radius = 0
    while (radius < mainIslandSpan && heightAt(dx * radius, dz * radius) > -0.5) radius += 12
    const seaX = dx * radius, seaZ = dz * radius
    if (radius >= mainIslandSpan || Math.abs(mainlandCoast(seaX, seaZ)) > 120 ||
        channelAt(seaX, seaZ) || basinAt(seaX, seaZ)) continue

    for (let back = 4; back <= 48; back += 2) {
      const x = seaX - dx * back, z = seaZ - dz * back, y = heightAt(x, z)
      if (y < 2.5 || y > 4.5 || slopeAt(x, z) > 0.3 || channelAt(x, z) || basinAt(x, z)) continue
      if (placeAt(x,z)?.kind==='dock' || obstacles.blocked(x, z, 3) || rocks.clearance(x, z, 2) > y + 0.02) continue
      const climate = sampleBiome(x, z, y)
      const biome = dominantBiome(climate)
      if (climate[biome] < 0.75) continue

      // Look along the local shoreline, with the water on one side and the biome on the other.
      const uphillX = heightAt(x + 4, z) - heightAt(x - 4, z)
      const uphillZ = heightAt(x, z + 4) - heightAt(x, z - 4)
      const yaw = Math.atan2(-uphillZ, uphillX)
      beaches[biome].push({ x, y, z, yaw })
      break
    }
  }

  // Give each biome the same chance regardless of the length of its coastline.
  const regions = Object.values(beaches).filter(points => points.length > 0)
  if (!regions.length) throw new Error('主岛沿海没有可用的出生点')
  const region = regions[Math.floor(random() * regions.length)]
  return region[Math.floor(random() * region.length)]
}
