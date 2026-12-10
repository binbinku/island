import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { Object3D, PerspectiveCamera, Ray, Vector3 } from 'three'
import { createServer } from 'vite'

const vite=await createServer({configFile:false,server:{middlewareMode:true,ws:false,hmr:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'})
after(()=>vite.close())
const [generator,rules,{ConstructionWorld},{ObstacleGrid},{SurvivalInventory},terrain,{reservedForScenery},{IslandPlayer},{BuildingLevels},{RockSurfaces}]=await Promise.all(
  ['homeGeneration','constructionRules','construction','obstacles','survival','terrain','infrastructureLayout','player','buildingLevels','outcrops'].map(name=>vite.ssrLoadModule('/src/'+name+'.ts')))
const land={clear:()=>true,reserved:reservedForScenery}
function sandbox(height=()=>1){
  const grid=new ObstacleGrid(),world=new ConstructionWorld(grid,{height,groundIssue:()=>'',occupied:()=>false},true,()=>{})
  return {grid,world,inventory:new SurvivalInventory()}
}
function levelPlan(size,variant){
  const plan=generator.homeLayout(size,variant,{x:0,z:0,yaw:0},17,()=>.1)
  for(const p of plan.pieces)p.y+=1.12
  for(const c of plan.containers)c.position.y+=1.12
  return plan
}
function containerAt(world,c){
  return world.storage.target(new Ray(new Vector3(c.position.x,c.position.y+2.2,c.position.z),new Vector3(0,-1,0))).container
}

test('three island seeds produce 24 supported homes, varied layouts, shore access and reproducible migration around occupied lots',()=>{
  const shore={x:terrain.southBay.east,z:terrain.southBay.south}
  for(const seed of [527,821,1032]){
    const plans=generator.generateHomes(seed,shore,31,land)
    assert.equal(plans.length,24)
    assert.ok(Math.hypot(plans[0].home.entry.x-shore.x,plans[0].home.entry.z-shore.z)<325)
    assert.equal(plans.filter(h=>h.pieces.some(p=>p.kind==='stairs')).length,4)
    assert.equal(plans.filter(h=>h.pieces.filter(p=>p.kind==='foundation').length<=2).length,12)
    assert.ok(plans.some(h=>h.pieces.some(p=>p.kind==='triangle')))
    assert.ok(plans.some(h=>h.containers[1].slots.some(Boolean)))
    assert.ok(plans.some(h=>!h.containers[1].slots.some(Boolean)))
    const {world,inventory}=sandbox(terrain.heightAt)
    world.installHomes(plans)
    assert.ok(plans.filter(h=>plans.some(n=>n!==h && rules.near(h.home.entry,n.home.entry,150))).length>=9)
    const saved=world.homeSnapshot()
    world.restore(world.snapshot(),world.storage.snapshot(),saved)
    assert.deepEqual(world.homeSnapshot(),saved)
    for(const h of plans){
      assert.equal(world.component(h.home.pieces[0]).size,h.pieces.length)
      assert.ok(h.pieces.every(p=>rules.foundation(p.kind)||h.pieces.some(b=>rules.supports(b,p))))
      const b=h.pieces[0],edge=rules.onEdge('foundation',rules.edges(b)[3],b.y,true)
      for(const q of rules.vertices(edge))assert.ok(b.y-terrain.heightAt(q.x,q.z)<rules.foundationDepth)
      const cabinet=containerAt(world,h.containers[0])
      assert.ok(world.storage.claim(cabinet))
      const player={camera:new PerspectiveCamera(),body:new Object3D(),spawn:new Vector3(3500,0,3500)}
      const approach=rules.world(b,-5.05,0),at=rules.world(b,-1.75,0)
      player.body.position.set(approach.x,terrain.heightAt(approach.x,approach.z),approach.z)
      player.camera.position.copy(player.body.position);player.camera.position.y+=1.68
      player.camera.lookAt(at.x,terrain.heightAt(at.x,at.z),at.z)
      assert.match(world.place(player,inventory),/已搭建/)
      assert.equal(world.component(b.id).size,h.pieces.length+1)
    }
    if(seed===527){
      assert.deepEqual(generator.generateHomes(seed,shore,31,land),plans)
      const old=plans[0].home.entry
      const fresh=generator.generateHomes(seed,shore,97,{...land,clear:(x,z,r)=>Math.hypot(x-old.x,z-old.z)>r+14})
      assert.equal(fresh.length,24)
      assert.ok(fresh.every(h=>h.pieces.every(p=>p.id>=97 && Math.hypot(p.x-old.x,p.z-old.z)>14)))
    }
  }
})
test('all door variations open and are traversable; the upstairs landing is reachable on foot',()=>{
  for(const size of ['cabin','house','loft'])for(const v of [0,1,2,3,4,5]){
    const plan=levelPlan(size,v),{grid,world}=sandbox()
    world.installHomes([plan])
    const levels=new BuildingLevels();levels.built=world
    const walker=new IslandPlayer(grid,new RockSurfaces(),undefined,levels,{...plan.home.entry,y:1,yaw:plan.home.yaw,starters:[]},true)
    const doors=plan.pieces.filter(p=>p.kind==='door')
    for(const p of doors)assert.equal(world.toggle(world.piece(p.id),walker),'')
    walker.keys.add('KeyW')
    for(let i=0;i<140;i++)walker.update(1/60)
    assert.ok(walker.body.position.y>1.10,'entry '+size+' '+v+' '+JSON.stringify({end:walker.body.position,start:plan.home.entry,yaw:plan.home.yaw,door:plan.doorway}))
    if(size==='loft'){
      const stairs=plan.pieces.find(p=>p.kind==='stairs'),base=stairs.y
      const approach=rules.world(stairs,0,2.2)
      walker.restore({...walker.snapshot(),position:{...approach,y:base},yaw:stairs.yaw,grounded:true})
      walker.keys.add('KeyW')
      for(let i=0;i<200;i++)walker.update(1/60)
      assert.ok(Math.abs(walker.body.position.y-base-rules.rise)<.001,'upper landing')
    }
  }
})
test('claim unlocks real snapping and tools, ownership follows the cupboard and a demolished house stays gone',()=>{
  const {world,inventory}=sandbox(),plan=levelPlan('cabin',2)
  world.installHomes([plan])
  assert.deepEqual(world.homePins(),[])
  world.visitHomes(new Vector3(0,1,62+plan.home.entry.z));assert.deepEqual(world.homePins(),[])
  world.visitHomes(new Vector3(0,1,50));assert.equal(world.homePins()[0].label,'无主基地')
  const b=world.piece(plan.pieces[0].id),player={camera:new PerspectiveCamera(),body:new Object3D(),spawn:new Vector3(25,1,25)}
  player.body.position.set(-5.05,1,0);player.camera.position.copy(player.body.position);player.camera.position.y+=1.68
  player.camera.lookAt(-1.75,1,0)
  const cupboard=containerAt(world,plan.containers[0]),chest=containerAt(world,plan.containers[1])
  assert.match(world.place(player,inventory),/认领/)
  assert.match(world.strike(b,inventory,true),/认领/);assert.equal(b.hp,rules.grades[b.grade].hp)
  assert.equal(world.storage.stow(cupboard,inventory),false)
  chest.state.slots.fill(null)
  assert.equal(world.storage.claim(chest),false)
  assert.equal(world.storage.claim(cupboard),true)
  assert.equal(world.storage.claim(cupboard),false)
  assert.match(world.place(player,inventory),/已搭建/)
  assert.equal(world.component(b.id).size,plan.pieces.length+1)
  world.restore(world.snapshot(),world.storage.snapshot(),world.homeSnapshot())
  assert.equal(world.homePins()[0].label,'我的基地')
  assert.equal(containerAt(world,plan.containers[1]).state.slots.some(Boolean),false)
  for(const c of plan.containers)assert.ok(world.storage.stow(containerAt(world,c),inventory))
  assert.equal(world.homePins()[0].label,'已发现基地')
  world.action='remove'
  for(const p of plan.pieces.toReversed())assert.match(world.strike(world.piece(p.id),inventory),/已拆除/)
  assert.equal(world.snapshot().length,1)
  assert.deepEqual(world.homeSnapshot(),[]);assert.deepEqual(world.homePins(),[])
})
