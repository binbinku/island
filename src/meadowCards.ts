import * as THREE from 'three'
import { plantIndex, plantKinds } from './meadowPlants'
import { seeded } from './terrain'

const columns = 3, rows = Math.ceil(plantKinds.length / columns)
const cellWidth = 256, cellHeight = 128

// Bake little stands of the actual plants, including their flower heads, into
// transparent swatches. Mid-distance silhouettes then match the nearby plants.
export function meadowAtlas(plants: THREE.BufferGeometry[]) {
  const canvas = document.createElement('canvas')
  canvas.width = columns*cellWidth
  canvas.height = rows*cellHeight
  const ctx = canvas.getContext('2d')!
  const random = seeded(77433), tone = new THREE.Color()
  for (let style=0; style<plantKinds.length; style++) {
    type Face = { x: number[]; y: number[]; depth: number; color: string }
    const faces: Face[] = []
    const snowy = style === plantIndex.snowTussock || style === plantIndex.snowSeedgrass
    const sandy = style === plantIndex.duneNeedlegrass || style === plantIndex.sandDropseed
    const clumps = snowy ? 7 : sandy ? 4 : 21
    for (let clump=0; clump<clumps; clump++) {
      let understory: number = clump%4 === 0 ? plantIndex.fescue : plantIndex.bentgrass
      if (snowy) understory = plantIndex.snowTussock
      if (sandy) understory = plantIndex.duneNeedlegrass
      const variant = clump%3 === 0 || clump%7 === 0 ? style : understory
      const mesh = plants[variant], pos = mesh.attributes.position, color = mesh.attributes.color
      const idx = mesh.getIndex()!, turn = random()*Math.PI*2
      const cos = Math.cos(turn), sin = Math.sin(turn), size = 0.74+random()*0.49
      const offset = (random()-0.5)*1.72, depth = random()-0.5
      const screenX: number[] = [], screenY: number[] = [], screenZ: number[] = []
      for (let i=0; i<pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i)
        const px = offset+(x*cos-z*sin)*size, pz = depth+(z*cos+x*sin)*size
        screenX.push(cellWidth*(0.5+px/2.65))
        screenY.push(cellHeight*(0.91-pos.getY(i)*size*0.94+pz*0.075))
        screenZ.push(pz)
      }
      for (let t=0; t<idx.count; t+=3) {
        const a = idx.getX(t), b = idx.getX(t+1), c = idx.getX(t+2)
        tone.setRGB((color.getX(a)+color.getX(b)+color.getX(c))/3,
          (color.getY(a)+color.getY(b)+color.getY(c))/3, (color.getZ(a)+color.getZ(b)+color.getZ(c))/3)
        faces.push({x:[screenX[a],screenX[b],screenX[c]],y:[screenY[a],screenY[b],screenY[c]],
          depth:screenZ[a]+screenZ[b]+screenZ[c],color:tone.getStyle()})
      }
    }
    // Canvas origin is at the top. Texture V increases from the bottom.
    ctx.save()
    ctx.translate(style%columns*cellWidth,(rows-1-Math.floor(style/columns))*cellHeight)
    ctx.beginPath()
    ctx.rect(2,2,cellWidth-4,cellHeight-4)
    ctx.clip()
    faces.sort((a,b)=>a.depth-b.depth)
    for (const {x,y,color} of faces) {
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.moveTo(x[0],y[0])
      ctx.lineTo(x[1],y[1])
      ctx.lineTo(x[2],y[2])
      ctx.fill()
    }
    ctx.restore()
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return map
}

export function meadowCardGeometry(capacity: number) {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = []
  // A shallow fold and two intersecting swatches give the stand depth when
  // viewed along the ground. The lower edge sits just below its terrain root.
  for (const a of [0, Math.PI/2]) {
    const first = positions.length/3
    for (let i=0; i<3; i++) {
      const across = (i-1)*1.32, bend = i===1 ? 0.16 : 0
      const x = Math.cos(a)*across-Math.sin(a)*bend, z = Math.sin(a)*across+Math.cos(a)*bend
      positions.push(x,-0.11,z, x,0.96,z)
      uvs.push(i/2,0, i/2,1)
    }
    for (const i of [first,first+2]) indices.push(i,i+2,i+1, i+1,i+2,i+3)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2))
  geometry.setAttribute('swatch',new THREE.InstancedBufferAttribute(new Float32Array(capacity),1).setUsage(THREE.DynamicDrawUsage))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.name = 'meadow stands'
  return geometry
}

export const swatchUv = `
  vMapUv = (vMapUv + vec2(mod(swatch,${columns}.0), floor(swatch/${columns}.0))) / vec2(${columns}.0,${rows}.0);
`
