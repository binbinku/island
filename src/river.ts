import { MathUtils } from 'three'

export type River = {
  name: string; kind: 'river'; axis: 'x' | 'z'; sign: 1 | -1
  start: number; tidalStart: number; end: number; ford: number
  source: number; mouth: number; bend: number; phase: number; width: number; head: number
}

// Stations increase downstream. Source and mouth are the coordinates across that axis.
export const rivers: River[] = [
  { name: '南湾河', kind: 'river', axis: 'z', sign: 1, start: 93.75, tidalStart: 1968.75, end: 2268.75,
    ford: 1160, source: 145, mouth: 410, bend: 173, phase: 0, width: 1, head: 41 },
  { name: '杉谷河', kind: 'river', axis: 'x', sign: -1, start: 1125, tidalStart: 2512.5, end: 2971.875,
    ford: 1830, source: 170, mouth: -180, bend: 155, phase: 1.4, width: 0.84, head: 43 },
  { name: '北岬河', kind: 'river', axis: 'z', sign: -1, start: 1406.25, tidalStart: 2531.25, end: 3028.125,
    ford: 2040, source: 520, mouth: 910, bend: 121, phase: 2.7, width: 0.78, head: 46 },
  { name: '赤沙河', kind: 'river', axis: 'x', sign: 1, start: 1078.125, tidalStart: 2381.25, end: 2821.875,
    ford: 1730, source: 1040, mouth: 1120, bend: 170, phase: 3.8, width: 0.88, head: 39 },
]
export function stationAt(r: River, x: number, z: number) { return r.sign * (r.axis === 'x' ? x : z) }
export function acrossAt(r: River, x: number, z: number) { return r.axis === 'x' ? z : x }
export function riverPoint(r: River, station: number, across: number) {
  return r.axis === 'x' ? { east: r.sign * station, south: across } : { east: across, south: r.sign * station }
}
export function riverCenter(r: River, station: number) {
  const t = MathUtils.clamp((station - r.start) / (r.tidalStart - r.start), 0, 1)
  return MathUtils.lerp(r.source, r.mouth, MathUtils.smoothstep(t, 0, 1)) + Math.sin(Math.PI*t) * r.bend
    * (Math.sin(12.5*t+r.phase) + 0.49*Math.sin(21.2*t-r.phase))
}
export function riverLevel(r: River, station: number) {
  const distance = Math.max(0, station - r.start)
  return (24 + (r.head - 24) * Math.exp(-distance / 95)) * Math.max(0, 1 - distance / (r.tidalStart - r.start))
}
function sectionAt(r: River, station: number) {
  const center = riverCenter(r, station)
  const scale = Math.hypot(1, (riverCenter(r, station + 1) - riverCenter(r, station - 1)) / 2)
  const width = r.width * (13 + 11 * MathUtils.smoothstep(station, r.start, r.start + 550)
    + 5 * Math.sin(station * 0.009)**2 + 10 * MathUtils.smoothstep(station, r.tidalStart - 340, r.tidalStart))
  const depth = MathUtils.lerp(0.22, 2.8, MathUtils.smoothstep(Math.abs(station - r.ford), 12, 68))
  return { river: r, center, scale, width, depth, level: riverLevel(r, station), reach: (width + 90) * scale }
}

export const groundStep = 9.375
const sections = new Map(rivers.map(r => [r, Array.from({length: 1 + (r.end - r.start) / groundStep},
  (_, i) => sectionAt(r, r.start + i * groundStep))]))
export function riverSection(r: River, station: number) {
  if (station < r.start || station > r.end) return
  const i = (station - r.start) / groundStep
  return Number.isInteger(i) ? sections.get(r)![i] : sectionAt(r, station)
}
export function channelAt(x: number, z: number) {
  for (const r of rivers) {
    const station = stationAt(r,x,z), across = acrossAt(r,x,z)
    if (across < Math.min(r.source,r.mouth)-600 || across > Math.max(r.source,r.mouth)+600) continue
    const section = riverSection(r,station)
    if (section && Math.abs(across - section.center) < section.reach) return section
  }
}
export function carveRiver(east: number, south: number, ground: number, section: ReturnType<typeof channelAt>) {
  if (!section) return ground
  const r = section.river, station = stationAt(r,east,south)
  const distance = Math.abs(acrossAt(r,east,south) - section.center) / section.scale
  const bed = section.level + section.depth * ((distance / section.width) ** 2 - 1)
  const cut = MathUtils.lerp(bed, ground, MathUtils.smoothstep(distance, section.width, section.width + 90))
  return MathUtils.lerp(ground, Math.min(ground, cut), MathUtils.smoothstep(station, r.start, r.start + 44))
}
