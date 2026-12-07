import { dominantBiome, sampleBiome, type Biome } from './biomes'
import { mainlandCoast } from './coast'
import { placeAt } from './places'
import { basinAt } from './landforms'
import type { ObstacleGrid } from './obstacles'
import type { Outcrops } from './outcrops'
import { channelAt } from './river'
import { heightAt, inlandWaterAt, mainIslandSpan, seeded, slopeAt } from './terrain'
import { reservedForScenery } from './infrastructureLayout'

type Beach = { x: number; y: number; z: number; yaw: number }
export type GroundSpot = {x:number;z:number}

function starterSpots(beach:Beach, obstacles:ObstacleGrid, rocks:Outcrops['surfaces']) {
  const spots:GroundSpot[]=[]
  const random=seeded(Math.round(beach.x*43+beach.z*307))
  // Start with the view down the beach. Verify the walk, including the ground
  // between the spawn and the pickup, before accepting this starting beach.
  for (const band of [5,11,19,28,36]) {
    for (let i=0;i<24;i++) {
      const radius=Math.min(38,(band+5*(i%3))*(.76+.32*random()))
      const angle=beach.yaw+(Math.ceil(i/2)*(i%2 ? 1 : -1)+random()*.6)*Math.PI/12
      const dx=-Math.sin(angle), dz=-Math.cos(angle)
      const x=beach.x+dx*radius,z=beach.z+dz*radius
      if (reservedForScenery(x,z,.55) || spots.some(p=>(p.x-x)**2+(p.z-z)**2<5)) continue
      let clear=true
      for (let step=1;step<=Math.ceil(radius*2);step++) {
        const d=Math.min(step*.5,radius)
        const px=beach.x+dx*d,pz=beach.z+dz*d, y=heightAt(px,pz)
        if (y<.4 || slopeAt(px,pz)>.65 || inlandWaterAt(px,pz,y) || obstacles.blocked(px,pz,.5) ||
            rocks.clearance(px,pz,.4)>y+.015) { clear=false; break }
      }
      if (clear) spots.push({x,z})
      if (spots.length===24) return spots
    }
  }
}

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
  while (regions.length) {
    const i=Math.floor(random()*regions.length), region=regions[i]
    while (region.length) {
      const [beach]=region.splice(Math.floor(random()*region.length),1)
      const starters=starterSpots(beach,obstacles,rocks)
      if (starters) return {...beach,starters}
    }
    regions.splice(i,1)
  }
  throw new Error('主岛沿海没有可用的出生点')
}
