import { biomeNames, dominantBiome, sampleBiome } from './biomes'
import { heightAt, inlandWaterAt, span } from './terrain'
import { lakes } from './landforms'
import { rivers, riverCenter, riverPoint } from './river'
import type { Ride } from './vehicles'
import type { Outcrop } from './outcrops'
import { formNames } from './outcropForms'
import { docks, dockPoint, places, roads, runway } from './places'
import { busStops, dockFeeders, gridLines, roadside, windFeeders, windTurbines } from './infrastructureLayout'

export type MapPoint = { east: number; south: number; facing?: number }
const resolution = 512
type HomePin={x:number;z:number;yaw:number;label:string}
const homeSymbol='M-5 0 L0 -5 L5 0 H3.8 V4.6 H1 V1 H-1 V4.6 H-3.8 V0Z'
const rockSymbol = 'M-5 3 L-4 -1 L-1 -4 L1 -4 L2 -1 L4 -2 L6 3 Z M-1 -4 L0 1 L2 -1'
const rockIconScale = (pile: Outcrop) => Math.min(0.82, 0.34 + pile.radius/94)
const windSymbol = 'M-0.7 5 L-0.5 0.4 L-4.9 2.1 L-3.6 0.6 L-0.7 -0.7 L-1.5 -5.1 L-0.2 -4.3 L0.6 -1 L4.7 1.5 L3 1.6 L0.6 0.5 L0.8 5Z'
const stopSymbol = 'M-3 -4.5 H3 V2.7 H-3Z M-2.2 3.1 H-0.8 V4.5 H-2.2Z M0.8 3.1 H2.2 V4.5 H0.8Z M-1.9 -3.4 V-1 H1.9 V-3.4Z'
const siteSymbols = {
  dock: ['码头','M-1 -3.5 A1.1 1.1 0 1 1 1 -3.5 L.6 -2.5 V-1 H2 V0 H.6 V3 Q2.7 2.6 3.6 1 L2.8 1.1 L4.6 -1 L5 1.7 L4.4 1.4 Q3.6 4 0 5 Q-3.6 4 -4.4 1.4 L-5 1.7 L-4.6 -1 L-2.8 1.1 L-3.6 1 Q-2.7 2.6 -.6 3 V0 H-2 V-1 H-.6 V-2.5Z'],
  power: ['发电厂','M0 -5 L-3.8 1 H-0.7 L-1.4 5 L4 -1 H0.9 L3 -5Z'],
  town: ['小镇','M-5 0 L0 -4.6 L5 0 V1 H3.7 V4.5 H0.8 V1.6 H-1 V4.5 H-3.7 V1 H-5Z'],
  factory: ['工厂','M-5 4 V-1 L-1 1 V-2 L2 0 L2.7 -4.8 H4.2 L5 4Z'],
  base: ['基地','M0 -5 L4.6 -3.2 V0.5 Q4.1 3.1 0 5 Q-4.1 3.1 -4.6 0.5 V-3.2Z'],
  airfield: ['机场','M-.8 -4.7 Q0 -6 .8 -4.7 L1.1 -1 L5 1.6 V2.6 L1 1.4 L.8 3.5 L2.1 4.5 V5 L0 4.5 L-2.1 5 V4.5 L-.8 3.5 L-1 1.4 L-5 2.6 V1.6 L-1.1 -1Z'],
}
const pixel = (metres: number) => (metres/span+0.5)*resolution
const waterColors = {
  ice: [143,203,219,255], fresh: [52,115,136,255], oasis: [39,155,143,255], river: [44,120,147,255],
}

function drawLand() {
  const canvas = document.createElement('canvas')
  const size = 768
  canvas.width = canvas.height = size
  const brush = canvas.getContext('2d')!
  const pixels = brush.createImageData(size, size)
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const east = ((col + 0.5) / size - 0.5) * span
      const south = ((row + 0.5) / size - 0.5) * span
      const height = heightAt(east, south)
      const offset = (row * size + col) * 4
      const water = inlandWaterAt(east, south, height)
      if (water) {
        pixels.data.set(waterColors[water.kind], offset)
      } else if (height <= 0) {
        const shoal = Math.exp(height / 7)
        pixels.data.set([35 + 57 * shoal, 73 + 68 * shoal, 84 + 51 * shoal, 255 * Math.max(0, 1 + height / 42)], offset)
      } else {
        const { temperate, desert, snow } = sampleBiome(east, south, height)
        const shade = 0.98 + (heightAt(east + 5, south + 5) - height) * 0.045
        const beach = Math.max(0, 1 - height / 2.5)
        pixels.data.set([
          ((111 * temperate + 208 * desert + 211 * snow) * (1 - beach) + 225 * beach) * shade,
          ((143 * temperate + 170 * desert + 223 * snow) * (1 - beach) + 210 * beach) * shade,
          ((103 * temperate + 110 * desert + 224 * snow) * (1 - beach) + 165 * beach) * shade, 255,
        ], offset)
      }
    }
  }
  brush.putImageData(pixels, 0, 0)
  brush.globalCompositeOperation = 'source-atop'
  brush.strokeStyle = '#eaf2db33'
  brush.beginPath()
  const gridCount = span / 500
  for (let line = 1; line < gridCount; line++) {
    const pixel = line * size / gridCount
    brush.moveTo(pixel, 0); brush.lineTo(pixel, size)
    brush.moveTo(0, pixel); brush.lineTo(size, pixel)
  }
  brush.stroke()
  return canvas
}

function drawNetworks(brush: CanvasRenderingContext2D, ink: number) {
  brush.lineCap = brush.lineJoin = 'round'
  brush.strokeStyle='#626c70'; brush.lineWidth=0.9 * ink; brush.setLineDash([2.5 * ink,2.5 * ink])
  brush.beginPath()
  for (const line of gridLines) line.forEach(([x,z],i) => i ? brush.lineTo(pixel(x),pixel(z)) : brush.moveTo(pixel(x),pixel(z)))
  for (const {dock,poles,tap} of dockFeeders) {
    brush.moveTo(pixel(dock.tower[0]),pixel(dock.tower[1]))
    for (const [x,z] of dock.supply) brush.lineTo(pixel(x),pixel(z))
    brush.lineTo(pixel(tap.x),pixel(tap.z))
    brush.moveTo(pixel(poles[0].x),pixel(poles[0].z))
    for (const p of poles) brush.lineTo(pixel(p.x),pixel(p.z))
  }
  for (const {terminal,poles,services} of windFeeders) {
    brush.moveTo(pixel(terminal[0]),pixel(terminal[1]))
    for (const [x,z] of poles) brush.lineTo(pixel(x),pixel(z))
    for (const {pole,mast} of services) {
      brush.moveTo(pixel(pole[0]),pixel(pole[1]))
      brush.lineTo(pixel(mast[0]),pixel(mast[1]))
    }
  }
  brush.stroke(); brush.setLineDash([])
  const roadLines = new Path2D()
  for (const {points} of roads) points.forEach(([x,z],i) => {
    if (i) roadLines.lineTo(pixel(x),pixel(z))
    else roadLines.moveTo(pixel(x),pixel(z))
  })
  brush.strokeStyle = '#5a5346'; brush.lineWidth = 2.9 * ink; brush.stroke(roadLines)
  brush.strokeStyle = '#dbc49d'; brush.lineWidth = 1.35 * ink; brush.stroke(roadLines)
  brush.strokeStyle='#735f48'; brush.lineWidth=Math.max(0.32,0.85*ink); brush.beginPath()
  for(const dock of docks) {
    const [x,z]=dock.foot, [tipX,tipZ]=dockPoint(dock,dock.length-2)
    brush.moveTo(pixel(x),pixel(z)); brush.lineTo(pixel(tipX),pixel(tipZ))
    const [lx,lz]=dockPoint(dock,dock.length-2,dock.berth[0]), [rx,rz]=dockPoint(dock,dock.length-2,dock.berth[1])
    brush.moveTo(pixel(lx),pixel(lz)); brush.lineTo(pixel(rx),pixel(rz))
  }
  brush.stroke()
  brush.fillStyle = '#566469'
  brush.fillRect(pixel(runway.x-runway.width/2),pixel(runway.z-runway.depth/2),runway.width/span*resolution,runway.depth/span*resolution)
}

function drawMarkers(brush: CanvasRenderingContext2D, piles: Outcrop[], sx: (x: number) => number,
  sy: (z: number) => number, viewWidth: number, viewHeight: number, homes:HomePin[]) {
  const symbol = new Path2D(rockSymbol)
  brush.fillStyle = '#dad5be'
  brush.strokeStyle = '#3a423b'
  brush.lineWidth = 1.35
  brush.lineJoin = 'round'
  const markers: {x:number; y:number; radius:number}[] = []
  for (const pile of piles) {
    const x = sx(pile.east), y = sy(pile.south), scale = rockIconScale(pile)
    markers.push({x,y,radius:6*scale})
    brush.save()
    brush.translate(x,y)
    brush.scale(scale,scale)
    brush.fill(symbol)
    brush.stroke(symbol)
    brush.restore()
  }
  function smallSymbol(x:number,z:number,path:string,background:string) {
    const mx=sx(x),my=sy(z)
    markers.push({x:mx,y:my,radius:5})
    brush.save(); brush.translate(mx,my)
    brush.fillStyle=background; brush.fillRect(-4.7,-5,9.4,10)
    brush.fillStyle='#f4edd3'; brush.fill(new Path2D(path),'evenodd'); brush.restore()
  }
  for(const home of homes)smallSymbol(home.x,home.z,homeSymbol,home.label==='我的基地'?'#26634d':'#795838')
  for (const [x,z] of windTurbines) smallSymbol(x,z,windSymbol,'#516a68')
  for (const stop of busStops) smallSymbol(...stop.platform,stopSymbol,'#3e6973')
  for (const site of places) {
    const x=sx(site.entry[0]), y=sy(site.entry[1])
    markers.push({x,y,radius:7})
    brush.save()
    brush.translate(x,y)
    brush.beginPath(); brush.arc(0,0,6.8,0,2*Math.PI)
    brush.fillStyle='#263e3c'; brush.fill()
    brush.strokeStyle='#f2d6a1'; brush.lineWidth=1.1; brush.stroke()
    brush.fillStyle='#ffdfa1'; brush.fill(new Path2D(siteSymbols[site.kind][1]))
    brush.restore()
  }
  brush.font = '600 12px sans-serif'
  brush.lineWidth = 3
  brush.strokeStyle = '#223a38'
  brush.fillStyle = '#fffbe5'
  const labels: { x: number; y: number; width: number }[] = []
  function label(text: string, east: number, south: number) {
    const anchorX = sx(east), anchor = sy(south)
    if (anchorX < 0 || anchorX > viewWidth || anchor < 0 || anchor > viewHeight) return
    const width = brush.measureText(text).width
    const candidates = [4,-10,18,-24,32,-38,46].flatMap(dy =>
      [anchorX+10,anchorX-width-10].map(x => ({x,y:anchor+dy})))
    const clearLabels = candidates.filter(({x,y}) =>
      x>=2 && x+width<viewWidth-2 && y>=12 && y<viewHeight-2 &&
      labels.every(other => x > other.x + other.width + 3 || other.x > x + width + 3 || Math.abs(y - other.y) >= 13))
    const {x,y} = clearLabels.find(({x,y}) => markers.every(p =>
      p.x < x-p.radius-1 || p.x > x+width+p.radius+1 || p.y < y-11-p.radius || p.y > y+p.radius+1))
      ?? clearLabels[0] ?? candidates[0]
    labels.push({ x, y, width })
    brush.strokeText(text, x, y)
    brush.fillText(text, x, y)
  }
  brush.fillStyle = '#ffe4aa'
  for(const home of homes)label(home.label,home.x,home.z)
  for (const site of places) label(site.name,...site.entry)
  brush.fillStyle = '#fffbe5'
  for (const lake of lakes) label(lake.name, lake.east + lake.width, lake.south)
  for (const r of rivers) {
    const ford = riverPoint(r,r.ford,riverCenter(r,r.ford))
    label(r.name + ' · 浅滩', ford.east + 40, ford.south)
  }
}

export function fieldMap(piles: Outcrop[], rides:Ride[],homePins:()=>HomePin[]) {
  const dialog = document.querySelector<HTMLDialogElement>('#field-map')!
  const canvas = dialog.querySelector('canvas')!
  const marker = dialog.querySelector<HTMLElement>('.player-pin')!
  const status = dialog.querySelector<HTMLElement>('.map-status')!
  const chart = dialog.querySelector<HTMLElement>('.chart')!
  const zoomReadout = dialog.querySelector<HTMLElement>('.map-zoom')!
  const distance = dialog.querySelector<HTMLElement>('.map-distance')!
  const details = dialog.querySelector('details')!
  const compact = matchMedia('(max-width: 620px)')
  details.open = !compact.matches
  compact.addEventListener('change', () => { details.open = !compact.matches })
  dialog.querySelector('.legend-rock path')!.setAttribute('d', rockSymbol)
  const legend = dialog.querySelector('.site-key')!
  for (const [name,path] of [...Object.values(siteSymbols),['风机',windSymbol],['公交站',stopSymbol],['玩家房屋',homeSymbol]]) {
    const item = document.createElement('span')
    const icon = document.createElementNS('http://www.w3.org/2000/svg','svg')
    icon.setAttribute('viewBox','-7 -7 14 14')
    icon.setAttribute('aria-hidden','true')
    const glyph = document.createElementNS(icon.namespaceURI,'path')
    glyph.setAttribute('d',path)
    icon.append(glyph); item.append(icon,name); legend.append(item)
  }
  let homes:HomePin[]=[]
  const staticPins = [
    ...places.map(p => ({x:p.entry[0],z:p.entry[1],radius:7,target:{east:p.entry[0],south:p.entry[1],facing:p.facing},label:p.name+' · H 传送至入口'})),
    ...piles.map(p => ({x:p.east,z:p.south,radius:7*rockIconScale(p),target:{...p.entry,facing:p.yaw},
      label:biomeNames[p.biome]+' · '+formNames[p.form]+' · H 传送至岩堆入口'})),
    ...busStops.map(s => {
      const [east,south]=roadside(s,0,s.shoulder+4.45)
      return {x:s.platform[0],z:s.platform[1],radius:5,target:{east,south,facing:s.yaw+Math.PI},label:s.name+'公交站 · H 传送至站台'}
    }),
    ...windFeeders.flatMap(f => f.services.map(({mast:[x,z],cabinet,arrival:[east,south]}) => ({
      x,z,radius:5,target:{east,south,facing:Math.atan2(east-cabinet[0],south-cabinet[1])},label:'风力发电机 · H 查看塔基接线',
    }))),
  ]
  let pins=staticPins
  const vehicleMarkers = new Map<Ride,HTMLElement>()
  function markerFor(ride:Ride) {
    const existing=vehicleMarkers.get(ride)
    if(existing)return existing
    const pin=document.createElement('span')
    pin.className='vehicle-pin';pin.textContent=ride.kind==='car'?'◆':'✚';pin.setAttribute('aria-label',ride.name)
    chart.append(pin)
    vehicleMarkers.set(ride,pin)
    return pin
  }
  const vehicleKeys = (['car','heli'] as const).map(kind => {
    const item = document.createElement('span')
    const glyph = document.createElement('b')
    glyph.setAttribute('aria-hidden','true')
    glyph.textContent = kind === 'car' ? '◆' : '✚'
    item.append(glyph, kind === 'car' ? '越野车' : '直升机')
    legend.append(item)
    return { kind, item }
  })

  const brush = canvas.getContext('2d')!
  let terrain: HTMLCanvasElement | undefined, target: MapPoint | undefined
  let width = 0, height = 0, zoom = 1, centerX = 0, centerZ = 0
  let playerX = 0, playerZ = 0
  let pointer: {x: number; y: number} | undefined
  let drag: {id: number; x: number; y: number} | undefined
  let pendingFrame = 0
  const pixelsPerMetre = () => .97 * Math.min(width, height) * zoom / span
  const screenX = (east: number) => width / 2 + (east - centerX) * pixelsPerMetre()
  const screenY = (south: number) => height / 2 + (south - centerZ) * pixelsPerMetre()
  function clearTarget() {
    target = undefined
    status.textContent = '移动鼠标选择落点'
  }
  function updateTarget() {
    if (!pointer || drag) { clearTarget(); return }
    const scale = pixelsPerMetre()
    const east = centerX + (pointer.x - width / 2) / scale
    const south = centerZ + (pointer.y - height / 2) / scale
    if (Math.max(Math.abs(east), Math.abs(south)) > span / 2) { clearTarget(); return }
    let pin: typeof pins[number] | undefined, closest=Infinity
    for (const item of pins) {
      const d=Math.hypot(east-item.x,south-item.z)
      if (d<closest && d<=item.radius/scale) {pin=item; closest=d}
    }
    if (pin) {
      target = pin.target
      status.textContent = pin.label
      return
    }
    const elevation = heightAt(east, south)
    target = { east, south }
    const name = inlandWaterAt(east, south, elevation)?.name ?? (elevation <= 0 ? '海面' : biomeNames[dominantBiome(sampleBiome(east, south, elevation))])
    status.textContent = `${name} · X ${Math.round(east)} / Z ${Math.round(south)} m`
  }

  function paint() {
    if (!dialog.open || !terrain) return
    width = chart.clientWidth
    height = chart.clientHeight
    if (!width || !height) return
    const dpr = Math.min(devicePixelRatio, 2)
    const bufferWidth = Math.round(width * dpr), bufferHeight = Math.round(height * dpr)
    if (canvas.width !== bufferWidth || canvas.height !== bufferHeight) {
      canvas.width = bufferWidth
      canvas.height = bufferHeight
    }
    brush.setTransform(bufferWidth / width, 0, 0, bufferHeight / height, 0, 0)
    brush.clearRect(0, 0, width, height)
    const scale = pixelsPerMetre(), side = span * scale
    dialog.toggleAttribute('data-zoomed', zoom > 1)
    brush.save()
    brush.translate(screenX(-span / 2), screenY(-span / 2))
    brush.scale(side / resolution, side / resolution)
    brush.drawImage(terrain, 0, 0, resolution, resolution)
    drawNetworks(brush, Math.min(1, resolution / side))
    brush.restore()
    drawMarkers(brush, piles, screenX, screenY, width, height,homes)
    marker.style.left = screenX(playerX) + 'px'
    marker.style.top = screenY(playerZ) + 'px'
    for (const ride of rides) {
      const pin = markerFor(ride)
      pin.style.left = screenX(ride.hull.position.x) + 'px'
      pin.style.top = screenY(ride.hull.position.z) + 'px'
      pin.style.marginLeft = (ride.kind === 'car' ? -4 : 4) + 'px'
    }
    zoomReadout.textContent = Math.round(zoom * 100) + '%'
    const metres = [50, 100, 250, 500, 1000, 2000].find(length => length * scale >= 45) ?? 2000
    distance.style.width = metres * scale + 'px'
    distance.textContent = metres >= 1000 ? metres / 1000 + ' km' : metres + ' m'
    updateTarget()
  }
  function requestPaint() {
    if (pendingFrame) return
    pendingFrame = requestAnimationFrame(() => { pendingFrame = 0; paint() })
  }
  function clampCenter() {
    const limit = span / 2 * (1 - 1 / zoom)
    centerX = Math.min(limit, Math.max(-limit, centerX))
    centerZ = Math.min(limit, Math.max(-limit, centerZ))
  }
  function localPoint(event: MouseEvent) {
    const rect = canvas.getBoundingClientRect()
    return {x: event.clientX - rect.left, y: event.clientY - rect.top}
  }
  canvas.addEventListener('wheel', event => {
    event.preventDefault()
    pointer = localPoint(event)
    const before = pixelsPerMetre()
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? height : 1
    zoom = Math.max(1, Math.min(5, zoom * Math.exp(-event.deltaY * unit * .0018)))
    const shift = 1 / before - 1 / pixelsPerMetre()
    centerX += (pointer.x - width / 2) * shift
    centerZ += (pointer.y - height / 2) * shift
    clampCenter()
    updateTarget()
    requestPaint()
  }, {passive: false})
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag || zoom <= 1) return
    pointer = localPoint(event)
    drag = {id: event.pointerId, ...pointer}
    canvas.setPointerCapture(event.pointerId)
    clearTarget()
  })
  canvas.addEventListener('pointermove', event => {
    if (drag && drag.id !== event.pointerId) return
    pointer = localPoint(event)
    if (drag) {
      const scale = pixelsPerMetre()
      centerX -= (pointer.x - drag.x) / scale
      centerZ -= (pointer.y - drag.y) / scale
      drag.x = pointer.x
      drag.y = pointer.y
      clampCenter()
      requestPaint()
    } else updateTarget()
  })
  function endDrag(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return
    drag = undefined
    if (pointer && (pointer.x < 0 || pointer.x >= width || pointer.y < 0 || pointer.y >= height)) pointer = undefined
    updateTarget()
  }
  canvas.addEventListener('pointerup', event => {
    pointer = localPoint(event)
    endDrag(event)
  })
  canvas.addEventListener('pointercancel', event => {
    pointer = undefined
    endDrag(event)
  })
  canvas.addEventListener('lostpointercapture', endDrag)
  canvas.addEventListener('pointerleave', () => {
    pointer = undefined
    clearTarget()
  })
  new ResizeObserver(() => {
    if (!dialog.open) return
    pointer = undefined
    requestPaint()
  }).observe(chart)
  return {
    dialog,
    get target() { return target },
    show(east: number, south: number, yaw: number) {
      terrain ??= drawLand()
      homes=homePins()
      pins=[...staticPins,...homes.map(h=>({x:h.x,z:h.z,radius:7,target:{east:h.x,south:h.z,facing:h.yaw},label:h.label+' · H 传送至入口'}))]
      for (const {kind, item} of vehicleKeys) item.hidden = !rides.some(ride => ride.kind === kind)
      playerX = east
      playerZ = south
      marker.style.transform = `translate(-50%, -50%) rotate(${-yaw}rad)`
      zoom = 1
      centerX = centerZ = 0
      pointer = drag = undefined
      dialog.showModal()
      paint()
    },
    reject(message: string) { status.textContent = message },
  }
}
