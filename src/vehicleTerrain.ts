import R from '@dimforge/rapier3d-compat'
import type { Vector3 } from 'three'
import { heightAt, step } from './terrain'
import type { Obstacle, ObstacleGrid } from './obstacles'

// Keep detailed collision surfaces around each vehicle, including parked ones.
const tileWidth = 4 * step
const cells = 24

export function vehicleTerrain(world: R.World, ground: (x:number,z:number)=>number, obstacles: ObstacleGrid) {
  const tiles = new Map<string,R.Collider>()
  const solids = new Map<Obstacle,R.Collider>()
  const centers: {x:number; z:number}[] = []

  let revision = -1

  function terrainTile(col:number,row:number) {
    const x = col * tileWidth, z = row * tileWidth
    const heights = new Float32Array((cells+1)**2)
    for (let i=0; i<=cells; i++) for (let j=0; j<=cells; j++) {
      heights[i*(cells+1)+j] = ground(x+i*tileWidth/cells,z+j*tileWidth/cells)
    }
    return world.createCollider(R.ColliderDesc.heightfield(cells,cells,heights,{x:tileWidth,y:1,z:tileWidth})
      .setTranslation(x+tileWidth/2,0,z+tileWidth/2).setFriction(0.85))
  }

  function obstacleCollider(o:Obstacle) {
    const halfHeight = o.height/2
    const shape = o.radius ? R.ColliderDesc.cylinder(halfHeight,o.radius)
      : R.ColliderDesc.cuboid(o.halfWidth,halfHeight,o.halfDepth)
    const angle = Math.atan2(o.sin,o.cos)/2
    return world.createCollider(shape.setRotation({x:0,y:Math.sin(angle),z:0,w:Math.cos(angle)})
      .setTranslation(o.east,(o.base ?? heightAt(o.east,o.north))+halfHeight,o.north))
  }

  return function refresh(rides: readonly {hull:{position:Vector3}}[]) {
    if (revision===obstacles.revision && centers.length===rides.length && rides.every(({hull:{position:p}},i)=>
      Math.floor(p.x/tileWidth)===centers[i].x && Math.floor(p.z/tileWidth)===centers[i].z)) return
    revision=obstacles.revision
    const needed = new Set<string>(), nearby = new Set<Obstacle>()
    centers.length = 0
    for (const {hull:{position:p}} of rides) {
      const x=Math.floor(p.x/tileWidth), z=Math.floor(p.z/tileWidth)
      centers.push({x,z})
      for (let col=x-1; col<=x+1; col++) for (let row=z-1; row<=z+1; row++) {
        const key = col+','+row
        needed.add(key)
        if (!tiles.has(key)) tiles.set(key,terrainTile(col,row))
      }
      obstacles.collect((x+0.5)*tileWidth,(z+0.5)*tileWidth,tileWidth*1.5,nearby)
    }
    for (const [key,tile] of tiles) if (!needed.has(key)) {
      world.removeCollider(tile,false)
      tiles.delete(key)
    }
    for (const o of nearby) if (!solids.has(o)) solids.set(o,obstacleCollider(o))
    for (const [o,collider] of solids) if (!nearby.has(o)) {
      world.removeCollider(collider,false)
      solids.delete(o)
    }
    world.updateSceneQueries()
  }
}
