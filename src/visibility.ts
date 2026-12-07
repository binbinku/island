import { Fog, type CubeTexture, type Material, type Mesh, type Scene } from 'three'

export const viewDistance = 1000

export function createIslandFog(scene: Scene, sky: CubeTexture, mapSpan: number) {
  const fog = new Fog(0xb4d5dc, mapSpan * 0.5, mapSpan * 3)
  scene.fog = fog
  const prepared = new WeakSet<Material>()

  function apply(material: Material) {
    if (!('fog' in material) || !material.fog || prepared.has(material)) return
    prepared.add(material)
    const compile = material.onBeforeCompile.bind(material)
    const key = material.customProgramCacheKey()
    material.customProgramCacheKey = () => key + ':sky-fog'
    material.onBeforeCompile = (shader, renderer) => {
      compile(shader, renderer)
      shader.uniforms.fogSky = { value: sky }
      shader.vertexShader = shader.vertexShader
        .replace('#include <fog_pars_vertex>', '#include <fog_pars_vertex>\nvarying vec3 fogSkyRay;')
        .replace('#include <fog_vertex>', `#include <fog_vertex>
          fogSkyRay = transpose(mat3(viewMatrix)) * mvPosition.xyz;`)
      // Mix radiance before tone mapping so the fully fogged surface matches the skybox,
      // both on screen and in the ocean's linear HDR reflection target.
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>
          uniform samplerCube fogSky;
          varying vec3 fogSkyRay;`)
        .replace('#include <fog_fragment>', '')
        .replace('#include <tonemapping_fragment>', `
          #ifdef USE_FOG
            if (vFogDepth > fogNear) {
              float amount = smoothstep(fogNear, fogFar, vFogDepth);
              vec3 haze = textureLod(fogSky, normalize(fogSkyRay), 5.0 * (1.0 - amount)).rgb;
              gl_FragColor.rgb = mix(gl_FragColor.rgb, haze, amount);
            }
          #endif
          #include <tonemapping_fragment>`)
    }
    material.needsUpdate = true
  }

  function prepareFogMaterials() {
    scene.traverse(object => {
      const material = (object as Mesh).material
      if (Array.isArray(material)) material.forEach(apply)
      else if (material) apply(material)
    })
  }
  return { fog, prepareFogMaterials }
}
