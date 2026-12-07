import type { Building, Place } from './places'
import { dockPoint, docks } from './places'
import { SiteMeshes } from './builtMeshes'
import { siteKit, type SiteKit } from './siteKit'

const timber='#907554', steel='#697974', pale='#c1b394'
function canopy(k:SiteKit,x:number,z:number,w:number,d:number,h:number,color:string) {
  for(const s of [-1,1])for(const t of [-1,1]) {
    k.box('wood',timber,x+s*(w/2-.12),h/2,z+t*(d/2-.11),.14,h,.14,true)
    k.bar(timber,[x+s*(w/2-.12),h-.65,z+t*(d/2-.11)],[x+s*(w/2-.82),h-.04,z+t*(d/2-.11)],.09,'wood')
  }
  const panels=Math.ceil(w/.83)
  for(let i=0;i<panels;i++) {
    const u=x+(i+.5)*w/panels-w/2
    k.box('wood',i%3===0?pale:color,u,h,z,w/panels+.008,.10,d+.33)
    k.box('wood',i%3===0?pale:color,u,h-.13,z+d/2+.15,w/panels,.23,.055)
  }
}
function logRack(k:SiteKit,x:number,z:number) {
  k.box('wood','#786848',x,.14,z,2.45,.2,1.05,true)
  for(let row=0;row<3;row++)for(let n=0;n<6-row;n++)
    k.part('tube','wood',n%2?'#9f8764':'#78664c',x+(n-(5-row)/2)*.36,.39+row*.28,z,.36,1.18,.36,Math.PI/2)
  k.box('mineral','#d9e1db',x,1.26,z,2.59,.13,1.28)
}
export function detailFacade(k:SiteKit,near:SiteKit,b:Building,site:Place,i:number) {
  const w=b.width,d=b.depth,h=b.height,f=d/2,side=i%2?1:-1
  if(site.kind==='town') {
    for(const s of [-1,1]) {
      k.box('mineral',b.style==='adobe'?'#ac865f':'#8b8a79',s*(w/2+.036),.25,0,.22,.50,d+.19)
      if(b.style!=='adobe')for(const end of [-1,1])
        k.box('wood',b.style==='coast'?'#d2c9ac':'#695e4d',s*(w/2-.055),h*.50,end*f,.19,h,.22)
    }
    if(i===1 || i===9) {
      const labels=b.style==='coast'?['海湾邮务','帆具作坊']:b.style==='adobe'?['干货行','陶器工坊']:['山地供销社','木工作坊']
      k.sign(labels[i===1?0:1],0,2.82,f+.30,3.28,.63,b.style==='adobe'?'#945d40':'#4f6863')
    }
    if(b.style==='coast') {
      if(i%3!==2 || b.interior)canopy(k,0,f+1.30,Math.min(w-1.2,9),2.4,2.96,i%2?'#829b96':'#9c705e')
      for(const s of [-1,1]) {
        const x=s*(w+1.5)/4
        for(const t of [-1,1])near.box('wood','#72887c',x+t*1.86,1.7,f+.22,.51,1.48,.12)
      }
      const rise=w*.27
      if(i%3!==1) {
        // Cross gable on the street-facing roof with a dark louvred attic vent.
        k.part('gable','metal','#82786a',0,h+.025,f+.63,w*.51,rise*.85,2.55)
        near.box('wood','#d4c5a6',0,h+.80,f+1.94,1.16,.91,.085)
        for(let j=0;j<4;j++)near.box('metal','#69766b',0,h+.52+j*.16,f+2.01,.90,.076,.14)
      }
      k.bar('#bcb197',[-w/2-.56,h+.06,f+.74],[0,h+rise+.07,f+.74],.12,'wood')
      k.bar('#bcb197',[0,h+rise+.07,f+.74],[w/2+.56,h+.06,f+.74],.12,'wood')
      if(i%3===0) {
        k.box('wood','#718376',side*w*.31,.62,f+.58,2.05,.49,.57,true)
        for(let j=0;j<9;j++)near.part('blade','mineral',j%2?'#788258':'#878557',side*w*.31+(j-4)*.19,.96,f+.59,.16,.43,.17,j*.16)
      }
      near.box('metal',steel,side*(w/2+.12),h*.50,f-.4,.13,h,.15)
    } else if(b.style==='adobe') {
      for(const s of [-1,1])k.box('mineral','#c09b70',s*(w/2-.2),.77,f+1.95,.38,1.54,4.0,true)
      for(let j=0;j<6;j++)near.box('wood','#6e5943',(j-2.5)*w/7,h-.12,f+.20,.19,.24,.71)
      if(i%3===0) {
        k.part('tube','metal','#969781',w*.26,h+.94,-d*.23,1.58,1.65,1.58)
        k.part('tube','metal',steel,w*.26,h+1.82,-d*.23,1.63,.13,1.63)
      }
    } else {
      k.part('gable','mineral','#e4ece7',0,2.8,f+1.02,4.0,1.58,2.75)
      for(const s of [-1,1]) {
        k.box('wood','#71624e',s*1.65,1.4,f+2.14,.19,2.8,.19,true)
        near.bar(timber,[s*1.65,2.14,f+2.14],[s*.98,2.80,f+2.14],.11,'wood')
      }
      logRack(near,side*(w*.5-1.65),f+1.03)
    }
    for(const s of [-1,1])for(let j=0;j<3;j++) {
      const v=(j-1)*d*.27
      near.box('wood',timber,s*(w/2+.04),h*.49,v,.12,1.54,1.7)
      near.box('metal','#587273',s*(w/2+.12),h*.49,v,.05,1.33,1.50)
      near.box('wood',pale,s*(w/2+.16),h*.49,v,.06,1.39,.08)
      near.box(b.style==='alpine'?'mineral':'wood',b.style==='alpine'?'#d8e1dd':pale,s*(w/2+.14),h*.49-.77,v,.39,.12,1.93)
    }
  } else if(b.style==='hangar' || b.style==='mill' || b.style==='generator') {
    k.box('metal',steel,0,h-.15,f+.42,w+.8,.25,.44)
    for(const s of [-1,1])for(let j=0;j<6;j++) {
      const v=d*((j+.5)/6-.5)
      k.box('metal','#626f69',s*w*.5,h*.52,v,.40,h,.2)
      near.box('metal','#8ea6a1',s*(w*.5+.035),h*.66,v+.88,.10,1.9,1.2)
    }
    for(let j=0;j<3;j++) {
      const x=(j-1)*w*.24
      near.box('metal','#545e59',x,h-.68,f+.45,.64,.32,.56)
      near.box('mineral','#ccbea1',x,h-.81,f+.5,.53,.09,.47)
    }
  } else if(b.style==='barracks' || b.style==='shed') {
    k.box('metal','#788478',0,2.61,f+.83,3.5,.15,1.9)
    for(const s of [-1,1])near.bar(steel,[s*1.51,1.95,f+.19],[s*1.51,2.56,f+1.68],.075)
    for(const s of [-1,1])for(let j=0;j<Math.min(5,Math.floor(d/2.8));j++) {
      const v=-f+2.0+j*2.65
      near.box('metal','#5d6a61',s*(w/2+.035),1.78,v,.17,1.43,1.81)
      near.box('metal','#82968e',s*(w/2+.14),1.78,v,.08,1.16,1.56)
      near.box('metal','#5b665c',s*(w/2+.20),1.78,v,.055,1.23,.066)
    }
    if(b.style==='barracks' && w>16) {
      const ventilator=side*w*.26
      k.box('metal','#758276',ventilator,h+w*.10,-d*.23,1.38,.92,1.34)
      k.part('gable','metal','#606c64',ventilator,h+w*.10+.45,-d*.23,1.7,.45,1.55)
    }
    for(let j=0;j<3;j++)near.box('metal','#545f55',w*.34,2.07+.13*j,f+.195,1.03,.048,.085)
    if(site.kind==='base')k.sign(['营房 01','营房 02','后勤 03','车务','值班室'][i],-w*.33,2.16,f+.21,2.25,.53,'#687461')
  }
}
function cableDrum(k:SiteKit,x:number,z:number) {
  k.bar('#62594a',[x-.65,.70,z],[x+.65,.70,z],.95,'wood')
  for(const side of [-1,1])k.part('tube','wood','#938163',x+side*.62,.71,z,1.4,.12,1.4,Math.PI/2)
  k.box('wood',timber,x,.2,z,1.0,.4,.82,true)
}
// Ribbed cargo boxes have an open end, latches and corner castings.
function freightBox(k:SiteKit,color:string) {
  const w=2.44,h=2.6,d=6.05
  k.box('metal','#5a6258',0,.065,0,w,.13,d)
  k.box('metal',color,0,h,0,w+.04,.14,d+.03)
  k.box('metal',color,0,h/2,-d/2,w,h,.10,true)
  for(const side of [-1,1]) {
    k.box('metal',color,side*w/2,h/2,0,.10,h,d,true)
    for(let i=0;i<18;i++)k.box('metal',color,side*(w/2+.055),h/2,(i-8.5)*.32,.07,h-.28,.12)
    for(const e of [-1,1]) {
      k.box('metal','#687064',side*w/2,h/2,e*d/2,.15,h,.16)
      for(const y of [.11,h-.07])k.box('metal','#444f48',side*w/2,y,e*d/2,.20,.18,.21)
    }
  }
  k.box('metal',color,-w*.25,h/2,d/2,w*.5-.06,h-.11,.12,true)
  for(const u of [-1.01,-.39]) {
    k.bar('#a6a793',[u,.15,d/2+.09],[u,h-.17,d/2+.09],.045)
    k.box('metal','#a6a793',u+.10,1.07,d/2+.12,.24,.055,.05)
  }
  k.crate(.43,0,-1.95,.93,.76,.90)
}

export function dressGrounds(batch:SiteMeshes,detail:SiteMeshes,s:Place) {
  const at=(dx:number,dz:number,yaw=0,near=false)=>siteKit(near?detail:batch,s.x+dx,s.z+dz,yaw)
  if(s.kind==='town') {
    const style=s.buildings[0].style
    if(style==='adobe') {
      for(const [x,z,a] of [[13,32,0],[-16,32,.12],[15,-47,-.12]]) {
        const k=at(x,z,a)
        canopy(k,0,0,6.8,3.8,3.1,'#a35f47')
        k.bench(-1.55,.1,2.72,.88);k.crate(1.9,0,-.75);k.crate(1.9,.84,-.75,.85,.45,.68)
      }
      const k=at(26,14)
      k.box('mineral','#606056',0,.018,0,1.2,.035,3.9)
      for(const side of [-1,1]) k.box('metal','#94846c',side*.72,.05,0,.20,.10,4)
      for(let i=0;i<3;i++)k.part('tube','mineral','#494942',2.4,.17+i*.31,-1,.95,.32,.95)
    } else if(style==='alpine') {
      const k=at(14,33)
      canopy(k,-2.3,0,4.7,3.0,2.72,'#a2afaa')
      k.box('mineral','#d9e4df',-2.3,2.8,0,4.8,.12,3.45)
      k.bench(-2.3,-.55,3,.55)
      for(const [x,z] of [[20,-47],[-27,71],[-63,18]])logRack(at(x,z),0,0)
    } else {
      const k=at(23,33)
      for(const x of [-2.4,2.4])k.box('wood','#85765e',x,1.45,0,.18,2.9,.18,true)
      for(let i=0;i<=12;i++)k.bar('#6f7969',[-2.35+i*.39,2.48,0],[-2.35+i*.39,1.22+Math.abs(i-6)*.08,.10],.035)
      for(let j=0;j<6;j++)k.bar('#727b6b',[-2.35,1.83+j*.12,0],[2.35,1.83+j*.12,0],.032)
      k.crate(-2.8,0,1.6);k.crate(-1.43,0,1.75)
      const yard=at(-15,-48)
      canopy(yard,0,0,6.4,3.4,2.9,'#818f82');cableDrum(yard,1.3,0)
    }
  } else if(s.kind==='base') {
    const entry=at(0,71)
    for(const s of [-1,1]) {
      entry.box('mineral','#918f7b',s*5.55,1,0,.85,2,.76,true)
      entry.box('metal','#697365',s*5.55,3,0,.29,5.9,.31,true)
      entry.bar(steel,[s*5.55,4.12,0],[s*3.83,5.28,0],.16)
    }
    entry.box('metal','#667260',0,5.39,0,11.8,.48,.37)
    entry.sign('北 岭   ·   车 辆 入 口',0,5.42,.205,6.3,.63,'#5c6859')
    const tower=at(-49,32)
    for(const x of [-2.35,2.35])for(const z of [-2.35,2.35]) {
      tower.box('metal',steel,x,3.35,z,.29,6.7,.29,true)
      tower.bar(steel,[x,.45,z],[-x,6.25,z],.12)
    }
    tower.part('tube','metal','#929988',0,8.65,0,6.3,4.1,6.3)
    for(const y of [6.7,8.4,10.7])tower.part('tube','metal','#68786b',0,y,0,6.42,.12,6.42)
    tower.part('stack','metal','#747e71',0,10.98,0,6.43,.58,6.43)
    const gate=at(11,66)
    gate.box('mineral','#b4ae99',0,.36,0,3.7,.72,.75,true)
    gate.box('metal','#788373',0,3.03,0,4.7,.21,2.8)
    for(const side of [-1,1])gate.box('metal',steel,side*1.7,1.5,-.85,.16,3,.16,true)
    freightBox(at(64,19,Math.PI/2),'#777f67')
    freightBox(at(64,24,Math.PI/2),'#9c8061')
    const k=at(56,43)
    canopy(k,0,0,10.6,6,4.12,'#737c69')
    for(let i=0;i<3;i++)k.crate(-3+i*1.43,0,-1.85,1.28,.95,1.15)
  } else if(s.kind==='airfield') {
    freightBox(at(130,72),'#909889')
    const k=at(108,70)
    for(const x of [-3,0,3]) {
      k.box('metal','#ad996e',x,.61,0,2.10,.23,3.6,true)
      for(const t of [-1,1])for(const u of [-1,1])k.part('tube','mineral','#4e514c',x+u*.89,.31,t*1.19,.59,.21,.59,Math.PI/2)
      for(const u of [-1,1]) k.bar(steel,[x+u,1.38,-1.52],[x+u,1.38,1.52],.08)
    }
  } else if(s.kind==='factory') {
    freightBox(at(31,36,Math.PI/2),'#8a6351')
    freightBox(at(31,41,Math.PI/2),'#667f7d')
    const k=at(44,56)
    k.box('mineral','#969486',0,.56,0,13,1.12,4.3,true)
    canopy(k,0,0,13.3,4.7,4.4,'#929789')
    for(const x of [-4.7,-3.0,1.8,3.15])k.crate(x,1.14,.1)
    cableDrum(k,-7.9,.3)
  } else if(s.kind==='power') {
    const k=at(56,10)
    for(const i of [-1,1]) {
      const dx=i*.85
      k.bar('#919c92',[dx,2.65,-10],[dx,2.65,9.5],.46)
      k.bar('#919c92',[dx,2.65,9.5],[dx,.4,9.5],.46)
    }
    for(const z of [-8,0,8]) {
      k.box('mineral','#969584',0,1.2,z,2.7,2.4,.55,true)
      k.box('metal',steel,0,2.41,z,3,.13,.7)
    }
    cableDrum(k,4,2.8)
  } else if(s.kind==='dock') {
    const i=docks.findIndex(d=>d.name===s.name),dock=docks[i]
    const [x,z]=dockPoint(dock,-20,-7.5),k=siteKit(batch,x,z,Math.atan2(dock.outward[0],dock.outward[1]))
    if(i===0) {
      for(let n=0;n<4;n++) {
        k.crate(0,n%2*.63,Math.floor(n/2)*1.38,1.32,.62,.91)
        k.part('tube','metal','#87978b',1.4,.48,n*.41,.83,.92,.83)
      }
    } else if(i===1) {cableDrum(k,0,0);k.crate(0,0,2.15,1.6,1.03,1.3)}
    else {logRack(k,0,0);k.crate(0,0,2.5)}
  }
}
