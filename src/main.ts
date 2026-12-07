import * as THREE from 'three'
import { createVehicles } from './vehicles'
import { createOcean } from './ocean'
import { createDaylight, initialMinutes, outdoorLampLevel } from './daylight'
import { createTerrain, landAreaM2, mainIslandSpan } from './terrain'
import { createGroundCover } from './groundCover'
import { vegetation } from './vegetation'
import { IslandPlayer } from './player'
import { exploration, type SaveHooks } from './exploration'
import type { Snapshot } from './saveData'
import { FurnaceWorld } from './furnaces'
import { GroundItems } from './groundItems'
import { createInlandSurfaces } from './inlandSurfaces'
import { createOutcrops } from './outcrops'
import { createAbandonedVehicles } from './abandonedVehicles'
import { createArchitecture } from './architecture'
import { createPavement } from './pavement'
import { createInfrastructure } from './infrastructure'
import { createDocks } from './docks'
import { viewDistance } from './visibility'
import { createPostProcessing } from './postprocessing'


const notice = document.querySelector<HTMLDivElement>('#notice')!
export function createIsland() {
  const mainKm = mainIslandSpan / 1000
  document.querySelector('#map-scale')!.textContent = `主岛岸到岸 ≈ ${mainKm} × ${mainKm} km · 群岛陆地 ${(landAreaM2 / 1e6).toFixed(2)} km²`
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.92
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const canvas = renderer.domElement
  canvas.tabIndex = -1
  document.querySelector('#world')!.append(canvas)
  canvas.setAttribute('aria-label', '海岛第一人称探索，Tab 打开背包，波浪键刷物品，Esc 打开暂停菜单，G 打开地图')
  const scene = new THREE.Scene()
  const water = createOcean()
  const { setTime, fog, prepareFogMaterials, advanceClouds, updatePlayShadows } = createDaylight(scene, renderer, water)
  const terrain = createTerrain()
  const inlandWater = createInlandSurfaces()
  const outcrops = createOutcrops()
  const foliage = vegetation(outcrops, () => { renderer.shadowMap.needsUpdate = true })
  scene.add(terrain,...inlandWater.meshes,...outcrops.meshes,foliage.group,water)
  prepareFogMaterials()
  const aerial = new THREE.PerspectiveCamera(58,1,4,75000)
  const cameras = [aerial]
  const effects = createPostProcessing(renderer, scene, aerial)
  function resize() {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5, 1920 / innerWidth))
    renderer.setSize(innerWidth, innerHeight)
    effects.resize()
    for (const camera of cameras) {
      camera.aspect = innerWidth / innerHeight
      camera.updateProjectionMatrix()
    }
  }
  resize()
  window.addEventListener('resize', resize)
  renderer.shadowMap.needsUpdate = true
  let previousMenuTime = 0, orbitTime = 0
  const stillCamera = matchMedia('(prefers-reduced-motion: reduce)')
  renderer.setAnimationLoop(now => {
    if(document.hidden || (previousMenuTime && now-previousMenuTime < 1000/30))return
    const dt = previousMenuTime ? Math.min((now-previousMenuTime)/1000,0.1) : 0
    previousMenuTime = now
    if(!stillCamera.matches)orbitTime+=dt
    advanceClouds(dt)
    const angle = 0.42 + 0.30*Math.sin(orbitTime*0.028)
    aerial.position.set(Math.sin(angle)*4700,1090+70*Math.sin(orbitTime*0.035),Math.cos(angle)*4700)
    aerial.lookAt(-120,535,590)
    water.position.set(Math.round(aerial.position.x/8)*8,0,Math.round(aerial.position.z/8)*8)
    water.material.uniforms.time.value+=dt
    inlandWater.time.value+=dt
    effects.render(aerial)
    document.body.classList.add('live-island')
  })
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    renderer.setAnimationLoop(null)
    document.body.classList.remove('live-island')
    notice.textContent = '图形上下文已中断，请刷新页面重新载入海岛。'
    notice.hidden = false
  })
  async function start(stage:(label:string,progress:number)=>Promise<void>, saves:SaveHooks, saved?:Snapshot) {
    await stage('装配聚落与道路',50)
    const buildings = createArchitecture(foliage.obstacles)
    const wrecks=createAbandonedVehicles(foliage.obstacles)
    const infrastructure = createInfrastructure(foliage.obstacles)
    const docks = createDocks(foliage.obstacles)
    const fleet=createVehicles(foliage.obstacles,outcrops.surfaces)
    const player = new IslandPlayer(foliage.obstacles, outcrops.surfaces,fleet.blocks,buildings.levels,saved?.player.beach)
    player.faceSpawn(foliage.populateBeach(player.spawn,player.starterSpots,player.yaw))
    const groundItems=new GroundItems(saved?.drops)
    const furnaces=new FurnaceWorld(foliage.resources,outcrops,groundItems,fleet.overlaps,()=>{renderer.shadowMap.needsUpdate=true})
    const beachYaw=player.yaw
    scene.add(fleet.group,groundItems.group,furnaces.group)
    await stage('铺设地表与河湖',83)
    const groundCover = createGroundCover(terrain.meadowSurface, terrain.groundCoverBiomeAt)
    const surfaces = [terrain, ...inlandWater.meshes, ...outcrops.meshes, ...docks.floors,...buildings.levels.floors]
    scene.add(...buildings.meshes,...buildings.levels.floors,...wrecks.meshes,createPavement(),player.body)
    scene.add(groundCover.group, infrastructure.group, docks.group)
    const { streetLighting } = infrastructure
    streetLighting.illuminate(scene)
    groundItems.group.addEventListener('childadded', ({child}) => {
      streetLighting.illuminate(child)
      renderer.shadowMap.needsUpdate=true
    })
    groundItems.group.addEventListener('childremoved', () => { renderer.shadowMap.needsUpdate=true })
    fleet.group.addEventListener('childadded', ({ child }) => streetLighting.illuminate(child))
    if (saved) {
      foliage.resources.restore(saved.resources)
      buildings.doors.restore(saved.doors)
      await fleet.restore(saved.vehicles)
      player.restore(saved.player)
    }
    furnaces.load(saved?.furnaces,player,beachYaw)
    renderer.shadowMap.needsUpdate = true
    function renderPlay(camera: THREE.PerspectiveCamera) {
      updatePlayShadows(camera)
      effects.render(camera)
    }
    const view = exploration(canvas, player, surfaces, outcrops, [...buildings.meshes,...infrastructure.blockers,...docks.blockers,...wrecks.blockers],fleet,buildings,foliage.resources,groundItems,furnaces,renderPlay,saves,saved?.exploration)
    const timeSlider = document.querySelector<HTMLInputElement>('#island-time')!
    const timeReadout = document.querySelector<HTMLOutputElement>('#time-readout')!
    const timePresets = document.querySelectorAll<HTMLButtonElement>('.time-presets button')
    timeSlider.valueAsNumber = saved?.minutes ?? initialMinutes
    function setLampTime(minutes: number) {
      const level = outdoorLampLevel(minutes)
      streetLighting.setLevel(level)
      fleet.setNightLevel(level)
      docks.setTime(minutes, view.cameraNow().position)
    }
    setTime(timeSlider.valueAsNumber)
    setLampTime(timeSlider.valueAsNumber)
    function showTime() {
      const minutes = timeSlider.valueAsNumber
      const hh = String(Math.floor(minutes / 60)).padStart(2, '0')
      const mm = String(minutes % 60).padStart(2, '0')
      timeReadout.value = hh + ':' + mm
      timeSlider.setAttribute('aria-valuetext', timeReadout.value)
      timePresets.forEach(button => button.setAttribute('aria-pressed', String(button.value === timeSlider.value)))
    }
    showTime()
    timeSlider.addEventListener('input', showTime)
    function applyTime() {
      showTime()
      setTime(timeSlider.valueAsNumber)
      setLampTime(timeSlider.valueAsNumber)
      renderPlay(view.cameraNow())
    }
    timeSlider.addEventListener('change', applyTime)
    timePresets.forEach(button => button.addEventListener('click', () => {
      timeSlider.value = button.value
      applyTime()
    }))
    const bloomSetting = document.querySelector<HTMLInputElement>('#bloom-setting')!
    const aoSetting = document.querySelector<HTMLInputElement>('#gtao-setting')!
    bloomSetting.checked = effects.bloom.enabled
    aoSetting.checked = effects.ao.enabled
    function updateEffects() {
      effects.bloom.enabled = bloomSetting.checked
      effects.ao.enabled = aoSetting.checked
      renderPlay(view.cameraNow())
    }
    bloomSetting.addEventListener('change', updateEffects)
    aoSetting.addEventListener('change', updateEffects)
    cameras.push(...view.cameras)
    resize()
    window.addEventListener('resize', () => {
      if (view.paused()) renderPlay(view.cameraNow())
    })
    const hints = document.querySelector<HTMLElement>('#hints')!
    const toggle = document.querySelector<HTMLButtonElement>('#toggle')!
    toggle.addEventListener('click', () => {
      hints.hidden = !hints.hidden
      toggle.setAttribute('aria-expanded', String(!hints.hidden))
      toggle.title = hints.hidden ? '展开操作提示' : '收起操作提示'
      toggle.setAttribute('aria-label', toggle.title)
    })
    const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
    const heading = document.querySelector<HTMLOutputElement>('#heading')!
    const needle = document.querySelector('#needle')!
    let lastHeading = -1, previousTime = 0
    const direction = new THREE.Vector3()
    await stage('准备第一人称视野',96)
    renderer.setAnimationLoop(null)
    fog.near = 250
    fog.far = viewDistance
    prepareFogMaterials()
    const firstCamera=view.cameraNow()
    water.position.set(Math.round(firstCamera.position.x / 8) * 8, 0, Math.round(firstCamera.position.z / 8) * 8)
    renderPlay(firstCamera)
    await stage('载入完成',100)
    renderer.setAnimationLoop((now: number) => {
      const delta = previousTime ? Math.min((now - previousTime) / 1000, 0.08) : 0
      previousTime = now
      view.tickFurnaces()
      if(view.paused())return
      advanceClouds(delta)
      water.material.uniforms.time.value += delta
      inlandWater.time.value += delta
      infrastructure.update(delta)
      const camera = view.update(delta)
      wrecks.update(camera.position)
      buildings.updateDetails(camera.position)
      docks.updateLights(camera.position)
      groundCover.update(camera.position)
      water.position.set(Math.round(camera.position.x / 8) * 8, 0, Math.round(camera.position.z / 8) * 8)
      camera.getWorldDirection(direction)
      const bearing = Math.round(THREE.MathUtils.radToDeg(Math.atan2(direction.x, -direction.z)) + 360) % 360
      if (bearing !== lastHeading) {
        lastHeading = bearing
        heading.value = directions[Math.round(bearing / 45) % 8] + ' · ' + String(bearing).padStart(3, '0') + '°'
        needle.setAttribute('transform', 'rotate(' + -bearing + ' 24 24)')
      }
      renderPlay(camera)
      notice.hidden = true
    })
    return {begin:view.begin, snapshot():Snapshot {
      return {location:view.currentLocation(),minutes:timeSlider.valueAsNumber,player:player.snapshot(),
        exploration:view.snapshot(),resources:foliage.resources.snapshot(),drops:groundItems.snapshot(),furnaces:furnaces.snapshot(),doors:buildings.doors.snapshot(),
        vehicles:fleet.rides.map(ride=>ride.snapshot())}
    }}
  }
  return {start}
}
