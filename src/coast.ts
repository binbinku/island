type Point = [number, number]

// Shoreline control points in world metres, clockwise from the northwestern headland.
const shore: Point[] = [
  [-2640,-2210],[-2500,-2680],[-2170,-2600],[-2040,-2910],[-1770,-3000],[-1600,-2770],
  [-1350,-2700],[-1320,-2430],[-1130,-2340],[-980,-2600],[-1010,-2880],[-690,-2920],
  [-500,-3050],[-270,-2880],[-90,-2810],[100,-2600],[280,-2720],[480,-2890],
  [740,-2840],[890,-2660],[1060,-2810],[1270,-2990],[1510,-2920],[1710,-2700],
  [1920,-2820],[2190,-2710],[2400,-2850],[2600,-2510],[2540,-2260],[2860,-2160],
  [2940,-1870],[2800,-1590],[2540,-1470],[2500,-1280],[2730,-1360],[2930,-1210],
  [3020,-900],[2800,-760],[2610,-760],[2590,-575],[2800,-490],[2890,-220],
  [2770,60],[2940,215],[3020,530],[2810,690],[2710,895],[2520,990],[2500,1230],
  [2700,1390],[2910,1320],[2980,1640],[2760,1900],[2840,2130],[2610,2480],
  [2370,2520],[2230,2790],[1950,2750],[1770,2930],[1510,2990],[1360,2660],
  [1190,2610],[1110,2380],[860,2330],[660,2080],[420,2070],[180,2050],
  [-85,2220],[-400,2200],[-510,2510],[-700,2410],[-930,2670],[-1030,2910],
  [-1270,3000],[-1460,2730],[-1640,2680],[-1830,2870],[-2120,2790],[-2190,2550],
  [-2410,2620],[-2640,2380],[-2570,2150],[-2760,2070],[-2930,1870],[-2800,1540],
  [-2600,1430],[-2450,1190],[-2570,1020],[-2840,1080],[-2960,810],[-2830,520],
  [-3000,400],[-3050,120],[-2760,30],[-2620,-190],[-2800,-350],[-2950,-330],
  [-2990,-710],[-2790,-970],[-2670,-1170],[-2420,-1250],[-2330,-1460],[-2510,-1580],
  [-2780,-1580],[-2850,-1840],[-2670,-2010],
]

function smoothShore(points: Point[]): Point[] {
  return points.flatMap(([x, z], i) => {
    const [u, v] = points[(i + 1) % points.length]
    return [[0.8*x + 0.2*u, 0.8*z + 0.2*v], [0.2*x + 0.8*u, 0.2*z + 0.8*v]] as Point[]
  })
}

// The distance field preserves concave coves and keeps per-vertex coastal work bounded.
const edges = smoothShore(shore.map(([x,z]) => [x * 0.993, z * 0.987]))
const spacing = 40, half = 4000, count = 2 * half / spacing + 1
const distances = new Float32Array(count * count)
for (let row = 0; row < count; row++) {
  const z = row * spacing - half
  for (let col = 0; col < count; col++) {
    const x = col * spacing - half
    let distanceSq = Infinity, inside = false
    for (let i = 0, j = edges.length - 1; i < edges.length; j = i++) {
      const [ax, az] = edges[j], [bx, bz] = edges[i]
      const dx = bx - ax, dz = bz - az
      if ((az > z) !== (bz > z) && x < ax + (z - az) * dx / dz) inside = !inside
      const t = Math.max(0, Math.min(1, ((x - ax)*dx + (z - az)*dz) / (dx*dx + dz*dz)))
      distanceSq = Math.min(distanceSq, (x - ax - t*dx)**2 + (z - az - t*dz)**2)
    }
    distances[row * count + col] = Math.sqrt(distanceSq) * (inside ? 1 : -1)
  }
}

export function mainlandCoast(x: number, z: number) {
  const u = (x + half) / spacing, v = (z + half) / spacing
  const col = Math.floor(u), row = Math.floor(v), i = row * count + col
  const t = u - col, s = v - row
  return (1-s) * ((1-t)*distances[i] + t*distances[i+1]) + s * ((1-t)*distances[i+count] + t*distances[i+count+1])
}

type Islet = [number, number, number, number, number, 'ridge' | 'crescent' | 'twin' | 'skerry']
// Position, along/across radii and bearing. Islands cluster on the shelves and inside bays.
const islets: Islet[] = [
  [-3120,-2660,310,91,-34,'ridge'],[-3510,-2360,98,69,26,'skerry'],[-2670,-3060,132,101,57,'twin'],
  [-1840,-3370,282,156,6,'crescent'],[-1430,-3240,95,55,19,'ridge'],[-1160,-2690,66,41,-60,'skerry'],
  [-285,-3410,169,132,47,'twin'],[800,-3220,282,78,-20,'ridge'],[1990,-3200,108,64,91,'skerry'],
  [2890,-2920,243,166,25,'crescent'],[3150,-2590,91,46,45,'ridge'],
  [3310,-1590,250,102,-65,'twin'],[3140,-1140,90,70,37,'skerry'],[3390,-450,145,95,62,'crescent'],
  [3250,970,300,108,72,'ridge'],[3080,1410,64,38,30,'skerry'],[3100,2550,216,146,-43,'twin'],
  [2160,3260,243,118,-26,'crescent'],[1740,3475,68,45,12,'skerry'],[720,2910,200,80,55,'ridge'],
  [400,3000,95,84,38,'twin'],[-1050,3440,233,116,-12,'crescent'],[-2560,3090,289,95,-31,'ridge'],
  [-3340,1980,142,89,-61,'twin'],[-3070,1350,119,82,56,'crescent'],[-3420,230,241,86,82,'ridge'],
  [-3150,-1050,208,121,-28,'twin'],[-3470,-795,67,43,-40,'skerry'],
]
const islands = islets.map(([x,z,a,b,degrees,shape]) => {
  const angle = degrees * Math.PI / 180
  return {x,z,a,b,shape,cos:Math.cos(angle),sin:Math.sin(angle),reach:1.6 * Math.max(a,b) + 90}
})

export function offshoreCoast(x: number, z: number, coast: number) {
  for (const island of islands) {
    const dx = x - island.x, dz = z - island.z
    if (Math.max(Math.abs(dx),Math.abs(dz)) > island.reach) continue
    const u = (dx*island.cos + dz*island.sin) / island.a
    const v = (dz*island.cos - dx*island.sin) / island.b
    let d: number
    switch (island.shape) {
      case 'crescent':
        d = Math.min(1 - Math.hypot(u,v), Math.hypot((u-0.13)/0.76,(v-0.78)/0.95) - 1)
        break
      case 'twin':
        d = Math.max(1-Math.hypot((u+0.44)/0.74,(v+0.16)/0.82),1-Math.hypot((u-0.52)/0.58,(v-0.27)/0.93))
        break
      case 'ridge':
        d = 1 - Math.hypot(u, v - 0.6 * Math.sin(u*2.7))
        break
      case 'skerry':
        d = 1 - Math.max(0.9*Math.abs(u+0.33*v), Math.abs(v-0.22*u), 0.72*Math.abs(u-v))
        break
    }
    coast = Math.max(coast, d * island.b)
  }
  return coast
}
