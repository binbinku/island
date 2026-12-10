import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { Object3D, PerspectiveCamera, Ray, Vector3 } from 'three'
import { createServer } from 'vite'

const vite=await createServer({configFile:false,server:{middlewareMode:true,ws:false,hmr:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'})
after(()=>vite.close())
const [{ConstructionWorld},{ObstacleGrid},{SurvivalInventory},rules]=await Promise.all([
  '/src/construction.ts','/src/obstacles.ts','/src/survival.ts','/src/constructionRules.ts',
].map(path=>vite.ssrLoadModule(path)))
const {edges,onEdge,supports}=rules

function site() {
  const grid=new ObstacleGrid()
  const world=new ConstructionWorld(grid,{height:()=>1,groundIssue:()=>'',occupied:()=>false},false,()=>{})
  const player={camera:new PerspectiveCamera(),body:new Object3D(),spawn:new Vector3(20,1,20)}
  const inventory=new SurvivalInventory()
  function aim(x,y,z,atX,atY,atZ){
    player.camera.position.set(x,y,z)
    player.body.position.set(x,y-1.68,z)
    player.camera.lookAt(atX,atY,atZ)
  }
  return {world,grid,inventory,player,aim}
}
test('placement spends materials once and a triangle shares the full square edge',()=>{
  const {world,inventory,player,aim}=site()
  aim(0,2.68,3.4,0,1,0)
  assert.match(world.place(player,inventory),/缺少木头/)
  for(let i=0;i<6;i++)inventory.receive('wood')
  assert.equal(world.place(player,inventory),'已搭建方地基')
  const [base]=world.snapshot()
  world.kind='triangle'
  aim(-3,2.68,2,base.x-1.52,base.y-.02,base.z)
  assert.equal(world.place(player,inventory),'已搭建三角地基')
  assert.equal(inventory.count('wood'),0)
  const [,triangle]=world.snapshot()
  assert.ok(edges(base).some(a=>edges(triangle).some(b=>Math.hypot(a.x-b.x,a.z-b.z)<.001)))
  assert.equal(world.snapshot().length,2)
})

test('alternate support permits removal, last support survives demolition and damage',()=>{
  const {world,inventory,player,aim}=site()
  const base={kind:'foundation',x:0,y:1.12,z:0,yaw:0,grade:0,hp:20,open:false,id:1}
  const walls=[0,1].map((side,i)=>({...base,...edges(base)[side],id:i+2,kind:'wall',hp:10}))
  const top={...base,...onEdge('floor',walls[0],base.y+rules.rise),id:4}
  assert.ok(walls.every(w=>supports(w,top)))
  world.restore([top,...walls,base])
  world.action='remove'
  aim(0,2.68,-4,0,2.5,-1.5)
  assert.match(world.strike(world.target(player),inventory),/已拆除墙/)
  aim(4,2.68,0,1.5,2.5,0)
  const last=world.target(player)
  assert.match(world.strike(last,inventory),/请先拆除依赖的方楼板/)
  assert.match(world.strike(last,inventory,true),/请先拆除/)
  assert.equal(last.hp,10)
  assert.equal(world.height(0,0,4),top.y)
})
test('door sockets work when aiming through an empty opening and survive save/restore',()=>{
  const {world,inventory,player,aim,grid}=site()
  const base={kind:'foundation',x:0,y:1.12,z:0,yaw:0,id:1,hp:20,grade:0,open:false}
  const frame={...base,...edges(base)[0],id:2,kind:'frame'}
  world.restore([base,frame])
  inventory.receive('wood');inventory.receive('wood')
  world.kind='door'
  aim(0,2.68,-3.6,0,2.3,-1.5)
  assert.equal(world.place(player,inventory),'已搭建门')
  assert.equal(world.toggle(world.target(player),player),'')
  const saved=world.snapshot()
  world.restore(saved)
  assert.equal(world.snapshot().at(-1).open,true)
  assert.equal(grid.blocked(0,-1.5,.30,1.14,2.92),false)
})

test('stair exit stays open and the character can walk across its seam and reload upstairs',async()=>{
  const [{IslandPlayer},{BuildingLevels},{RockSurfaces}]=await Promise.all(
    ['/src/player.ts','/src/buildingLevels.ts','/src/outcrops.ts'].map(path=>vite.ssrLoadModule(path)))
  const {grid,world,inventory,player:builder,aim}=site()
  const base={kind:'foundation',x:0,y:1.12,z:0,yaw:0,id:1,hp:20,grade:0,open:false}
  const stairs={...base,id:2,kind:'stairs'}
  const landing={...base,id:3,kind:'floor',z:-3,y:base.y+rules.rise}
  world.restore([base,stairs,landing])
  world.kind='floor'
  const wall={...base,...edges(base)[1],id:4,kind:'wall'}
  world.restore([base,stairs,landing,wall])
  aim(0,2.85,.9,1.5,2.7,0)
  assert.equal(world.preview(builder,inventory).reason,'请留出梯口')
  const levels=new BuildingLevels()
  levels.built=world
  const walker=new IslandPlayer(grid,new RockSurfaces(),undefined,levels,{x:0,y:1,z:2.05,yaw:0,starters:[]},true)
  walker.keys.add('KeyW')
  for(let i=0;i<175;i++)walker.update(1/60)
  assert.ok(walker.body.position.z < -1.8)
  assert.ok(Math.abs(walker.body.position.y-landing.y)<.001)
  const saved=walker.snapshot()
  world.restore(world.snapshot());walker.restore(saved)
  assert.equal(walker.body.position.y,landing.y)
})

test('harvested materials and smelted fragments fund a fully upgraded and repaired foundation',async()=>{
  const [{HarvestWorld},{Furnace}]=await Promise.all(
    ['/src/harvesting.ts','/src/furnaces.ts'].map(path=>vite.ssrLoadModule(path)))
  const {world,grid,inventory,player,aim}=site()
  const harvest=new HarvestWorld(grid,()=>{})
  let x=20
  function gather(kind,tool,hits){
    const n=harvest.add(kind,++x,0,1,.2,1)
    for(let i=0;i<hits;i++)assert.match(harvest.gather(n,tool,inventory),/\+1/)
  }
  for(let i=0;i<5;i++){gather('branch',null,1);gather('pebble',null,1)}
  for(const tool of ['stoneAxe','stonePickaxe'])assert.match(inventory.craft(tool),/已制作/)
  for(let i=0;i<5;i++)gather('tree','stoneAxe',5)
  for(let i=0;i<2;i++)gather('boulder','stonePickaxe',5)
  for(let i=0;i<3;i++)gather('ore','stonePickaxe',4)
  for(const tool of ['blueprint','hammer'])assert.match(inventory.craft(tool),/已制作/)
  aim(0,2.68,3.4,0,1,0)
  assert.equal(world.place(player,inventory),'已搭建方地基')
  const p=world.target(player)
  assert.equal(world.strike(p,inventory),'已升级为木制')
  assert.equal(world.strike(p,inventory),'已升级为石砌')
  assert.match(world.strike(p,inventory),/缺少金属碎片/)
  const furnace=new Furnace({position:{x:20,y:1,z:0},yaw:0,public:true,wood:0,metalOre:0,metalFragments:0,burning:false,elapsed:0},grid.add(20,0,.6,1.39))
  for(const m of ['wood','metalOre'])furnace.transfer(inventory,inventory.slots.findIndex(s=>s?.item===m),m,true)
  furnace.toggle();furnace.advance(48)
  furnace.transfer(inventory,inventory.slots.indexOf(null),'metalFragments',false)
  assert.equal(world.strike(p,inventory),'已升级为金属')
  world.strike(p,inventory,true);assert.equal(p.hp,310)
  world.action='repair'
  assert.equal(world.strike(p,inventory),'构件已修复')
  assert.equal(p.hp,320)
  assert.equal(inventory.count('metalFragments'),3)
})

test('version-one island saves without construction still load and yard snapshots cannot enter survival slots',async()=>{
  const [{validRecord},{writeSlot}]=await Promise.all(['/src/saveData.ts','/src/saveStore.ts'].map(path=>vite.ssrLoadModule(path)))
  const position={x:0,y:1,z:0}
  const state={location:'海滩',minutes:720,resources:[],doors:[],vehicles:[],
    player:{position,beach:{...position,yaw:0,starters:Array.from({length:24},()=>({x:0,z:0}))},
      yaw:0,pitch:0,distance:0,grounded:true,verticalSpeed:0},
    exploration:{inventory:new SurvivalInventory().snapshot(),ride:null,flight:null,vehicleView:{orbit:0,elevation:0}}}
  const record={version:1,revision:'legacy',savedAt:1,state}
  assert.equal(validRecord(record),true)
  await assert.rejects(writeSlot('yard',null,state),/无法保存/)
  state.mode='yard';state.player.beach.starters=[];state.construction=[]
  assert.equal(validRecord(record),true)
  await assert.rejects(writeSlot('main',null,state),/无法保存/)
  const box={kind:'smallBox',position,yaw:0,supports:[],slots:Array(18).fill(null)}
  state.containers=[box]
  box.slots[17]={item:'ration',count:5}
  assert.equal(validRecord(record),true)
  box.slots.push(null)
  assert.equal(validRecord(record),false)
  box.slots.pop()
  box.slots[17]={item:'smallBox',count:2}
  assert.equal(validRecord(record),false)
  box.kind='cupboard';box.slots=Array(24).fill(null);box.supports=[1]
  box.slots[17]={item:'ration',count:5}
  assert.equal(validRecord(record),false)
})

const baseAt=(id,x,z=0)=>({id,kind:'foundation',x,y:1.12,z,yaw:0,grade:0,hp:20,open:false})
const cabinetOn=p=>({kind:'cupboard',position:{x:p.x,y:p.y,z:p.z},yaw:0,supports:[p.id],slots:Array(24).fill(null)})
const downward=(x,y,z)=>new Ray(new Vector3(x,y,z),new Vector3(0,-1,0))

test('container recipes charge exact costs; failed crafting and illegal placements retain every item',()=>{
  const {world,inventory,player,aim}=site()
  for(const [kind,wood,metal] of [['smallBox',4,0],['largeBox',8,2],['cupboard',12,0]]){
    inventory.slots.fill(null)
    inventory.slots[0]={item:'wood',count:wood-1}
    if(metal)inventory.slots[1]={item:'metalFragments',count:metal}
    const before=inventory.snapshot()
    assert.equal(inventory.craft(kind),'材料不足')
    assert.deepEqual(inventory.snapshot(),before)
    inventory.receive('wood')
    assert.match(inventory.craft(kind),/已制作/)
    assert.equal(inventory.count('wood')+inventory.count('metalFragments'),0)
    assert.equal(inventory.equipped,kind)
    aim(0,2.68,6,0,1,0)
    assert.doesNotMatch(world.storage.deploy(player,kind,inventory),/已放置/)
    assert.equal(inventory.count(kind),1)
    aim(0,2.68,2,0,1,0)
    if(kind==='cupboard'){
      assert.match(world.storage.deploy(player,kind,inventory),/需要自建/)
      assert.equal(inventory.count(kind),1)
      world.restore([baseAt(1,0)])
    }
    world.storage.rotation=2
    assert.match(world.storage.deploy(player,kind,inventory),/已放置/)
    assert.equal(inventory.count(kind),0)
    const [saved]=world.storage.snapshot()
    assert.equal(saved.yaw,Math.PI/6)
    assert.equal(saved.slots.length,{smallBox:18,largeBox:48,cupboard:24}[kind])
    assert.deepEqual(saved.supports,kind==='cupboard'?[1]:[])
    const blocked=world.storage.preview(player,'smallBox')
    assert.ok(blocked.issue)
    world.restore()
  }
})

test('cupboard swaps validate both sides, stack merges conserve counts, and stowing requires space',async()=>{
  const {transferStorage}=await vite.ssrLoadModule('/src/storage.ts')
  const {world,inventory}=site(),base=baseAt(1,0),state=cabinetOn(base)
  state.slots[23]={item:'wood',count:3}
  world.restore([base],[state])
  const c=world.storage.target(downward(0,4,0)).container
  inventory.slots[3]={item:'wood',count:7}
  const start=inventory.slots.length
  assert.match(transferStorage(c.state,inventory,start+23,0),/只接收/)
  assert.match(transferStorage(c.state,inventory,0,start),/只接收/)
  assert.equal(inventory.slots[0].item,'water')
  assert.equal(transferStorage(c.state,inventory,3,start+23),'')
  assert.deepEqual(c.state.slots[23],{item:'wood',count:10})
  assert.equal(inventory.slots[3],null)
  assert.equal(world.storage.stow(c,inventory),false)
  assert.equal(transferStorage(c.state,inventory,start+23,3),'')
  assert.equal(inventory.slots[3].count,10)
  inventory.slots.fill({item:'water',count:1},4,30)
  assert.equal(world.storage.stow(c,inventory),false)
  inventory.slots[27]=null
  assert.equal(world.storage.stow(c,inventory),true)
  assert.equal(inventory.slots[27].item,'cupboard')
  assert.equal(world.storage.stow(c,inventory),false)
})

test('partial footprints, obstacles, and overhead floors prevent placement; joined slabs support a whole box',()=>{
  const {world,grid,inventory,player,aim}=site()
  const b=baseAt(1,0),next=baseAt(2,3)
  world.restore([b])
  aim(1.42,2.8,2,1.42,b.y,0)
  assert.match(world.storage.preview(player,'largeBox').issue,/完整支撑/)
  world.restore([b,next])
  const obstacle=grid.addBox(2.1,0,.12,.3,0,.5,b.y+.2)
  assert.match(world.storage.preview(player,'largeBox').issue,/障碍物/)
  grid.remove(obstacle)
  inventory.slots[30]={item:'largeBox',count:1}
  assert.match(world.storage.deploy(player,'largeBox',inventory),/已放置/)
  const saved=world.storage.snapshot()
  assert.deepEqual(saved[0].supports,[1,2])
  saved[0].slots[47]={item:'ration',count:12}
  world.restore(world.snapshot(),saved)
  assert.deepEqual(world.storage.snapshot(),saved)
  for(const id of [1,2])assert.match(world.storage.removalIssue(id),/大木箱/)
  const wall={...b,...edges(b)[0],kind:'wall',id:2}
  const upper={...b,kind:'floor',id:3,y:b.y+rules.rise}
  world.restore([b,wall,upper])
  aim(0,upper.y+1.68,2,0,upper.y,0)
  inventory.slots[30]={item:'cupboard',count:1}
  assert.match(world.storage.deploy(player,'cupboard',inventory),/已放置/)
  const c=world.storage.target(downward(0,upper.y+2.4,0)).container
  assert.deepEqual(c.state.supports,[3])
  assert.deepEqual(world.storage.territory(c),{total:3,counts:[3,0,0,0]})
  world.storage.setOpen(c,true);world.storage.animate(.3);assert.ok(c.lid.rotation.y<-1)
  world.storage.setOpen(c,false);world.storage.animate(.3);assert.equal(Math.abs(c.lid.rotation.y),0)
})

test('ownership follows complete edges and supports, splits on demolition, and blocks a two-cupboard bridge',()=>{
  const {world,inventory,player,aim}=site()
  const a=baseAt(1,0),bridge=baseAt(2,3),b={...baseAt(3,6),grade:1,hp:80}
  const corner=baseAt(4,9,3),offset=baseAt(5,-3,.65)
  const triangle={...a,...onEdge('triangle',edges(a)[0],a.y,true),id:6}
  world.restore([a,bridge,b,corner,offset,triangle],[cabinetOn(a)])
  let c=world.storage.target(downward(0,4,0)).container
  assert.deepEqual(world.storage.territory(c),{total:4,counts:[3,1,0,0]})
  world.action='remove'
  const actual=id=>[...world.component(id)].find(p=>p.id===id)
  assert.match(world.strike(actual(1),inventory),/领地柜/)
  world.strike(actual(1),inventory,true)
  assert.match(world.strike(actual(1),inventory,true),/领地柜/)
  assert.equal(actual(1).hp,10)
  aim(6,2.8,2,6,b.y,0)
  assert.match(world.storage.preview(player,'cupboard').issue,/已有领地柜/)
  assert.match(world.strike(actual(2),inventory),/已拆除/)
  assert.equal(world.storage.territory(c).total,2)
  inventory.slots[30]={item:'cupboard',count:1}
  assert.match(world.storage.deploy(player,'cupboard',inventory),/已放置/)
  for(let i=0;i<3;i++)inventory.receive('wood')
  // Aim at the left edge of the eastern foundation from outside the missing piece.
  aim(4.52,2.8,2.5,4.52,b.y,0)
  assert.match(world.place(player,inventory),/两边基地都有领地柜/)
  assert.equal(inventory.count('wood'),3)
  world.restore(world.snapshot(),world.storage.snapshot())
  c=world.storage.target(downward(0,4,0)).container
  assert.equal(world.storage.territory(c).total,2)
  assert.equal(world.storage.stow(c,inventory),true)
  assert.match(world.place(player,inventory),/已搭建/)
  assert.equal(world.storage.territory(world.storage.target(downward(6,4,0)).container).total,4)
})
