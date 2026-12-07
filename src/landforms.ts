import { MathUtils } from 'three'

export const lakes = [
  { name: '镜林湖', kind: 'fresh', east: -750, south: 480, width: 248, length: 155, level: 18, depth: 8 },
  { name: '霜纹冰湖', kind: 'ice', east: -420, south: -1660, width: 192, length: 130, level: 20, depth: 6 },
  { name: '月泉绿洲', kind: 'oasis', east: 1430, south: 660, width: 92, length: 65, level: 15, depth: 4 },
  { name: '苇原湖', kind: 'fresh', east: -1420, south: 1750, width: 285, length: 120, level: 14, depth: 9 },
  { name: '鹿鸣潭', kind: 'fresh', east: -1990, south: 600, width: 113, length: 172, level: 17, depth: 8 },
  { name: '松影湖', kind: 'fresh', east: -1030, south: -580, width: 164, length: 109, level: 15, depth: 6 },
  { name: '白桦冰湖', kind: 'ice', east: -1720, south: -1780, width: 155, length: 227, level: 15, depth: 7 },
  { name: '蓝脊冰湖', kind: 'ice', east: 1580, south: -2120, width: 230, length: 104, level: 12, depth: 8 },
  { name: '风井绿洲', kind: 'oasis', east: 1940, south: -455, width: 131, length: 71, level: 14, depth: 5 },
] as const
export type Lake = typeof lakes[number]

export function basinAt(east: number, south: number) {
  return lakes.find(lake => Math.abs(east - lake.east) < lake.width * 1.6 && Math.abs(south - lake.south) < lake.length * 1.6)
}

export function basinRadius(lake: Lake, east: number, south: number) {
  const across = (east - lake.east) / lake.width, down = (south - lake.south) / lake.length
  const angle = Math.atan2(down, across)
  const phase = lake.east * 0.004 + lake.south * 0.002
  return Math.hypot(across, down) / (1 + 0.13 * Math.sin(3 * angle + phase) + 0.075 * Math.cos(2 * angle - phase))
}

const hills = [
  [-1170, 170, 410, 300, 78], [-960, -20, 370, 215, 35],
  [-1550, 1160, 365, 320, 43], [-650, 1250, 370, 240, 32],
  [480, -1420, 460, 255, 86], [690, -1310, 350, 285, 44],
  [1100, 990, 270, 285, 53], [1890, -260, 410, 260, 62],
  [160, 40, 400, 270, 37],
]

export function inlandRelief(east: number, south: number, base: number, warp: number) {
  let ground = base
  for (const [centerX, centerZ, width, length, rise] of hills) {
    const radiusSq = ((east - centerX + warp * 0.48) / width) ** 2 + ((south - centerZ - warp * 0.27) / length) ** 2
    if (radiusSq < 1) ground += rise * (1 - radiusSq) ** 2
  }
  const lake = basinAt(east, south)
  if (!lake) return ground
  const radius = basinRadius(lake, east, south)
  const bank = lake.level + lake.depth * (radius ** 2 - 1)
  return MathUtils.lerp(bank, ground, MathUtils.smoothstep(radius, 1.12, 1.38))
}
