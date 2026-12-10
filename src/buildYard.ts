import * as T from 'three'
import { BuildingDoors } from './buildingDoors'
import { BuildingLevels } from './buildingLevels'
import { ConstructionWorld } from './construction'
import { exploration, type SaveHooks } from './exploration'
import { FurnaceWorld } from './furnaces'
import { GroundItems } from './groundItems'
import { HarvestWorld } from './harvesting'
import { ObstacleGrid } from './obstacles'
import { RockSurfaces, type Outcrops } from './outcrops'
import { IslandPlayer } from './player'
import type { Snapshot } from './saveData'
import { createVehicles } from './vehicles'

export function startYard(renderer:T.WebGLRenderer,saves:SaveHooks,saved?:Snapshot){
  document.body.classList.add('yard')
  document.querySelector<HTMLElement>('#reset-yard')!.hidden=false
  const scene=new T.Scene()
  scene.background=new T.Color('#b8c9cd');scene.fog=new T.FogExp2('#b8c9cd',.012)
  const sun=new T.DirectionalLight(0xffe6be,2.5)
  sun.castShadow=true;sun.shadow.mapSize.set(2048,2048)
  Object.assign(sun.shadow.camera,{left:-18,right:18,top:18,bottom:-18,near:.2,far:110})
  sun.shadow.bias=-.0004;sun.shadow.normalBias=.025
  scene.add(new T.HemisphereLight(0xf4f4ed,0x97927c,1.65),sun,sun.target)
  const ground=new T.Mesh(new T.PlaneGeometry(2000,2000),new T.MeshStandardMaterial({color:0x99998a,roughness:.98}))
  ground.position.y=1;ground.rotation.x=-Math.PI/2;ground.receiveShadow=true
  const grid=new T.GridHelper(222,74,0x717b76,0x858b80);grid.position.y=1.005
  scene.add(ground,grid)
  const obstacles=new ObstacleGrid(),levels=new BuildingLevels(),doors=new BuildingDoors(obstacles)
  const invalidate=()=>{renderer.shadowMap.needsUpdate=true}
  const outcrops:Outcrops={piles:[],meshes:[],surfaces:new RockSurfaces(),reserved:()=>false}
  const resources=new HarvestWorld(obstacles,invalidate),drops=new GroundItems(),fleet=createVehicles(obstacles,outcrops.surfaces)
  const furnaces=new FurnaceWorld(resources,outcrops,drops,fleet.overlaps,invalidate)
  const construction=new ConstructionWorld(obstacles,{
    height:()=>1,groundIssue:(x,z)=>Math.max(Math.abs(x),Math.abs(z))>109?'已到测试场边界':'',occupied:()=>false,
  },true,invalidate)
  levels.built=construction
  construction.restore(saved?.construction,saved?.containers)
  const player=new IslandPlayer(obstacles,outcrops.surfaces,undefined,levels,{x:0,y:1,z:0,yaw:0,starters:[]},true)
  if(saved)player.restore(saved.player)
  scene.add(player.body,construction.group)
  const render=(camera:T.PerspectiveCamera)=>{
    const p=player.body.position
    if(sun.target.position.distanceToSquared(p)>4 || sun.position.lengthSq()<2){
      sun.target.position.copy(p);sun.position.copy(p).add(new T.Vector3(-16,32,19));invalidate()
    }
    renderer.render(scene,camera)
  }
  const view=exploration(renderer.domElement,player,[ground],outcrops,[],fleet,{levels,doors},resources,drops,furnaces,render,saves,construction,saved?.exploration)
  function resize(){player.camera.aspect=innerWidth/innerHeight;player.camera.updateProjectionMatrix();render(player.camera)}
  window.addEventListener('resize',resize);resize()
  let last=0
  renderer.setAnimationLoop(now=>{
    const dt=last?Math.min(.08,(now-last)/1000):0;last=now
    const lidMoving=construction.storage.animate(dt)
    if(!view.paused())render(view.update(dt))
    else if(lidMoving)render(view.cameraNow())
  })
  return {begin:view.begin,resetYard:view.resetYard,snapshot:():Snapshot=>({mode:'yard',location:'建造测试场',minutes:720,
    player:player.snapshot(),exploration:view.snapshot(),resources:[],doors:[],vehicles:[],construction:construction.snapshot(),containers:construction.storage.snapshot()})}
}
