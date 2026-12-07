import { InstancedMesh, Matrix3, Matrix4, Raycaster, Vector2, Vector3, PerspectiveCamera, MathUtils, type Mesh, type Object3D } from 'three'
import type { createArchitecture } from './architecture'
import { IslandPlayer } from './player'
import type { Fleet, Ride, VehicleKind } from './vehicles'
import { biomeNames, dominantBiome, sampleBiome, type Biome } from './biomes'
import { heightAt, span, surfaceHeightAt } from './terrain'
import { fieldMap, type MapPoint } from './fieldMap'
import type { Outcrops } from './outcrops'
import { placeAt } from './places'
import { viewDistance } from './visibility'
import { isTool, items, SurvivalInventory } from './survival'
import { resourcePrompt, type HarvestWorld, type ResourceNode } from './harvesting'
import { inventoryHud } from './inventoryHud'
import { itemSpawner } from './itemSpawner'
import type { Furnace, FurnaceWorld } from './furnaces'
import type { GroundItems } from './groundItems'
import { dockFloorAt } from './dockDeck'
import { resourceDebugHud } from './resourceDebugHud'
import { point, type Snapshot } from './saveData'

export type SaveHooks = {checkpoint:()=>void; played:(seconds:number)=>void}

export function exploration(canvas: HTMLCanvasElement, player: IslandPlayer, surfaces: Mesh[], outcrops: Outcrops, buildings: Mesh[], fleet: Fleet,
  architecture:ReturnType<typeof createArchitecture>, resources:HarvestWorld, groundItems:GroundItems, furnaces:FurnaceWorld, renderBackdrop: (camera: PerspectiveCamera)=>void,
  saves:SaveHooks, saved?:Snapshot['exploration']) {
  const pause = document.querySelector<HTMLDialogElement>('#pause-menu')!
  const savePicker=document.querySelector<HTMLDialogElement>('#save-picker')!
  const saveConfirm=document.querySelector<HTMLDialogElement>('#save-confirm')!
  const godButton = document.querySelector<HTMLButtonElement>('#god-mode')!
  const spawnStatus = pause.querySelector<HTMLElement>('#spawn-status')!
  const spawnButtons = pause.querySelectorAll<HTMLButtonElement>('[data-spawn]')
  const prompt = document.querySelector<HTMLElement>('#ride-prompt')!
  const debugResources=resourceDebugHud(resources)
  const fly = new PerspectiveCamera(69, 1, 0.3, viewDistance)
  fly.rotation.order='YXZ'
  let flying=false, ride: Ride | undefined, ready=false
  const survival = new SurvivalInventory()
  if (saved) {
    survival.restore(saved.inventory)
    if (saved.ride!==null) {
      ride=fleet.rides[saved.ride]
      fleet.restoreView(ride,saved.vehicleView)
      ride.setDriving(true)
    }
    if (saved.flight) {
      flying=true
      fly.position.copy(saved.flight.position)
      fly.rotation.set(saved.flight.pitch,saved.flight.yaw,0,'YXZ')
    }
  }
  let furnaceTime:number|undefined
  const inventory = inventoryHud(survival,item=>player.equip(item),tickFurnaces,f=>{
    if (!furnaces.stow(f,survival)) return false
    closeBag()
    report('熔炉已收回背包')
    return true
  })
  const spawner=itemSpawner(inventory.itemIcons,item=>{
    if (survival.receive(item,'bag')) {
      inventory.refresh()
      return items[item].name+' +1，已放入背包'
    }
    groundItems.spawn(item,player)
    renderBackdrop(player.camera)
    return '背包已满，'+items[item].name+'已掉在脚边'
  })
  let survivalTime: number | undefined
  let resourceTime:number|undefined, nextSwing=0
  const cameraNow = () => flying ? fly : ride ? fleet.camera : player.camera
  const paused = () => !ready || pause.open || map.dialog.open || inventory.dialog.open || spawner.dialog.open
  const hints = document.querySelector<HTMLElement>('#walk-hints')!
  const readout = document.querySelector<HTMLElement>('#walk-readout')!
  const reticle = document.querySelector<HTMLElement>('#reticle')!
  const feedback = document.querySelector<HTMLElement>('#travel-status')!
  const map = fieldMap(outcrops.piles,fleet.rides)
  const ray = new Raycaster(), center = new Vector2()
  ray.far = viewDistance
  const targets = [...surfaces, ...buildings], builtSurfaces = new Set<Object3D>(buildings)
  let feedbackTimer = 0
  function report(message: string) {
    if (map.dialog.open) { map.reject(message); return }
    feedback.textContent = message
    feedback.hidden = false
    clearTimeout(feedbackTimer)
    feedbackTimer = window.setTimeout(() => { feedback.hidden = true }, 1800)
  }
  const moveKeys = new Set(['KeyW','KeyA','KeyS','KeyD','KeyQ','Space','ShiftLeft','ShiftRight'])
  let press: {id: number; x: number; y: number; dragged: boolean} | undefined
  let inputGeneration=0, hadLock=false, lastText=''
  let biome: Biome='temperate'
  function updateMode() {
    document.body.dataset.mode=flying?'fly':ride?.kind ?? 'walk'
    player.setView(!ride,!flying && !ride)
    godButton.textContent=flying?'关闭上帝模式':'开启上帝模式'
    hints.textContent=flying?'WASD 飞行 · 空格升 / Q 降 · Shift 加速':ride?.kind==='heli'
      ? 'W/S 前后 · A/D 转向 · 空格升 / Q 降 · 着陆后 E 离开'
      :ride?'W/S 前进倒车 · A/D 转向 · 空格刹车 · E 下车':'WASD 移动 · Shift 跑 · 空格跳 · E 拾取 / 开门 / 熔炉 / 驾驶 · Tab 背包与制作 · ~ 刷物品 · 1–6 选物品 · 左键采集 / 使用 / 出拳 · 右键右拳 · H 传送'
  }
  function cancelPress() {
    inputGeneration++
    press=undefined
  }
  function clearInput() {tickFurnaces();furnaceTime=undefined;player.clearInput();cancelPress();ride?.setDriving(true);survivalTime=resourceTime=undefined}
  let acquiring: Promise<boolean> | undefined
  function lock(): Promise<boolean> {
    canvas.focus({preventScroll:true})
    if(document.pointerLockElement===canvas)return Promise.resolve(true)
    if(!canvas.requestPointerLock)return Promise.resolve(false)
    if(acquiring)return acquiring
    // Older implementations report the outcome through events only.
    acquiring=new Promise<boolean>(resolve=>{
      const finish=()=>{
        document.removeEventListener('pointerlockchange',finish)
        document.removeEventListener('pointerlockerror',finish)
        resolve(document.pointerLockElement===canvas)
      }
      document.addEventListener('pointerlockchange',finish)
      document.addEventListener('pointerlockerror',finish)
      try { canvas.requestPointerLock()?.then(finish,finish) } catch { finish() }
    }).finally(()=>{acquiring=undefined})
    return acquiring
  }
  function unlock() { if(document.pointerLockElement===canvas)document.exitPointerLock() }
  let pauseSession=0
  function openPause() {
    if(paused())return
    pauseSession++
    spawnStatus.hidden=true
    clearInput();pause.showModal();unlock()
    saves.checkpoint()
  }
  function resume() { if(pause.open)pause.close();clearInput();lock() }
  async function spawnVehicle(kind:VehicleKind) {
    const session=pauseSession
    spawnButtons.forEach(button=>button.disabled=true)
    spawnStatus.textContent='正在准备载具…'
    spawnStatus.hidden=false
    try {
      await fleet.prepare()
      if (!pause.open || pause.inert || savePicker.open || saveConfirm.open || session!==pauseSession) return
      const origin=flying?fly.position:ride?.hull.position??player.body.position
      const yaw=flying?fly.rotation.y:ride?.yaw??player.yaw
      const spawned=fleet.spawn(kind,origin,yaw,player.body.position)
      if (!spawned) {
        spawnStatus.textContent='附近没有足够的平坦空地，请换个位置再试。'
        return
      }
      resume()
      report(spawned.name+'已生成，靠近后按 E 驾驶')
    } catch (error) {
      console.error('生成载具失败',error)
      spawnStatus.textContent='载具载入失败，请重试。'
    } finally {
      spawnButtons.forEach(button=>button.disabled=false)
    }
  }
  function openMap() {
    clearInput()
    const p=flying?fly.position:ride?ride.hull.position:player.body.position
    map.show(p.x,p.z,flying?fly.rotation.y:ride?.yaw??player.yaw)
    unlock()
  }
  function closeMap(relock=true) {map.dialog.close();clearInput();if(relock)lock()}
  function openBag(furnace?:Furnace) {
    clearInput();inventory.show(furnace);unlock()
    if (!flying && !ride) player.setView(false,true)
    renderBackdrop(cameraNow())
  }
  function closeBag(relock=true) {inventory.close();updateMode();clearInput();if(relock)lock()}
  function closeSpawner(relock=true) {spawner.dialog.close();clearInput();if(relock)lock()}
  const solidSurface=(x:number,z:number)=>Math.max(heightAt(x,z),outcrops.surfaces.at(x,z))
  const vehicleAt=(x:number,z:number,y:number)=>fleet.overlaps(x,z,y,0,.02)
  function dropBlocked(x:number,z:number,y:number) {
    const deck=dockFloorAt(x,z)
    return vehicleAt(x,z,y) || architecture.levels.height(x,z,y+.18)>y ||
      (deck!==undefined && y<deck && y>deck-.18)
  }
  function actionTarget() {
    const hit=resources.target(player.camera,solidSurface,vehicleAt)
    ray.setFromCamera(center,player.camera)
    const drop=groundItems.target(ray.ray,hit?.distance)
    const visibleDrop=drop && resources.visible(ray.ray,drop.distance,solidSurface,dropBlocked)
    const limit=visibleDrop ? drop.distance : hit?.distance
    const stove=furnaces.target(ray.ray,limit)
    const visibleStove=stove && resources.visible(ray.ray,stove.distance,solidSurface,dropBlocked,stove.furnace.obstacle)
    const door=architecture.doors.target(player.camera,visibleStove ? stove.distance : limit)
    if (door) return {kind:'door',door} as const
    if (visibleStove) return {kind:'furnace',furnace:stove.furnace} as const
    if (visibleDrop) return {kind:'drop',pile:drop.pile} as const
    if (hit) return {kind:'resource',node:hit.node} as const
    const vehicle=fleet.nearest(player.body.position)
    if (vehicle) return {kind:'vehicle',vehicle} as const
  }
  function gather(node:ResourceNode, tool:typeof survival.equipped) {
    const message=resources.gather(node,tool,survival)
    if (message) { inventory.refresh(); report(message) }
  }
  function primaryAction() {
    const item=survival.equipped
    if (item==='furnace' && !flying && !ride) {
      if (!placementPreview()) {report('请瞄准 3 米内的干燥平坦空地');return}
      furnaces.deploy(survival);inventory.refresh();report('熔炉已摆放')
    } else if (isTool(item)) {
      if (ride || flying || performance.now()<nextSwing) return
      nextSwing=performance.now()+500
      player.swingTool()
      const target=actionTarget()
      if (target?.kind==='resource') gather(target.node,item)
    } else if (item) {
      const message=survival.use()
      inventory.refresh()
      if (message) report(message)
    } else if (!flying && !ride) player.punch('left')
  }
  function toggleFlight() {
    if(flying){flying=false;if(ride)fleet.alignView(ride)}
    else {
      const cam=cameraNow()
      fly.position.copy(cam.position);fly.position.y+=3
      fly.rotation.set(cam.rotation.x,ride?ride.yaw:player.yaw,0,'YXZ')
      flying=true
    }
    updateMode();resume()
  }
  function interact() {
    if(flying)return
    if(ride){
      if(!fleet.leave(ride,player)){report('请先停稳，在平坦陆地上离开载具');return}
      ride=undefined
    } else {
      const target=actionTarget()
      if (target?.kind==='furnace') {openBag(target.furnace);return}
      if (target?.kind==='drop') {
        const message=groundItems.pickUp(target.pile,survival)
        if (message) {inventory.refresh();report(message)}
        return
      }
      if (target?.kind==='resource') {
        if (target.node.kind==='branch' || target.node.kind==='pebble') gather(target.node,null)
        return
      }
      if(target?.kind==='door'){architecture.doors.toggle(target.door);return}
      if(!target){report('瞄准附近的碎料或房门，或靠近可驾驶载具');return}
      ride=target.vehicle;fleet.resetView(ride)
    }
    clearInput();updateMode()
  }
  function debugTravel() {
    let target: MapPoint | undefined
    let rockTop: number | undefined, levelHit:number|undefined
    if (map.dialog.open) target = map.target
    else {
      const camera = cameraNow()
      camera.updateMatrixWorld()
      ray.setFromCamera(center, camera)
      const hit = ray.intersectObjects(targets, false)[0]
      if (hit && builtSurfaces.has(hit.object)) {
        report('请瞄准街道、场地或门内的地面')
        return
      }
      if(hit && architecture.levels.floors.includes(hit.object as Mesh)) {
        if(!hit.face || hit.face.normal.y<.9){report('请瞄准台阶或平台的上表面');return}
        target={east:hit.point.x,south:hit.point.z};levelHit=hit.point.y
      } else if (hit?.object instanceof InstancedMesh && outcrops.meshes.includes(hit.object)) {
        const matrix = new Matrix4()
        hit.object.getMatrixAt(hit.instanceId!,matrix)
        const normal = hit.face!.normal.clone().applyNormalMatrix(new Matrix3().getNormalMatrix(matrix.premultiply(hit.object.matrixWorld)))
        if (normal.y >= 1 / Math.hypot(1,1.05)) {
          target = { east: hit.point.x, south: hit.point.z }
          rockTop = hit.point.y
        }
      } else if (hit) target = { east: hit.point.x, south: hit.point.z }
    }
    if (!target || !player.teleport(target.east, target.south, rockTop, target.facing,levelHit)) {
      report('无法传送，请选择平缓、无障碍的地面、岩台或冰面')
      return
    }
    if(ride)fleet.park(ride,player.body.position)
    cancelPress()
    ride=undefined;flying=false;updateMode()
    if(map.dialog.open)closeMap()
    report('已传送到目标位置')
  }
  document.querySelector('#map-button')!.addEventListener('click',()=>{if(!paused())openMap()})
  document.querySelector('#bag-button')!.addEventListener('click',()=>{if(!paused())openBag()})
  document.querySelector('#bag-close')!.addEventListener('click',()=>closeBag())
  document.querySelector('#item-spawner-close')!.addEventListener('click',()=>closeSpawner())
  document.querySelector('#map-close')!.addEventListener('click',()=>closeMap())
  document.querySelector('#pause-button')!.addEventListener('click',openPause)
  document.querySelector('#resume-game')!.addEventListener('click',resume)
  godButton.addEventListener('click',toggleFlight)
  spawnButtons.forEach(button=>button.addEventListener('click',()=>spawnVehicle(button.dataset.spawn as VehicleKind)))
  pause.addEventListener('cancel',e=>{e.preventDefault();if(!pause.inert)resume()})
  map.dialog.addEventListener('cancel',e=>{e.preventDefault();closeMap()})
  inventory.dialog.addEventListener('cancel',e=>{e.preventDefault();closeBag()})
  spawner.dialog.addEventListener('cancel',e=>{e.preventDefault();closeSpawner()})
  document.addEventListener('pointerlockchange',()=>{
    const locked=document.pointerLockElement===canvas
    if(!locked && hadLock && !paused())openPause()
    if(locked && paused())unlock()
    hadLock=locked
  })
  canvas.addEventListener('pointerdown',e=>{
    if(paused() || document.pointerLockElement || e.button!==0)return
    press={id:e.pointerId,x:e.clientX,y:e.clientY,dragged:false}
    canvas.setPointerCapture(e.pointerId)
  })
  canvas.addEventListener('mousedown',e=>{
    if(paused())return
    if(e.button===2 && !flying && !ride)player.punch('right')
    if(e.button===0 && !press && document.pointerLockElement===canvas)primaryAction()
  })
  canvas.addEventListener('contextmenu',e=>e.preventDefault())
  canvas.addEventListener('pointerup',async e=>{
    if(e.pointerId!==press?.id || e.button!==0)return
    const tap=!press.dragged && Math.hypot(e.clientX-press.x,e.clientY-press.y)<=5
    press=undefined
    if(!tap || paused())return
    const generation=inputGeneration
    if(!await lock() && generation===inputGeneration && !paused())primaryAction()
  })
  canvas.addEventListener('lostpointercapture',e=>{if(press?.id===e.pointerId)press=undefined})
  canvas.addEventListener('pointercancel',e=>{if(press?.id===e.pointerId)press=undefined})
  function look(dx: number,dy: number) {
    if(flying){fly.rotation.y-=dx*.0021;fly.rotation.x=MathUtils.clamp(fly.rotation.x-dy*.0021,-1.48,1.48)}
    else if(ride)fleet.look(dx,dy)
    else player.look(dx,dy)
  }
  canvas.addEventListener('pointermove',e=>{
    if(paused() || document.pointerLockElement || !press || press.id!==e.pointerId)return
    if(Math.hypot(e.clientX-press.x,e.clientY-press.y)>5)press.dragged=true
    if(press.dragged)look(e.movementX,e.movementY)
  })
  document.addEventListener('mousemove',e=>{
    if(!paused() && document.pointerLockElement===canvas)look(e.movementX,e.movementY)
  })
  window.addEventListener('keydown',e=>{
    if(!ready || pause.inert || savePicker.open || saveConfirm.open || e.metaKey || e.ctrlKey || e.altKey)return
    if(e.code==='Backquote' && !ride && !flying && (spawner.dialog.open || !document.querySelector('dialog[open]'))){
      e.preventDefault();if(e.repeat)return
      if(spawner.dialog.open)closeSpawner()
      else {clearInput();spawner.show();unlock()}
      return
    }
    if(spawner.dialog.open){
      if(e.code==='Escape'){e.preventDefault();if(!e.repeat)closeSpawner()}
      return
    }
    if(e.code==='Escape'){
      e.preventDefault();if(e.repeat)return
      if(inventory.dialog.open)closeBag();else if(map.dialog.open)closeMap();else if(pause.open)resume();else openPause()
      return
    }
    if(pause.open)return
    if(e.code==='Tab' && !map.dialog.open){
      e.preventDefault();if(e.repeat)return
      if(inventory.dialog.open)closeBag();else openBag()
      return
    }
    if(!map.dialog.open && /^(Digit|Numpad)[1-6]$/.test(e.code)){
      e.preventDefault()
      if(!e.repeat)inventory.select(Number(e.code.slice(-1))-1)
      return
    }
    if(inventory.dialog.open)return
    if(e.code==='KeyG' || e.code==='KeyH'){
      e.preventDefault();if(e.repeat)return
      if(e.code==='KeyH')debugTravel();else if(map.dialog.open)closeMap();else openMap()
      return
    }
    if(map.dialog.open)return
    if(e.code==='KeyE' && !e.repeat)interact()
    if(e.code==='KeyR' && !e.repeat && !ride && !flying){cancelPress();player.reset()}
    if(moveKeys.has(e.code)){
      e.preventDefault()
      if(!ride && !flying && e.code==='Space'){if(!e.repeat)player.jump()}
      else player.keys.add(e.code)
    }
  })
  window.addEventListener('keyup',e=>player.keys.delete(e.code))
  function blur() {clearInput();if(map.dialog.open)closeMap(false);if(inventory.dialog.open)closeBag(false);if(spawner.dialog.open)closeSpawner(false);openPause()}
  window.addEventListener('blur',blur)
  document.addEventListener('visibilitychange',()=>{
    if (!document.hidden) return
    if (pause.open) saves.checkpoint()
    blur()
  })
  const direction=new Vector3(), right=new Vector3(), motion=new Vector3()
  const noInput=new Set<string>()
  function occupied(node:ResourceNode) {
    const p=player.body.position
    return (!ride && p.y<node.base+node.height && p.y+1.9>node.base &&
      Math.hypot(p.x-node.x,p.z-node.z)<node.radius+.32) ||
      furnaces.overlaps(node) || fleet.overlaps(node.x,node.z,node.base,node.radius,node.height)
  }
  function placementPreview() {
    return furnaces.preview(player,!ride && !flying && survival.equipped==='furnace',
      (ray,distance)=>resources.visible(ray,distance,solidSurface,dropBlocked))
  }
  function tickFurnaces() {
    if (!ready || document.hidden || (paused() && !inventory.furnaceOpen)) {furnaceTime=undefined;return}
    const now=performance.now(),elapsed=furnaceTime===undefined ? 0 : Math.max(0,(now-furnaceTime)/1000)
    furnaceTime=now
    furnaces.advance(elapsed,cameraNow().position)
    if (inventory.furnaceOpen) {inventory.refreshFurnace(true);saves.played(elapsed)}
  }
  const format = (metres: number) => metres < 1000 ? Math.floor(metres) + ' m' : (metres / 1000).toFixed(2) + ' km'
  function update(delta:number) {
    if(paused())return cameraNow()
    const now=performance.now()
    if (!flying && survivalTime!==undefined && survival.advance((now-survivalTime)/1000)) {
      if (survival.vitals.health===0) {
        if (ride) fleet.park(ride,player.spawn)
        ride=undefined
        cancelPress();player.reset();survival.reset();updateMode()
        report('已在出生海滩重生')
      }
      inventory.refresh()
    }
    survivalTime=flying ? undefined : now
    const keys=player.keys
    architecture.doors.update(delta,player.body.position,fleet.blocks)
    fleet.update(ride,flying?noInput:keys,delta)
    if(flying){
      fly.getWorldDirection(direction);right.crossVectors(direction,fly.up).normalize()
      motion.copy(direction).multiplyScalar(+keys.has('KeyW')-+keys.has('KeyS')).addScaledVector(right,+keys.has('KeyD')-+keys.has('KeyA'))
      motion.y+=+keys.has('Space')-+keys.has('KeyQ')
      fly.position.addScaledVector(motion.normalize(),delta*(keys.has('ShiftLeft')||keys.has('ShiftRight')?220:65))
      fly.position.x=MathUtils.clamp(fly.position.x,-span/2,span/2);fly.position.z=MathUtils.clamp(fly.position.z,-span/2,span/2)
      fly.position.y=MathUtils.clamp(fly.position.y,Math.max(0,surfaceHeightAt(fly.position.x,fly.position.z))+0.8,3500)
    }else if(ride){fleet.view(ride,delta)}else player.update(delta)
    const elapsed=resourceTime===undefined ? 0 : (now-resourceTime)/1000
    resources.advance(elapsed,occupied)
    resourceTime=now
    const p=flying?fly.position:ride?.hull.position??player.body.position
    const placing=!flying && !ride && survival.equipped==='furnace'
    const canPlace=placementPreview()
    const target=!flying && !ride ? actionTarget() : undefined
    debugResources(cameraNow(),p)
    prompt.hidden=!target && !placing
    prompt.classList.toggle('resource-prompt',target?.kind==='resource' || target?.kind==='drop')
    const label=target?.kind==='furnace'?'E  打开熔炉':placing?(canPlace?'左键放置熔炉':'请瞄准 3 米内的平坦空地'):target?.kind==='door' ? (target.door.goal===0?'E  开门':'E  关门')
      : target?.kind==='vehicle' ? 'E  驾驶'+target.vehicle.name
      : target?.kind==='drop' ? 'E  拾取'+items[target.pile.item].name+(target.pile.count>1 ? ' ×'+target.pile.count : '')
      : target?.kind==='resource' ? resourcePrompt(target.node,survival.equipped) : ''
    if (prompt.textContent!==label) prompt.textContent=label
    biome=dominantBiome(sampleBiome(p.x,p.z,heightAt(p.x,p.z)),biome)
    const location=placeAt(p.x,p.z)?.name??biomeNames[biome]
    const text=flying?'上帝模式 · '+location+' · 海拔 '+Math.round(p.y)+' m'
      :ride?ride.name+' · '+Math.round(Math.abs(ride.speed)*3.6)+' km/h'+(ride.kind==='heli'?' · 离地 '+Math.round(fleet.altitude(ride))+' m':'')
      :location+' · 已走 '+format(player.distance)+' · 距出生点 '+format(player.spawnDistance)
    if(text!==lastText)readout.textContent=lastText=text
    saves.played(elapsed)
    return cameraNow()
  }
  function snapshot():Snapshot['exploration'] {
    return {inventory:survival.snapshot(),ride:ride ? fleet.rides.indexOf(ride) : null,vehicleView:fleet.viewSnapshot(),
      flight:flying ? {position:point(fly.position),yaw:fly.rotation.y,pitch:fly.rotation.x} : null}
  }
  function currentLocation() {
    const p=flying?fly.position:ride?.hull.position??player.body.position
    return placeAt(p.x,p.z)?.name ?? biomeNames[dominantBiome(sampleBiome(p.x,p.z,heightAt(p.x,p.z)),biome)]
  }
  return {update,tickFurnaces,paused,cameraNow,snapshot,currentLocation,cameras:[player.camera,fly,fleet.camera],begin(){
    ready=true;document.body.classList.add('walking');readout.hidden=reticle.hidden=false
    updateMode();update(0);lock()
  }}
}
