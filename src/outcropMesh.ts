import * as THREE from 'three'
import { mineralMaps } from './materials'
import { seeded } from './terrain'

import type { Profile } from './outcropForms'

// Each section defines horizontal radii and elevation in the unit stone.
type Section = [number, number, number]
const sections: Record<Profile, Section[]> = {
  block: [[1.04,1.04,0],[1,1,0.41],[0.95,0.96,0.45],[0.89,0.91,0.75],[0.59,0.70,0.94]],
  plate: [[0.97,1,0],[1.02,1.01,0.44],[0.94,0.96,0.51],[0.94,0.94,0.83],[0.80,0.84,0.96]],
  blade: [[1,1.04,0],[0.82,0.98,0.40],[0.43,0.80,0.76],[0.14,0.59,0.94]],
  dome: [[1,0.98,0],[1.02,1,0.24],[0.92,0.93,0.54],[0.70,0.72,0.78],[0.37,0.40,0.95]],
  point: [[1,1.03,0],[0.88,0.96,0.34],[0.72,0.89,0.60],[0.35,0.66,0.83],[0.18,0.30,0.94]],
}
const clippedCorners = [[-1,-0.50],[-0.64,-1],[0.39,-1],[0.95,-0.63],[1,0.37],[0.60,0.96],[-0.37,1],[-0.96,0.57]]
const fracturedCorners = [[-1,-0.28],[-0.74,-0.87],[0.52,-1],[0.93,-0.54],[0.74,0.64],[-0.16,1],[-0.88,0.48]]
export function outcropBlock(profile: Profile, seed: number) {
  const random = seeded(seed)
  const rounded = profile==='dome', flat = profile==='plate'
  const count = rounded ? 12 : profile==='point' ? 7 : 8
  const outline = Array.from({length:count},(_,i) => {
    const angle = (i + (random()-0.5)*0.35)*Math.PI*2/count
    const [x,z] = rounded ? [Math.cos(angle),Math.sin(angle)] : (profile==='point' ? fracturedCorners : clippedCorners)[i]
    return new THREE.Vector3(x*(0.86+0.14*random()),random(),z*(0.86+0.14*random()))
  })
  const skew = profile==='point' ? (random()<0.5 ? -0.46 : 0.38) : (random()-0.5)*0.24
  const dip = (random()-0.5)*(flat ? 0.065 : 0.24)
  const rings = sections[profile].map(([rx,rz,h]) => outline.map(p => {
    const irregularity = 1 + h*(p.y-0.5)*(flat ? 0.14 : 0.38)
    const elevation = h + Math.min(1,h*3)*(p.x*dip + (p.y-0.5)*(flat ? 0.038 : 0.14))
    return new THREE.Vector3(p.x*rx*irregularity + skew*h, elevation, p.z*rz*irregularity - 0.09*h)
  }))
  const positions: number[] = [], colors: number[] = [], uvs: number[] = [], normals: number[] = []
  const triangle = new THREE.Triangle(), normal = new THREE.Vector3(), smooth = new THREE.Vector3()
  function face(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, shade: number) {
    triangle.set(a,b,c).getNormal(normal)
    for (const v of [a,b,c]) {
      positions.push(v.x,v.y,v.z)
      colors.push(shade,shade,shade)
      if (normal.y > 0.65) uvs.push(v.x,v.z)
      else uvs.push(Math.abs(normal.x) > Math.abs(normal.z) ? v.z : v.x, v.y)
      if (rounded) smooth.set(v.x-skew*v.y,1.65*(v.y-0.18),v.z).normalize().lerp(normal,0.35).normalize()
      const vertexNormal = rounded ? smooth : normal
      normals.push(vertexNormal.x,vertexNormal.y,vertexNormal.z)
    }
  }
  const crown = new THREE.Vector3(skew,1.015,-0.09), top = rings[rings.length-1]
  for (let i=0; i<count; i++) {
    const next = (i+1)%count
    for (let j=0; j<rings.length-1; j++) {
      const lower=rings[j], upper=rings[j+1]
      const shade = (j===1 && (flat || profile==='block') ? 0.79 : 0.92)+random()*0.07
      face(lower[i],upper[i],lower[next],shade)
      face(lower[next],upper[i],upper[next],shade)
    }
    face(crown,top[next],top[i],0.97+random()*0.03)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3))
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2))
  return geometry
}

export function outcropMaterial() {
  const material = new THREE.MeshStandardMaterial({ ...mineralMaps(2), vertexColors: true, roughness: 0.95 })
  material.normalScale.setScalar(0.54)
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      varying vec3 rockPosition;
      varying float rockUp;
      varying float rockSnow;`).replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
      rockPosition = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
      rockUp = inverseTransformDirection(transformedNormal, viewMatrix).y;
      rockSnow = snowCover;`)
    shader.vertexShader = 'attribute float snowCover;\n' + shader.vertexShader
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 rockPosition;
      varying float rockUp;
      varying float rockSnow;
      float rockHash(vec3 p) {
        p = fract(p * .1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      float rockNoise(vec3 p) {
        vec3 i = floor(p), f = fract(p);
        f = f*f*(3.0-2.0*f);
        return mix(mix(mix(rockHash(i),rockHash(i+vec3(1,0,0)),f.x),
                       mix(rockHash(i+vec3(0,1,0)),rockHash(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(rockHash(i+vec3(0,0,1)),rockHash(i+vec3(1,0,1)),f.x),
                       mix(rockHash(i+vec3(0,1,1)),rockHash(i+vec3(1,1,1)),f.x),f.y),f.z);
      }`).replace('#include <color_fragment>', `#include <color_fragment>
      vec3 p = rockPosition;
      float weather = rockNoise(p * .62);
      float grain = rockNoise(p * 2.4 + 1.8*weather);
      float grit = rockNoise(p * 12.);
      float fractureField = rockNoise(p * vec3(.68,.24,.54) + .22*grain);
      float fracture = (1.0-smoothstep(.004,.026+fwidth(fractureField),abs(fractureField-.48)))
        * smoothstep(.27,.58,grain);
      float vein = smoothstep(.61,.73,rockNoise(p * vec3(.54,1.8,.72) + vec3(3.*weather)));
      diffuseColor.rgb *= .43 + .48*weather + .45*grain + .24*grit - .38*fracture;
      diffuseColor.rgb += vec3(.062,.055,.045) * vein;
      float snow = smoothstep(.38,.86,rockUp + .36*(weather-.5)) * rockSnow;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.83,.89,.92) * (.88+.12*grit), snow);`)
  }
  return material
}
