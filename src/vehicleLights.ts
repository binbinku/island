import * as T from 'three'
import type { Point } from './vehicleWorkshop'

export type VehicleLightState = { running: boolean; night: number; braking: boolean; reversing: boolean }

// The hulls share template geometry. Give each vehicle its own switchable lenses.
function lens(hull: T.Group, name: string) {
  const mesh = hull.getObjectByName(name) as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
  mesh.material = mesh.material.clone()
  return mesh.material
}

function beam(hull: T.Group, color: number, from: Point, aim: Point, reach: number, angle: number) {
  const light = new T.SpotLight(color, 0, reach, angle, 0.62, 2)
  light.position.set(...from)
  light.target.position.set(...aim)
  light.visible = false
  hull.add(light, light.target)
  return light
}

export function carLights(hull: T.Group) {
  const front = lens(hull, 'forward lens'), tail = lens(hull, 'red lens'), reverse = lens(hull, 'white lens')
  const headlights = [-1, 1].map(side => beam(hull, 0xffefd4, [side*.49,.805,-1.65], [side*.82,0,-16], 75, 0.39))
  const rear = beam(hull, 0xffffff, [0,.8,1.8], [0,0,6], 15, 0.98)
  return ({ running, night, braking, reversing }: VehicleLightState) => {
    const level = running ? night : 0
    front.emissiveIntensity = 6 * level
    tail.emissiveIntensity = braking ? 6 : 0.85 * level
    reverse.emissiveIntensity = reversing ? 5 : 0
    for (const light of headlights) {
      light.visible = running
      light.intensity = 3200 * level
    }
    rear.visible = running
    rear.color.copy(reversing ? reverse.emissive : tail.emissive)
    rear.intensity = reversing ? 140 : braking ? 48 : 6 * level
  }
}

export function helicopterLights(hull: T.Group) {
  const landing = lens(hull, 'forward lens')
  const navigation = ['red lens', 'green lens', 'white lens'].map(name => lens(hull, name))
  const light = beam(hull, 0xfff2df, [0,.91,-1.49], [0,-13,-19], 100, 0.46)
  return ({ running, night }: VehicleLightState) => {
    const level = running ? night : 0
    landing.emissiveIntensity = 6 * level
    light.visible = running
    light.intensity = 6800 * level
    for (const marker of navigation) marker.emissiveIntensity = running ? 2.5 : 0
  }
}
