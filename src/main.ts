import * as THREE from 'three'
import { createVehicles } from './vehicles'
import { createOcean } from './ocean'
import { createDaylight, initialMinutes, outdoorLampLevel } from './daylight'
import { heightAt, inlandWaterAt, span, createTerrain } from './terrain'
import { createGroundCover } from './groundCover'
import { vegetation } from './vegetation'
import { IslandPlayer } from './player'
import { exploration, type SaveHooks } from './exploration'
import { reservedForScenery } from './infrastructureLayout'
import { generateHomes } from './homeGeneration'
import { ConstructionWorld } from './construction'
import type { GameMode, Snapshot } from './saveData'
import { FurnaceWorld } from './furnaces'
import { GroundItems } from './groundItems'
import { createOilBarrels } from './oilBarrels'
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
  async function start(stage:(label:string,progress:number)=>Promise<void>, saves:SaveHooks, saved?:Snapshot, mode:GameMode='survival') {
    if(mode==='yard'){
      await stage('准备建造测试场',65)
      renderer.setAnimationLoop(null)
      const {startYard}=await import('./buildYard')
      return startYard(renderer,saves,saved)
    }
    await stage('装配聚落与道路',50)
    const buildings = createArchitecture(foliage.obstacles)
    const wrecks=createAbandonedVehicles(foliage.obstacles)
    const infrastructure = createInfrastructure(foliage.obstacles)
    const docks = createDocks(foliage.obstacles)
    const fleet=createVehicles(foliage.obstacles,outcrops.surfaces)
    const player = new IslandPlayer(foliage.obstacles, outcrops.surfaces,fleet.blocks,buildings.levels,saved?.player.beach)
    player.faceSpawn(foliage.populateBeach(player.spawn,player.starterSpots,player.yaw))
    // Generate existing resources first: older saves identify them by their exact coordinates.
    const barrels=createOilBarrels(foliage.resources,outcrops)
    scene.add(barrels.mesh)
    const groundItems=new GroundItems(saved?.drops)
    const furnaces=new FurnaceWorld(foliage.resources,outcrops,groundItems,fleet.overlaps,()=>{renderer.shadowMap.needsUpdate=true})
    const construction=new ConstructionWorld(foliage.obstacles,{
      height:heightAt,
      groundIssue:(x,z)=>{
        const y=heightAt(x,z)
        if(Math.max(Math.abs(x),Math.abs(z))>span/2-1 || y<.3 || inlandWaterAt(x,z,y))return '需要干燥陆地'
        if(reservedForScenery(x,z,.25) || outcrops.surfaces.at(x,z)>y+.035)return '此处有岛上设施或岩体'
        return ''
      },
      occupied:(x,z,y,r,h)=>fleet.overlaps(x,z,y,r,h) || groundItems.overlaps(x,z,r,y,y+h) || foliage.resources.pickupAt(x,z,y,r,y+h),
    },false,()=>{renderer.shadowMap.needsUpdate=true})
    buildings.levels.built=construction
    construction.restore(saved?.construction,saved?.containers,saved?.homesteads)
    scene.add(construction.group)
    const beachYaw=player.yaw
    scene.add(fleet.group,groundItems.group,furnaces.group)
    await stage('铺设地表与河湖',83)
    const groundCover = createGroundCover(terrain.meadowSurface, terrain.groundCoverBiomeAt)
    const surfaces = [terrain, ...inlandWater.meshes, ...outcrops.meshes, ...docks.floors,...buildings.levels.floors]
    scene.add(...buildings.meshes,...buildings.levels.floors,...wrecks.meshes,createPavement(),player.body)
    scene.add(groundCover.group, infrastructure.group, docks.group)
    const { streetLighting } = infrastructure
    construction.storage.group.addEventListener('childadded',({child})=>streetLighting.illuminate(child))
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
    if(!saved?.homesteads){
      await stage('在主岛搭建玩家基地',90)
      const seed=saved
        ? Math.imul(Math.round(player.spawn.x*1000),73856093)^Math.imul(Math.round(player.spawn.z*1000),19349663)
        : crypto.getRandomValues(new Uint32Array(1))[0]
      const plans=generateHomes(seed,player.spawn,construction.nextId,{
        clear:(x,z,r)=>!foliage.obstacles.blocked(x,z,r) && !fleet.overlaps(x,z,heightAt(x,z)-2,r,12) &&
          !groundItems.overlaps(x,z,r) && !outcrops.reserved(x,z,r),
        reserved:(x,z,r)=>reservedForScenery(x,z,r) || foliage.resources.resourceInLot(x,z,r) ||
          [player.spawn,player.body.position].some(p=>Math.hypot(p.x-x,p.z-z)<r+3),
      })
      construction.installHomes(plans)
    }
    construction.visitHomes(player.body.position)
    streetLighting.illuminate(scene)
    renderer.shadowMap.needsUpdate = true
    function renderPlay(camera: THREE.PerspectiveCamera) {
      updatePlayShadows(camera)
      effects.render(camera)
    }
    const view = exploration(canvas, player, surfaces, outcrops, [...buildings.meshes,...infrastructure.blockers,...docks.blockers,...wrecks.blockers],fleet,buildings,foliage.resources,groundItems,furnaces,renderPlay,saves,construction,saved?.exploration)
    if (saved) foliage.resources.waitForSpace(barrels.nodes,view.resourceOccupied)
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
    let previousTime = 0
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
      const lidMoving=construction.storage.animate(delta)
      if(view.paused()){if(lidMoving)renderPlay(view.cameraNow());return}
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
      renderPlay(camera)
      notice.hidden = true
    })
    return {begin:view.begin, snapshot():Snapshot {
      return {mode:'survival',homesteads:construction.homeSnapshot(),construction:construction.snapshot(),containers:construction.storage.snapshot(),location:view.currentLocation(),minutes:timeSlider.valueAsNumber,player:player.snapshot(),
        exploration:view.snapshot(),resources:foliage.resources.snapshot(),drops:groundItems.snapshot(),furnaces:furnaces.snapshot(),doors:buildings.doors.snapshot(),
        vehicles:fleet.rides.map(ride=>ride.snapshot())}
    }}
  }
  return {start}
}
