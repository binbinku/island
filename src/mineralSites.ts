import type { GroundSpot } from './coastalSpawn'
import type { ObstacleGrid } from './obstacles'
import type { Outcrops } from './outcrops'
import { heightAt, inlandWaterAt, seeded, slopeAt, span } from './terrain'

type Deposit = 'boulder' | 'ore'
type Sites = {
  clear: (x:number,z:number)=>boolean
  place: (kind:Deposit,x:number,z:number)=>void
}

function crossesRoute(site:GroundSpot, start:GroundSpot, end:GroundSpot) {
  const dx=end.x-start.x, dz=end.z-start.z
  const t=Math.max(0,Math.min(1,((site.x-start.x)*dx+(site.z-start.z)*dz)/(dx*dx+dz*dz)))
  return Math.hypot(site.x-start.x-t*dx,site.z-start.z-t*dz)<3.7
}

export function placeBeachMinerals(spawn:GroundSpot & {y:number}, yaw:number, pickups:GroundSpot[],
  obstacles:ObstacleGrid, rocks:Outcrops['surfaces'], sites:Sites) {
  function visibleWalk(dx:number,dz:number,distance:number,bed:number) {
    for (let d=.5;d<distance;d+=.5) {
      const x=spawn.x+dx*d, z=spawn.z+dz*d, y=heightAt(x,z)
      const sight=spawn.y+1.68+(bed+1.05-spawn.y-1.68)*d/distance
      if (y>=sight || y<.4 || inlandWaterAt(x,z,y) || slopeAt(x,z)>.65 ||
          obstacles.blocked(x,z,.5) || rocks.clearance(x,z,.4)>y+.015) return false
    }
    return true
  }
  function* candidates(heading:number,side:number) {
    for (const distance of [17,22,27,32,37,42,46]) {
      for (const degrees of [18,26,10,0,-10,-18,-26,32,-32]) {
        const angle=heading+side*degrees*Math.PI/180
        const dx=-Math.sin(angle), dz=-Math.cos(angle)
        const site={x:spawn.x+dx*distance,z:spawn.z+dz*distance}
        if (pickups.some(end=>crossesRoute(site,spawn,end)) || !sites.clear(site.x,site.z) ||
            !visibleWalk(dx,dz,distance,heightAt(site.x,site.z))) continue
        yield site
      }
    }
  }
  for (const turn of [0,45,-45,90,-90,135,-135,180]) {
    const heading=yaw+turn*Math.PI/180
    for (const stone of candidates(heading,-1)) {
      for (const ore of candidates(heading,1)) {
        if (Math.hypot(stone.x-ore.x,stone.z-ore.z)<7 ||
            crossesRoute(ore,spawn,stone) || crossesRoute(stone,spawn,ore)) continue
        sites.place('boulder',stone.x,stone.z)
        sites.place('ore',ore.x,ore.z)
        return heading
      }
    }
  }
  return yaw
}

export function placeInlandMinerals(spawn:GroundSpot, sites:Sites) {
  const patch=90, cells=Math.ceil(span/patch)
  for (let col=0;col<cells;col++) for (let row=0;row<cells;row++) {
    // Independent seeds keep other patches fixed if a site's footprint is occupied.
    const random=seeded(76139+Math.imul(col,73856093)+Math.imul(row,19349663))
    const kind=random()<.4?'ore':'boulder'
    for (let attempt=0;attempt<4;attempt++) {
      const x=(col+.12+.76*random())*patch-span/2, z=(row+.12+.76*random())*patch-span/2
      if (Math.max(Math.abs(x),Math.abs(z))>=span/2-4 || Math.hypot(x-spawn.x,z-spawn.z)<50 || !sites.clear(x,z)) continue
      sites.place(kind,x,z)
      break
    }
  }
}
