import type { Building, Place } from './places'
import type { SiteKit } from './siteKit'

const wood='#917953',dark='#59665c',cream='#b3af97'
export function furnishRoom(k:SiteKit,b:Building,site:Place,index:number) {
  const w=b.width,d=b.depth, left=-w/2+1.6, right=w/2-1.6, back=-d/2+1.3
  const {box,part,bar,bench,crate}=k
  function shelf(x:number,z:number,length:number,stock:boolean) {
    for(const s of [-1,1])box('metal',dark,x+s*(length/2-.07),1.1,z,.09,2.2,.7,true)
    for(const y of [.26,1.04,1.86]) {
      box('wood',wood,x,y,z,length,.1,.72,true)
      if(stock)for(let i=0;i<5;i++) {
        const px=x+(i-2)*length/5.7,h=.18+((i+index)%3)*.10
        part(i%3?'box':'tube',i%3?'wood':'metal',['#ad9770','#a16d49','#667c73'][i%3],px,y+.065+h/2,z,.27,h,.31)
      }
    }
  }
  function seat(x:number,z:number,width:number,upholstery:string) {
    box('wood',wood,x,.27,z,width,.48,.55,true)
    box('wood',upholstery,x,.54,z,width,.14,.65)
    box('wood',upholstery,x,.84,z-.29,width,.58,.12)
  }
  if(site.kind==='town' && (index===1 || index===9)) {
    const shop=index===1
    bench(left+.5,-.6,2.9,.92)
    shelf(right-.4,back,3.8,true)
    if(shop) {
      shelf(left+.4,back,3.7,true)
      box('metal','#6b7970',left+.3,1.11,-.6,.58,.39,.46)
    } else {
      for(const s of [-1,1])crate(right,0,d*.12+s*.9,1.16,.84,1.24)
      bench(left+.5,d*.26,2.85,.94)
    }
  } else if(site.kind==='town' && !b.interior) {
    const mirrored=index%2?-1:1, side=mirrored*right
    box('wood','#796b56',side,.31,back+.7,1.56,.62,2.28,true)
    box('wood',['#879288','#9b806f','#8c9897'][index%3],side,.68,back+.7,1.53,.21,2.25)
    box('wood',cream,side,.83,back-.03,1.22,.16,.48)
    bench(-side,back+.1,2.4,.95)
    seat(-side,back+1.32,.84,'#9b8a68')
    if(index%3===0) shelf(-side,d*.21,2.1,true)
    else {
      box('wood','#7b7a63',side,.99,d*.22,1.45,1.98,.65,true)
      box('metal',cream,side,.98,d*.22+.34,.04,.16,.06)
    }
    if(b.style==='alpine') {
      box('metal','#4a5352',-side,.64,.1,.75,1.28,.74,true)
      part('tube','metal',dark,-side,(b.height+1.28)/2,.1,.16,b.height-1.28,.16)
    }
  } else if(b.interior==='海湾杂货店') {
    for(const s of [-1,1])for(const v of [back+.3,.8])shelf(s*(w/2-2.2),v,3.3,true)
    bench(left+1,back+3.0,3.5,1.1)
    box('metal','#66776e',left+.3,1.1,back+3,.62,.34,.47)
    crate(right,0,d*.29)
  } else if(b.interior==='集市修理铺' || site.kind==='dock' || b.style==='shed') {
    const length=Math.min(w*.42,3.8), x=-w*.25
    bench(x,back,length,.94)
    box('wood','#766951',x,1.75,back-.52,length,1.38,.08)
    for(let i=0;i<7;i++) {
      const u=x+(i-3)*length/9
      box('metal','#afb2a1',u,1.72+(i%3)*.1,back-.45,.07,.27+(i%2)*.23,.06)
    }
    shelf(right-.25,back+.22,Math.min(w*.32,2.8),true)
    crate(right,0,d*.16,.88,.72,.77)
    if(b.interior==='集市修理铺') {
      for(let i=0;i<3;i++)part('tube','mineral','#474940',left,.15+i*.24,d*.18,1.02,.25,1.02)
      box('metal','#a5754e',right,.63,.1,1.32,1.26,.61,true)
      for(let i=0;i<4;i++)box('metal',cream,right,.28+.24*i,.42,1.02,.04,.03)
    }
  } else if(b.interior==='霜松候车室') {
    for(const x of [left,right])for(const z of [-d*.23,d*.13])seat(x,z,2.15,'#9b8864')
    k.sign('南湾　·　霜松　·　北岭',0,2.25,-d/2+.19,4,.72,'#55665f')
    box('metal','#6b756c',left,.85,d*.32,.8,1.7,.6,true)
  } else if(b.style==='barracks' && site.kind==='base' && w>18) {
    for(const x of [left,right,left+3.3,right-3.3])for(const z of [back+1,d*.22]) {
      for(const y of [.52,1.57]) {
        box('metal',dark,x,y,z,1.15,.11,2.15,true)
        box('wood','#83917b',x,y+.12,z,1.12,.16,2.10)
      }
      for(const s of [-1,1])box('metal',dark,x+s*.53,.91,z-.99,.07,1.82,.07)
    }
  } else if(b.style==='mill' || b.style==='generator') {
    for(let i=0;i<3;i++) {
      const x=right-3.0,z=(i-1)*d*.28
      box('mineral','#8a8b78',x,.22,z,4.3,.44,3.0,true)
      if(b.style==='generator') {
        bar('#697e72',[x-1.7,1.40,z],[x+1.7,1.40,z],1.66,'metal')
        for(let j=-3;j<=3;j++) box('metal','#879387',x+j*.39,1.41,z,.11,1.78,1.78)
        part('tube','metal','#9f8d6c',x,2.52,z,.43,.57,.43)
      } else {
        box('metal','#54756b',x,.92,z,3.8,.97,1.5,true)
        box('metal','#a6a38d',x,1.48,z,3.44,.18,1.24)
        box('metal',dark,x-1.22,1.93,z,.64,.86,.92)
        bar('#807d6a',[x-1.0,1.97,z],[x+.88,1.97,z],.27)
      }
    }
    bench(-w*.20,back,3.4,1);shelf(w*.14,back,3.7,true)
  } else if(b.style==='hangar') {
    for(let i=0;i<4;i++) {
      const z=(i-1.5)*d*.21
      crate(right-1,0,z,2.2,1.2,1.5)
      if(i%2)crate(right-1,1.2,z,1.7,.85,1.1)
      const y=b.height-1
      for(const s of [-1,1])bar('#798781',[s*(w/2-.5),y,z],[s*w*.24,y+2.25,z],.17)
      bar('#65736e',[-w*.24,y+2.25,z],[0,y,z],.14)
      bar('#65736e',[0,y,z],[w*.24,y+2.25,z],.14)
    }
    bench(left+1,back,4,1)
  } else {
    bench(right-.3,back,Math.min(3.1,w*.4),1)
    seat(right-.4,back+1.22,.74,'#747f70')
    if(b.style!=='tower')shelf(left+.3,back,Math.min(2.7,w*.34),true)
  }
}
