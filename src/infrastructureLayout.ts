import { planWrecks, wreckSizes } from './wreckLayout'
import { docks, places, roads, routes, placeAt, reservedForConstruction, type Point, type Road } from './places'

type WindFarm = { terminal: Point; turbines: Point[] }
const windFarms: WindFarm[] = [
  { terminal:[-542,1380], turbines:[[-550,1460],[-750,1575],[-955,1430]] },
  { terminal:[-1030,-2195], turbines:[[-890,-2330],[-1130,-2280],[-1370,-2180]] },
  { terminal:[2230,-280], turbines:[[2250,-370],[2160,-510],[2340,-655]] },
]
export const windTurbines = windFarms.flatMap(farm => farm.turbines)

// Shared end points form branch towers. The airport is fed from its landside edge.
const station: Point=[874,-429], mill: Point=[-505,-223], north: Point=[825,-780]
const southernBranch: Point=[-357,1390], snowBranch: Point=[-858,-1810], easternBranch: Point=[1762,241]
export const gridLines: Point[][] = [
  [station,[850,-602],north,[560,-905],[325,-942],[218,-925]],
  [north,[1060,-750],[1290,-768],[1510,-812],[1684,-910],[1682,-948]],
  [station,[908,-357],[706,-337],[596,-390],[330,-315],[80,-245],[-185,-232],mill],
  [mill,[-612,-94],[-550,146],[-405,357],[-375,620],[-350,875],[-357,1130],southernBranch,[-344,1650],[-330,1725]],
  [mill,[-560,-420],[-630,-660],[-708,-900],[-780,-1145],[-785,-1380],[-897,-1615],snowBranch],
  [station,[1060,-330],[1240,-161],[1420,-60],[1580,100],easternBranch,[1744,333]],
  [southernBranch,windFarms[0].terminal], [snowBranch,[-818,-2050],windFarms[1].terminal],
  [easternBranch,[1920,72],[2100,-114],windFarms[2].terminal],
]
export const towers = [...new Map(gridLines.flat().map(p => [p.join(','), p])).values()]

function direction(from: Point, to: Point): Point {
  const dx=to[0]-from[0], dz=to[1]-from[1], length=Math.hypot(dx,dz)
  return [dx/length,dz/length]
}
function offset([x,z]:Point,[dx,dz]:Point,metres:number): Point {
  return [x+dx*metres,z+dz*metres]
}

// Put each take-off pole on the side facing its neighbouring spans, keeping
// the conductors outside the mast. The branches end at existing grid towers.
export const windFeeders = windFarms.map(({terminal,turbines}) => {
  const services=turbines.map((mast,i) => {
    const back=direction(mast,turbines[i-1] ?? terminal)
    let side=back
    if (i+1<turbines.length) {
      const ahead=direction(mast,turbines[i+1])
      const dx=back[0]+ahead[0], dz=back[1]+ahead[1], length=Math.hypot(dx,dz)
      side=length>0.01 ? [dx/length,dz/length] : [-back[1],back[0]]
    }
    const arrival=offset(offset(mast,side,3),[-side[1],side[0]],17)
    return {mast,cabinet:offset(mast,side,3.6),pole:offset(mast,side,5.6),side,arrival}
  })
  const station=offset(terminal,direction(terminal,services[0].pole),17)
  const poles: Point[] = [station]
  for (const {pole} of services) {
    const start=poles[poles.length-1], axis=direction(start,pole)
    const length=Math.hypot(pole[0]-start[0],pole[1]-start[1])
    const spans=Math.ceil(length/58)
    for (let j=1;j<spans;j++) poles.push(offset(start,axis,length*j/spans))
    poles.push(pole)
  }
  return {terminal,station,services,poles}
})

type RoadPosition = {x:number; z:number; dx:number; dz:number; yaw:number}
export function lengthOf(road: Road) {
  return road.points.slice(1).reduce((sum,[x,z],i) => sum+Math.hypot(x-road.points[i][0],z-road.points[i][1]),0)
}
export function along(road:Road, distance:number): RoadPosition {
  for (let i=1;i<road.points.length;i++) {
    const [x,z]=road.points[i-1], [bx,bz]=road.points[i], length=Math.hypot(bx-x,bz-z)
    if (distance<=length || i===road.points.length-1) {
      const dx=(bx-x)/length, dz=(bz-z)/length
      return {x:x+distance*dx,z:z+distance*dz,dx,dz,yaw:Math.atan2(-dz,dx)}
    }
    distance-=length
  }
  throw new Error('Road has no segment')
}
export function roadside(p: RoadPosition, forward:number, across:number): Point {
  return [p.x+p.dx*forward-p.dz*across,p.z+p.dz*forward+p.dx*across]
}

const stops: [string,number,number][] = [
  ['南湾海滩',0,0.2],['南湾镇',1,0.08],['镜林湖东',1,0.61],['杉谷工厂',2,0.05],['霜松镇',2,0.94],
  ['北岭营区',3,0.94],['赤沙镇',4,0.94],['东原机场',5,0.92],['东岭发电厂',6,0.77],
]
for (const dock of docks) stops.push([dock.name,routes.indexOf(dock.access),1-155/lengthOf(dock.access)])
export const busStops = stops.map(([name,index,fraction]) => {
  const road=routes[index], pos=along(road,lengthOf(road)*fraction), shoulder=road.width/2
  return {...pos,name,shoulder,platform:roadside(pos,0,shoulder+5.6)}
})

export const poleLines: RoadPosition[][] = []
export const streetLights: RoadPosition[] = []
function nearStop(x:number,z:number) {
  return busStops.some(s => Math.hypot(s.platform[0]-x,s.platform[1]-z)<19)
}
function onAnotherRoad(x:number,z:number,current:Road) {
  return roads.some(r => r!==current && r.points.slice(1).some(([bx,bz],i) => {
    const [ax,az]=r.points[i], dx=bx-ax, dz=bz-az
    const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)))
    return Math.hypot(x-ax-t*dx,z-az-t*dz)<r.width/2+1.4
  }))
}
for (const road of routes) {
  const poles: RoadPosition[]=[], length=lengthOf(road)
  for (const lamp of [false,true]) {
    for (let d=lamp ? 26 : 14; d<length-12; d+=lamp ? 82 : 49) {
      const p=along(road,d), [x,z]=roadside(p,0,(lamp ? -1 : 1)*(road.width/2+2.4))
      if (nearStop(x,z)||onAnotherRoad(x,z,road)||placeAt(x,z)) continue
      const item={...p,x,z}
      if (lamp) streetLights.push(item)
      else poles.push(item)
    }
  }
  if (docks.some(dock => dock.access === road)) {
    const end=along(road,length-5), [x,z]=roadside(end,0,road.width/2+2.4)
    poles.push({...end,x,z})
  }
  poleLines.push(poles)
}
export const dockFeeders=docks.map(dock => {
  const poles=poleLines[routes.indexOf(dock.access)], last=dock.supply[dock.supply.length-1]
  const distance=(p:RoadPosition)=>Math.hypot(p.x-last[0],p.z-last[1])
  return {dock,poles,tap:poles.reduce((near,p)=>distance(p)<distance(near) ? p : near)}
})
for (const site of places.filter(p=>p.kind==='town')) {
  const street=site.streets[0]
  for (let d=22;d<lengthOf(street)-12;d+=41) {
    const p=along(street,d), [x,z]=roadside(p,0,-street.width/2-1.5)
    if (!onAnotherRoad(x,z,street)) streetLights.push({...p,x,z})
  }
}

// Index right-of-way furniture once, for the foliage, ground cover and rock generators.
const buckets = new Map<string,{x:number;z:number;r:number}[]>(), tile=80
function reserve(x:number,z:number,r:number) {
  const key=Math.floor(x/tile)+','+Math.floor(z/tile)
  if (!buckets.has(key)) buckets.set(key,[])
  buckets.get(key)!.push({x,z,r})
}
for (const [x,z] of towers) reserve(x,z,7)
function reserveWirePath(points:Point[],radius:number) {
  points.forEach(([x,z],i)=>{
    reserve(x,z,radius)
    if (!i) return
    const [a,b]=points[i-1], count=Math.ceil(Math.hypot(x-a,z-b)/6)
    for(let n=1;n<count;n++) reserve(a+(x-a)*n/count,b+(z-b)*n/count,radius)
  })
}
for (const {dock,tap,poles} of dockFeeders) {
  const points:Point[]=[dock.tower,...dock.supply,[tap.x,tap.z]]
  reserveWirePath(points,4)
  reserveWirePath(poles.map(p=>[p.x,p.z]),3.5)
}
for (const [x,z] of windTurbines) reserve(x,z,11)
for (const {poles,services,station,terminal} of windFeeders) {
  reserve(...offset(station,direction(station,terminal),5),4.5)
  for (const {arrival} of services) reserve(...arrival,2.5)
  // A narrow opening in the canopy follows the wire, including between poles.
  reserveWirePath(poles,3.5)
}
for (const stop of busStops) reserve(...stop.platform,16)
for (const pole of [...poleLines.flat(),...streetLights]) reserve(pole.x,pole.z,2.5)
export const wrecks=planWrecks([...streetLights,...poleLines.flat()],busStops,windFeeders)
for(const car of wrecks) reserve(car.x,car.z,Math.hypot(...wreckSizes[car.kind].slice(0,2))/2+.65)
export function reservedForScenery(x:number,z:number,padding:number) {
  if (reservedForConstruction(x,z,padding)) return true
  const reach=padding+16
  for (let i=Math.floor((x-reach)/tile);i<=Math.floor((x+reach)/tile);i++) {
    for (let j=Math.floor((z-reach)/tile);j<=Math.floor((z+reach)/tile);j++) {
      if (buckets.get(i+','+j)?.some(p => (x-p.x)**2+(z-p.z)**2<(p.r+padding)**2)) return true
    }
  }
  return false
}
