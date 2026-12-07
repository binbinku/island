import { InstancedMesh, Matrix3, Matrix4, Raycaster, Vector2, Vector3, PerspectiveCamera, MathUtils, type Mesh, type Object3D } from 'three'
import { IslandPlayer } from './player'
import type { Fleet, Ride, VehicleKind } from './vehicles'
import { biomeNames, dominantBiome, sampleBiome, type Biome } from './biomes'
import { heightAt, span, surfaceHeightAt } from './terrain'
import { fieldMap, type MapPoint } from './fieldMap'
import type { Outcrops } from './outcrops'
import { placeAt } from './places'
import { viewDistance } from './visibility'

export function exploration(canvas: HTMLCanvasElement, player: IslandPlayer, surfaces: Mesh[], outcrops: Outcrops, buildings: Mesh[], fleet: Fleet) {
  const pause = document.querySelector<HTMLDialogElement>('#pause-menu')!
  const godButton = document.querySelector<HTMLButtonElement>('#god-mode')!
  const spawnStatus = pause.querySelector<HTMLElement>('#spawn-status')!
  const spawnButtons = pause.querySelectorAll<HTMLButtonElement>('[data-spawn]')
  const prompt = document.querySelector<HTMLElement>('#ride-prompt')!
  const fly = new PerspectiveCamera(69, 1, 0.3, viewDistance)
  fly.rotation.order='YXZ'
  let flying=false, ride: Ride | undefined, ready=false
  const cameraNow = () => flying ? fly : ride ? fleet.camera : player.camera
  const paused = () => !ready || pause.open || map.dialog.open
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
  let dragging=false, hadLock=false, lastText=''
  let biome: Biome='temperate'
  function updateMode() {
    document.body.dataset.mode=flying?'fly':ride?.kind ?? 'walk'
    player.body.visible=!flying && !ride
    godButton.textContent=flying?'关闭上帝模式':'开启上帝模式'
    hints.textContent=flying?'WASD 飞行 · 空格升 / Q 降 · Shift 加速':ride?.kind==='heli'
      ? 'W/S 前后 · A/D 转向 · 空格升 / Q 降 · 着陆后 E 离开'
      :ride?'W/S 前进倒车 · A/D 转向 · 空格刹车 · E 下车':'WASD 移动 · Shift 跑 · 空格跳 · E 驾驶 · H 传送'
  }
  function clearInput() {player.keys.clear();dragging=false;ride?.setDriving(true)}
  function lock() {
    canvas.focus({preventScroll:true})
    try { canvas.requestPointerLock?.()?.catch(()=>{}) } catch { /* Drag-to-look remains available. */ }
  }
  function unlock() { if(document.pointerLockElement===canvas)document.exitPointerLock() }
  let pauseSession=0
  function openPause() {
    if(!ready || pause.open || map.dialog.open)return
    pauseSession++
    spawnStatus.hidden=true
    clearInput();pause.showModal();unlock()
  }
  function resume() { if(pause.open)pause.close();clearInput();lock() }
  async function spawnVehicle(kind:VehicleKind) {
    const session=pauseSession
    spawnButtons.forEach(button=>button.disabled=true)
    spawnStatus.textContent='正在准备载具…'
    spawnStatus.hidden=false
    try {
      await fleet.prepare()
      if (!pause.open || session!==pauseSession) return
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
      const closest=fleet.nearest(player.body.position)
      if(!closest){report('靠近越野车或直升机后按 E 驾驶');return}
      ride=closest;fleet.resetView(ride)
    }
    clearInput();updateMode()
  }
  function debugTravel() {
    let target: MapPoint | undefined
    let rockTop: number | undefined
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
      if (hit?.object instanceof InstancedMesh && outcrops.meshes.includes(hit.object)) {
        const matrix = new Matrix4()
        hit.object.getMatrixAt(hit.instanceId!,matrix)
        const normal = hit.face!.normal.clone().applyNormalMatrix(new Matrix3().getNormalMatrix(matrix.premultiply(hit.object.matrixWorld)))
        if (normal.y >= 1 / Math.hypot(1,1.05)) {
          target = { east: hit.point.x, south: hit.point.z }
          rockTop = hit.point.y
        }
      } else if (hit) target = { east: hit.point.x, south: hit.point.z }
    }
    if (!target || !player.teleport(target.east, target.south, rockTop, target.facing)) {
      report('无法传送，请选择平缓、无障碍的地面、岩台或冰面')
      return
    }
    if(ride)fleet.park(ride,player.body.position)
    ride=undefined;flying=false;updateMode()
    if(map.dialog.open)closeMap()
    report('已传送到目标位置')
  }
  document.querySelector('#map-button')!.addEventListener('click',()=>{if(!paused())openMap()})
  document.querySelector('#map-close')!.addEventListener('click',()=>closeMap())
  document.querySelector('#pause-button')!.addEventListener('click',openPause)
  document.querySelector('#resume-game')!.addEventListener('click',resume)
  document.querySelector('#back-menu')!.addEventListener('click',()=>location.reload())
  godButton.addEventListener('click',toggleFlight)
  spawnButtons.forEach(button=>button.addEventListener('click',()=>spawnVehicle(button.dataset.spawn as VehicleKind)))
  pause.addEventListener('cancel',e=>{e.preventDefault();resume()})
  map.dialog.addEventListener('cancel',e=>{e.preventDefault();closeMap()})
  document.addEventListener('pointerlockchange',()=>{
    const locked=document.pointerLockElement===canvas
    if(!locked && hadLock && !paused())openPause()
    if(locked && paused())unlock()
    hadLock=locked
  })
  canvas.addEventListener('pointerdown',e=>{
    if(paused() || document.pointerLockElement || e.button!==0)return
    dragging=true;canvas.setPointerCapture(e.pointerId);lock()
  })
  canvas.addEventListener('lostpointercapture',()=>{dragging=false})
  document.addEventListener('mousemove',e=>{
    if(paused() || !(document.pointerLockElement===canvas || dragging))return
    if(flying){fly.rotation.y-=e.movementX*.0021;fly.rotation.x=MathUtils.clamp(fly.rotation.x-e.movementY*.0021,-1.48,1.48)}
    else if(ride)fleet.look(e.movementX,e.movementY)
    else player.look(e.movementX,e.movementY)
  })
  window.addEventListener('keydown',e=>{
    if(!ready || e.metaKey || e.ctrlKey || e.altKey)return
    if(e.code==='Escape'){
      e.preventDefault();if(e.repeat)return
      if(map.dialog.open)closeMap();else if(pause.open)resume();else openPause()
      return
    }
    if(pause.open)return
    if(e.code==='KeyG' || e.code==='KeyH'){
      e.preventDefault();if(e.repeat)return
      if(e.code==='KeyH')debugTravel();else if(map.dialog.open)closeMap();else openMap()
      return
    }
    if(map.dialog.open)return
    if(e.code==='KeyE' && !e.repeat)interact()
    if(e.code==='KeyR' && !e.repeat && !ride && !flying)player.reset()
    if(moveKeys.has(e.code)){
      e.preventDefault()
      if(!ride && !flying && e.code==='Space'){if(!e.repeat)player.jump()}
      else player.keys.add(e.code)
    }
  })
  window.addEventListener('keyup',e=>player.keys.delete(e.code))
  function blur() {clearInput();if(map.dialog.open)closeMap(false);openPause()}
  window.addEventListener('blur',blur)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)blur()})
  const direction=new Vector3(), right=new Vector3(), motion=new Vector3()
  const noInput=new Set<string>()
  const format = (metres: number) => metres < 1000 ? Math.floor(metres) + ' m' : (metres / 1000).toFixed(2) + ' km'
  function update(delta:number) {
    if(paused())return cameraNow()
    const keys=player.keys
    fleet.update(ride,flying?noInput:keys,delta)
    if(flying){
      fly.getWorldDirection(direction);right.crossVectors(direction,fly.up).normalize()
      motion.copy(direction).multiplyScalar(+keys.has('KeyW')-+keys.has('KeyS')).addScaledVector(right,+keys.has('KeyD')-+keys.has('KeyA'))
      motion.y+=+keys.has('Space')-+keys.has('KeyQ')
      fly.position.addScaledVector(motion.normalize(),delta*(keys.has('ShiftLeft')||keys.has('ShiftRight')?220:65))
      fly.position.x=MathUtils.clamp(fly.position.x,-span/2,span/2);fly.position.z=MathUtils.clamp(fly.position.z,-span/2,span/2)
      fly.position.y=MathUtils.clamp(fly.position.y,Math.max(0,surfaceHeightAt(fly.position.x,fly.position.z))+0.8,3500)
    }else if(ride){fleet.view(ride,delta)}else player.update(delta)
    const p=flying?fly.position:ride?.hull.position??player.body.position
    const near=!flying && !ride ? fleet.nearest(p):undefined
    prompt.hidden=!near
    if(near)prompt.textContent='E  驾驶'+near.name
    biome=dominantBiome(sampleBiome(p.x,p.z,heightAt(p.x,p.z)),biome)
    const location=placeAt(p.x,p.z)?.name??biomeNames[biome]
    const text=flying?'上帝模式 · '+location+' · 海拔 '+Math.round(p.y)+' m'
      :ride?ride.name+' · '+Math.round(Math.abs(ride.speed)*3.6)+' km/h'+(ride.kind==='heli'?' · 离地 '+Math.round(fleet.altitude(ride))+' m':'')
      :location+' · 已走 '+format(player.distance)+' · 距出生点 '+format(player.spawnDistance)
    if(text!==lastText)readout.textContent=lastText=text
    return cameraNow()
  }
  return {update,paused,cameraNow,cameras:[player.camera,fly,fleet.camera],begin(){
    ready=true;document.body.classList.add('walking');readout.hidden=reticle.hidden=false
    updateMode();update(0);lock()
  }}
}
