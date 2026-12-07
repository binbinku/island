import * as THREE from 'three'
import { meadowAtlas, meadowCardGeometry, swatchUv } from './meadowCards'
import { meadowPlant, plantIndex, plantKinds } from './meadowPlants'
import type { MeadowSurface } from './meadowSurface'
import { reservedForScenery } from './infrastructureLayout'
import { grain, heightAt, inlandWaterAt, seeded, smooth } from './terrain'
import type { Biome } from './biomes'

const close = { tileSize: 14, radius: 2, trials: 1360, fadeStart: 18, end: 28 }
const distant = { tileSize: 32, radius: 5, trials: 920, fadeStart: 125, end: 160 }
type Band = typeof close
type Tile = { x: number; z: number; meshes: Map<number,THREE.InstancedMesh> }
type Pending = { tile: Tile; x: number; z: number; distance: number }

function coverVertexShader(source: string, band: Band) {
  return 'uniform vec3 meadowEye;\n' + source.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    vec3 root = (modelMatrix * instanceMatrix[3]).xyz;
    float range = distance(meadowEye, root);
    float size = 1.0 - smoothstep(${band.fadeStart}.0, ${band.end}.0, range);
    ${band === distant ? 'size *= smoothstep(5.0, 17.0, range);' : ''}
    transformed *= size;
    transformed.y -= (1.0-size)*0.09;
  `)
}

function coverMaterial(eye: THREE.Vector3, band: Band, atlas?: THREE.Texture, stone = false) {
  const material = new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: !atlas && !stone,
    side: stone ? THREE.FrontSide : THREE.DoubleSide, map: atlas ?? null, alphaTest: atlas ? 0.15 : 0,
    alphaToCoverage: !!atlas })
  material.customProgramCacheKey = () => atlas ? 'meadow-stand' : stone ? 'meadow-pebble' : 'meadow-plant'
  material.onBeforeCompile = shader => {
    shader.uniforms.meadowEye = {value:eye}
    shader.vertexShader = coverVertexShader(shader.vertexShader,band)
    if (atlas) {
      shader.vertexShader = 'attribute float swatch;\n' + shader.vertexShader.replace('#include <uv_vertex>',
        '#include <uv_vertex>\n'+swatchUv)
    }
    if (!stone) {
      const normal = atlas ? 'mat3(viewMatrix)*vec3(0.0,1.0,0.0)' : 'normalize(normal + mat3(viewMatrix)*vec3(0.0,0.86,0.0))'
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\nnormal = '+normal+';')
    }
  }
  return material
}

// Several metres of the same flowers make a drift. Both levels of detail use
// the same world-space fields for the bloom density and dominant species.
function plantStyle(x: number, z: number, straw: number, growth: number, random: () => number, stand: boolean) {
  const bloom = grain(x+317,z-725,0.069) + 0.26*grain(x-95,z+18,0.19)
  const flowering = smooth(-0.18,0.34,bloom)*growth
  const flowerChance = (stand ? 0.04+0.83*flowering : 0.018+0.36*flowering) / 3
  if (random() < flowerChance) {
    const variety = grain(x-127,z+836,0.047) + 0.36*(straw-0.5) + (random()-0.5)*0.19
    if (variety < -0.13) return plantIndex.sage
    return variety > 0.13 ? plantIndex.buttercup : plantIndex.daisy
  }
  const roll = random()
  if (roll < 0.08+straw*0.31) return plantIndex.oats
  return roll < 0.42+growth*0.35 ? plantIndex.bentgrass : plantIndex.fescue
}

export function createGroundCover(surface: MeadowSurface, biomeAt: (x: number, z: number, roll: number) => Biome | undefined) {
  const group = new THREE.Group(), eye = new THREE.Vector3()
  const plants = plantKinds.map(meadowPlant), pebble = new THREE.IcosahedronGeometry(1,0)
  pebble.name = 'pebble'
  const leafMaterial = coverMaterial(eye,close), stoneMaterial = coverMaterial(eye,close,undefined,true)
  const standMaterial = coverMaterial(eye,distant,meadowAtlas(plants))
  const nearDepth = new THREE.MeshDepthMaterial()
  nearDepth.onBeforeCompile = shader => {
    shader.uniforms.meadowEye = {value:eye}
    shader.vertexShader = coverVertexShader(shader.vertexShader,close)
  }
  const patch = new THREE.Vector2(), tint = new THREE.Color(), transform = new THREE.Object3D()
  const up = new THREE.Vector3(0,1,0), normal = new THREE.Vector3()
  const shale = new THREE.Color('#696354'), ochre = new THREE.Color('#a69779')

  function dryPlacement(habitat: 'snow' | 'desert', x: number, z: number, stands: boolean, random: () => number) {
    const snowy = habitat === 'snow'
    const shelter = smooth(0.27,0.75,patch.x + grain(x+74,z-193,0.035)*0.33)
    const density = snowy ? 0.025+0.21*shelter**1.8 : 0.012+0.16*shelter**2.3
    if (random() > density*(stands ? 1.24 : 1)) return
    const tall = random() < 0.16 + 0.44*shelter + (patch.y-0.5)*0.25
    const width = (0.74+0.50*random())*(0.92+0.20*shelter)
    const height = (0.61+0.54*random())*(0.90+0.22*shelter)
    transform.scale.set(width,height,width)
    // A neutral lightness variation keeps the snow caps cool. Desert plants
    // have olive-brown crowns and progressively bleached blades.
    if (snowy) {
      tint.setScalar(0.90+random()*0.13)
      return tall ? plantIndex.snowSeedgrass : plantIndex.snowTussock
    }
    tint.setRGB(0.96+patch.y*0.13,1.02-patch.y*0.11,0.92-patch.y*0.10).multiplyScalar(0.90+random()*0.17)
    return tall ? plantIndex.sandDropseed : plantIndex.duneNeedlegrass
  }

  function meadowPlacement(x: number, z: number, stands: boolean, random: () => number) {
    const growth = smooth(0.20,0.53,patch.x), straw = smooth(0.43,0.78,patch.y)
    if (!stands && random() < 0.005+0.10*(1-growth)**3) {
      const size = 0.022+random()**2*0.085
      transform.scale.set(size,size*(0.26+random()*0.32),size*(0.52+random()*0.46))
      tint.copy(shale).lerp(ochre,random())
      return plants.length
    }
    if (random() > growth*(0.83+0.16*growth)) return
    const style = plantStyle(x,z,straw,growth,random,stands)
    const width = (0.74+random()*0.69)*(0.82+growth*0.29)
    const height = (0.56+growth*0.53)*(0.76+random()*0.56)
    transform.scale.set(width,height,width)
    tint.setRGB(0.88+0.24*straw,1.02-0.08*straw,0.94-0.14*straw).multiplyScalar(0.91+random()*0.17)
    return style
  }

  function batch(geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number) {
    const mesh = new THREE.InstancedMesh(geometry,material,capacity)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.receiveShadow = true
    if (material !== standMaterial) {
      mesh.castShadow = true
      mesh.customDepthMaterial = nearDepth
    }
    mesh.boundingSphere = new THREE.Sphere()
    mesh.count = 0
    mesh.visible = false
    return mesh
  }

  function stream(band: Band) {
    const stands = band === distant, {tileSize,radius,trials} = band, side = 2*radius+1
    const layer = new THREE.Group()
    group.add(layer)
    const tiles: Tile[] = Array.from({length:side*side},()=>({x:NaN,z:NaN,meshes:new Map()}))
    let lastX = NaN, lastZ = NaN, pending: Pending[] = []
    function fill(tile: Tile, col: number, row: number) {
      const left = col*tileSize, top = row*tileSize
      tile.x = col
      tile.z = row
      for (const mesh of tile.meshes.values()) mesh.count = 0
      const random = seeded(Math.imul(col,73856093) ^ Math.imul(row,19349663) ^ (stands ? 65537 : 9276543))
      const margin = stands ? 1.5 : 0.38
      const nearConstruction = reservedForScenery(left+tileSize/2,top+tileSize/2,tileSize*0.72+margin)
      let lowest = Infinity, highest = -Infinity
      for (let i=0; i<trials; i++) {
        const x = left+random()*tileSize, z = top+random()*tileSize
        const habitat = biomeAt(x,z,random())
        if (!habitat || (nearConstruction && reservedForScenery(x,z,margin))) continue
        surface.sample(x,z,patch)
        const style = habitat === 'temperate' ? meadowPlacement(x,z,stands,random) : dryPlacement(habitat,x,z,stands,random)
        if (style === undefined) continue
        const bed = heightAt(x,z)
        if (bed < 2.5 || inlandWaterAt(x,z,bed)) continue
        const key = stands ? 0 : style
        let mesh = tile.meshes.get(key)
        if (!mesh) {
          const stone = style === plants.length
          mesh = stands ? batch(meadowCardGeometry(trials),standMaterial,trials) :
            batch(stone ? pebble : plants[style],stone ? stoneMaterial : leafMaterial,trials)
          tile.meshes.set(key,mesh)
          layer.add(mesh)
        }
        if (stands) mesh.geometry.getAttribute('swatch').setX(mesh.count,style)
        normal.set(heightAt(x-0.2,z)-heightAt(x+0.2,z),0.4,heightAt(x,z-0.2)-heightAt(x,z+0.2)).normalize()
        transform.quaternion.setFromUnitVectors(up,normal)
        transform.rotateY(random()*Math.PI*2)
        transform.position.set(x-left,bed,z-top)
        transform.updateMatrix()
        mesh.setMatrixAt(mesh.count,transform.matrix)
        mesh.setColorAt(mesh.count,tint)
        mesh.count++
        lowest = Math.min(lowest,bed)
        highest = Math.max(highest,bed)
      }
      for (const mesh of tile.meshes.values()) {
        mesh.visible = mesh.count > 0
        if (!mesh.visible) continue
        mesh.position.set(left,0,top)
        mesh.boundingSphere!.center.set(tileSize/2,(highest+lowest)/2,tileSize/2)
        mesh.boundingSphere!.radius = Math.hypot(tileSize/Math.SQRT2,(highest-lowest)/2)+3
        const attributes = [mesh.instanceMatrix, mesh.instanceColor!]
        if (stands) attributes.push(mesh.geometry.getAttribute('swatch') as THREE.InstancedBufferAttribute)
        for (const a of attributes) {
          a.clearUpdateRanges()
          a.addUpdateRange(0,mesh.count*a.itemSize)
          a.needsUpdate = true
        }
      }
    }
    function update(active: boolean) {
      layer.visible = active
      if (!active) return
      const cx = Math.floor(eye.x/tileSize), cz = Math.floor(eye.z/tileSize)
      if (cx !== lastX || cz !== lastZ) {
        lastX = cx
        lastZ = cz
        pending = []
        const wrap = (n: number) => (n%side+side)%side
        for (let dz=-radius; dz<=radius; dz++) for (let dx=-radius; dx<=radius; dx++) {
          const x = cx+dx, z = cz+dz, tile = tiles[wrap(z)*side+wrap(x)]
          const ready = x === tile.x && z === tile.z
          for (const mesh of tile.meshes.values()) mesh.visible = ready && mesh.count>0
          if (!ready) pending.push({tile,x,z,distance:Math.hypot((x+0.5)*tileSize-eye.x,(z+0.5)*tileSize-eye.z)})
        }
        pending.sort((a,b)=>b.distance-a.distance)
      }
      // Fill the nearest missing tiles first after a teleport, then use a small
      // per-frame budget. Ordinary running reuses the overlapping rows.
      const deadline = performance.now()+(stands ? 3 : 4)
      while (pending.length) {
        const next = pending.pop()!
        fill(next.tile,next.x,next.z)
        if (performance.now() >= deadline) break
      }
    }
    return update
  }
  const near = stream(close), far = stream(distant)
  function update(position: THREE.Vector3) {
    eye.copy(position)
    const altitude = eye.y-heightAt(eye.x,eye.z)
    group.visible = altitude < distant.end
    near(altitude < close.end)
    far(group.visible)
  }
  return {group,update}
}
