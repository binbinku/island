import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { grain, heightAt, inlandWaterAt, seeded, slopeAt, smooth, southBay, span } from './terrain'
import { sampleBiome } from './biomes'
import { cactus, dryShrub, fir, oasisPalm, shrubClump, woodlandTree, type Shrub, type WoodlandTree } from './biomeFlora'
import { lakes, basinAt, basinRadius } from './landforms'
import { channelAt } from './river'
import { mineralGeometry, mineralMaterials } from './mineralModel'
import { ObstacleGrid } from './obstacles'
import { places } from './places'
import { reservedForScenery } from './infrastructureLayout'
import type { Outcrops } from './outcrops'
import { snowGeometry, snowMaterial } from './snowCover'

import { HarvestWorld, type ResourceKind, type ResourceNode } from './harvesting'
import { fallenBranch, looseStone } from './resourceScenery'
import { placeBeachMinerals, placeInlandMinerals } from './mineralSites'
import type { GroundSpot } from './coastalSpawn'

type Placement = { east: number; height: number; north: number; yaw: number; size: number; tint: number; heightFactor?: number; color?: THREE.Color; snow?: number; resource?: ResourceNode }

function broadleafCrown() {
  const random = seeded(6344)
  const parts = Array.from({ length: 6 }, (_, lobe) => {
    const angle = lobe * 2.4
    const part = new THREE.IcosahedronGeometry(1, 1)
    const points = part.attributes.position
    const colors = new Float32Array(points.count * 3)
    for (let index = 0; index < points.count; index++) {
      const east = points.getX(index), up = points.getY(index), north = points.getZ(index)
      const bump = 1 + 0.21 * Math.sin(east * 41 + up * 17 + north * 23)
      points.setXYZ(index, east * bump, up * bump, north * bump)
      new THREE.Color('#57763b').multiplyScalar(0.9 + up * 0.23 + 0.23 * random()).toArray(colors, index * 3)
    }
    const radius = lobe === 0 ? 2.55 : 1.4 + random() * 0.85
    part.scale(radius, radius * 1.18, radius)
      .translate(lobe ? Math.cos(angle) * 1.7 : 0, lobe ? 3.9 + random() : 5.5, lobe ? Math.sin(angle) * 1.7 : 0)
    part.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    return part
  })
  const geometry = mergeGeometries(parts)!
  parts.forEach(part => part.dispose())
  return geometry
}

function canopyMaterial(lightLeaves = false) {
  const image = document.createElement('canvas')
  image.width = image.height = 128
  const brush = image.getContext('2d')!
  const random = seeded(32109)
  brush.fillStyle = lightLeaves ? '#e4e6d7' : '#8a9581'
  brush.fillRect(0, 0, 128, 128)
  for (let leaf = 0; leaf < 1850; leaf++) {
    const col = random()*128, row = random()*128, tilt = random()*Math.PI
    const tone = 51 + 34*random() + 8*Math.sin(col*Math.PI/32)*Math.sin(row*Math.PI/32)
    brush.fillStyle = 'hsl(75 12% ' + (lightLeaves ? 22 + tone*0.87 : tone) + '%)'
    const radius = 1.3 + random()*3.7
    for (const offsetX of [-128,0,128]) for (const offsetY of [-128,0,128]) {
      brush.beginPath()
      brush.ellipse(col+offsetX,row+offsetY,radius,radius*0.48,tilt,0,Math.PI*2)
      brush.fill()
    }
  }
  if (lightLeaves) {
    brush.fillStyle = '#fff'
    brush.fillRect(0,124,4,4)
  }
  const texture = new THREE.CanvasTexture(image)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.colorSpace = THREE.SRGBColorSpace
  return new THREE.MeshStandardMaterial({ map: texture, bumpMap: texture, bumpScale: 0.16, vertexColors: true, roughness: 0.92 })
}

export function vegetation(outcrops: Outcrops, invalidateShadows:()=>void) {
  const obstacles=new ObstacleGrid()
  const resources=new HarvestWorld(obstacles,invalidateShadows)
  function register(p:Placement,kind:ResourceKind,radius:number,height:number) {
    p.resource=resources.add(kind,p.east,p.north,p.height,radius*p.size,height*p.size*(p.heightFactor ?? 1))
  }
  const group = new THREE.Group()
  const random = seeded(81224)
  const growth = seeded(20816)
  const trees: Placement[] = [], conifers: Placement[] = [], snowyFirs: Placement[] = []
  const cacti: Placement[] = [], shrubs: Placement[] = [], rocks: Placement[] = []
  const palms: Placement[] = []
  const mixedTrees: Record<WoodlandTree, Placement[]> = { birch: [], pine: [], acacia: [] }
  const understory: Record<Shrub, Placement[]> = { hazel: [], willow: [], juniper: [] }
  const oases = lakes.filter(lake => lake.kind === 'oasis')
  function plantTree(stand: Placement[], item: Placement) {
    const age = growth()
    const mature = 0.79 + 0.72 * growth()
    item.size = age < 0.23 ? 0.30 + 0.43 * growth() : age > 0.91 ? 1.55 + 0.47 * growth() : mature
    item.heightFactor = 0.83 + 0.35 * growth()
    stand.push(item)
  }
  const grayRock = new THREE.Color('#e6e3dd'), sandstone = new THREE.Color('#e9cfb5'), granite = new THREE.Color('#dce1e3')
  for (let attempt = 0; attempt < 54000; attempt++) {
    const east = (random() - 0.5) * span, north = (random() - 0.5) * span
    const height = heightAt(east, north), grade = slopeAt(east, north)
    if (height < -1.5 || inlandWaterAt(east, north, height) || Math.hypot(east - southBay.east, north - southBay.south) < 8) continue
    if (oases.some(oasis => Math.abs(east - oasis.east) < oasis.width * 1.8 && basinRadius(oasis, east, north) < 1.5)) continue
    const biome = sampleBiome(east, north, height)
    const patch = grain(east, north, 0.0036) + grain(east, north, 0.017) * 0.3
    const place = (base: number, variation: number) => ({
      east, north, height: height - 0.18, yaw: random() * Math.PI * 2, size: base + random() * variation, tint: 0.75 + random() * 0.4,
    })
    const habitat = random()
    if (height > 2.5 && grade < 0.78 && habitat < biome.desert) {
      const chance = random()
      if (chance < 0.065 * biome.desert) cacti.push(place(0.65, 0.76))
      else if (chance < 0.33 + 0.22 * biome.temperate) shrubs.push(place(0.75, 1.15))
      else if (patch > -0.18 && growth() < 0.085) plantTree(mixedTrees.acacia, place(1, 0))
      else if (patch < 0.29) continue
      else rocks.push(place(0.8, 2.4))
    } else if (height > 3.3 && grade < 1.1 && habitat >= biome.desert && random() < (patch > -0.12 ? 0.88 : 0.13)) {
      if (habitat < biome.desert + biome.snow) {
        if (random() < 0.52 * (1 - smooth(160, 310, height))) {
          const stand = random() < biome.snow ? snowyFirs : conifers
          plantTree(growth() < 0.27 ? mixedTrees.pine : stand, place(1, 0))
        }
      } else if (height < 285 + patch * 52) {
        if (random() < 0.17 + 0.48 * biome.snow + 0.3 * smooth(65, 200, height)) {
          plantTree(growth() < 0.6 ? mixedTrees.pine : conifers, place(1, 0))
        } else {
          const birchChance = 0.30 + 0.26 * grain(east,north,0.002)
          plantTree(growth() < birchChance ? mixedTrees.birch : trees, place(1, 0))
        }
      }
    } else if (((grade > 0.68 && patch > 0.2) || patch > 0.35) && random() < 0.23) {
      const rock = place(0.6, grade > 0.68 ? 2.8 : 1.5)
      rock.height -= rock.size * 0.36
      rocks.push(rock)
    }
  }
  const grove = seeded(9714)
  for (const oasis of oases) {
    const target = palms.length + 36
    for (let attempt = 0; attempt < 450 && palms.length < target; attempt++) {
      const east = oasis.east + (grove() - 0.5) * 3.2 * oasis.width
      const north = oasis.south + (grove() - 0.5) * 3.2 * oasis.length
      const radius = basinRadius(oasis, east, north), height = heightAt(east, north)
      if (radius > 1.49 || height < oasis.level + 0.45 || slopeAt(east, north) > 0.55) continue
      if (palms.some(palm => Math.hypot(palm.east - east, palm.north - north) < 7)) continue
      plantTree(palms, { east, north, height: height - 0.12, yaw: grove() * Math.PI * 2, size: 1, tint: 0.83 + grove() * 0.27 })
    }
  }
  // Seed each thicket once; check each individual root against its own bank and slope.
  const thickets = seeded(2619)
  for (let i = 0; i < 17000; i++) {
    const x = (thickets()-0.5)*span, z = (thickets()-0.5)*span, bed = heightAt(x,z)
    if (bed < 2 || inlandWaterAt(x,z,bed)) continue
    const lake = basinAt(x,z), channel = channelAt(x,z)
    const damp = (lake && lake.kind !== 'ice' && basinRadius(lake,x,z) < 1.5)
      || (channel && bed > channel.level && bed - channel.level < 10)
    const climate = sampleBiome(x,z,bed), choice = thickets()
    const stand = damp ? understory.willow : choice < climate.snow ? understory.juniper
      : choice < climate.snow + climate.desert ? shrubs : understory.hazel
    const cover = grain(x,z,0.0036)
    if (!damp && thickets() > (cover < -0.15 ? 0.10 : 0.52)) continue
    const orientation = thickets()*Math.PI*2, count = 3 + Math.floor(thickets()*6)
    const spread = 2 + thickets()*4
    for (let j = 0; j < count; j++) {
      const along = (thickets()-0.5)*spread*2, across = (thickets()-0.5)*spread
      const east = x + Math.cos(orientation)*along - Math.sin(orientation)*across
      const north = z + Math.sin(orientation)*along + Math.cos(orientation)*across
      const height = heightAt(east,north)
      if (height < 1.3 || inlandWaterAt(east,north,height) || slopeAt(east,north) > 0.77
        || Math.hypot(east-southBay.east,north-southBay.south) < 8) continue
      stand.push({ east, north, height: height - 0.045, yaw: thickets()*Math.PI*2, size: 0.65 + thickets()*0.88,
        heightFactor: 0.74 + thickets()*0.46, tint: 0.77 + thickets()*0.38 })
    }
  }
  // Filter after generation so reserving a clearing doesn't reseed the rest of the island.
  for (const items of [trees, conifers, snowyFirs, ...Object.values(mixedTrees), ...Object.values(understory), cacti, shrubs, rocks, palms]) {
    let kept = 0
    for (const item of items) {
      const margin = (items === mixedTrees.acacia ? 6 : 4) * item.size
      if (outcrops.reserved(item.east,item.north,margin) || reservedForScenery(item.east,item.north,margin)) continue
      const bed = heightAt(item.east,item.north)
      item.snow = smooth(0.20,0.89,sampleBiome(item.east,item.north,bed).snow)*smooth(1.6,5.0,bed)
      items[kept++] = item
    }
    items.length = kept
  }
  // Planted courtyards and village verges are inside the natural-vegetation exclusion.
  for(const town of places.filter(p=>p.kind==='town')) {
    const style=town.buildings[0].style
    const canopy=style==='alpine'?snowyFirs:style==='adobe'?mixedTrees.acacia:mixedTrees.birch
    const hedge=style==='alpine'?understory.juniper:style==='adobe'?shrubs:understory.hazel
    for(const [i,[u,v]] of [[7,76],[-8,49],[7,-47],[-8,-8],[-31,22],[-37,-65],[34,40],[30,-77],[-74,71]].entries()) {
      const east=town.x+u,north=town.z+v
      canopy.push({east,north,height:heightAt(east,north)-.10,size:.68+(i%3)*.11,yaw:i*1.9,tint:.92,snow:style==='alpine'?.87:0})
      for(let j=0;j<3;j++) {
        const x=east+(j-1)*1.14,z=north+.65*Math.sin(j+i)
        hedge.push({east:x,north:z,height:heightAt(x,z)-.08,size:.51+.08*(j%2),yaw:j*2.1,tint:.89,snow:style==='alpine'?.79:0})
      }
    }
  }
  for (const rock of rocks) {
    const biome = sampleBiome(rock.east, rock.north, heightAt(rock.east, rock.north))
    rock.color = grayRock.clone().multiplyScalar(biome.temperate)
      .add(sandstone.clone().multiplyScalar(biome.desert)).add(granite.clone().multiplyScalar(biome.snow))
  }
  for (const [stand,radius,height] of [
    [mixedTrees.birch,.22,10.8],[mixedTrees.pine,.36,12.2],[mixedTrees.acacia,.34,7],
    [conifers,.38,9],[snowyFirs,.38,9],[trees,.39,8],[palms,.30,7],
  ] as const) for (const tree of stand) register(tree,'tree',radius,height)
  for (const plant of cacti) obstacles.add(plant.east,plant.north,.67*plant.size,3.2*plant.size)
  const minerals=seeded(35097), stone:Placement[]=[], ore:Placement[]=[]
  for (const rock of rocks) {
    const metal=minerals()<.28
    if (metal) {
      rock.color=undefined
      rock.snow=(rock.snow ?? 0)*.48
    }
    register(rock,metal?'ore':'boulder',1.8,1.8)
    const deposits=metal ? ore : stone
    deposits.push(rock)
  }
  const coated = new Map<THREE.MeshStandardMaterial,THREE.MeshStandardMaterial>()
  function instances(geometry: THREE.BufferGeometry, material: THREE.MeshStandardMaterial, items: Placement[], center: THREE.Vector3, near:boolean, snow?: Float32Array<ArrayBuffer>) {
    if (snow) {
      geometry = snowGeometry(geometry,snow)
      if (!coated.has(material)) coated.set(material,snowMaterial(material))
      material = coated.get(material)!
    }
    const mesh = new THREE.InstancedMesh(geometry, material, items.length)
    const transform = new THREE.Object3D(), tint = new THREE.Color(), normal=new THREE.Vector3()
    items.forEach((item, index) => {
      transform.position.set(item.east, item.height, item.north).sub(center)
      transform.rotation.set(0,item.yaw,0)
      if (item.resource?.kind==='pebble' || item.resource?.kind==='branch') {
        const {east:x,north:z}=item
        normal.set(heightAt(x-.5,z)-heightAt(x+.5,z),1,heightAt(x,z-.5)-heightAt(x,z+.5)).normalize()
        transform.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP,normal)
        transform.rotateY(item.yaw)
      }
      item.resource?.parts.push({mesh,index,near})
      transform.scale.set(item.size, item.size * (item.heightFactor ?? 1), item.size)
      transform.updateMatrix()
      mesh.setMatrixAt(index, transform.matrix)
      tint.set(0xffffff)
      if (item.color) tint.copy(item.color)
      mesh.setColorAt(index, tint.multiplyScalar(item.tint))
    })
    mesh.computeBoundingSphere()
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  }
  function batch(geometry: THREE.BufferGeometry, material: THREE.MeshStandardMaterial, items: Placement[],
    distant?: THREE.BufferGeometry, distantMaterial = material, groundShrub = false) {
    const tileSize = span / 8
    const tiles = new Map<number, Placement[]>()
    for (const item of items) {
      const key = Math.floor((item.east + span / 2) / tileSize) + 8 * Math.floor((item.north + span / 2) / tileSize)
      if (!tiles.has(key)) tiles.set(key, [])
      tiles.get(key)!.push(item)
    }
    for (const [key, placements] of tiles) {
      const east = (key % 8 + 0.5) * tileSize - span / 2
      const north = (Math.floor(key / 8) + 0.5) * tileSize - span / 2
      const center = new THREE.Vector3(east, heightAt(east, north), north)
      const snow = placements.some(p => p.snow) ? Float32Array.from(placements,p=>p.snow ?? 0) : undefined
      const near = instances(geometry, material, placements, center, true, snow)
      if (distant) {
        const lod = new THREE.LOD()
        lod.position.copy(center)
        lod.addLevel(near, 0)
        lod.addLevel(instances(distant, distantMaterial, placements, center, false, snow), groundShrub ? 730 : 1000, 0.1)
        if (groundShrub) lod.addLevel(new THREE.Object3D(), 1800, 0.12)
        group.add(lod)
      } else {
        near.position.copy(center)
        group.add(near)
      }
    }
  }
  const foliageMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })
  const leafDetail = canopyMaterial(true)
  for (const species of ['birch', 'pine', 'acacia'] as const) {
    const near = woodlandTree(species), far = woodlandTree(species, true)
    near.name = far.name = species
    batch(near, leafDetail, mixedTrees[species], far, foliageMaterial)
  }
  for (const species of ['hazel', 'willow', 'juniper'] as const) {
    const near = shrubClump(species), far = shrubClump(species, true)
    near.name = far.name = species
    batch(near, leafDetail, understory[species], far, foliageMaterial, true)
  }
  batch(oasisPalm(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, side: THREE.DoubleSide }), palms)
  batch(fir(false), foliageMaterial, conifers, fir(false, true))
  batch(fir(true), foliageMaterial, snowyFirs, fir(true, true))
  batch(cactus(), foliageMaterial, cacti)
  batch(dryShrub(), foliageMaterial, shrubs, dryShrub(true), foliageMaterial, true)
  batch(broadleafCrown(), canopyMaterial(), trees,
    new THREE.IcosahedronGeometry(1, 0).scale(3.6, 3.1, 3.6).translate(0, 4.9, 0),
    new THREE.MeshStandardMaterial({ color: 0x405a2c, roughness: 0.94 }))
  batch(new THREE.CylinderGeometry(0.2, 0.39, 4.8, 5).translate(0, 2.4, 0),
    new THREE.MeshStandardMaterial({ color: 0x635840 }), trees)
  const boulder=mineralGeometry(false), metalRock=mineralGeometry(true)
  const {rockMaterial,oreMaterial}=mineralMaterials()
  batch(boulder,rockMaterial,stone)
  batch(metalRock,oreMaterial,ore)
  function populateBeach(spawn:THREE.Vector3, starters:GroundSpot[], yaw:number) {
    const random=seeded(38924)
    const branches:Placement[]=[], pebbles:Placement[]=[]
    const scatter=(east:number,north:number,size:number):Placement=>({
      east,north,height:heightAt(east,north),size,yaw:random()*Math.PI*2,tint:.87+.23*random(),
    })
    function fragment(x:number,z:number,wood:boolean) {
      const p=scatter(x,z,1.25+.45*random())
      register(p,wood?'branch':'pebble',wood ? .45 : .28,.16)
      const fragments=wood ? branches : pebbles
      fragments.push(p)
    }
    function available(x:number,z:number,r:number) {
      const y=heightAt(x,z)
      return y>.5 && slopeAt(x,z)<.58 && !inlandWaterAt(x,z,y) && !reservedForScenery(x,z,r) &&
        !outcrops.reserved(x,z,r) && !obstacles.blocked(x,z,r)
    }
    // Give each 30 m patch of open land a stick and a stone. Jitter their
    // positions in opposite halves so the pair is spread along the walk.
    const patch=30
    for (let west=-span/2;west<span/2;west+=patch) {
      for (let north=-span/2;north<span/2;north+=patch) {
        const woodFirst=random()<.5, splitX=random()<.5
        for (let half=0;half<2;half++) {
          for (let attempt=0;attempt<2;attempt++) {
            const along=(half+.12+.76*random())*.5, across=.07+.86*random()
            const x=west+patch*(splitX?along:across), z=north+patch*(splitX?across:along)
            if (!available(x,z,.65)) continue
            if (Math.abs(x-spawn.x)<40 && Math.abs(z-spawn.z)<40 &&
                starters.some(p=>(p.x-x)**2+(p.z-z)**2<2.25)) continue
            fragment(x,z,(half===0)===woodFirst)
            break
          }
        }
      }
    }
    starters.forEach(({x,z},i)=>fragment(x,z,i%2===0))
    const groundMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1})
    batch(fallenBranch(),groundMaterial,branches)
    batch(looseStone(),groundMaterial,pebbles)

    // These original coastal nodes are addressed by position in existing saves.
    for (const kind of ['tree','boulder','ore'] as const) {
      const existing=kind==='tree' ? [...trees,...conifers,...snowyFirs,...palms,...Object.values(mixedTrees).flat()] : kind==='ore'?ore:stone
      if (existing.some(p=>Math.hypot(p.east-spawn.x,p.north-spawn.z)<65 && heightAt(p.east,p.north)>1)) continue
      for (let i=0;i<480;i++) {
        const angle=random()*Math.PI*2,d=18+random()*48
        const x=spawn.x+Math.cos(angle)*d,z=spawn.z+Math.sin(angle)*d
        if (!available(x,z,3) || starters.some(p=>Math.hypot(p.x-x,p.z-z)<3)) continue
        const p=scatter(x,z,.8+.35*random())
        p.height-=.15
        if (kind==='tree') {
          const biome=sampleBiome(x,z,p.height)
          const species=biome.snow>.5?'pine':biome.desert>.5?'acacia':'birch'
          register(p,kind,species==='birch' ? .22 : .36,9)
          batch(woodlandTree(species),leafDetail,[p],woodlandTree(species,true),foliageMaterial)
        } else {
          register(p,kind,1.8,1.8)
          batch(kind==='ore'?metalRock:boulder,kind==='ore'?oreMaterial:rockMaterial,[p])
        }
        break
      }
    }

    const deposits:{boulder:Placement[];ore:Placement[]}={boulder:[],ore:[]}
    const nearby:ResourceNode[]=[], sample=new THREE.Vector3()
    const sites={
      clear(x:number,z:number) {
        if (!available(x,z,3.6)) return false
        resources.nearby(sample.set(x,heightAt(x,z),z),4,nearby)
        return nearby.length===0
      },
      place(kind:'boulder'|'ore',east:number,north:number) {
        const variation=seeded(Math.round(east*9311+north*17431))
        const height=heightAt(east,north), snow=sampleBiome(east,north,height).snow
        const rock:Placement={east,north,height:height-.08,size:1.4+.28*variation(),yaw:variation()*2*Math.PI,
          tint:.9+.15*variation(),snow:snow*(kind==='ore'?.48:.85)}
        if (kind==='boulder') rock.color=granite
        register(rock,kind,1.8,1.8)
        deposits[kind].push(rock)
      }
    }
    const facing=placeBeachMinerals(spawn,yaw,starters,obstacles,outcrops.surfaces,sites)
    placeInlandMinerals(spawn,sites)
    batch(boulder,rockMaterial,deposits.boulder)
    batch(metalRock,oreMaterial,deposits.ore)
    return facing
  }
  return { group, obstacles, resources, populateBeach }
}
