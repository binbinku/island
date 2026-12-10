import * as THREE from 'three'
import { dominantBiome, sampleBiome, type Biome } from './biomes'
import { mainlandCoast } from './coast'
import { outcropBlock, outcropMaterial } from './outcropMesh'
import { reservedForScenery } from './infrastructureLayout'
import { grain, heightAt, inlandWaterAt, seeded, slopeAt, southBay } from './terrain'

import { composeOutcrop, formNames, profiles, type Form, type Profile } from './outcropForms'

type Point = { east: number; south: number }
type Layout = ReturnType<typeof composeOutcrop>
export type Outcrop = Point & { yaw: number; size: number; entry: Point; biome: Biome; form: Form; radius: number }
type Block = { matrix: THREE.Matrix4; color: THREE.Color; snow: number }
const population = 240
const regions: Biome[] = ['temperate','desert','snow']
const formKinds = Object.keys(formNames) as Form[]
const southBayForms: Form[] = ['split','ridge','needles']
const southBaySizes = [1,0.78,1.36]

function localPoint(site: Point & { yaw: number }, x: number, z: number): Point {
  const cos = Math.cos(site.yaw), sin = Math.sin(site.yaw)
  return { east:site.east+cos*x+sin*z, south:site.south+cos*z-sin*x }
}

function suitableFootprint(site: Point & {yaw: number}, layout: Layout) {
  const {east,south} = site, radius = layout.radius
  if (reservedForScenery(east,south,radius) || heightAt(east,south)<2 || slopeAt(east,south)>0.28) return false
  for (let dz=-radius; dz<=radius; dz+=4) {
    for (let dx=-radius; dx<=radius; dx+=4) {
      if (dx*dx+dz*dz > radius*radius) continue
      const bed = heightAt(east+dx,south+dz)
      if (bed<1 || inlandWaterAt(east+dx,south+dz,bed) || slopeAt(east+dx,south+dz)>0.43) return false
    }
  }
  const {x,z} = layout.steps
  const toe = localPoint(site,x,z+3.6), ledge = localPoint(site,x,z)
  return Math.abs(heightAt(toe.east,toe.south)-heightAt(ledge.east,ledge.south)) < 0.35
}

function placeOutcrops() {
  const sites: {pile: Outcrop; layout: Layout}[] = []
  const random = seeded(73281)
  const counts = {temperate:0, desert:0, snow:0}
  for (let i=0; i<population; i++) {
    const variation = seeded(104592 + Math.imul(i,2654435761))
    const form = southBayForms[i] ?? formKinds[Math.floor(variation()*formKinds.length)]
    const size = southBaySizes[i] ?? (0.51 + 1.47*variation()**1.4)
    const layout = composeOutcrop(form,size,variation)
    const region = regions.reduce((a,b) => counts[a]<=counts[b] ? a : b)
    // Two nearby silhouettes make the change of scale visible on the first walk.
    for (let attempt=0; attempt<5000; attempt++) {
      let east: number, south: number, yaw: number
      const nearBay = i<3 && attempt<1000
      if (nearBay) {
        yaw = -Math.PI/3 + (i===0 ? 0 : (i===1 ? -1 : 1)*(0.32+random()*0.39))
        const distance = i===0 ? 56 : i===1 ? 125+random()*70 : 190+random()*75
        east = southBay.east-distance*Math.sin(yaw)
        south = southBay.south-distance*Math.cos(yaw)
        if (i===0 && attempt>0) yaw += (attempt%2 ? -1 : 1)*Math.ceil(attempt/2)*0.08
      } else {
        east = (random()-0.5)*5800
        south = (random()-0.5)*5800
        yaw = random()*Math.PI*2
        if (mainlandCoast(east,south)<75 || Math.hypot(east-southBay.east,south-southBay.south)<90) continue
      }
      const biome = dominantBiome(sampleBiome(east,south,heightAt(east,south)))
      if (!nearBay && biome!==region) continue
      const spacing = nearBay ? 69 : 135 + 90*Math.max(0,grain(east,south,0.0016))
      if (sites.some(({pile}) => Math.hypot(east-pile.east,south-pile.south)<Math.max(spacing,layout.radius+pile.radius+10))) continue
      const site = {east,south,yaw}
      if (!suitableFootprint(site,layout)) continue
      const entry = localPoint(site,0,layout.entryZ)
      sites.push({pile:{...site,entry,biome,form,size,radius:layout.radius},layout})
      counts[biome]++
      break
    }
  }
  return sites
}

// Index upward-facing render triangles in metre-sized cells for vertical queries.
// Taking their upper envelope also resolves overlapping slabs in a stack.
type Surface = { x: number; y: number; z: number; bx: number; bz: number; cx: number; cz: number; by: number; cy: number; inv: number }
export class RockSurfaces {
  private readonly cells = new Map<number,Surface[]>()
  private key(col: number, row: number) { return (row + 1024) * 2048 + col + 1024 }

  add(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4) {
    const points = geometry.getAttribute('position')
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
    for (let i = 0; i < points.count; i += 3) {
      a.fromBufferAttribute(points,i).applyMatrix4(matrix)
      b.fromBufferAttribute(points,i+1).applyMatrix4(matrix)
      c.fromBufferAttribute(points,i+2).applyMatrix4(matrix)
      const bx = b.x-a.x, bz = b.z-a.z, cx = c.x-a.x, cz = c.z-a.z
      const det = bx*cz - bz*cx
      if (det >= -1e-8) continue
      const face = { x:a.x, y:a.y, z:a.z, bx, bz, cx, cz, by:b.y-a.y, cy:c.y-a.y, inv:1/det }
      for (let col = Math.floor(Math.min(a.x,b.x,c.x)/4); col <= Math.floor(Math.max(a.x,b.x,c.x)/4); col++) {
        for (let row = Math.floor(Math.min(a.z,b.z,c.z)/4); row <= Math.floor(Math.max(a.z,b.z,c.z)/4); row++) {
          const key = this.key(col,row)
          if (!this.cells.has(key)) this.cells.set(key,[])
          this.cells.get(key)!.push(face)
        }
      }
    }
  }

  at(x: number, z: number) {
    const faces = this.cells.get(this.key(Math.floor(x/4),Math.floor(z/4)))
    let height = -Infinity
    if (faces) for (const f of faces) {
      const dx = x-f.x, dz = z-f.z
      const u = (dx*f.cz-dz*f.cx)*f.inv, v = (f.bx*dz-f.bz*dx)*f.inv
      if (u >= -1e-7 && v >= -1e-7 && u+v <= 1.0000001) height = Math.max(height, f.y + u*f.by + v*f.cy)
    }
    return height
  }

  clearance(x: number, z: number, radius: number) {
    return Math.max(this.at(x,z), this.at(x-radius,z), this.at(x+radius,z), this.at(x,z-radius), this.at(x,z+radius))
  }
}

export function createOutcrops() {
  const sites = placeOutcrops(), piles = sites.map(site=>site.pile)
  const surfaces = new RockSurfaces()
  const variants = 2
  const shapes = profiles.flatMap((profile,i) =>
    Array.from({length:variants},(_,j) => outcropBlock(profile,133+179*i+281*j)))
  const material = outcropMaterial()
  const batches = new Map<string,{ shape: number; blocks: Block[] }>()
  const gray = new THREE.Color('#928981'), sand = new THREE.Color('#bc8963'), granite = new THREE.Color('#7f8891')
  const transform = new THREE.Object3D()
  sites.forEach(({pile,layout},index) => {
    const random = seeded(58451+Math.imul(index,2246822519))
    const climate = sampleBiome(pile.east,pile.south,heightAt(pile.east,pile.south))
    const color = gray.clone().multiplyScalar(climate.temperate)
      .add(sand.clone().multiplyScalar(climate.desert)).add(granite.clone().multiplyScalar(climate.snow))
    function instance(profile: Profile, p: Point, bottom: number, top: number, rx: number, rz: number, yaw: number, lean: number) {
      transform.position.set(p.east,bottom,p.south)
      transform.rotation.set(0,pile.yaw+yaw,lean,'YXZ')
      transform.scale.set(rx,top-bottom,rz)
      transform.updateMatrix()
      const shape = profiles.indexOf(profile)*variants + Math.floor(random()*variants)
      const matrix = transform.matrix.clone()
      surfaces.add(shapes[shape],matrix)
      // Nine render regions share the prototypes across hundreds of formations.
      const key = [Math.floor((pile.east+3750)/2500),Math.floor((pile.south+3750)/2500),shape].join('/')
      if (!batches.has(key)) batches.set(key,{ shape, blocks:[] })
      batches.get(key)!.blocks.push({ matrix, color:color.clone().multiplyScalar(0.83+random()*0.31), snow:climate.snow })
    }
    const base = layout.stones[0], basePoint = localPoint(pile,base.x,base.z)
    const stackBase = heightAt(basePoint.east,basePoint.south)
    for (const stone of layout.stones) {
      const p = localPoint(pile,stone.x,stone.z), ground = heightAt(p.east,p.south)
      const seat = stone.lift ? stackBase+stone.lift : ground
      const bottom = stone.lift ? seat : ground-0.27-0.4*Math.max(stone.rx,stone.rz)
      instance(stone.profile,p,bottom,seat+stone.height,stone.rx,stone.rz,stone.yaw,stone.lean)
    }
    const {x,z} = layout.steps
    const toe = localPoint(pile,x,z+3.6), firstTop = heightAt(toe.east,toe.south)+0.52
    for (const [offset,rx,rz,top] of [[2.35,1.55,1.45,firstTop],[0,2.1,1.8,firstTop+0.65]]) {
      const p = localPoint(pile,x,z+offset)
      instance('plate',p,heightAt(p.east,p.south)-1,top,rx,rz,0,0)
    }
  })
  const meshes: THREE.InstancedMesh[] = []
  for (const { shape, blocks } of batches.values()) {
    const geometry = shapes[shape].clone()
    geometry.setAttribute('snowCover', new THREE.InstancedBufferAttribute(Float32Array.from(blocks,b => b.snow),1))
    const mesh = new THREE.InstancedMesh(geometry, material, blocks.length)
    blocks.forEach((block,i) => { mesh.setMatrixAt(i,block.matrix); mesh.setColorAt(i,block.color) })
    mesh.castShadow = mesh.receiveShadow = true
    meshes.push(mesh)
  }
  shapes.forEach(shape => shape.dispose())
  // Vegetation makes thousands of clearance queries while populating the island.
  const cellSize = 128, clearings = new Map<string,Outcrop[]>()
  for (const pile of piles) {
    const key = Math.floor(pile.east/cellSize)+','+Math.floor(pile.south/cellSize)
    if (!clearings.has(key)) clearings.set(key,[])
    clearings.get(key)!.push(pile)
  }
  const maxRadius = Math.max(...piles.map(p=>p.radius))
  function reserved(east: number, south: number, padding: number) {
    const reach = maxRadius+padding
    for (let x=Math.floor((east-reach)/cellSize); x<=Math.floor((east+reach)/cellSize); x++) {
      for (let z=Math.floor((south-reach)/cellSize); z<=Math.floor((south+reach)/cellSize); z++) {
        if (clearings.get(x+','+z)?.some(p => (east-p.east)**2+(south-p.south)**2 < (p.radius+padding)**2)) return true
      }
    }
    const dx = piles[0].east-southBay.east, dz = piles[0].south-southBay.south
    const t = THREE.MathUtils.clamp(((east-southBay.east)*dx+(south-southBay.south)*dz)/(dx*dx+dz*dz),0,1)
    return Math.hypot(east-southBay.east-t*dx,south-southBay.south-t*dz) < 2+padding
  }
  return { piles, meshes, surfaces, reserved }
}
export type Outcrops = ReturnType<typeof createOutcrops>
