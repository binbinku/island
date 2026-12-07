import * as THREE from 'three'
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'

export function createPostProcessing(renderer: THREE.WebGLRenderer, scene: THREE.Scene, aerial: THREE.PerspectiveCamera) {
  const depth = new THREE.DepthTexture(1, 1)
  const gl = renderer.getContext() as WebGL2RenderingContext
  const colorSamples: Int32Array = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)
  const depthSamples: Int32Array = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, gl.SAMPLES)
  const frame = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, depthTexture: depth,
    samples: colorSamples.find(count => count <= 4 && depthSamples.includes(count)) ?? 0,
  })
  const shaded = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false })
  const ao = new GTAOPass(scene, aerial, 1, 1)
  // Use the visible surfaces' depth, including animated waves and cutout foliage.
  ao.setGBuffer(depth)
  ao.updateGtaoMaterial({ radius: 1.4, thickness: 0.65, samples: 12 })
  ao.updatePdMaterial({ radius: 3, samples: 8, depthPhi: 0.5 })
  ao.blendIntensity = 0.48
  const nearBounds = new THREE.Box3()
  const nearSize = new THREE.Vector3(120, 120, 120)
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.20, 0.35, 1.05)
  // The atmospheric sun disc is orders of magnitude brighter than a dock lamp.
  // Limit the energy fed into the blur while retaining the original HDR image.
  const highPass = bloom.materialHighPassFilter
  highPass.fragmentShader = highPass.fragmentShader.replace('gl_FragColor = mix', 'texel.rgb *= 8.0 / max(8.0, v);\n gl_FragColor = mix')
  highPass.uniforms.smoothWidth.value = 0.25
  const output = new OutputPass()
  output.renderToScreen = true
  const size = new THREE.Vector2()

  function resize() {
    renderer.getDrawingBufferSize(size)
    frame.setSize(size.x, size.y)
    shaded.setSize(size.x, size.y)
    ao.setSize(Math.max(1, Math.ceil(size.x / 2)), Math.max(1, Math.ceil(size.y / 2)))
    bloom.setSize(size.x, size.y)
  }

  function render(camera: THREE.PerspectiveCamera) {
    const useAO = ao.enabled && camera !== aerial
    if (!useAO && !bloom.enabled) {
      renderer.render(scene, camera)
      return
    }
    renderer.setRenderTarget(frame)
    renderer.render(scene, camera)
    let color = frame
    if (useAO) {
      ao.camera = camera
      ao.setSceneClipBox(nearBounds.setFromCenterAndSize(camera.position, nearSize))
      ao.render(renderer, shaded, frame, 0, false)
      color = shaded
    }
    if (bloom.enabled) bloom.render(renderer, shaded, color, 0, false)
    output.render(renderer, shaded, color, 0, false)
  }

  return { render, resize, bloom, ao }
}
