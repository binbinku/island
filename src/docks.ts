import * as THREE from 'three'
import { SiteMeshes, type Finish } from './builtMeshes'
import { berthDepth, deckHeight, deckLevel, halfWalkway, rampLength } from './dockDeck'
import type { ObstacleGrid } from './obstacles'
import { docks, dockPoint } from './places'
import { heightAt } from './terrain'
import { outdoorLampLevel } from './daylight'

export function createDocks(obstacles:ObstacleGrid) {
  const group=new THREE.Group(), floors:THREE.Mesh[]=[], blockers:THREE.Mesh[]=[]
  const lampBanks:THREE.Group[]=[]
  const lens=new THREE.MeshStandardMaterial({color:'#e4d9b7',emissive:'#ffbe72',emissiveIntensity:0})
  const glass=new THREE.CylinderGeometry(0.16,0.14,0.28,12)
  const rubber=new THREE.MeshStandardMaterial({color:'#303536',roughness:0.95})
  const tire=new THREE.TorusGeometry(0.37,0.13,8,20)
  const lifeRing=new THREE.TorusGeometry(0.36,0.094,10,48)
  const ringColors=[], red=new THREE.Color('#cf5736'), white=new THREE.Color('#eee2c8')
  const vertices=lifeRing.attributes.position
  for(let i=0;i<vertices.count;i++) {
    const phase=Math.atan2(vertices.getY(i),vertices.getX(i))
    const color=Math.cos(4*phase)>0.58 ? white : red
    ringColors.push(color.r,color.g,color.b)
  }
  lifeRing.setAttribute('color',new THREE.Float32BufferAttribute(ringColors,3))
  const ringPaint=new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.78})
  const wood=['#998768','#948267','#897c65','#9c8b70','#8d8068']
  for (const [index,dock] of docks.entries()) {
    const deck=new SiteMeshes(obstacles), hardware=new SiteMeshes(obstacles)
    const [dx,dz]=dock.outward, yaw=Math.atan2(-dz,dx), end=dock.length
    const [left,right]=dock.berth, head=end-berthDepth
    const pos=(a:number,c:number,y:number)=>{const [x,z]=dockPoint(dock,a,c);return new THREE.Vector3(x,y,z)}
    const ground=(a:number,c:number)=>heightAt(...dockPoint(dock,a,c))
    function box(finish:Finish,color:string,a:number,c:number,y:number,w:number,h:number,d:number) {
      const p=pos(a,c,y)
      hardware.part('box',finish,color,p.x,y,p.z,w,h,d,yaw)
    }
    function post(color:string,a:number,c:number,bottom:number,top:number,width:number,finish:Finish='wood') {
      const p=pos(a,c,top)
      hardware.part('tube',finish,color,p.x,(top+bottom)/2,p.z,width,top-bottom,width)
    }
    function beam(color:string,a:number,c:number,b:number,d:number,y1:number,y2:number,width:number,finish:Finish='wood') {
      hardware.member(finish,color,pos(a,c,y1),pos(b,d,y2),width,width,finish==='metal'?'tube':'box')
    }
    // Separate the planks from the piles and fittings so a ray can land on the deck.
    function planks(a:number,b:number,l:number,r:number) {
      const count=Math.ceil((b-a)/0.30), pitch=(b-a)/count
      const tilt=Math.atan2(deckHeight(dock,b)-deckHeight(dock,a),b-a)
      for(let i=0;i<count;i++) {
        const along=a+(i+0.5)*pitch, p=pos(along,(l+r)/2,deckHeight(dock,along)-0.085)
        deck.part('box','wood',wood[(i*7+index)%wood.length],p.x,p.y,p.z,pitch/Math.cos(tilt)-0.009,0.17,r-l,yaw,tilt)
      }
    }
    planks(0,rampLength,-halfWalkway,halfWalkway)
    planks(rampLength,head,-halfWalkway,halfWalkway)
    planks(head,end,left,right)
    // A rescue ring faces the approach, clear of the central walking lane.
    const ringSide=left < -3 ? -3.1 : 3.1
    box('wood','#7a6d55',head+0.72,ringSide,deckLevel+0.77,0.14,1.78,0.15)
    obstacles.add(...dockPoint(dock,head+0.72,ringSide),0.17,deckLevel+1.66-ground(head+0.72,ringSide))
    const ring=new THREE.Mesh(lifeRing,ringPaint)
    ring.position.copy(pos(head+0.58,ringSide,deckLevel+1.13))
    ring.rotation.y=Math.atan2(-dx,-dz);blockers.push(ring)
    if(index!==2) {
      const crateSide=left+2.3
      for(let i=0;i<(index===0 ? 2:1);i++) {
        const a=head+1.1+i*1.16
        box('wood','#6c6150',a,crateSide,deckLevel+0.12,1.04,0.20,0.82)
        for(let j=0;j<3;j++) {
          const y=deckLevel+0.25+j*0.17
          for(const side of [-1,1]) {
            box('wood','#9c8d6f',a,crateSide+side*0.39,y,1.04,0.13,0.08)
            box('wood','#827559',a+side*0.48,crateSide,y,0.08,0.13,0.75)
          }
        }
        obstacles.addBox(...dockPoint(dock,a,crateSide),1.04,0.82,yaw,deckLevel+0.68-ground(a,crateSide))
      }
    }
    function pile(a:number,c:number) {
      const bed=ground(a,c), top=deckHeight(dock,a)-0.23
      post('#615a48',a,c,bed-0.65,top,0.42)
      if(bed<0.5) post('#454d43',a,c,Math.max(bed-0.1,-0.75),0.55,0.435)
    }
    for (const side of [-1.64,1.64]) {
      for(const [a,b] of [[0,rampLength],[rampLength,head]]) {
        beam('#665e4c',a,side,b,side,deckHeight(dock,a)-0.29,deckHeight(dock,b)-0.29,0.28)
      }
      const bays=Math.ceil((head-5)/5.5)
      for(let i=0;i<=bays;i++) {
        const a=5+(head-5)*i/bays
        pile(a,side)
        if(side>0) beam('#675f4c',a,-1.89,a,1.89,deckHeight(dock,a)-0.42,deckHeight(dock,a)-0.42,0.26)
      }
    }
    for(const a of [head+0.43,end-0.44]) {
      const bays=Math.ceil((right-left-1)/4.8)
      for(let j=0;j<=bays;j++) pile(a,left+0.5+(right-left-1)*j/bays)
      box('wood','#675e50',a,(left+right)/2,deckLevel-0.32,0.25,0.36,right-left)
    }
    const count=Math.ceil((right-left)/4)
    for(let j=0;j<count;j++) {
      const c=left+(j+0.5)*(right-left)/count, along=end-0.03
      post('#545c58',end-0.6,c,deckLevel,deckLevel+0.37,0.27,'metal')
      post('#5f6660',end-0.6,c,deckLevel+0.34,deckLevel+0.42,0.42,'metal')
      obstacles.add(...dockPoint(dock,end-0.6,c),0.18,deckLevel+0.42-ground(end-0.6,c))
      const fender=new THREE.Mesh(tire,rubber)
      fender.position.copy(pos(along+0.18,c,deckLevel-0.70))
      fender.rotation.y=Math.atan2(dx,dz)
      group.add(fender)
      for(const off of [-0.20,0.20]) beam('#554e40',end-0.27,c+off,along+0.13,c+off,deckLevel-0.10,deckLevel-0.5,0.045)
    }
    // Bollards at the gangway leave a foot passage from the vehicle turning area.
    for(const c of [-1.04,1.04]) {
      const y=ground(-1.6,c)
      post('#74674f',-1.6,c,y-0.25,y+0.93,0.35)
      post('#b6aa80',-1.6,c,y+0.67,y+0.80,0.36)
      obstacles.add(...dockPoint(dock,-1.6,c),0.18,0.93)
    }
    const steel='#5c716b', jacket='#39443f', cabinetY=ground(-5,3.7)
    box('mineral','#999685',-5,3.7,cabinetY+0.04,1.7,0.29,1.06)
    box('metal','#6f8e83',-5,3.7,cabinetY+0.88,1.36,1.55,0.78)
    box('metal',steel,-5,3.7,cabinetY+1.69,1.48,0.12,0.91)
    for(let i=0;i<5;i++) box('metal',jacket,-4.72,3.30,cabinetY+0.62+i*0.10,0.44,0.032,0.04)
    obstacles.addBox(...dockPoint(dock,-5,3.7),1.7,1.06,yaw,1.75)
    const cableSide=1.98, lampAlong=end-2.2, longSide=Math.abs(left)>right ? left+1.05:right-1.05
    const under=(a:number)=>deckHeight(dock,a)-0.24
    beam(jacket,-5,3.7,0,cableSide,cabinetY+0.4,under(0),0.12,'metal')
    beam(jacket,0,cableSide,rampLength,cableSide,under(0),under(rampLength),0.10,'metal')
    beam(jacket,rampLength,cableSide,lampAlong,cableSide,under(rampLength),under(lampAlong),0.10,'metal')
    beam(jacket,lampAlong,cableSide,lampAlong,longSide,under(lampAlong),under(lampAlong),0.10,'metal')
    const lamps=new THREE.Group()
    for(const [a,c] of [[6,cableSide],[(6+lampAlong)/2,cableSide],[lampAlong,cableSide],[lampAlong,longSide]]) {
      const y=deckHeight(dock,a), h=3.1
      post(steel,a,c,y-0.25,y+h,0.14,'metal')
      post('#50655d',a,c,y+h-0.16,y+h-0.02,0.35,'metal')
      const bulb=new THREE.Mesh(glass,lens)
      bulb.position.copy(pos(a,c,y+h+0.1));group.add(bulb)
      post(steel,a,c,y+h+0.23,y+h+0.32,0.46,'metal')
      obstacles.add(...dockPoint(dock,a,c),0.12,y+h+0.32-ground(a,c))
      const light=new THREE.PointLight(0xffce8d,0,23,2)
      light.position.copy(pos(a,c,y+h-0.01));lamps.add(light)
    }
    group.add(lamps);lampBanks.push(lamps)
    floors.push(...deck.finish());blockers.push(...hardware.finish())
  }
  group.add(...floors,...blockers)
  let glow=0
  function updateLights(viewer:THREE.Vector3) {
    lampBanks.forEach((bank,i)=>{
      const [x,z]=docks[i].foot
      bank.visible=glow>0 && (viewer.x-x)**2+(viewer.z-z)**2<240**2
    })
  }
  return {group,floors,blockers,updateLights,setTime(minutes:number,viewer:THREE.Vector3) {
    glow=outdoorLampLevel(minutes)
    lens.emissiveIntensity=glow*2.5
    for(const bank of lampBanks) for(const light of bank.children) (light as THREE.PointLight).intensity=glow*90
    updateLights(viewer)
  }}
}
