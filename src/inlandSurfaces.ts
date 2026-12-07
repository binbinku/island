import * as THREE from 'three'
import { lakes, type Lake } from './landforms'
import { heightAt, span, step } from './terrain'
import { acrossAt, rivers, riverCenter, riverLevel, riverPoint, riverSection, stationAt, type River } from './river'

type BedPoint = { east: number; south: number; level: number; depth: number }

function surfaceGeometry(body: Lake | River) {
  const positions: number[] = [], colors: number[] = []
  const streamCoords: number[] = []
  const deep = new THREE.Color(body.kind === 'ice' ? '#a0d6de' : body.kind === 'oasis' ? '#168e87' : '#245c6b')
  const shallow = new THREE.Color(body.kind === 'ice' ? '#d5e9ed' : body.kind === 'oasis' ? '#84c39d' : '#799f8d')
  const tint = new THREE.Color()
  function point(east: number, south: number): BedPoint {
    const level = body.kind === 'river' ? riverLevel(body, stationAt(body,east,south)) : body.level
    return { east, south, level, depth: level - heightAt(east, south) }
  }
  function clip(corners: BedPoint[]) {
    const polygon: BedPoint[] = []
    for (let side = 0; side < 3; side++) {
      const start = corners[side], end = corners[(side + 1) % 3]
      if (start.depth > 0) polygon.push(start)
      if ((start.depth > 0) !== (end.depth > 0)) {
        const fraction = start.depth / (start.depth - end.depth)
        polygon.push({ east: THREE.MathUtils.lerp(start.east, end.east, fraction),
          south: THREE.MathUtils.lerp(start.south, end.south, fraction),
          level: THREE.MathUtils.lerp(start.level, end.level, fraction), depth: 0 })
      }
    }
    for (let index = 1; index + 1 < polygon.length; index++) {
      for (const vertex of [polygon[0], polygon[index], polygon[index + 1]]) {
        positions.push(vertex.east, vertex.level, vertex.south)
        if (body.kind === 'river') {
          const station = stationAt(body,vertex.east,vertex.south)
          streamCoords.push(acrossAt(body,vertex.east,vertex.south) - riverCenter(body,station), station)
        }
        tint.copy(deep).lerp(shallow, Math.exp(-vertex.depth * 0.72))
        colors.push(tint.r, tint.g, tint.b)
        if (body.kind !== 'ice') colors.push(1 - 0.9 * Math.exp(-vertex.depth * 1.4))
      }
    }
  }
  const first = (value: number) => Math.floor((value + span / 2) / step) * step - span / 2
  function cell(east: number, south: number) {
    const top = point(east, south), left = point(east, south + step)
    const right = point(east + step, south), bottom = point(east + step, south + step)
    clip([top, left, right])
    clip([right, left, bottom])
  }
  if (body.kind === 'river') {
    for (let station = body.start; station < body.tidalStart; station += step) {
      const a = riverSection(body,station)!, b = riverSection(body,station + step)!
      const low = first(Math.min(a.center-a.reach,b.center-b.reach))
      const high = Math.max(a.center+a.reach,b.center+b.reach)
      for (let across = low; across < high; across += step) {
        const corner = riverPoint(body,body.sign > 0 ? station : station + step,across)
        cell(corner.east,corner.south)
      }
    }
  } else {
    for (let south = first(body.south - body.length*1.6); south < body.south + body.length*1.6; south += step) {
      for (let east = first(body.east - body.width*1.6); east < body.east + body.width*1.6; east += step) cell(east,south)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, body.kind === 'ice' ? 3 : 4))
  if (body.kind === 'river') geometry.setAttribute('streamCoord', new THREE.Float32BufferAttribute(streamCoords, 2))
  geometry.computeVertexNormals()
  return geometry
}

export function createInlandSurfaces() {
  const time = { value: 0 }
  const meshes = [...lakes, ...rivers].map(body => {
    const frozen = body.kind === 'ice', flowing = body.kind === 'river'
    const material = new THREE.MeshPhysicalMaterial({ vertexColors: true, transparent: !frozen, roughness: frozen ? 0.33 : 0.16,
      ior: frozen ? 1.31 : 1.333, clearcoat: frozen ? 0.45 : 1, clearcoatRoughness: frozen ? 0.25 : 0.12 })
    material.customProgramCacheKey = () => flowing || frozen ? body.kind : 'inland-water'
    material.onBeforeCompile = shader => {
      shader.uniforms.waterTime = time
      const coord = flowing ? 'streamCoord' : 'position.xz'
      shader.vertexShader = (flowing ? 'attribute vec2 streamCoord;\n' : '') + 'varying vec2 waterCoord;\n'
        + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nwaterCoord = ${coord};`)
      shader.fragmentShader = 'varying vec2 waterCoord; uniform float waterTime;\n' + shader.fragmentShader
      if (frozen) {
        shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
          #include <color_fragment>
          vec2 ice = waterCoord * 0.11 + vec2(sin(waterCoord.y*0.09),cos(waterCoord.x*0.14))*0.16;
          vec2 cell = floor(ice), local = fract(ice);
          float closest = 10.0, nextClosest = 10.0;
          for(int row=-1;row<=1;row++) for(int col=-1;col<=1;col++) {
            vec2 offset = vec2(float(col), float(row)), id = cell + offset;
            vec2 seed = fract(sin(vec2(dot(id,vec2(37.1,19.7)),dot(id,vec2(13.2,79.3))))*4375.12);
            vec2 delta = offset+0.22+0.56*seed-local;
            float dist = dot(delta,delta);
            nextClosest = min(nextClosest,max(closest,dist)); closest = min(closest,dist);
          }
          float line = nextClosest-closest;
          float seam = 1.0-smoothstep(0.003,0.015+fwidth(line),line);
          diffuseColor.rgb = mix(diffuseColor.rgb,vec3(0.83,0.95,0.97),seam*0.52*(1.0-smoothstep(0.08,0.32,fwidth(ice.x)+fwidth(ice.y))));
        `)
      } else {
        shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `
          #include <normal_fragment_maps>
          vec2 waves = ${flowing
            ? 'vec2(waterCoord.y*1.12 + sin(waterCoord.x*0.27)*1.6 - waterTime*2.1, dot(waterCoord,vec2(0.43,0.73)) - waterTime*1.4)'
            : 'vec2(dot(waterCoord,vec2(1.1,0.54))-waterTime*1.65,dot(waterCoord,vec2(-0.45,1.7))+waterTime*1.9)'};
          vec2 slope = cos(waves) * (1.0-smoothstep(vec2(0.4),vec2(2.7),fwidth(waves)));
          normal = normalize(normal + mat3(viewMatrix)*vec3(slope.x*0.065,0.0,slope.y*0.045));
        `)
      }
    }
    const mesh = new THREE.Mesh(surfaceGeometry(body), material)
    mesh.name = body.name
    mesh.receiveShadow = true
    return mesh
  })
  return { meshes, time }
}
