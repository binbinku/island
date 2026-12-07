export type Obstacle = { east: number; north: number; radius: number; height: number; halfWidth: number; halfDepth: number; cos: number; sin: number }

export class ObstacleGrid {
  private readonly tiles = new Map<string, Obstacle[]>()
  private readonly tileSize = 24

  add(east: number, north: number, radius: number, height: number) {
    this.insert({ east, north, radius, height, halfWidth:0, halfDepth:0,cos:1,sin:0 })
  }

  addBox(east: number, north: number, width: number, depth: number, yaw: number, height: number) {
    this.insert({ east, north, height, radius:0, halfWidth:width/2, halfDepth:depth/2,cos:Math.cos(yaw),sin:Math.sin(yaw) })
  }

  collect(east: number, north: number, range: number, result: Set<Obstacle>) {
    this.visit(east,north,range,range,key => {
      this.tiles.get(key)?.forEach(obstacle => result.add(obstacle))
      return false
    })
  }

  private insert(o: Obstacle) {
    const extentX=Math.abs(o.cos)*o.halfWidth+Math.abs(o.sin)*o.halfDepth+o.radius
    const extentZ=Math.abs(o.sin)*o.halfWidth+Math.abs(o.cos)*o.halfDepth+o.radius
    this.visit(o.east,o.north,extentX,extentZ,key => {
      if (!this.tiles.has(key)) this.tiles.set(key, [])
      this.tiles.get(key)!.push(o)
      return false
    })
  }

  blocked(east: number, north: number, radius = 0.3) {
    return this.visit(east,north,radius,radius,key => this.tiles.get(key)?.some(o => {
      const x=east-o.east, z=north-o.north
      const dx = Math.max(0,Math.abs(x*o.cos-z*o.sin)-o.halfWidth)
      const dz = Math.max(0,Math.abs(x*o.sin+z*o.cos)-o.halfDepth)
      return dx*dx + dz*dz < (o.radius+radius)**2
    }) ?? false)
  }

  private visit(east: number, north: number, halfWidth: number, halfDepth: number, visitTile: (key: string) => boolean) {
    for (let col = Math.floor((east-halfWidth)/this.tileSize); col <= Math.floor((east+halfWidth)/this.tileSize); col++) {
      for (let row = Math.floor((north-halfDepth)/this.tileSize); row <= Math.floor((north+halfDepth)/this.tileSize); row++) {
        if (visitTile(col + ':' + row)) return true
      }
    }
    return false
  }
}
