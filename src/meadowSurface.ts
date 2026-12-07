import * as THREE from 'three'

// Seamless value noise. Each octave closes on the same texture boundary.
function noiseAt(u: number, v: number, cells: number, salt: number) {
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

// Red stores matted grass blades, green stores soil grain and blue marks grit.
function groundDetailTexture(random: () => number) {
  const side = 256, data = new Uint8Array(side * side * 4)
  const offset = (x: number, y: number) => 4 * ((x & (side - 1)) + (y & (side - 1)) * side)
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 112 + random() * 27
    data[i + 1] = 75 + random() * 103
    data[i + 3] = 255
  }
  for (let clump = 0; clump < 950; clump++) {
    const x = random() * side, y = random() * side, direction = random() * Math.PI * 2
    for (let blade = 0; blade < 7; blade++) {
      const angle = direction + (random() - 0.5) * 2.6, dx = Math.cos(angle), dy = Math.sin(angle)
      const length = 2 + random() ** 2 * 14, width = 0.55 + random() * 0.9
      const tone = 60 + random() * 155, bend = (random() - 0.5) * 3
      const baseX = x + (random() - 0.5) * 9, baseY = y + (random() - 0.5) * 9
      // Stroke along the spine, wrapping both sides of each tapered blade.
      for (let d = 0; d < length; d += 0.8) {
        const t = d / length, arc = bend * t * t, w = width * (1 - t) + 0.35
        const bx = baseX + dx * d - dy * arc, by = baseY + dy * d + dx * arc
        for (let row = Math.ceil(by-w); row <= by+w; row++) {
          for (let col = Math.ceil(bx-w); col <= bx+w; col++) {
            const coverage = Math.max(0, 1 - Math.hypot(col-bx, row-by) / w)
            const i = offset(col, row)
            data[i] += (tone - data[i]) * coverage
          }
        }
      }
    }
  }
  for (let chip = 0; chip < 720; chip++) {
    const x = random() * side, y = random() * side, radius = 0.6 + random() ** 2 * 2.2
    for (let row = Math.floor(y-radius); row <= y+radius; row++) {
      for (let col = Math.floor(x-radius); col <= x+radius; col++) {
        const dx = (col-x) / radius, dy = (row-y) / radius
        const edge = 1 - dx*dx - dy*dy*1.8
        if (edge <= 0) continue
        const i = offset(col, row)
        data[i + 1] = 125 - (dx - dy) * 65
        data[i + 2] = Math.min(1, edge*2) * 255
      }
    }
  }
  const map = new THREE.DataTexture(data, side, side)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  return map
}

const period = 37
export function createMeadowSurface(random: () => number) {
  const side = 256, data = new Uint8Array(side * side * 2)
  for (let z = 0; z < side; z++) {
    for (let x = 0; x < side; x++) {
      const u = (x + 0.5) / side, v = (z + 0.5) / side, i = (x + z * side) * 2
      data[i] = 255 * (0.58 * noiseAt(u, v, 7, 341) + 0.27 * noiseAt(u, v, 23, 711)
        + 0.15 * noiseAt(u, v, 78, 912))
      data[i + 1] = 255 * (0.65 * noiseAt(u, v, 5, 1230) + 0.35 * noiseAt(u, v, 17, 584))
    }
  }
  const patches = new THREE.DataTexture(data, side, side, THREE.RGFormat)
  patches.wrapS = patches.wrapT = THREE.RepeatWrapping
  patches.generateMipmaps = true
  patches.minFilter = THREE.LinearMipmapLinearFilter
  patches.magFilter = THREE.LinearFilter
  patches.needsUpdate = true

  // Sample the same two channels and world-space warp as the ground shader.
  function sample(x: number, z: number, result: THREE.Vector2) {
    const u = (x + 4 * Math.sin(z * 0.047)) * side / period - 0.5
    const v = (z + 5 * Math.sin(x * 0.039)) * side / period - 0.5
    const col = Math.floor(u), row = Math.floor(v)
    const at = (dx: number, dz: number) => 2 * (((col + dx) & (side - 1)) + ((row + dz) & (side - 1)) * side)
    const a = at(0, 0), b = at(1, 0), c = at(0, 1), d = at(1, 1)
    const channel = (i: number) => THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(data[a+i], data[b+i], u-col), THREE.MathUtils.lerp(data[c+i], data[d+i], u-col), v-row) / 255
    return result.set(channel(0), channel(1))
  }
  return { patches, detail: groundDetailTexture(random), sample }
}
export type MeadowSurface = ReturnType<typeof createMeadowSurface>

export const meadowColorFragment = `
  float meadow = climateSurface.z * (1.0 - smoothstep(180.0, 440.0, length(groundPos-cameraPosition)));
  if (meadow > 0.001) {
    vec2 p = groundPos.xz;
    vec2 warped = p + vec2(4.0*sin(p.y*0.047), 5.0*sin(p.x*0.039));
    vec2 cover = texture2D(meadowPatches, warped / ${period.toFixed(1)}).rg;
    vec3 detail = texture2D(meadowDetail, p*0.78 + cover*0.18).rgb;
    float fibers = detail.r - 0.5;
    float flecks = texture2D(strata, p*0.71).r - 0.80;
    float turf = smoothstep(0.18, 0.38, cover.r + fibers*0.17 + flecks*0.17);
    float straw = smoothstep(0.43, 0.79, cover.g + fibers*0.12);
    vec3 leaves = mix(vec3(0.084,0.148,0.043), vec3(0.195,0.190,0.069), straw);
    leaves *= (1.27-0.48*cover.r) * (1.0+fibers*1.25);
    vec3 soil = mix(vec3(0.112,0.070,0.040), vec3(0.225,0.151,0.087), cover.g);
    soil *= 0.98 + 1.2*flecks + 0.86*(detail.g-0.5);
    soil = mix(soil, vec3(0.205,0.183,0.139)*(0.55+detail.g), detail.b*0.78);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(soil, leaves, turf), meadow);
  }
`
