import * as THREE from 'three'
import { Water } from 'three/addons/objects/Water.js'
import { elevationMap, seeded, span } from './terrain'

function rippleNormals() {
  const side = 256
  const bytes = new Uint8Array(side * side * 4)
  const random = seeded(302)
  const ripples = Array.from({ length: 24 }, (_, index) => ({
    east: 1 + Math.floor(random() * (5 + index)),
    north: Math.round((random() - 0.38) * (6 + index)),
    phase: random() * Math.PI * 2,
    strength: 0.22 / (1 + index * 0.12),
  }))
  for (let row = 0; row < side; row++) {
    for (let col = 0; col < side; col++) {
      let east = 0, north = 0
      for (const wave of ripples) {
        const derivative = Math.cos((wave.east * col + wave.north * row) * Math.PI * 2 / side + wave.phase)
          * wave.strength / Math.hypot(wave.east, wave.north)
        east += derivative * wave.east
        north += derivative * wave.north
      }
      const length = Math.hypot(east, north, 1)
      const offset = (row * side + col) * 4
      bytes[offset] = (east / length * 0.5 + 0.5) * 255
      bytes[offset + 1] = (north / length * 0.5 + 0.5) * 255
      bytes[offset + 2] = (1 / length * 0.5 + 0.5) * 255
      bytes[offset + 3] = 255
    }
  }
  const map = new THREE.DataTexture(bytes, side, side)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.needsUpdate = true
  return map
}

export function createOcean() {
  const depth = elevationMap()
  const geometry = new THREE.PlaneGeometry(2, 2, 236, 236)
  const positions = geometry.attributes.position
  const spacing = new Float32Array(positions.count * 2)
  const spread = (coordinate: number) => Math.sign(coordinate) *
    (Math.abs(coordinate) * 460 + Math.pow(Math.abs(coordinate), 14) * span * 12)
  for (let index = 0; index < positions.count; index++) {
    const x = positions.getX(index), z = positions.getY(index)
    const increment = 2 / geometry.parameters.widthSegments
    spacing[index * 2] = spread(Math.abs(x) + increment) - spread(Math.abs(x))
    spacing[index * 2 + 1] = spread(Math.abs(z) + increment) - spread(Math.abs(z))
    positions.setXY(index, spread(x), spread(z))
  }
  geometry.setAttribute('waveSpacing', new THREE.BufferAttribute(spacing, 2))
  const water = new Water(geometry, {
    textureWidth: 640, textureHeight: 384, waterNormals: rippleNormals(),
    sunColor: 0xfff2d6, waterColor: 0x06546d, distortionScale: 1.5, fog: true,
  })
  water.rotation.x = -Math.PI / 2
  water.receiveShadow = true
  const material = water.material
  material.uniforms.waterIllumination = { value: new THREE.Color() }
  material.uniforms.elevation = { value: depth.texture }
  material.uniforms.mapScale = { value: depth.uvScale }
  const shared = `
    uniform sampler2D elevation;
    uniform float mapScale;
    float bedLevel(vec2 coord) {
      float bed = texture2D(elevation, coord * mapScale + 0.5).r * 64.0 - 48.0;
      float offshore = max(abs(coord.x),abs(coord.y)) - ${(span / 2).toFixed(1)};
      return mix(bed,-48.0,smoothstep(0.0,130.0,offshore));
    }
    const vec2 windA = vec2(0.19, 0.074), windB = vec2(-0.09, 0.31);
    vec2 phases(vec2 coord, float clock) {
      vec2 waveNumbers = vec2(length(windA),length(windB));
      return vec2(dot(coord,windA),dot(coord,windB)) - clock * sqrt(9.81 * waveNumbers);
    }
  `
  material.vertexShader = 'attribute vec2 waveSpacing;\n' + shared + material.vertexShader.replace(
    'mirrorCoord = modelMatrix * vec4( position, 1.0 );',
    `vec3 displaced = position;
     vec2 coord = vec2(position.x, -position.y) + modelMatrix[3].xz;
     vec2 angle = phases(coord, time);
     vec2 phaseStep = vec2(dot(abs(windA), waveSpacing), dot(abs(windB), waveSpacing));
     vec2 amplitude = vec2(0.31, 0.17) * (1.0 - smoothstep(vec2(1.5),vec2(3.14),phaseStep))
       * smoothstep(0.0, 6.0, -bedLevel(coord));
     vec2 drift = 0.55 * (normalize(windA)*amplitude.x*cos(angle.x) + normalize(windB)*amplitude.y*cos(angle.y));
     displaced.xy += drift * vec2(1.0,-1.0);
     displaced.z += dot(sin(angle), amplitude);
     mirrorCoord = modelMatrix * vec4(displaced, 1.0);`,
  ).replace('modelViewMatrix * vec4( position, 1.0 )', 'viewMatrix * worldPosition')
  material.fragmentShader = 'uniform vec3 waterIllumination;\n' + shared + material.fragmentShader.replace(
    /vec4 noise = getNoise[\s\S]*?vec3 diffuseLight =/,
    `vec2 coord = worldPosition.xz;
     float bed = bedLevel(coord);
     float depth = max(0.0, worldPosition.y - bed);
     vec2 angle = phases(coord, time);
     vec2 footprint = fwidth(angle);
     vec2 swell = cos(angle) * vec2(0.31, 0.17) * (1.0-smoothstep(vec2(0.3),vec2(2.8),footprint))
       * mix(0.22,1.0,smoothstep(-0.4,7.0,depth));
     vec2 fine = texture2D(normalSampler, coord / 43.0 + vec2(-0.009, 0.003) * time).rg
               + texture2D(normalSampler, coord.yx / 18.0 + vec2(0.004, 0.012) * time).gr - 1.0;
     vec2 normalXZ = fine * 0.36 - vec2(dot(swell, vec2(0.19, -0.09)), dot(swell, vec2(0.074, 0.31)));
     vec3 surfaceNormal = normalize(vec3(normalXZ.x, 1.0, normalXZ.y));
     vec3 diffuseLight =`,
  ).replace('sunLight( surfaceNormal, eyeDirection, 100.0, 2.0, 0.5, diffuseLight, specularLight );', `
    vec3 halfVector = normalize(eyeDirection + sunDirection);
    float nh = max(dot(surfaceNormal, halfVector),0.0);
    float nl = max(dot(surfaceNormal, sunDirection),0.0);
    float nv = max(dot(surfaceNormal, eyeDirection),0.0001);
    float alphaSq = 0.0026;
    float denominator = nh*nh*(alphaSq-1.0)+1.0;
    float distribution = alphaSq / (3.14159*denominator*denominator);
    float visibility = 0.5 / max(nl*sqrt(nv*nv*(1.0-alphaSq)+alphaSq)+nv*sqrt(nl*nl*(1.0-alphaSq)+alphaSq),0.0001);
    float fresnel = 0.02037 + 0.97963*pow(1.0-max(dot(halfVector,eyeDirection),0.0),5.0);
    specularLight = sunColor * nl * distribution * visibility * fresnel;
  `).replace('float rf0 = 0.02;', 'float rf0 = 0.02037;').replace(/vec3 scatter =[\s\S]*?vec3 outgoingLight = albedo;/, `
    vec3 deep = waterColor * (0.68 + 0.23 * surfaceNormal.x);
    float path = depth * (1.0/max(0.35,sunDirection.y) + 1.0/max(0.65,refract(-eyeDirection,surfaceNormal,1.0/1.333).y * -1.0));
    vec3 transmission = exp(-path * vec3(0.27,0.067,0.046));
    vec3 lagoon = mix(vec3(0.012,0.37,0.34), deep, smoothstep(4.0,32.0,depth));
    vec3 body = vec3(0.54,0.61,0.41)*transmission + lagoon*(1.0-transmission);
    body *= 0.94 + 0.30 * fine.y + 0.06 * sin(coord.x * 0.16 + coord.y * 0.31 + fine.x * 5.0) * exp(-depth * 0.18);
    float shadow = getShadowMask();
    vec3 outgoingLight = mix(body * waterIllumination * mix(0.65, 1.0, shadow), reflectionSample, reflectance)
      + specularLight * shadow;
    float phase = (worldPosition.y - bed) * 6.0 - time * 1.75 + fine.x * 5.0;
    float phaseWidth = fwidth(phase);
    float breaker = 0.5 + 0.5 * cos(phase);
    // Average unresolved crests; suppress the narrow surf band once it is subpixel.
    float metreFootprint = max(length(dFdx(coord)), length(dFdy(coord)));
    float resolved = (1.0 - smoothstep(1.0, 3.14, phaseWidth))
      * (1.0 - smoothstep(1.0, 5.0, metreFootprint));
    float froth = (1.0 - smoothstep(0.04, 1.7, depth)) * (1.0 - smoothstep(4.0, 14.0, metreFootprint))
      * mix(0.35, smoothstep(0.48, 0.95, breaker + fine.y * 0.5), resolved);
    outgoingLight = mix(outgoingLight, vec3(0.82, 0.88, 0.78) * waterIllumination, froth * 0.69);
  `)
  return water
}
