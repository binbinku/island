import * as THREE from 'three'
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js'

// Seamless value noise. Each octave closes on the same texture boundary.
export function tileNoise(u: number, v: number, cells: number, salt: number) {
  const x = Math.floor(u * cells), z = Math.floor(v * cells)
  function corner(dx: number, dz: number) {
    let h = Math.imul((x + dx) % cells, 374761393) + Math.imul((z + dz) % cells, 668265263) + salt
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
  }
  const tx = THREE.MathUtils.smoothstep(u * cells - x, 0, 1)
  const tz = THREE.MathUtils.smoothstep(v * cells - z, 0, 1)
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(corner(0, 0), corner(1, 0), tx),
    THREE.MathUtils.lerp(corner(0, 1), corner(1, 1), tx), tz)
}

export function mineralMaps(repeats: number) {
  const side = 256, noise = new ImprovedNoise()
  const relief = new Float32Array(side ** 2)
  const surface = new Uint8Array(side ** 2 * 4)
  const normals = new Uint8Array(side ** 2 * 4)
  for (let row = 0; row < side; row++) {
    for (let col = 0; col < side; col++) {
      const east = col / side, north = row / side
      const periodic = (scale: number) => {
        const sample = (offsetX: number, offsetZ: number) => noise.noise((east-offsetX)*scale,(north-offsetZ)*scale,3.7)
        return THREE.MathUtils.lerp(THREE.MathUtils.lerp(sample(0,0),sample(1,0),east),
          THREE.MathUtils.lerp(sample(0,1),sample(1,1),east),north)
      }
      const veins = periodic(7), strata = Math.sin(Math.PI * 2 * (east*3 + north*6 + veins*1.2))
      const field = veins + 0.42*periodic(23) + 0.22*periodic(76) - 0.26*Math.max(0,strata)**6
      relief[row * side + col] = field
      const offset = (row * side + col) * 4
      surface[offset] = THREE.MathUtils.clamp(210 + field * 64, 120, 252)
      surface[offset+1] = THREE.MathUtils.clamp(219 + field*34, 175, 245)
      surface[offset+2] = 0
      surface[offset+3] = 255
    }
  }
  const height = (col: number, row: number) => relief[((row+side)%side)*side + (col+side)%side]
  for (let row = 0; row < side; row++) {
    for (let col = 0; col < side; col++) {
      const offset = (row * side + col) * 4
      const normal = new THREE.Vector3(height(col-1,row)-height(col+1,row),height(col,row-1)-height(col,row+1),0.34).normalize()
      normals.set([(normal.x*0.5+0.5)*255,(normal.y*0.5+0.5)*255,(normal.z*0.5+0.5)*255,255],offset)
    }
  }
  const texture = (data: Uint8Array<ArrayBuffer>) => {
    const map = new THREE.DataTexture(data, side, side)
    map.wrapS = map.wrapT = THREE.RepeatWrapping
    map.repeat.setScalar(repeats)
    map.generateMipmaps = true
    map.minFilter = THREE.LinearMipmapLinearFilter
    map.magFilter = THREE.LinearFilter
    map.needsUpdate = true
    return map
  }
  return { normalMap: texture(normals), roughnessMap: texture(surface) }
}
