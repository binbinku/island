import * as THREE from 'three'
import { Sky } from 'three/addons/objects/Sky.js'
import { SunLight } from 'three/addons/lights/SunLight.js'
import type { Water } from 'three/addons/objects/Water.js'
import { createCloudLayer } from './clouds'
import { heightAt, span } from './terrain'
import { createIslandFog } from './visibility'

export const initialMinutes = 12 * 60

export function outdoorLampLevel(minutes: number) {
  const sun = Math.cos((minutes / 60 - 12) * Math.PI / 12)
  return 1 - THREE.MathUtils.smoothstep(sun, -0.08, 0.14)
}

export function createDaylight(scene: THREE.Scene, renderer: THREE.WebGLRenderer, water: Water) {
  const skyScene = new THREE.Scene()
  const sky = new Sky()
  sky.scale.setScalar(6000)
  const uniforms = sky.material.uniforms
  uniforms.rayleigh.value = 1.45
  uniforms.turbidity.value = 2.4
  uniforms.mieCoefficient.value = 0.003
  uniforms.cloudCoverage.value = 0
  sky.material.fragmentShader = 'uniform vec3 horizonTint;\n' + sky.material.fragmentShader.replace(
    'gl_FragColor = vec4( texColor, 1.0 );',
    `vec3 atmosphere = texColor * 0.105 + vec3(0.003, 0.006, 0.014) * (1.0 - smoothstep(-0.14, 0.0, vSunDirection.y));
     gl_FragColor = vec4(mix(atmosphere, horizonTint, 0.22 * (1.0 - smoothstep(0.0, 0.16, direction.y))), 1.0);`)
  sky.frustumCulled = false
  sky.renderOrder = -Infinity
  sky.onBeforeRender = (_renderer, _scene, camera) => { sky.matrixWorld.copyPosition(camera.matrixWorld) }
  const clouds = createCloudLayer()
  scene.add(sky, clouds.mesh)
  // Only the clear atmosphere is captured for environment lighting and distance fog.
  const environmentSky = new THREE.Mesh(sky.geometry, sky.material)
  environmentSky.scale.copy(sky.scale)
  skyScene.add(environmentSky)
  const target = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
  const capture = new THREE.CubeCamera(1, 15000, target)
  scene.environment = target.texture
  scene.environmentIntensity = 0.32
  const { fog, prepareFogMaterials } = createIslandFog(scene, target.texture, span)
  uniforms.horizonTint = { value: fog.color }
  clouds.uniforms.haze.value = fog.color

  const ambient = new THREE.HemisphereLight(0xc5e6ff, 0xb7aa7f)
  const sun = new SunLight()
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.far = span * 2
  sun.shadow.bias = -0.00002
  sun.shadow.normalBias = 0.018
  scene.add(ambient, sun)

  const direction = new THREE.Vector3()
  const tilt = THREE.MathUtils.degToRad(26)
  const daySun = new THREE.Color(0xffefcf), lowSun = new THREE.Color(0xff985a)
  const dayHaze = new THREE.Color(0xb4d5dc), lowHaze = new THREE.Color(0xd89c88), nightHaze = new THREE.Color(0x172435)
  const waterUniforms = water.material.uniforms
  function setTime(minutes: number) {
    const angle = (minutes / 60 - 12) * Math.PI / 12
    direction.set(-Math.sin(angle), Math.cos(angle) * Math.cos(tilt), Math.cos(angle) * Math.sin(tilt))
    const direct = THREE.MathUtils.smoothstep(direction.y, 0, 0.35)
    const daylight = THREE.MathUtils.smoothstep(direction.y, -0.14, 0.28)
    const highSun = THREE.MathUtils.smoothstep(direction.y, 0, 0.5)

    sun.position.copy(direction)
    sun.color.copy(lowSun).lerp(daySun, highSun)
    sun.intensity = 2.45 * direct
    sun.shadow.intensity = direct
    ambient.intensity = THREE.MathUtils.lerp(0.065, 0.78, daylight)
    ambient.color.setHex(0x819dc6).lerp(new THREE.Color(0xc5e6ff), daylight)
    fog.color.copy(lowHaze).lerp(dayHaze, highSun).lerp(nightHaze, 1 - daylight)

    uniforms.sunPosition.value.copy(direction)
    clouds.uniforms.sunDirection.value.copy(direction)
    clouds.uniforms.sunlight.value.copy(sun.color).multiplyScalar(direct)
    clouds.uniforms.ambient.value.setRGB(0.004, 0.008, 0.016).lerp(new THREE.Color(0.28, 0.38, 0.52), daylight)
    waterUniforms.sunDirection.value.copy(direction)
    waterUniforms.sunColor.value.copy(sun.color).multiplyScalar(sun.intensity)
    waterUniforms.waterIllumination.value.setRGB(0.025, 0.04, 0.065).lerp(new THREE.Color(1, 1, 1), daylight)

    capture.update(renderer, skyScene)
    renderer.shadowMap.needsUpdate = true
  }
  function updatePlayShadows(camera: THREE.PerspectiveCamera) {
    if (sun.intensity === 0) return
    // Keep the first cascade close enough to resolve grass and feet. From the
    // air, expand both cascades so the terrain below stays in shadow range.
    const p = camera.position
    const altitude = p.y - Math.max(0, heightAt(p.x,p.z))
    sun.shadow.camera.far = THREE.MathUtils.clamp(altitude * 2.5, 128, camera.far)
    renderer.shadowMap.needsUpdate = true
  }
  setTime(initialMinutes)
  return { setTime, fog, prepareFogMaterials, advanceClouds: clouds.advance, updatePlayShadows }
}
