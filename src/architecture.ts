import * as THREE from 'three'
import { heightAt, seeded } from './terrain'
import { places, type Building, type Place } from './places'
import type { ObstacleGrid } from './obstacles'

import { BuildingDoors, doorOpening } from './buildingDoors'
import { BuildingLevels } from './buildingLevels'
import { furnishRoom } from './rooms'
import { detailFacade, dressGrounds } from './settlementDetails'
import { siteKit } from './siteKit'
import { SiteMeshes, type Shape, type Finish } from './builtMeshes'

const trim = '#756650', steel = '#636d6b', glass = '#456066', rust = '#885a43', boards = '#938060'

type DoorEntries=Parameters<BuildingDoors['addBank']>[0]

function buildHouse(batch: SiteMeshes, detail:SiteMeshes, site:Place, b: Building, index: number, doors:DoorEntries) {
  const {width:w,depth:d,height:h,style} = b, yaw = b.turn*Math.PI/2
  const ground = heightAt(b.x,b.z), cs = Math.cos(yaw), sn = Math.sin(yaw)
  const world = (x: number,z: number) => [b.x+cs*x+sn*z,b.z-sn*x+cs*z]
  function part(shape: Shape, finish: Finish, color: string,x: number,y: number,z: number,width: number,height: number,depth: number, tilt=0) {
    const [px,pz] = world(x,z)
    batch.part(shape,finish,color,px,ground+y,pz,width,height,depth,yaw,tilt)
  }
  function block(finish: Finish,color: string,x: number,y: number,z: number,width: number,height: number,depth: number, solid=false,tilt=0) {
    part('box',finish,color,x,y,z,width,height,depth,tilt)
    if (solid) {
      const [px,pz] = world(x,z)
      batch.obstacles.addBox(px,pz,width,depth,yaw,height,ground+y-height/2)
    }
  }
  const wood = style==='alpine' || style==='coast'
  const finish = wood ? 'wood' : style==='mill' ? 'brick' : style==='adobe' || style==='tower' ? 'mineral' : 'metal'
  const palette = {
    coast:['#b9b9a0','#bca696','#91a6a2','#a8ac91'],adobe:['#ccab80','#b88c68','#c69b74','#d1b592'],
    alpine:['#8b735b','#797864','#967661','#727c72'],mill:['#a8896e'],barracks:['#838974','#7d8273'],
    shed:['#8e9892','#8a8e80'],tower:['#abac9e'],hangar:['#84918e'],generator:['#92998d'],
  }[style]
  const wall = palette[index % palette.length]
  const roofColor = style==='alpine' ? '#dfebec' : style==='adobe' ? '#c7a888' : style==='coast' ? ['#8e6356','#737f79','#777e85'][index%3] : '#687674'
  const front=d/2, bay=['mill','hangar','generator'].includes(style)
  const door=style==='hangar'?w*.72:style==='mill'?9:style==='generator'?6:doorOpening.width
  const clear=bay?Math.min(h-.4,style==='hangar'?7.9:5.8):doorOpening.height
  const thick=bay?.48:.32
  const kit=siteKit(batch,b.x,b.z,yaw,ground)
  const near=siteKit(detail,b.x,b.z,yaw,ground)
  const wing=(w-door)/2, paneWidth=Math.min(3,wing-.7)
  for(const side of [-1,1]) {
    block(finish,wall,side*(w/2-thick/2),(h-.3)/2,0,thick,h+.3,d,true)
    const x=side*(door+wing)/2
    if(style==='mill' || style==='generator') {
      const sill=1.5, top=h*.77,span=wing-1.5
      for(const edge of [-1,1])block(finish,wall,x+edge*(wing-.75)/2,(h-.3)/2,front,.75,h+.3,thick,true)
      block(finish,wall,x,(sill-.3)/2,front,span,sill+.3,thick,true)
      block(finish,wall,x,(h+top)/2,front,span,h-top,thick,true)
      block('glass','#8fa9a0',x,(sill+top)/2,front,span,top-sill,.055,true)
      const n=Math.ceil(span/1.4)
      for(let j=0;j<=n;j++)block('metal',steel,x+(j/n-.5)*span,(sill+top)/2,front,.098,top-sill,thick+.04)
      for(let j=0;j<=3;j++)block('metal',steel,x,sill+(top-sill)*j/3,front,span,.106,thick+.04)
      block('mineral','#ac9a81',x,sill-.08,front+.11,span+.52,.22,.78)
    } else if(bay)block(finish,wall,x,(h-.3)/2,front,wing,h+.3,thick,true)
    else {
      const strip=(wing-paneWidth)/2, sill=1.02, lintel=2.36
      for(const edge of [-1,1])block(finish,wall,x+edge*(wing-strip)/2,(h-.3)/2,front,strip,h+.3,thick,true)
      block(finish,wall,x,(sill-.3)/2,front,paneWidth,sill+.3,thick,true)
      block(finish,wall,x,(h+lintel)/2,front,paneWidth,h-lintel,thick,true)
      block('glass','#bdd3c9',x,(sill+lintel)/2,front,paneWidth,lintel-sill,.038,true)
      for(const edge of [-1,0,1])block('wood',trim,x+edge*paneWidth*.49,1.69,front,.07,1.41,thick+.035)
      block('wood',trim,x,2.02,front,paneWidth,.055,thick+.035)
      block('wood',boards,x,1.01,front+.03,paneWidth+.23,.11,thick+.25)
    }
  }
  block(finish,wall,0,(h+clear)/2,front,door,h-clear,thick,true)
  if(style==='mill') {
    for(const side of [-1,1]) block(finish,wall,side*(door+wing)/2,(h-.3)/2,-front,wing,h+.3,thick,true)
    block(finish,wall,0,(h+clear)/2,-front,door,h-clear,thick,true)
  } else block(finish,wall,0,(h-.3)/2,-front,w,h+.3,thick,true)
  if(!bay) {
    const hinge=kit.point(-doorOpening.width/2+.03,.01,front)
    doors.push({hinge,yaw,open:index%4===1,color:wood?'#a48c70':style==='adobe'?'#81a398':'#889788'})
    for (const side of [-1,1])block('wood',trim,side*(door/2+.065),clear*.5,front,.13,clear,thick+.16)
    block('wood',trim,0,clear+.06,front,door+.25,.12,thick+.16)
  }

  if (style==='adobe') {
    block('mineral',roofColor,0,h+0.12,0,w+0.65,0.33,d+0.65)
    for (const side of [-1,1]) block('mineral',wall,side*w/2,h+0.44,0,0.45,0.7,d)
    block('mineral',wall,0,h+0.38,-front,w,0.68,0.4)
    for (const side of [-1,1]) block('wood',trim,side*(w/2-1),2.92,front+1.45,0.21,0.22,3.4)
    for (let i=0; i<7; i++) if ((i+index)%5!==0) {
      block('wood',i%2 ? '#a4825e' : '#a5a591', (i-3)*w/8,2.97,front+1.4,w/8-0.06,0.085,2.6+(i%3)*0.15)
    }
  } else if (style==='mill') {
    for (let i=0; i<4; i++) {
      const x = -w/2+(i+0.5)*w/4
      part('saw','metal',roofColor,x,h,0,w/4+0.2,3.4,d+1)
      block('metal',glass,x-w/8+1.7,h+1.7,front+0.52,1.9,1.25,0.12)
    }
    for (const side of [-1,1]) for (let i=0; i<5; i++) {
      block('metal',rust,side*(w/2-0.42),h/2,(i-2)*(d-2)/4,0.4,h,0.49,true)
    }
    for (const z of [-d/3,0,d/3]) block('metal',steel,0,h-0.6,z,w,0.65,0.33)
  } else if (style==='hangar') {
    part('vault','metal',roofColor,0,h,0,w+1.1,w*0.17,d+1.1)
    for (const side of [-1,1]) {
      block('metal','#6f7e79',side*(w+door)/4,h/2,front+0.27,(w-door)/2-0.45,h-0.4,0.18)
      for (let i=0; i<5; i++) block('metal',steel,side*(w/2-0.6),h/2,(i-2)*(d-2)/4,0.55,h,0.38,true)
    }
    for (const z of [-d/3,0,d/3]) block('metal',steel,0,h-0.32,z,w,0.35,0.38)
  } else if (style==='generator') {
    block('metal',roofColor,0,h+0.2,0,w+1.2,0.45,d+1.2)
    block('metal',glass,0,h+1,0,w-3,1.5,d*0.48)
    block('metal',steel,0,h+1.83,0,w-2,0.22,d*0.52)
    for (let i=0;i<=6;i++) {
      const x=(i/6-0.5)*(w-1)
      block('metal',steel,x,h*0.87,front+0.18,0.3,1.55,0.42)
    }
  } else if (style==='tower') {
    for(const side of [-1,1]) {
      for(const axis of [false,true]) {
        const offset=side*4.85
        block('metal',steel,axis?offset:0,h+.45,axis?0:offset,axis?.24:10,.90,axis?10:.24,true)
        block('glass','#b6d4d0',axis?offset:0,h+2.16,axis?0:offset,axis?.06:10,2.55,axis?10:.06,true)
        for(const n of [-4.8,-2.4,0,2.4,4.8])
          block('metal',steel,axis?offset:n,h+2.2,axis?n:offset,.13,3,.13)
      }
    }
    block('metal',roofColor,0,h+4.1,0,w+3,0.6,d+3)
    part('tube','metal',steel,-w/3,h+6.2,0,0.18,4,0.18)
  } else {
    const rise = style==='alpine' ? w*0.49 : w*(style==='coast' ? 0.27 : 0.15)
    part('gable',style==='alpine' ? 'mineral' : 'metal',roofColor,0,h,0,w+1.15,rise,d+1.45)
    if (wood) {
      block('mineral',style==='alpine' ? '#827d77' : '#9e7e68',w*0.26,h+rise*0.72,-d*0.24,0.9,rise*0.65+1.25,0.9)
      block('wood',trim,0,h+0.03,front+0.55,w+0.9,0.23,0.20)
    }
  }

  detailFacade(kit,near,b,site,index)
  furnishRoom(near,b,site,index)
  if (b.interior) {
    const signY=bay?clear+.48:Math.min(h-.21,clear+.55)
    kit.sign(b.interior,0,signY,front+thick/2+.10,Math.min(door+2.2,8),bay?.85:.62,style==='adobe'?'#805c44':'#435c59')
  }

  // Small edge growth leaves entrances and paved walking corridors clear.
  const rng = seeded(701+index)
  for (let tuft=0; tuft<8; tuft++) {
    const side = tuft%2 ? 1 : -1, x=side*(w/2+0.36+rng()*0.46), z=(rng()-0.5)*d
    const [px,pz] = world(x,z), y=heightAt(px,pz)
    for (let i=0; i<3; i++) {
      const length=0.23+rng()*0.44
      batch.part('blade','mineral',style==='adobe' ? '#9a915d' : '#787d4f',px+(rng()-0.5)*0.4,y+length/2,pz,0.13,length,0.09,rng()*6,(rng()-0.5)*0.8)
    }
  }
}

function entranceSign(batch: SiteMeshes,text: string,x: number,z: number,yaw: number) {
  const level = heightAt(x,z), width = 4.4, cs=Math.cos(yaw), sn=Math.sin(yaw)
  for (const direction of [-1,1]) {
    const px=x+cs*direction*1.72, pz=z-sn*direction*1.72
    batch.part('box','metal',rust,px,level+1.5,pz,0.14,3.4,0.15,yaw)
    batch.obstacles.add(px,pz,0.13,3.2)
  }
  batch.part('box','wood','#81765f',x,level+2.31,z,width,1.05,0.19,yaw)
  batch.sign(text,x+sn*0.10,level+2.31,z+cs*0.10,yaw,width-0.06,1.02,'#4b6057')
}

function industry(batch: SiteMeshes,site: Place) {
  if (site.kind==='power') {
    for (const dx of [-52,37]) {
      const x=site.x+dx,z=site.z+46,ground=heightAt(x,z),diameter=29,height=32
      batch.part('cooling','mineral','#a7a69a',x,ground+3.1,z,diameter,height,diameter)
      batch.part('tube','mineral','#525b57',x,ground+height-3,z,diameter*0.51,0.35,diameter*0.51)
      for (let i=0;i<12;i++) {
        const a=i*Math.PI/6, px=x+Math.cos(a)*diameter*0.47, pz=z+Math.sin(a)*diameter*0.47
        batch.part('box','mineral','#777d75',px,ground+1.35,pz,0.9,4.3,1.0,-a,0.16)
      }
      batch.obstacles.add(x,z,diameter/2,height)
    }
  }
  if (site.kind==='factory') {
    const x=site.x-67, z=site.z-42, ground=heightAt(x,z)
    batch.part('stack','mineral','#a06950',x,ground+17,z,5.6,34,5.6)
    batch.obstacles.add(x,z,2.8,34)
    for (const y of [6,18,27,31,34]) {
      const width=5.8-1.8*y/34
      batch.part('tube','metal',y>24 ? '#b4a995' : steel,x,ground+y,z,width,0.56,width)
    }
    for (const dx of [45,57]) {
      const px=site.x+dx, pz=site.z-54, y=heightAt(px,pz)
      batch.part('tube','metal','#a2a69b',px,y+5,pz,8,10,8)
      batch.part('tube','metal',rust,px,y+9.7,pz,8.35,0.48,8.35)
      batch.obstacles.add(px,pz,4,10)
    }
  }
  if (site.kind==='base') {
    const fence = (x: number,z: number,dx: number,dz: number) => {
      const length=Math.hypot(dx,dz), n=Math.ceil(length/4), turn=Math.atan2(-dz,dx)
      for (let i=0; i<=n; i++) {
        const px=x+dx*i/n, pz=z+dz*i/n, y=heightAt(px,pz)
        batch.part('box','metal',rust,px,y+1.3,pz,0.13,2.8,0.13)
        if (i===n) continue
        const mx=px+dx/(2*n), mz=pz+dz/(2*n), mid=heightAt(mx,mz)
        for (const h of [0.44,1.22,2.14]) batch.part('box','metal',steel,mx,mid+h,mz,length/n,0.075,0.07,turn)
        for (const offset of [-0.27,0,0.27]) {
          batch.part('box','metal','#7b857e',mx+offset*dx/n,mid+1.1,mz+offset*dz/n,0.045,2.17,0.05)
        }
      }
      batch.obstacles.addBox(x+dx/2,z+dz/2,Math.abs(dx)+0.15,Math.abs(dz)+0.15,0,2.7)
    }
    const x=site.x, z=site.z
    fence(x-87,z-72,174,0); fence(x-87,z-72,0,144); fence(x+87,z-72,0,144)
    fence(x-87,z+72,82,0); fence(x+5,z+72,82,0)
  }
}

export function createArchitecture(obstacles: ObstacleGrid) {
  const meshes: THREE.Mesh[] = []
  const doors=new BuildingDoors(obstacles),levels=new BuildingLevels()
  const close:{x:number;z:number;radius:number;meshes:THREE.Mesh[]}[]=[]
  for (const site of places) {
    const entries:DoorEntries=[]
    const detail=new SiteMeshes(obstacles)
    const batch = new SiteMeshes(obstacles)
    site.buildings.forEach((b,i) => {
      buildHouse(batch,detail,site,b,i,entries)
      levels.build(b,batch,obstacles)
    })
    doors.addBank(entries)
    dressGrounds(batch,detail,site)
    industry(batch,site)
    const [x,z] = site.entry, signYaw=site.facing
    entranceSign(batch,site.name,x+Math.cos(signYaw)*7,z-Math.sin(signYaw)*7,signYaw)
    if (site.name==='南湾镇') entranceSign(batch,'南湾镇 ↑',-173,2120,0)
    const near=detail.finish()
    close.push({x:site.x,z:site.z,radius:Math.hypot(site.width,site.depth)/2+115,meshes:near})
    meshes.push(...batch.finish(),...near)
  }
  meshes.push(...doors.meshes)
  return {meshes,doors,levels,updateDetails(p:THREE.Vector3) {
    for(const site of close) {
      const visible=(site.x-p.x)**2+(site.z-p.z)**2<site.radius**2
      for(const m of site.meshes)m.visible=visible
    }
  }}
}
