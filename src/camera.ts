import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { heightAt, span, surfaceHeightAt } from './terrain'
import type { Outcrops } from './outcrops'

export function islandCamera(canvas: HTMLCanvasElement, rocks: Outcrops['surfaces']) {
  const camera = new THREE.PerspectiveCamera(40, 1, 0.65, span * 10)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.10
  controls.minDistance = 7
  controls.maxDistance = span * 2.5
  controls.maxPolarAngle = Math.PI * 0.482
  controls.screenSpacePanning = false
  controls.zoomToCursor = true
  const forward = new THREE.Vector3(0.57, 0.96, 0.87).multiplyScalar(span)
  const previousTarget = new THREE.Vector3()
  function reset() {
    controls.enableDamping = false
    controls.update()
    controls.target.set(0, Math.max(30, heightAt(0, 180) + 2), 180)
    camera.position.copy(forward).multiplyScalar(Math.max(1, 1.52 / camera.aspect)).add(controls.target)
    controls.update()
    controls.enableDamping = true
  }
  function update() {
    controls.update()
    previousTarget.copy(controls.target)
    controls.target.x = THREE.MathUtils.clamp(controls.target.x, -span / 2, span / 2)
    controls.target.z = THREE.MathUtils.clamp(controls.target.z, -span / 2, span / 2)
    const floor = Math.max(0, surfaceHeightAt(controls.target.x, controls.target.z), rocks.at(controls.target.x, controls.target.z))
    controls.target.y = THREE.MathUtils.clamp(controls.target.y, floor + 0.6, Math.max(32, floor + 5))
    camera.position.add(previousTarget.subVectors(controls.target, previousTarget))
    camera.position.y = Math.max(camera.position.y, 1.8, surfaceHeightAt(camera.position.x, camera.position.z) + 2,
      rocks.clearance(camera.position.x,camera.position.z,1) + 2)
    // Reserve depth precision for the coastline when viewing the whole island.
    const near = THREE.MathUtils.clamp((camera.position.y - 160) * 0.02, 0.65, 64)
    if (camera.near !== near) {
      camera.near = near
      camera.updateProjectionMatrix()
    }
    camera.lookAt(controls.target)
  }
  return { camera, controls, reset, update }
}
