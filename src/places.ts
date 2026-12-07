// X increases eastward and Z southward. All dimensions and control points are in metres.
export type Point = [number, number]
export type Plot = { x: number; z: number; width: number; depth: number }
export type Architecture = 'coast' | 'adobe' | 'alpine' | 'mill' | 'barracks' | 'hangar' | 'shed' | 'tower' | 'generator'
export type Building = Plot & { style: Architecture; height: number; turn: number; interior?: string }
export type Road = { points: Point[]; width: number }
type PlaceKind = 'town' | 'factory' | 'base' | 'airfield' | 'power' | 'dock'
export type Place = Plot & {
  name: string; kind: PlaceKind; entry: Point; facing: number
  buildings: Building[]; streets: Road[]; yards: Plot[]
}

function road(width: number, ...points: Point[]): Road { return { width, points } }
function plot(x: number, z: number, width: number, depth: number): Plot { return { x, z, width, depth } }
function building(style: Architecture, x: number, z: number, width: number, depth: number, height: number, turn = 0, interior?: string): Building {
  return { ...plot(x,z,width,depth), style, height, turn, interior }
}

// Quarter turns rotate the facade (local +Z) towards east, north or west.
export function footprint(b: Building): Plot {
  return b.turn % 2 ? plot(b.x,b.z,b.depth,b.width) : b
}

function town(name: string, style: Architecture, x: number, z: number, interior: string, entrySide: number): Place {
  const lane = style === 'adobe' ? 54 : style === 'alpine' ? 67 : 60
  const buildings: Building[] = []
  for (const [index, along] of [-66,-30,12,53].entries()) {
    const w = [13,18,14,12][index], d = [10,12,15,11][index]
    const h = (style === 'adobe' ? 3.8 : 4.5) + (index % 3) * 0.65
    buildings.push(building(style,x + 16,z + along,w,d,h,3,index === 2 ? interior : undefined))
    buildings.push(building(style,x - 17,z + along + 3,d,w,h - 0.4,1))
    const court=style==='adobe' ? [2,9,5,-2][index] : style==='alpine' ? [0,4,-2,6][index] : 0
    buildings.push(building(style,x-lane-15-court,z+along-2,w,d,h,1))
  }
  buildings.push(building(style,x-lane/2,z-48,11,10,4.1,2), building(style,x-lane/2,z+36,12,10,4.4))
  return {
    ...plot(x,z,198,200), name, kind:'town', entry:[x,z+entrySide*94], facing:entrySide > 0 ? 0 : Math.PI,
    buildings, yards:[plot(x+9,z+12,15,19),style==='adobe' ? plot(x+17,z+32,25,15)
      : style==='alpine' ? plot(x+14,z+34,20,19) : plot(x+24,z+33,27,15)],
    streets:[road(8,[x,z+94],[x,z-94]),road(5,[x,z-82],[x-lane,z-82],
      [x-lane-(style==='adobe'?7:0),z-18],[x-lane+(style==='alpine'?5:0),z+38],[x-lane,z+78],[x,z+78])],
  }
}

const southTown = town('南湾镇','coast',-220,1760,'海湾杂货店',1)
const sandTown = town('赤沙镇','adobe',1660,350,'集市修理铺',-1)
const snowTown = town('霜松镇','alpine',-970,-1880,'霜松候车室',1)
const factory: Place = {
  ...plot(-430,-120,212,180), name:'杉谷工厂',kind:'factory',entry:[-430,-37],facing:0,
  buildings:[
    building('mill',-473,-122,49,38,8.5,1,'一号主厂房'), building('shed',-369,-144,33,18,6,3),
    building('shed',-372,-82,24,16,5.2,3), building('coast',-500,-64,15,11,4.3,1),
  ],
  yards:[plot(-430,-123,94,74),plot(-381,-103,37,36)],
  streets:[road(8,[-430,-12],[-430,-165]),road(6,[-430,-108],[-368,-108])],
}
const base: Place = {
  ...plot(120,-870,196,170),name:'北岭军事基地',kind:'base',entry:[120,-791],facing:0,
  buildings:[
    building('barracks',83,-849,27,12,3.9,1,'北岭营房'),building('barracks',83,-895,27,12,3.9,1),
    building('barracks',157,-900,28,12,4.2,3),building('shed',166,-852,17,12,4.7,3),
    building('barracks',144,-816,9,7,3.2,3),
  ],
  yards:[plot(120,-871,61,80)], streets:[road(7,[120,-762],[120,-917])],
}
export const runway = plot(1500,-1102,1000,38)
export const apron = plot(1490,-1010,218,89)
const airport: Place = {
  ...plot(1500,-1050,1060,260), name:'东原军用机场',kind:'airfield',entry:[1590,-927],facing:0,
  buildings:[
    building('hangar',1465,-961,48,30,9,2,'三号机库'),building('hangar',1382,-959,35,26,7.5,2),
    building('tower',1554,-961,10,10,15), building('shed',1630,-953,25,15,5,3),
  ],
  yards:[runway,apron], streets:[road(9,[1590,-927],[1590,-1000]),road(15,[1420,-1010],[1390,-1102]),road(15,[1560,-1010],[1590,-1102])],
}
const powerPlant: Place = {
  ...plot(780,-455,206,166),name:'东岭发电厂',kind:'power',entry:[780,-535],facing:Math.PI,
  buildings:[building('generator',747,-465,32,22,8.8,1,'汽轮机大厅'),building('shed',829,-476,21,14,5.2,3),
    building('barracks',727,-508,16,9,4,1)],
  yards:[plot(780,-458,98,107)],streets:[road(7,[780,-535],[780,-404])],
}
export type Dock = {
  name: string; foot: Point; outward: Point; length: number; berth: Point
  access: Road; tower: Point; supply: Point[]
}

// Along is seaward, across is on the same side as the roadside power poles.
export function dockPoint(dock: Dock, along: number, across = 0): Point {
  const [dx,dz]=dock.outward
  return [dock.foot[0]+along*dx-across*dz,dock.foot[1]+along*dz+across*dx]
}
const dockPlans: Omit<Dock,'foot'>[] = [
  { name:'南湾渔码头',outward:[0,1],length:47,berth:[-9,9],
    access:road(6,[-220,1960],[-312,2014],[-350,2104],[-350,2214]),tower:[-330,1725],
    supply:[[-343,1741],[-343,1792],[-343,1842],[-322,1890],[-284,1931]] },
  { name:'赤沙湾码头',outward:[1,0],length:40,berth:[-13,2],
    access:road(6,[1660,444],[1748,475],[2000,517],[2230,560],[2470,605],[2700,555],[2925,555]),tower:[1744,333],
    supply:[[1758,349],[1760,396],[1762,439]] },
  { name:'霜松小港',outward:[0,-1],length:43,berth:[-2,10],
    access:road(6,[-970,-1974],[-970,-2033],[-883,-2106],[-772,-2160],[-740,-2380],[-820,-2650],[-840,-2820],[-840,-2889]),
    tower:[-818,-2050],supply:[[-827,-2066],[-839,-2092]] },
]
export const docks: Dock[]=dockPlans.map(dock=>({...dock,foot:dock.access.points[dock.access.points.length-1]}))
export const dockApronLength=30
const dockSites: Place[] = docks.map(dock => {
  const [x,z]=dockPoint(dock,2), [qx,qz]=dockPoint(dock,-dockApronLength/2), [sx,sz]=dockPoint(dock,-34,-13)
  const [dx,dz]=dock.outward
  return { ...plot(x,z,dx ? 106:42,dz ? 106:42), name:dock.name,kind:'dock',
    entry:dockPoint(dock,-20),facing:Math.atan2(-dx,-dz),
    buildings:[building('shed',sx,sz,8,6,3.1,dx ? 0 : 1)],
    yards:[plot(qx,qz,dx ? dockApronLength:20,dz ? dockApronLength:20)],streets:[] }
})
export const places = [southTown, sandTown, snowTown, factory, base, airport, powerPlant, ...dockSites]
const junction: Point = [-430,-12], baseTurn: Point = [120,-762]
export const routes: Road[] = [
  road(6,[-180,2128],[-220,1960],southTown.entry),
  road(7,[-220,1666],[-220,1440],[-210,890],[-260,450],junction),
  road(7,junction,[-573,-12],[-585,-310],[-570,-980],[-860,-1400],snowTown.entry),
  road(7,junction,[-285,-12],[-250,-350],[0,-550],baseTurn),
  road(7,[-285,-12],[-150,-200],[380,-180],[950,-150],[1250,-30],[1530,100],sandTown.entry),
  road(7,baseTurn,[390,-807],[560,-840],[850,-840],[1120,-845],[1390,-870],[1590,-888],airport.entry),
  road(7,[560,-840],[655,-708],[735,-603],powerPlant.entry),
  ...docks.map(dock => dock.access),
]
export const roads = [...routes, ...places.flatMap(p => p.streets)]
export function placeAt(x: number, z: number, padding = 0) {
  return places.find(p => Math.abs(x-p.x) <= p.width/2+padding && Math.abs(z-p.z) <= p.depth/2+padding)
}

export function reservedForConstruction(x: number, z: number, padding: number) {
  if (placeAt(x,z,padding)) return true
  // Internal streets and yards are already inside the site bounds.
  return roads.some(({width, points}) => points.some(([bx,bz], i) => {
    if (!i) return false
    const [ax,az] = points[i-1], margin = width/2+padding
    if (x < Math.min(ax,bx)-margin || x > Math.max(ax,bx)+margin || z < Math.min(az,bz)-margin || z > Math.max(az,bz)+margin) return false
    const dx = bx-ax, dz = bz-az
    const t = Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)))
    return (x-ax-t*dx)**2 + (z-az-t*dz)**2 <= margin*margin
  }))
}
