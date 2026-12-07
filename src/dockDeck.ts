import { dockPoint, docks, type Dock } from './places'
import { heightAt } from './terrain'

export const halfWalkway=2.1, rampLength=12, berthDepth=4.4, deckLevel=2.65
const landings = new Map(docks.map(dock => {
  const edges=[-halfWalkway,0,halfWalkway].map(across=>heightAt(...dockPoint(dock,0,across)))
  return [dock,Math.min(...edges)-0.06]
}))

export function deckHeight(dock:Dock,along:number) {
  const start=landings.get(dock)!
  return start+(deckLevel-start)*Math.max(0,Math.min(1,along/rampLength))
}

export function dockFloorAt(x:number,z:number) {
  for (const dock of docks) {
    const x0=x-dock.foot[0], z0=z-dock.foot[1], [dx,dz]=dock.outward
    const along=x0*dx+z0*dz, across=z0*dx-x0*dz
    if (along<0 || along>dock.length) continue
    const onDeck=along<dock.length-berthDepth ? Math.abs(across)<=halfWalkway
      : across>=dock.berth[0] && across<=dock.berth[1]
    if(onDeck) return deckHeight(dock,along)
  }
}
