import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { CylinderGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, PerspectiveCamera, Ray, Vector3 } from 'three'
import { createServer } from 'vite'

const vite=await createServer({configFile:false,server:{middlewareMode:true,ws:false,hmr:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'})
after(()=>vite.close())
const [{HarvestWorld,resourcePrompt},{ObstacleGrid},{GroundItems},{SurvivalInventory},{validRecord}]=await Promise.all(
  ['harvesting','obstacles','groundItems','survival','saveData'].map(name=>vite.ssrLoadModule('/src/'+name+'.ts')))

function site(saved) {
  const grid=new ObstacleGrid(), world=new HarvestWorld(grid,()=>{})
  const node=world.add('oilBarrel',0,0,1,.31,.91)
  const mesh=new InstancedMesh(new CylinderGeometry(.31,.31,.91),new MeshBasicMaterial(),1)
  mesh.setMatrixAt(0,new Matrix4().makeTranslation(0,1.455,0))
  node.parts.push({mesh,index:0,near:true})
  const drops=new GroundItems(saved?.drops), inventory=new SurvivalInventory()
  if (saved) {
    world.restore(saved.resources)
    inventory.restore(saved.exploration.inventory)
  }
  function save() {
    const position={x:2,y:1,z:0}
    const state={location:'工厂',minutes:720,doors:[],vehicles:[],resources:world.snapshot(),drops:drops.snapshot(),
      player:{position,beach:{...position,yaw:0,starters:Array.from({length:24},()=>({x:0,z:0}))},
        yaw:0,pitch:0,distance:0,grounded:true,verticalSpeed:0},
      exploration:{inventory:inventory.snapshot(),ride:null,flight:null,vehicleView:{orbit:0,elevation:0}}}
    assert.ok(validRecord({version:1,revision:'test',savedAt:1,state}))
    return JSON.parse(JSON.stringify(state))
  }
  return {world,node,grid,inventory,drops,save,strike:tool=>world.gather(node,tool,inventory,drops)}
}

test('deterministic barrel sites cover roads and facility yards while keeping traffic lanes clear',async()=>{
  const [{barrelSites},{roads,places,placeAt},{heightAt,inlandWaterAt,slopeAt}]=await Promise.all(
    ['oilBarrels','places','terrain'].map(name=>vite.ssrLoadModule('/src/'+name+'.ts')))
  const land=(x,z)=>heightAt(x,z)>.35 && slopeAt(x,z)<.23 && !inlandWaterAt(x,z)
  const sites=barrelSites(land)
  assert.deepEqual(sites,barrelSites(land))
  assert(sites.filter(([x,z])=>!placeAt(x,z)).length>=40)
  for (const place of places.filter(p=>p.kind!=='town')) {
    const count=sites.filter(([x,z])=>placeAt(x,z)===place).length
    assert(count>=2 && count<=3,place.name)
  }
  for (const [x,z] of sites) for (const road of roads) {
    for (let i=1;i<road.points.length;i++) {
      const [ax,az]=road.points[i-1],[bx,bz]=road.points[i],dx=bx-ax,dz=bz-az
      const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)))
      assert(Math.hypot(x-ax-t*dx,z-az-t*dz)>road.width/2+.31)
    }
  }
})

test('barrel requires a visible target in reach and accepts either stone tool',()=>{
  const {world,node,grid,strike}=site(), camera=new PerspectiveCamera()
  function aim(z) {
    camera.position.set(0,1.5,z);camera.lookAt(0,1.5,0)
    return world.target(camera,()=>1,()=>false)?.node
  }
  assert.equal(aim(4),undefined)
  assert.equal(aim(2),node)
  const wall=grid.addBox(0,1,2,.2,0,3,1)
  assert.equal(aim(2),undefined)
  grid.remove(wall)
  for (const tool of [null,'hammer','fuel']) assert.equal(strike(tool),undefined)
  assert.match(resourcePrompt(node,null),/石斧或石镐.*3 次/)
  strike('stoneAxe');strike('stonePickaxe')
  assert.match(resourcePrompt(node,'stonePickaxe'),/左键敲击.*1 次/)
})

test('damage, loose fuel, full bags, pickup and delayed regeneration survive save round trips',()=>{
  let s=site()
  s.inventory.slots.fill({item:'stoneAxe',count:1})
  s.strike('stoneAxe')
  s=site(s.save())
  assert.equal(s.node.remaining,2)
  s.strike('stonePickaxe')
  assert.deepEqual(s.drops.snapshot(),[])
  s.strike('stoneAxe');s.strike('stoneAxe')
  assert.deepEqual(s.drops.snapshot(),[{item:'fuel',count:1,position:{x:0,y:1,z:0}}])
  assert.equal(s.grid.blocked(0,0,.3),false)
  s.world.advance(600,()=>false)
  s=site(s.save())
  assert.equal(s.world.snapshot()[0].regrowIn,1200)
  const pile=s.drops.target(new Ray(new Vector3(0,1.13,2),new Vector3(0,0,-1))).pile
  assert.equal(s.drops.pickUp(pile,s.inventory),'背包已满')
  s.world.advance(1200,n=>s.drops.overlaps(n.x,n.z,n.radius,n.base,n.base+n.height))
  assert.equal(s.node.remaining,0)
  s.inventory.slots[0]={item:'fuel',count:1}
  assert.equal(s.drops.pickUp(pile,s.inventory),'燃油 +1')
  s=site(s.save())
  assert.equal(s.inventory.count('fuel'),2)
  assert.deepEqual(s.drops.snapshot(),[])
  s.world.advance(60,()=>true)
  assert.equal(s.node.remaining,0)
  s.world.advance(0,()=>false)
  assert.equal(s.node.remaining,3)
  assert.equal(s.grid.blocked(0,0,.3,1,2),true)
  assert.equal(s.grid.blocked(0,0,.3,2,3),false)
  assert.deepEqual(s.world.snapshot(),[])
})

test('a new barrel on an occupied legacy site waits for space without generating loot',()=>{
  const {world,node,grid,drops}=site()
  world.restore([])
  world.waitForSpace([node],()=>true)
  assert.equal(node.remaining,0)
  assert.equal(grid.blocked(0,0,.3),false)
  assert.equal(world.snapshot()[0].regrowIn,0)
  assert.deepEqual(drops.snapshot(),[])
  world.advance(0,()=>false)
  assert.equal(node.remaining,3)
})
