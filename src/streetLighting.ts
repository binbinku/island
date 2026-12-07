import * as THREE from 'three'
import { span } from './terrain'

export type StreetLamp = { position: THREE.Vector3; yaw: number }

const range = 32
const cellSize = 64

// A fragment only evaluates lamps whose light can reach its map cell.
// Overlapping cones accumulate, including on roads far from the camera.
function lampGrid(lamps: StreetLamp[]) {
  const side = Math.ceil(span / cellSize)
  const cellAt = (coordinate: number) => THREE.MathUtils.clamp(Math.floor((coordinate + span / 2) / cellSize), 0, side - 1)
  const cells = Array.from({ length: side * side }, () => [] as StreetLamp[])
  let layers = 1
  for (const lamp of lamps) {
    const { x, z } = lamp.position
    for (let row = cellAt(z - range); row <= cellAt(z + range); row++) {
      for (let col = cellAt(x - range); col <= cellAt(x + range); col++) {
        const count = cells[row * side + col].push(lamp)
        layers = Math.max(layers, count)
      }
    }
  }
  const data = new Float32Array(side * side * layers * 4)
  cells.forEach((cell, i) => cell.forEach(({ position, yaw }, layer) => {
    const offset = (layer * cells.length + i) * 4
    position.toArray(data, offset)
    data[offset + 3] = yaw + 4 // Zero marks an empty slot, including for a lamp facing due east.
  }))
  const grid = new THREE.DataArrayTexture(data, side, side, layers)
  grid.type = THREE.FloatType
  grid.needsUpdate = true
  return grid
}

export function createStreetLighting(lamps: StreetLamp[]) {
  const warmWhite = new THREE.Color(0xffce91)
  const lens = new THREE.MeshStandardMaterial({ color: 0xd5cfb0, emissive: warmWhite, emissiveIntensity: 0 })
  const lenses = new THREE.InstancedMesh(new THREE.BoxGeometry(0.33, 0.07, 0.8), lens, lamps.length)
  lenses.name = '路灯灯罩'
  const transform = new THREE.Matrix4()
  lamps.forEach(({ position, yaw }, i) => {
    lenses.setMatrixAt(i, transform.makeRotationY(yaw).setPosition(position))
  })
  lenses.computeBoundingSphere()

  const grid = { value: lampGrid(lamps) }
  const intensity = { value: 0 }
  const prepared = new WeakSet<THREE.Material>()
  function apply(material: THREE.Material) {
    if (!(material instanceof THREE.MeshStandardMaterial) || prepared.has(material)) return
    prepared.add(material)
    const compile = material.onBeforeCompile.bind(material)
    const key = material.customProgramCacheKey()
    material.customProgramCacheKey = () => key + ':street-lights'
    material.onBeforeCompile = (shader, renderer) => {
      compile(shader, renderer)
      shader.uniforms.streetLampGrid = grid
      shader.uniforms.streetLampIntensity = intensity
      shader.uniforms.streetLampColor = { value: warmWhite }
      shader.fragmentShader = `
        uniform highp sampler2DArray streetLampGrid;
        uniform float streetLampIntensity;
        uniform vec3 streetLampColor;
      ` + shader.fragmentShader.replace('#include <lights_fragment_begin>', `
        #include <lights_fragment_begin>
        if (streetLampIntensity > 0.0) {
          vec3 surface = cameraPosition + transpose(mat3(viewMatrix)) * geometryPosition;
          ivec2 cell = ivec2(floor((surface.xz + ${(span / 2).toFixed(1)}) / ${cellSize.toFixed(1)}));
          ivec3 size = textureSize(streetLampGrid, 0);
          if (all(greaterThanEqual(cell, ivec2(0))) && all(lessThan(cell, size.xy))) {
            for (int layer = 0; layer < size.z; layer++) {
              vec4 lamp = texelFetch(streetLampGrid, ivec3(cell, layer), 0);
              if (lamp.w == 0.0) break;
              vec3 delta = lamp.xyz - surface;
              float distanceToLamp = length(delta);
              if (distanceToLamp >= ${range.toFixed(1)} || delta.y <= 0.0) continue;
              vec3 toLamp = delta / distanceToLamp;
              float yaw = lamp.w - 4.0;
              // The lens is cantilevered over the shoulder and aimed into the carriageway.
              vec3 toSourceAxis = vec3(-0.342 * sin(yaw), 0.940, -0.342 * cos(yaw));
              float beam = smoothstep(0.24, 0.68, dot(toSourceAxis, toLamp));
              directLight.direction = mat3(viewMatrix) * toLamp;
              directLight.color = streetLampColor * streetLampIntensity * beam *
                getDistanceAttenuation(distanceToLamp, ${range.toFixed(1)}, 2.0);
              directLight.visible = true;
              RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
            }
          }
        }`)
    }
    material.needsUpdate = true
  }
  function illuminate(root: THREE.Object3D) {
    root.traverse(object => {
      const material = (object as THREE.Mesh).material
      if (Array.isArray(material)) material.forEach(apply)
      else if (material) apply(material)
    })
  }
  function setLevel(level: number) {
    lens.emissiveIntensity = 5 * level
    intensity.value = 440 * level
  }
  return { lenses, illuminate, setLevel }
}
