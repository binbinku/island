import * as THREE from 'three'
import { seeded } from './terrain'

const base = 1500, top = 2700
const tileSize = 16000
const horizonDistance = 38000
const halfWidth = horizonDistance + 6000
const samples = 32

// Build scattered cumulus banks from overlapping lobes. Wrap the tile at its
// edges so the wind can advect the entire field continuously.
function cloudBanks(width: number, height: number) {
  const shape = new Uint8Array(width * height * width)
  const random = seeded(80173)
  const spacing = width / 5
  function lobe(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) {
    for (let z = Math.floor(cz - rz); z <= cz + rz; z++) {
      const dz = (z - cz) / rz, row = (z + width) % width
      for (let y = Math.max(1, Math.floor(cy - ry)); y <= Math.min(height - 2, cy + ry); y++) {
        const dy = (y - cy) / ry, section = 1 - dy * dy - dz * dz
        if (section <= 0) continue
        const reach = rx * Math.sqrt(section)
        for (let x = Math.ceil(cx - reach); x <= cx + reach; x++) {
          const dx = (x - cx) / rx
          const i = (row * height + y) * width + (x + width) % width
          shape[i] = Math.max(shape[i], Math.round(255 * (section - dx * dx)))
        }
      }
    }
  }
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 5; col++) {
      if (random() < 0.27) continue
      const cx = (col + random()) * spacing
      const cz = (row + random()) * spacing
      const radius = spacing * (0.12 + 0.34 * random())
      const floor = height * (0.07 + 0.21 * random())
      const loft = height * (0.12 + 0.26 * random())
      lobe(cx, floor + loft * 0.55, cz, radius * 1.25, loft * 0.65, radius * 0.86)
      for (let i = 0; i < 16; i++) {
        const angle = random() * Math.PI * 2, spread = Math.sqrt(random())
        const r = radius * (0.22 + 0.43 * random())
        const h = loft * (0.38 + 0.8 * (1 - spread) + 0.45 * random())
        lobe(cx + Math.cos(angle) * spread * radius, floor + h, cz + Math.sin(angle) * spread * radius * 0.78,
          r, h, r * 0.84)
      }
    }
  }
  return shape
}

// Store density once so both view and sunlight rays can sample the same volume.
function cloudDensity() {
  const width = 256, height = 48
  const shape = cloudBanks(width, height)
  const density = new Uint8Array(width * height * width)
  const random = seeded(29037)
  for (let octave = 0; octave < 5; octave++) {
    const period = 12 << octave, vertical = 2 << octave
    const lattice = Float32Array.from({ length: period * period * (vertical + 1) }, () => random())
    const value = (x: number, y: number, z: number) =>
      lattice[((z % period) * (vertical + 1) + y) * period + x % period]
    const fade = (t: number) => t * t * (3 - 2 * t)
    const mix = THREE.MathUtils.lerp
    for (let z = 0; z < width; z++) {
      const north = z * period / width, row = Math.floor(north), fz = fade(north - row)
      for (let y = 0; y < height; y++) {
        const up = (y + 0.5) * vertical / height, layer = Math.floor(up), fy = fade(up - layer)
        for (let x = 0; x < width; x++) {
          const i = (z * height + y) * width + x
          if (!shape[i]) continue
          const east = x * period / width, col = Math.floor(east), fx = fade(east - col)
          const plane = (k: number) => mix(
            mix(value(col, layer, k), value(col + 1, layer, k), fx),
            mix(value(col, layer + 1, k), value(col + 1, layer + 1, k), fx), fy)
          density[i] += Math.round(mix(plane(row), plane(row + 1), fz) * (130 / 2 ** octave))
        }
      }
    }
  }
  for (let i = 0; i < density.length; i++) {
    if (!shape[i]) continue
    const mass = (shape[i] / 255 * 0.78 + (density[i] / 255 - 0.50) * 1.45 - 0.19) * 1.75
    density[i] = Math.round(255 * THREE.MathUtils.clamp(mass, 0, 1))
  }
  const texture = new THREE.Data3DTexture(density, width, height, width)
  texture.format = THREE.RedFormat
  texture.wrapR = texture.wrapS = THREE.RepeatWrapping
  texture.minFilter = texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

export function createCloudLayer() {
  const bounds = new THREE.BoxGeometry(2 * halfWidth, top - base, 2 * halfWidth)
  bounds.translate(0, (base + top) / 2, 0)
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setIndex(bounds.index)
  geometry.setAttribute('position', bounds.getAttribute('position'))
  geometry.instanceCount = samples

  const random = seeded(45619)
  const erosion = new THREE.Data3DTexture(Uint8Array.from({ length: 32 ** 3 }, () => random() * 255), 32, 32, 32)
  erosion.format = THREE.RedFormat
  erosion.wrapS = erosion.wrapT = erosion.wrapR = THREE.RepeatWrapping
  erosion.minFilter = erosion.magFilter = THREE.LinearFilter
  erosion.needsUpdate = true
  const uniforms = {
    density: { value: cloudDensity() },
    erosion: { value: erosion },
    sunDirection: { value: new THREE.Vector3() },
    sunlight: { value: new THREE.Color() },
    ambient: { value: new THREE.Color() },
    haze: { value: new THREE.Color() },
    windOffset: { value: new THREE.Vector2() },
  }
  const material = new THREE.ShaderMaterial({
    uniforms,
    defines: { CLOUD_BASE: base.toFixed(1), CLOUD_TOP: top.toFixed(1), SAMPLES: samples.toFixed(1),
      TILE_SIZE: tileSize.toFixed(1), HORIZON_DISTANCE: horizonDistance.toFixed(1) },
    side: THREE.BackSide, transparent: true, depthWrite: false,
    vertexShader: `
      varying vec3 exitRay;
      flat varying float slice;
      void main() {
        exitRay = position - cameraPosition;
        slice = SAMPLES - 1.0 - float(gl_InstanceID);
        vec4 clip = projectionMatrix * viewMatrix * vec4(position, 1.0);
        // Clouds extend beyond the gameplay far plane. Keep their proxy on screen.
        gl_Position = vec4(clip.xy, min(clip.z, clip.w), clip.w);
      }`,
    fragmentShader: `
      uniform highp sampler3D density, erosion;
      uniform vec3 sunDirection, sunlight, ambient, haze;
      uniform vec2 windOffset;
      uniform mat4 projectionMatrix;
      varying vec3 exitRay;
      flat varying float slice;

      float massAt(vec3 point) {
        vec2 uv = point.xz / TILE_SIZE;
        uv += vec2(0.12 * sin(uv.y * 2.78), 0.09 * sin(uv.x * 2.09 + 1.7)) - windOffset / TILE_SIZE;
        float mass = texture(density, vec3(uv.x, (point.y - CLOUD_BASE) / (CLOUD_TOP - CLOUD_BASE), uv.y)).r;
        if (mass < 0.025) return 0.0;
        vec3 detailPos = vec3(uv.x, point.y / TILE_SIZE, uv.y);
        float detail = 0.66 * texture(erosion, detailPos * 7.0).r + 0.34 * texture(erosion, detailPos * 18.0).r;
        return max(0.0, mass - 0.46 * detail);
      }
      float phaseHG(float cosine, float g) {
        return (1.0-g*g) / (12.56637 * pow(1.0+g*g-2.0*g*cosine, 1.5));
      }
      void main() {
        float exitDistance = length(exitRay);
        vec3 ray = exitRay / exitDistance;
        // All island and reflection cameras stay within the layer's horizontal bounds.
        float entry = 0.0;
        if (cameraPosition.y < CLOUD_BASE) entry = (CLOUD_BASE - cameraPosition.y) / max(ray.y, 0.00001);
        if (cameraPosition.y > CLOUD_TOP) entry = (cameraPosition.y - CLOUD_TOP) / max(-ray.y, 0.00001);
        float end = min(exitDistance, HORIZON_DISTANCE);
        if (end <= entry) discard;
        // Shorter intervals near the eye resolve nearby wisps while flying through the layer.
        vec2 t = (slice + vec2(0.0, 1.0)) / SAMPLES;
        t = mix(t, t*t, 0.85 * smoothstep(1200.0, 6000.0, end - entry));
        vec2 segment = entry + (end - entry) * t;
        // Integrate longer grazing intervals finely enough to keep distant banks continuous.
        float lengthOfSegment = segment.y - segment.x;
        float count = clamp(ceil(lengthOfSegment / 85.0), 1.0, 10.0);
        float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        float offset = mix(0.5, jitter, 0.65 * smoothstep(80.0, 300.0, lengthOfSegment));
        float massSum = 0.0, weightedDistance = 0.0;
        for (int i = 0; i < 10; i++) {
          if (float(i) >= count) break;
          float d = segment.x + lengthOfSegment * (float(i) + offset) / count;
          float m = massAt(cameraPosition + ray * d);
          massSum += m;
          weightedDistance += m * d;
        }
        if (massSum < 0.001) discard;
        float distanceAlongRay = weightedDistance / massSum;
        vec3 point = cameraPosition + ray * distanceAlongRay;
        float mass = massSum / count * (1.0 - smoothstep(0.7 * HORIZON_DISTANCE, HORIZON_DISTANCE, distanceAlongRay));
        vec4 clip = projectionMatrix * viewMatrix * vec4(point, 1.0);
        if (clip.z < -clip.w) discard;
        gl_FragDepth = min(1.0, 0.5 + 0.5 * clip.z / clip.w);

        float opticalDepth = 0.0;
        if (sunDirection.y > 0.0) {
          float reach = min((CLOUD_TOP - point.y) / max(sunDirection.y, 0.025), 4500.0);
          for (int i = 0; i < 4; i++) {
            vec2 s = (float(i) + vec2(0.0, 1.0)) / 4.0;
            vec2 depths = s * s * reach;
            opticalDepth += massAt(point + sunDirection * (depths.x + depths.y) * 0.5) * (depths.y - depths.x) * 0.007;
          }
        }
        float cosine = dot(ray, sunDirection);
        float phase = mix(phaseHG(cosine, 0.69), phaseHG(cosine, -0.18), 0.36);
        vec3 incoming = ambient + sunlight * (18.0 * phase * exp(-opticalDepth) + 0.42 * exp(-0.25 * opticalDepth));
        incoming = mix(haze, incoming, exp(-distanceAlongRay / 17000.0));
        float alpha = 1.0 - exp(-mass * (segment.y - segment.x) * 0.007);
        gl_FragColor = vec4(incoming, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Volumetric clouds'
  mesh.frustumCulled = false
  // Composite before the transparent objects at ground level.
  mesh.renderOrder = -1
  function advance(seconds: number) {
    const offset = uniforms.windOffset.value
    offset.set((offset.x + 6 * seconds) % tileSize, (offset.y + 2 * seconds) % tileSize)
  }
  return { mesh, uniforms, advance }
}
