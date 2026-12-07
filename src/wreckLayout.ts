import { dockPoint, docks, routes, type Point } from './places'
import { heightAt, inlandWaterAt, slopeAt } from './terrain'

export const wreckSizes={sedan:[1.82,4.52,1.47],wagon:[1.86,4.72,1.6],pickup:[1.96,5.05,1.82],
  van:[2.02,5.3,2.44],truck:[2.38,7.72,2.93],tug:[1.83,3.04,1.58]} as const
export type WreckKind=keyof typeof wreckSizes
export type Wreck={kind:WreckKind;x:number;z:number;yaw:number;wear:number;clearLane?:number}
export function planWrecks(fixtures:{x:number;z:number}[],busStops:{x:number;z:number}[],windFeeders:{services:{mast:Point}[]}[]) {
  const wrecks:Wreck[]=[]
  function park(kind:WreckKind,x:number,z:number,yaw:number,wear:number) {
    wrecks.push({kind,x,z,yaw,wear})
  }
  // Authored around loading bays, the market, and the public-facing entrance of each site.
  park('wagon',-232,1793,-.12,0);park('pickup',-197,1788,1.52,1);park('sedan',-248,1748,-.17,2)
  park('pickup',1686,364,.02,2);park('van',1679,298,.18,0);park('sedan',1618,380,1.34,1)
  park('wagon',-962,-1857,.16,1);park('van',-940,-1862,1.54,0);park('sedan',-1022,-1898,-.20,2)
  park('truck',176,-824,.22,1);park('pickup',132,-884,-.13,2);park('van',93,-817,1.59,0)
  park('truck',-389,-71.5,.03,0);park('pickup',-414,-142,-1.49,1);park('van',-469,-78,.15,2)
  park('tug',1507,-989,-1.47,1);park('tug',1608,-987,.13,2);park('van',1530,-942,.20,0)
  park('truck',797,-432,-1.46,1);park('pickup',805,-500,1.60,0)
  for(const [i,dock] of docks.entries()) {
    const [x,z]=dockPoint(dock,-18,6.7)
    park(i===0?'pickup':i===1?'truck':'van',x,z,Math.atan2(dock.outward[0],dock.outward[1])+.05,i)
  }
  for(const [i,farm] of windFeeders.entries()) {
    const [x,z]=farm.services[0].mast
    park('pickup',x+7,z+4,.55,i)
  }

  type RoadPark=[route:number,segment:number,fraction:number,side:number,kind:WreckKind,onRoad?:boolean]
  const roadParking:RoadPark[]=[
    [0,0,.46,-1,'wagon'],[1,0,.52,1,'sedan'],[1,1,.57,1,'sedan',true],[1,2,.44,-1,'pickup'],
    [1,3,.51,1,'wagon'],[2,1,.54,-1,'van'],[2,2,.62,-1,'wagon',true],[2,3,.64,1,'sedan'],
    [2,4,.56,1,'pickup'],[3,1,.53,1,'truck'],[3,2,.55,1,'van',true],[3,3,.35,-1,'pickup'],
    [4,1,.42,-1,'van'],[4,2,.67,-1,'sedan',true],[4,3,.47,1,'truck'],[4,4,.54,1,'pickup'],
    [5,0,.48,1,'truck'],[5,2,.57,1,'pickup',true],[5,4,.44,-1,'van'],[6,1,.53,-1,'pickup'],
    [7,1,.51,1,'wagon'],[8,2,.48,-1,'van'],[8,4,.61,1,'truck'],[9,4,.57,1,'wagon'],
  ]
  for(const [i,[r,seg,fraction,side,kind,onRoad]] of roadParking.entries()) {
    const road=routes[r],[ax,az]=road.points[seg],[bx,bz]=road.points[seg+1]
    const length=Math.hypot(bx-ax,bz-az), dx=(bx-ax)/length,dz=(bz-az)/length
    const [width,long]=wreckSizes[kind], angle=onRoad?.11:(i%3-1)*.19
    const across=((width+.30)*Math.cos(angle)+(long+.16)*Math.abs(Math.sin(angle)))/2
    const offset=onRoad?road.width/2-across-.16:road.width/2+across+.48
    const gap=road.width/2+offset-across
    if(onRoad && gap<3)throw new Error('Roadside vehicle clearance')
    for(const shift of [0,9,-9,18,-18,27,-27]) {
      const along=length*fraction+shift
      if(along<12 || along>length-12)continue
      const x=ax+dx*along-side*dz*offset,z=az+dz*along+side*dx*offset
      const radius=long*.5+1.25
      if(fixtures.some(p=>Math.hypot(x-p.x,z-p.z)<radius) || busStops.some(s=>Math.hypot(x-s.x,z-s.z)<25))continue
      const footprint:Point[]=[[x,z],[x+dx*radius,z+dz*radius],[x-dx*radius,z-dz*radius]]
      if(footprint.some(([u,v])=>heightAt(u,v)<.8 || inlandWaterAt(u,v) || slopeAt(u,v)>.24))continue
      wrecks.push({x,z,kind,yaw:Math.atan2(dx,dz)+angle+(i%2?Math.PI:0),wear:i%3,clearLane:onRoad?gap:undefined})
      break
    }
  }
  return wrecks
}
