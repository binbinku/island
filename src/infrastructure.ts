import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { SiteMeshes } from './builtMeshes'
import { busStops, dockFeeders, gridLines, poleLines, roadside, streetLights, towers, windFeeders, windTurbines } from './infrastructureLayout'
import type { ObstacleGrid } from './obstacles'
import { dockPoint, routes, type Point } from './places'
import { heightAt } from './terrain'
import { siteKit } from './siteKit'
import { sampleBiome, dominantBiome } from './biomes'
import { createStreetLighting, type StreetLamp } from './streetLighting'

const girder='#677774', feet='#a3a194', enamel='#67857d', timber='#806c56'
const vec = (x:number,y:number,z:number) => new THREE.Vector3(x,y,z)
function pointOnGround(x:number,z:number,h:number) {return vec(x,heightAt(x,z)+h,z)}

function turbineRotor() {
  const foil=new THREE.Shape()
  foil.moveTo(-0.28,0.1); foil.lineTo(-0.58,2.8); foil.lineTo(-1.05,5.2)
  foil.quadraticCurveTo(-0.8,12.6,1.05,22.7); foil.lineTo(1.33,22.9)
  foil.quadraticCurveTo(1.2,14.4,0.46,5.4); foil.lineTo(0.32,0.1); foil.closePath()
  const blade=new THREE.ExtrudeGeometry(foil,{depth:0.28,bevelEnabled:false,curveSegments:8})
  const colors=[], vertices=blade.attributes.position
  const bone=new THREE.Color('#dedfd4'), tip=new THREE.Color('#ae786a')
  for(let i=0;i<vertices.count;i++) {
    const c=vertices.getY(i)>20.1 ? tip : bone
    colors.push(c.r,c.g,c.b)
  }
  blade.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  const parts=[blade,blade.clone().rotateZ(2*Math.PI/3),blade.clone().rotateZ(4*Math.PI/3)]
  const merged=mergeGeometries(parts)!
  parts.forEach(p=>p.dispose())
  return merged
}

function busDiagram(stop: typeof busStops[number]) {
  const canvas=document.createElement('canvas')
  canvas.width=512; canvas.height=282
  const ctx=canvas.getContext('2d')!
  ctx.fillStyle='#c9c6b1'; ctx.fillRect(0,0,512,282)
  ctx.fillStyle='#53675b'; ctx.fillRect(0,0,512,49)
  ctx.fillStyle='#e0ddc7'; ctx.font='bold 26px sans-serif'; ctx.fillText('海岛公交  ·  线路图',17,33)
  const mx=(x:number)=>32+(x+1100)*0.111, my=(z:number)=>61+(z+2900)*0.033
  ctx.strokeStyle='#5d766d'; ctx.lineWidth=3.5; ctx.lineJoin='round'
  for (const route of routes) {
    ctx.beginPath()
    route.points.forEach(([x,z],i)=>i ? ctx.lineTo(mx(x),my(z)) : ctx.moveTo(mx(x),my(z)))
    ctx.stroke()
  }
  ctx.font='15px sans-serif'
  for (const s of busStops) {
    const x=mx(s.x), y=my(s.z)
    ctx.beginPath(); ctx.arc(x,y,s===stop ? 5.5 : 3.7,0,Math.PI*2)
    ctx.fillStyle=s===stop ? '#9b533b' : '#485951'; ctx.fill()
    if (s===stop) ctx.fillText('本站',x+8,y-5)
  }
  ctx.fillStyle='#43544e'; ctx.fillRect(0,242,512,40)
  ctx.fillStyle='#e6deca'; ctx.font='20px sans-serif'; ctx.fillText('本站  '+stop.name,17,269)
  return canvas
}

export function createInfrastructure(obstacles:ObstacleGrid) {
  const batches=new Map<string,SiteMeshes>()
  function batchAt(x:number,z:number) {
    const key=Math.floor(x/800)+','+Math.floor(z/800)
    if(!batches.has(key)) batches.set(key,new SiteMeshes(obstacles))
    return batches.get(key)!
  }

  const cables: THREE.LineSegments[]=[]
  function wireBuilder(far:number) {
    const positions:number[]=[]
    function span(a:THREE.Vector3,b:THREE.Vector3,sag:number) {
      const count=Math.max(5,Math.ceil(a.distanceTo(b)/16))
      let previous=a
      for(let i=1;i<=count;i++) {
        const t=i/count, p=a.clone().lerp(b,t)
        p.y-=4*t*(1-t)*sag
        positions.push(previous.x,previous.y,previous.z,p.x,p.y,p.z); previous=p
      }
    }
    function finish() {
      const geometry=new THREE.BufferGeometry()
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
      const material=new THREE.LineBasicMaterial({color:'#293633',transparent:true,opacity:0.83,depthWrite:false})
      material.onBeforeCompile=shader=>{
        shader.vertexShader='varying float cableDepth;\n'+shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\ncableDepth=-mvPosition.z;')
        shader.fragmentShader='varying float cableDepth;\n'+shader.fragmentShader.replace('#include <color_fragment>',
          '#include <color_fragment>\ndiffuseColor.a *= 1.0-smoothstep('+(far*0.52).toFixed(1)+','+far.toFixed(1)+',cableDepth);')
      }
      material.customProgramCacheKey=()=>String(far)
      cables.push(new THREE.LineSegments(geometry,material))
    }
    return {span,finish}
  }
  const localWire=wireBuilder(750)
  const dockPoleHeads=new Map<typeof poleLines[number][number],THREE.Vector3[]>()
  const dockTaps=new Set(dockFeeders.flatMap(({tap,poles})=>[tap,poles[poles.length-1]]))
  for(const poles of poleLines) {
    let previous: THREE.Vector3[]|undefined
    for(const pole of poles) {
      const {x,z,yaw}=pole, batch=batchAt(x,z), y=heightAt(x,z)
      batch.part('stack','wood',timber,x,y+4.4,z,0.31,8.8,0.31)
      batch.part('box','metal',girder,x,y+7.95,z,0.19,0.17,3.1,yaw)
      obstacles.add(x,z,0.17,8.8)
      const ends=[-1.22,0,1.22].map(offset=>{
        const [px,pz]=roadside(pole,0,offset)
        const level=y+(offset===0 ? 8.95 : 8.25)
        batch.part('tube','mineral','#adbaaa',px,level-0.11,pz,0.19,0.25,0.19)
        return vec(px,level,pz)
      })
      if(dockTaps.has(pole)) dockPoleHeads.set(pole,ends)
      if(previous) ends.forEach((end,i)=>localWire.span(previous![i],end,previous![i].distanceTo(end)*0.023))
      previous=ends
    }
  }
  localWire.finish()

  const lampHeads: StreetLamp[] = []
  for(const lamp of streetLights) {
    const {x,z,yaw}=lamp, y=heightAt(x,z),batch=batchAt(x,z)
    const [kx,kz]=roadside(lamp,0,0.9), [hx,hz]=roadside(lamp,0,2.05)
    batch.part('tube','metal','#75807d',x,y+3.4,z,0.18,6.8,0.18)
    batch.part('tube','metal',girder,x,y+0.5,z,0.34,1.05,0.34)
    batch.member('metal',girder,vec(x,y+6.7,z),vec(kx,y+7.42,kz),0.13)
    batch.member('metal',girder,vec(kx,y+7.42,kz),vec(hx,y+7.42,hz),0.12)
    batch.part('box','metal','#596665',hx,y+7.39,hz,0.41,0.17,0.93,yaw)
    lampHeads.push({ position: vec(hx, y+7.28, hz), yaw })
    obstacles.add(x,z,0.18,6.8)
  }

  const gridWire=wireBuilder(2200), spread=new Map<string,Point>()
  for(const line of gridLines) line.forEach(([x,z],i)=>{
    if(spread.has(x+','+z)) return
    const [a,b]=line[Math.max(0,i-1)], [c,d]=line[Math.min(line.length-1,i+1)]
    const len=Math.hypot(c-a,d-b)
    spread.set(x+','+z,[(d-b)/len,-(c-a)/len])
  })
  function towerPoint(x:number,z:number,h:number,side:number,along=0) {
    const [dx,dz]=spread.get(x+','+z)!
    return pointOnGround(x,z,h).add(vec(dx*side-dz*along,0,dz*side+dx*along))
  }
  function gridTerminal(x:number,z:number,h:number,side:number) {
    // Centre of the lower end cap on each existing insulator string.
    return towerPoint(x,z,h-0.66,side)
  }
  for(const [x,z] of towers) {
    const batch=batchAt(x,z), heights=[0.4,8.4,16.4,22.3,28.0,31.1], radii=[3.95,2.65,1.55,1.04,0.75,0.39]
    const corners=[[-1,-1],[-1,1],[1,1],[1,-1]]
    const rings=heights.map((h,i)=>corners.map(([u,v])=>towerPoint(x,z,h,u*radii[i],v*radii[i])))
    for(let j=0;j<4;j++) {
      const foot=rings[0][j], ground=heightAt(foot.x,foot.z)
      batch.part('box','mineral',feet,foot.x,(foot.y+ground)/2,foot.z,1.45,Math.abs(foot.y-ground)+0.7,1.45)
      for(let k=0;k+1<rings.length;k++) {
        const n=(j+1)%4, a=rings[k][j], b=rings[k+1][j], c=rings[k][n], d=rings[k+1][n]
        batch.member('metal',girder,a,b,0.23); batch.member('metal',girder,a,d,0.12)
        batch.member('metal',girder,c,b,0.12); batch.member('metal',girder,b,d,0.14)
      }
    }
    for(const [h,reach] of [[20,6.0],[26,7.5]]) for(const side of [-1,1]) {
      const tip=towerPoint(x,z,h,side*reach)
      batch.member('metal',girder,towerPoint(x,z,h-2.1,0),tip,0.24)
      batch.member('metal',girder,towerPoint(x,z,h,0),tip,0.22)
      for(let i=0;i<4;i++) batch.part('tube','mineral','#839c8e',tip.x,tip.y-i*0.16-0.12,tip.z,0.38,0.12,0.38)
    }
    obstacles.add(x,z,4.1,26)
  }
  for(const line of gridLines) for(let i=1;i<line.length;i++) {
    const [x,z]=line[i-1], [bx,bz]=line[i], u=spread.get(x+','+z)!,v=spread.get(bx+','+bz)!
    const flip=u[0]*v[0]+u[1]*v[1]<0 ? -1 : 1
    for(const [h,reach] of [[20,6],[26,7.5]]) for(const side of [-1,1]) {
      gridWire.span(gridTerminal(x,z,h,reach*side),gridTerminal(bx,bz,h,reach*side*flip),Math.hypot(x-bx,z-bz)*0.026)
    }
  }
  gridWire.finish()

  const collector=wireBuilder(1400)
  const cableJacket='#343c3c', porcelain='#b3bbb0'
  function cable(batch:SiteMeshes, a:THREE.Vector3, b:THREE.Vector3, diameter:number) {
    batch.member('metal',cableJacket,a,b,diameter,diameter,'tube')
  }
  function overheadPoles(poles:Point[]) {
    // Each node has three physical attachment points. Incoming, outgoing and
    // drop wires share those exact coordinates, including the terminal jumpers.
    const heads=poles.map(([x,z],i) => {
      const [ax,az]=poles[Math.max(0,i-1)], [bx,bz]=poles[Math.min(i+1,poles.length-1)]
      // Bisect the turn so the crossarm separates the wires on both spans.
      const incoming=Math.hypot(x-ax,z-az)||1, outgoing=Math.hypot(bx-x,bz-z)||1
      const dx=(x-ax)/incoming+(bx-x)/outgoing, dz=(z-az)/incoming+(bz-z)/outgoing
      const length=Math.hypot(dx,dz), ux=dz/length, uz=-dx/length
      const batch=batchAt(x,z), y=heightAt(x,z), h=10.4
      batch.part('stack','mineral','#a5a79e',x,y+h/2,z,0.36,h,0.36)
      batch.part('box','metal',girder,x,y+h,z,3.55,0.20,0.21,Math.atan2(-uz,ux))
      obstacles.add(x,z,0.20,h)
      return [-1.4,0,1.4].map(d => {
        const top=vec(x+d*ux,y+h+0.53,z+d*uz)
        batch.part('tube','mineral',porcelain,top.x,top.y-0.25,top.z,0.21,0.50,0.21)
        for (const drop of [0.14,0.29]) batch.part('tube','mineral',porcelain,top.x,top.y-drop,top.z,0.34,0.07,0.34)
        return top
      })
    })
    for (let i=1;i<heads.length;i++) {
      const sag=heads[i-1][1].distanceTo(heads[i][1])*0.023
      heads[i].forEach((p,phase) => collector.span(heads[i-1][phase],p,sag))
    }
    return heads
  }
  function gridTransformer(terminal:Point,station:Point,heads:THREE.Vector3[]) {
    const [tx,tz]=terminal, [px,pz]=station, distance=Math.hypot(tx-px,tz-pz)
    const dx=(tx-px)/distance, dz=(tz-pz)/distance, x=px+dx*5,z=pz+dz*5
    const y=heightAt(x,z), batch=batchAt(x,z), yaw=Math.atan2(-dz,dx)
    batch.part('box','mineral',feet,x,y+0.06,z,5.5,0.62,4.5,yaw)
    batch.part('box','metal','#71877e',x,y+1.8,z,4.5,2.9,3.6,yaw)
    obstacles.addBox(x,z,5.5,4.5,yaw,4.6)
    const gridHeads=[gridTerminal(tx,tz,20,-6),gridTerminal(tx,tz,26,-7.5),gridTerminal(tx,tz,20,6)]
    for (const [phase,cross] of [-1.26,0,1.26].entries()) {
      for (const towardGrid of [false,true]) {
        const along=towardGrid ? 1.3 : -1.3, h=towardGrid ? 1.30 : 0.65
        const tip=vec(x+dx*along-dz*cross,y+3.25+h,z+dz*along+dx*cross)
        batch.part('tube','mineral',porcelain,tip.x,tip.y-h/2,tip.z,0.23,h,0.23)
        for(let ring=0;ring<4;ring++) batch.part('tube','mineral',enamel,tip.x,tip.y-(ring+0.5)*h/4,tip.z,0.40,0.09,0.40)
        collector.span(tip,towardGrid ? gridHeads[phase] : heads[phase],0.42)
      }
    }
  }
  for (const {terminal,station,services,poles} of windFeeders) {
    const heads=overheadPoles(poles)
    for (const {mast,cabinet,pole,side:[dx,dz]} of services) {
      const [x,z]=cabinet, y=heightAt(x,z), batch=batchAt(x,z), yaw=Math.atan2(-dz,dx)
      const local=(along:number,h:number,across=0) => vec(x+along*dx-across*dz,y+h,z+along*dz+across*dx)
      batch.part('box','mineral',feet,x,y+0.08,z,3.1,0.48,2.65,yaw)
      batch.part('box','metal','#83948b',x,y+1.25,z,2.36,1.94,2.08,yaw)
      batch.part('box','metal',girder,x,y+2.24,z,2.52,0.14,2.22,yaw)
      for (const flank of [-1,1]) for(let n=-3;n<=3;n++) {
        const p=local(n*0.25,1.23,flank*1.08)
        batch.part('box','metal',enamel,p.x,p.y,p.z,0.085,1.34,0.20,yaw)
      }
      obstacles.addBox(x,z,3.1,2.65,yaw,2.31)
      const outlet=pointOnGround(...mast,1.36).add(vec(dx*1.65,0,dz*1.65))
      batch.part('box','metal',girder,outlet.x,outlet.y,outlet.z,0.46,0.64,0.72,yaw)
      cable(batch,outlet,local(-1.12,1.13),0.27)
      const riser=pointOnGround(...pole,0.78).add(vec(-dx*0.20,0,-dz*0.20))
      const fork=riser.clone().add(vec(0,8.65,0))
      cable(batch,local(1.12,0.85),riser,0.22)
      cable(batch,riser,fork,0.22)
      const terminals=heads[poles.indexOf(pole)]
      const arm=terminals[2].clone().sub(terminals[0]).normalize()
      const forward=vec(-arm.z,0,arm.x)
      if (forward.x*dx+forward.z*dz>0) forward.negate()
      for (const head of terminals) {
        const knee=head.clone().addScaledVector(forward,0.68)
        knee.y-=0.10
        cable(batch,fork,knee,0.075)
        cable(batch,knee,head,0.075)
      }
    }
    gridTransformer(terminal,station,heads[0])
  }
  for(const {dock,tap,poles} of dockFeeders) {
    const heads=overheadPoles(dock.supply), last=heads[heads.length-1]
    gridTransformer(dock.tower,dock.supply[0],heads[0])
    const tapHeads=dockPoleHeads.get(tap)!
    // Match the crossarms across the turn to keep phase ordering on this span.
    const flip=last[0].distanceTo(tapHeads[2])<last[0].distanceTo(tapHeads[0])
    tapHeads.forEach((p,i)=>collector.span(last[flip ? 2-i : i],p,p.distanceTo(last[1])*0.024))
    const landing=poles[poles.length-1], terminals=dockPoleHeads.get(landing)!
    const batch=batchAt(landing.x,landing.z), y=heightAt(landing.x,landing.z)
    const fork=vec(landing.x+0.16,y+7.55,landing.z), base=fork.clone()
    base.y=y+1.05
    terminals.forEach(p=>collector.span(p,fork,0.1))
    cable(batch,fork,base,0.16)
    const [x,z]=dockPoint(dock,-5,3.7)
    cable(batch,base,pointOnGround(x,z,0.98),0.15)
  }
  collector.finish()

  for(const stop of busStops) {
    const [x,z]=stop.platform, batch=batchAt(x,z), y=heightAt(x,z), base={...stop,x,z}
    const at=(u:number,v:number)=>roadside(base,u,v)
    function box(color:string,u:number,h:number,v:number,w:number,height:number,depth:number,solid=false) {
      const [px,pz]=at(u,v)
      batch.part('box','metal',color,px,y+h,pz,w,height,depth,stop.yaw)
      if(solid) obstacles.addBox(px,pz,w,depth,stop.yaw,h+height/2)
    }
    for(const u of [-3.0,0,3.0]) {
      const [px,pz]=at(u,1.18), foot=heightAt(px,pz)
      batch.part('box','metal',enamel,px,(y+3.05+foot-0.2)/2,pz,0.14,y+3.05-foot+0.2,0.14,stop.yaw)
      obstacles.add(px,pz,0.11,3.05)
    }
    const climate=dominantBiome(sampleBiome(x,z,y))
    if(climate==='snow') {
      box('#dce4dd',0,3.25,.20,7.42,.15,3.24)
      box('#86958b',-3.05,1.58,.23,.10,2.46,1.97,true)
    } else if(climate==='desert') {
      for(let j=0;j<9;j++)box(j%2?'#b19065':'#ad8661',(j-4)*.76,2.85,-1.63,.67,.10,.92)
    } else {
      for(let j=0;j<5;j++)box('#819080',-3.0,1.0+j*.27,.42,.12,.16,1.7)
    }
    box(enamel,0,3.12,0.14,7.3,0.19,3.1)
    box('#48675e',0,2.94,-1.36,7.3,0.33,0.15)
    box('#9ea89b',-1.55,1.7,1.17,2.8,1.70,0.12,true)
    const [mx,mz]=at(-1.55,1.09)
    batch.placard(busDiagram(stop),mx,y+1.7,mz,stop.yaw+Math.PI,2.66,1.46)
    box(enamel,1.42,1.74,1.16,2.65,1.47,0.14,true)
    box('#93836a',0,0.52,0.59,5.1,0.16,0.67,true)
    for (const h of [0.80,1.01,1.22]) box('#93836a',0,h,0.93,5.1,0.16,0.13)
    for(const u of [-1.9,1.9]) box(girder,u,0.23,0.62,0.19,0.48,0.53)
    const [sx,sz]=at(1.42,1.07)
    batch.sign(stop.name+'站',sx,y+1.78,sz,stop.yaw+Math.PI,2.32,0.68,'#506b60')
    const [px,pz]=at(5.9,-0.63), foot=heightAt(px,pz)
    batch.part('tube','metal',girder,px,foot+1.45,pz,0.11,2.90,0.11)
    obstacles.add(px,pz,0.1,2.9)
    box(enamel,5.9,2.4,-0.63,1.0,0.77,0.12)
    const [fx,fz]=at(5.9,-0.70)
    batch.sign('公交',fx,y+2.4,fz,stop.yaw+Math.PI,0.98,0.73,'#427463')
  }

  const rotors: THREE.Group[]=[], movingMeshes:THREE.Mesh[]=[]
  const blades=turbineRotor(), bladeMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.86})
  windTurbines.forEach(([x,z],i)=>{
    const batch=batchAt(x,z), y=heightAt(x,z), yaw=0.46+(i%3-1)*0.11
    const service=siteKit(batch,x,z,yaw,y)
    service.box('metal','#8c9c90',0,1.35,1.65,1.11,2.45,.12)
    service.box('metal','#ae9370',.35,1.37,1.75,.10,.20,.07)
    for(let j=0;j<5;j++)service.box('metal','#626e64',0,.64+j*.095,1.73,.65,.038,.05)
    if(i%3===0) {
      service.crate(-4.2,0,3.5,1.56,.9,.98)
      service.part('tube','wood','#9a8869',-5.9,.60,3.9,1.21,.98,1.21,Math.PI/2)
    }
    batch.part('tube','mineral',feet,x,y+0.1,z,6.4,1.1,6.4)
    batch.part('stack','metal','#d6dbd1',x,y+26,z,3.45,52,3.45)
    batch.part('box','metal','#bac3ba',x,y+52.7,z,3.0,3.1,6.2,yaw)
    obstacles.add(x,z,3.2,54)
    const rotor=new THREE.Group()
    rotor.position.set(x+3.3*Math.sin(yaw),y+52.6,z+3.3*Math.cos(yaw)); rotor.rotation.y=yaw
    const mesh=new THREE.Mesh(blades,bladeMaterial)
    mesh.rotation.z=i*1.357; mesh.castShadow=true
    rotor.add(mesh); rotors.push(rotor); movingMeshes.push(mesh)
    batch.part('tube','metal','#aebbb4',rotor.position.x,y+52.6,rotor.position.z,1.68,1.7,1.68)
  })
  const solids=[...batches.values()].flatMap(batch=>batch.finish())
  const group=new THREE.Group()
  const streetLighting = createStreetLighting(lampHeads)
  group.add(...solids,...rotors,...cables,streetLighting.lenses)
  return {group,streetLighting,blockers:[...solids,...movingMeshes,streetLighting.lenses],update(delta:number) {
    movingMeshes.forEach((mesh,i)=>{mesh.rotation.z+=delta*(0.21+0.018*(i%3))})
  }}
}
