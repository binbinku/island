import * as THREE from 'three'
import { heightAt, seeded } from './terrain'
import { places, type Building, type Place } from './places'
import type { ObstacleGrid } from './obstacles'

import { SiteMeshes, type Shape, type Finish } from './builtMeshes'

const trim = '#756650', steel = '#636d6b', glass = '#456066', rust = '#885a43', boards = '#938060'

function buildHouse(batch: SiteMeshes, b: Building, index: number) {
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
      batch.obstacles.addBox(px,pz,b.turn%2 ? depth : width,b.turn%2 ? width : depth,0,y+height/2)
    }
  }
  const wood = style==='alpine' || style==='coast'
  const finish = wood ? 'wood' : style==='adobe' || style==='mill' || style==='tower' ? 'mineral' : 'metal'
  const palette = {
    coast:['#b9b9a0','#bca696','#91a6a2','#a8ac91'],adobe:['#ccab80','#b88c68','#c69b74','#d1b592'],
    alpine:['#8b735b','#797864','#967661','#727c72'],mill:['#a8896e'],barracks:['#838974','#7d8273'],
    shed:['#8e9892','#8a8e80'],tower:['#abac9e'],hangar:['#84918e'],generator:['#92998d'],
  }[style]
  const wall = palette[index % palette.length]
  const roofColor = style==='alpine' ? '#dfebec' : style==='adobe' ? '#c7a888' : style==='coast' ? ['#8e6356','#737f79','#777e85'][index%3] : '#687674'
  const front=d/2, open=!!b.interior
  const door = style==='hangar' ? w*0.72 : style==='mill' ? 9 : style==='generator' ? 6 : style==='adobe' ? 3.8 : 2.65
  const clear = style==='hangar' ? 7.9 : style==='mill' || style==='generator' ? 5.8 : 3.05
  const thick = style==='hangar' || style==='mill' ? 0.5 : 0.32

  if (open) {
    for (const side of [-1,1]) block(finish,wall,side*(w/2-thick/2),(h-0.3)/2,0,thick,h+0.3,d,true)
    for (const end of [-1,1]) {
      if (end < 0 && style!=='mill') {block(finish,wall,0,(h-0.3)/2,-front,w,h+0.3,thick,true); continue}
      const wing=(w-door)/2
      for (const side of [-1,1]) block(finish,wall,side*(door+wing)/2,(h-0.3)/2,end*front,wing,h+0.3,thick,true)
      block(finish,wall,0,(h+clear)/2,end*front,door,h-clear,thick)
    }
  } else {
    block(finish,wall,0,(h-0.6)/2,0,w,h+0.6,d,true)
    block('wood',style==='adobe' ? '#73664b' : '#58574c',0,1.25,front+0.035,1.55,2.55,0.09)
    block('wood',boards,0,1.33,front+0.12,1.85,0.19,0.09,false,-0.31)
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
    block('mineral','#777f78',0,h+0.25,0,w+3.4,0.6,d+3.4)
    block('metal',glass,0,h+2.25,0,w+1.5,3.4,d+1.5)
    for (const side of [-1,1]) for (const x of [-w/2,0,w/2]) {
      block('metal',steel,x,h+2.25,side*(d/2+0.8),0.26,3.7,0.25)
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

  if (style!=='hangar') {
    // Recessed-colour panes with sills and mullions, some boarded over.
    for (const side of [-1,1]) {
      const x = side*(w+door)/4, paneWidth = Math.min(2.7,(w-door)/2-0.75)
      const paneY = open ? 1.85 : Math.min(2.3,h*0.52)
      block('wood',trim,x,paneY,front+thick/2+0.04,paneWidth+0.22,1.52,0.12)
      block('metal',glass,x,paneY,front+thick/2+0.12,paneWidth,1.30,0.08)
      block('wood',boards,x,paneY,front+thick/2+0.18,0.09,1.35,0.05)
      if ((index+side)%3!==0) block('wood',boards,x,paneY-0.08,front+thick/2+0.23,paneWidth+0.22,0.20,0.10,false,side*0.17)
      block('mineral','#a49f87',x,paneY-0.8,front+thick/2+0.08,paneWidth+0.4,0.14,0.36)
      for (let j=0; j<3; j++) {
        const z=(j-1)*d*0.27
        block('metal',glass,side*(w/2+0.04),h*0.58,z,0.1,Math.min(2,h*0.34),Math.min(3,d/5))
        block('wood',trim,side*(w/2+0.11),h*0.58,z,0.08,Math.min(2,h*0.34)+0.16,0.11)
      }
    }
  }
  if (b.interior) {
    const [px,pz] = world(0,front+thick/2+0.29)
    const signY = style==='hangar' || style==='mill' || style==='generator' ? clear+0.65 : h-0.39
    batch.sign(b.interior,px,ground+signY,pz,yaw,Math.min(door+1.8,9),style==='hangar' ? 1.5 : 0.77,style==='adobe' ? '#805c44' : '#435c59')
    furnish()
  }

  function furnish() {
    const desk = (x:number,z:number,width:number) => {
      block('wood','#907e64',x,0.98,z,width,0.18,1.2,true)
      for (const side of [-1,1]) block('metal',steel,x+side*(width/2-0.13),0.46,z,0.17,0.92,1)
    }
    if (style==='coast' || style==='adobe') {
      desk(-w/2+2.5,-d*0.24,3.5)
      for (const side of [-1,1]) {
        const x = side*(w/2-0.9), length=d*0.55
        for (const end of [-1,1]) block('metal',steel,x,1.05,end*length/2,0.6,2.1,0.12)
        for (const y of [0.32,1.08,1.92]) block('wood',boards,x,y,0,0.9,0.13,length,true)
      }
      if (style==='adobe') part('tube','metal',rust,w/2-2.2,0.6,-d/3,0.85,1.2,0.85)
    } else if (style==='alpine' || style==='barracks') {
      for (const side of [-1,1]) for (const z of [-d*0.25,d*0.21]) {
        const x=side*(w/2-1.35), bunk=style==='barracks', length=Math.min(3.0,d*0.31)
        block('wood',bunk ? '#717d6a' : boards,x,0.49,z,bunk ? 1.6 : 0.72,0.21,length,true)
        block('wood',bunk ? trim : boards,x+side*0.35,0.91,z,0.13,0.63,length)
        for (const end of [-1,1]) block('metal',steel,x,0.24,z+end*(length/2-0.14),0.65,0.48,0.16)
        if (bunk) block('metal','#797f73',x-side*1.7,0.93,z,0.73,1.86,0.72,true)
      }
    } else {
      for (const side of [-1,1]) {
        const x=side*w*0.32
        desk(x,-d*0.24,4.4)
        for (let i=0;i<3;i++) {
          const z=(i-1)*3.3+d*0.12
          block('wood','#8c795f',x,0.77,z,2.4,1.54,2.25,true)
          for (const dx of [-0.86,0.86]) block('metal',steel,x+dx,0.78,z,0.09,1.58,2.28)
        }
        if (style==='mill' || style==='generator') {
          block('metal','#718274',x-side*3.9,0.78,-d*0.25,2.4,1.56,4.1,true)
          part('tube','metal',steel,x-side*3.9,2.12,-d*0.25,1.65,1.24,1.65)
        }
      }
    }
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
  for (const site of places) {
    const batch = new SiteMeshes(obstacles)
    site.buildings.forEach((b,i) => buildHouse(batch,b,i))
    industry(batch,site)
    const [x,z] = site.entry, signYaw=site.facing
    entranceSign(batch,site.name,x+Math.cos(signYaw)*7,z-Math.sin(signYaw)*7,signYaw)
    if (site.name==='南湾镇') entranceSign(batch,'南湾镇 ↑',-173,2120,0)
    meshes.push(...batch.finish())
  }
  return meshes
}
