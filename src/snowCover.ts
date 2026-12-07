import * as THREE from 'three'

// Share the tree's vertex buffers between tiles and LODs. Only the snow load
// belongs to the individual stand, including at the snowline.
export function snowGeometry(source: THREE.BufferGeometry, loads: Float32Array<ArrayBuffer>) {
  const geometry = new THREE.BufferGeometry()
  geometry.name = source.name
  geometry.setIndex(source.index)
  for (const [name,attribute] of Object.entries(source.attributes)) geometry.setAttribute(name,attribute)
  if (!source.boundingSphere) source.computeBoundingSphere()
  geometry.boundingSphere = source.boundingSphere
  geometry.setAttribute('snowLoad',new THREE.InstancedBufferAttribute(loads,1))
  return geometry
}

export function snowMaterial(source: THREE.MeshStandardMaterial) {
  const material = source.clone()
  material.customProgramCacheKey = () => 'scenery-snow'
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float snowLoad; varying vec3 frostPosition; varying float frostUp, frostLoad;\n' +
      shader.vertexShader.replace('#include <defaultnormal_vertex>', `
        #include <defaultnormal_vertex>
        frostUp = inverseTransformDirection(transformedNormal, viewMatrix).y;
        frostLoad = snowLoad;
        frostPosition = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
      `)
    shader.fragmentShader = 'varying vec3 frostPosition; varying float frostUp, frostLoad;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        vec3 p = frostPosition;
        float drift = sin(p.x*2.3 + 1.5*sin(p.z*1.7)) * cos(p.z*1.8-p.y);
        float frost = frostLoad * smoothstep(-0.20, 0.46, frostUp + 0.22*drift);
        vec3 powder = mix(vec3(0.64,0.77,0.86), vec3(0.93,0.96,0.97), smoothstep(-0.15,0.85,frostUp));
        diffuseColor.rgb = mix(diffuseColor.rgb, max(diffuseColor.rgb,vec3(0.060,0.089,0.100)), 0.68*frostLoad);
        diffuseColor.rgb = mix(diffuseColor.rgb, powder * (0.98+0.024*drift), frost);
      `).replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        normal = normalize(mix(normal,nonPerturbedNormal,0.88*frost));
      `)
  }
  return material
}
