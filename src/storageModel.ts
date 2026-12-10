import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { storageTypes, type StorageKind } from './survival'

const templates=new Map<StorageKind,T.Group>()
function timberMap(){
  const width=512,height=192,pixels=new Uint8Array(width*height*4)
  const hash=(x:number,y:number)=>{const n=Math.sin(x*127.1+y*311.7)*43758.5453;return n-Math.floor(n)}
  function noise(x:number,y:number){
    const i=Math.floor(x),j=Math.floor(y)
    const sx=T.MathUtils.smoothstep(x-i,0,1),sy=T.MathUtils.smoothstep(y-j,0,1)
    return T.MathUtils.lerp(T.MathUtils.lerp(hash(i,j),hash(i+1,j),sx),T.MathUtils.lerp(hash(i,j+1),hash(i+1,j+1),sx),sy)
  }
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const u=x/width,v=y/height
    let bend=0,dark=0
    for(const [cx,cy] of [[.31,.45],[.79,.74]]){
      const dx=(u-cx)*8,dy=(v-cy)*16,r=dx*dx+dy*dy
      bend+=dy*Math.exp(-r*.75)*.11
      dark+=Math.exp(-r*12)*60+Math.exp(-r*2)*Math.cos(22*Math.sqrt(r))*16
    }
    const grain=v+bend+.04*noise(u*4,v*3)+.012*noise(u*12,v*7)
    const fibers=noise(u*10,grain*103),rings=Math.sin(grain*142+noise(u*2,v*6)*3)
    const shade=Math.min(255,175+42*noise(u*7,grain*16)+39*fibers+16*rings-18*Math.max(0,-rings)**5-dark+10*hash(x,y))
    pixels.set([shade,shade,shade,255],(y*width+x)*4)
  }
  const map=new T.DataTexture(pixels,width,height)
  map.wrapS=map.wrapT=T.RepeatWrapping;map.colorSpace=T.SRGBColorSpace
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;map.generateMipmaps=true;map.needsUpdate=true
  return map
}
const wood=new T.MeshStandardMaterial({vertexColors:true,map:timberMap(),roughness:.93})
const iron=new T.MeshStandardMaterial({vertexColors:true,metalness:.55,roughness:.68})
const paper=new T.MeshStandardMaterial({vertexColors:true,roughness:.96})
const timber={
  smallBox:['#bb956c','#ae8661','#c49e70','#b89065','#af8d66','#bda078'],
  largeBox:['#946747','#a17854','#885d47','#a07857','#926a50','#9a765a'],
  cupboard:['#897357','#9f825b','#8e7558','#9c8264','#907354','#8c765b'],
}
const ironColor='#4e605d',edgeColor='#72807a',rivet='#b6ad93'

export function storageModel(kind:StorageKind){
  const template=templates.get(kind)
  if(template)return template.clone()
  const root=new T.Group(),leaf=new T.Group()
  leaf.name='hinged-panel';root.add(leaf)
  const {width:w,height:h,depth:d}=storageTypes[kind],cabinet=kind==='cupboard'
  const groups=new Map<T.Group,Map<T.Material,T.BufferGeometry[]>>()
  let index=0
  const boardColors=timber[kind]
  function add(parent:T.Group,geo:T.BufferGeometry,color:string,mat:T.Material){
    if(!geo.index)geo.setIndex(Array.from({length:geo.attributes.position.count},(_,i)=>i))
    const c=new T.Color(color),colors=new Float32Array(geo.attributes.position.count*3)
    for(let i=0;i<colors.length;i+=3)c.toArray(colors,i)
    geo.setAttribute('color',new T.BufferAttribute(colors,3))
    if(!groups.has(parent))groups.set(parent,new Map())
    const batch=groups.get(parent)!
    if(!batch.has(mat))batch.set(mat,[])
    batch.get(mat)!.push(geo)
  }
  function box(parent:T.Group,x:number,y:number,z:number,width:number,height:number,depth:number,color?:string,mat=wood,tilt=0){
    const radius=Math.min(width,height,depth)*.12
    const geo=mat===paper || radius<.0015?new T.BoxGeometry(width,height,depth):
      new RoundedBoxGeometry(width,height,depth,1,Math.min(radius,.007))
    if(mat===wood){
      const uv=geo.attributes.uv
      const vertical=height>width && height>depth
      const ox=(index*.231)% .36,oy=(index*.139)% .42
      for(let i=0;i<uv.count;i++){
        const u=uv.getX(i),v=uv.getY(i)
        uv.setXY(i,ox+.64*(vertical?v:u),oy+.58*(vertical?u:v))
      }
    }
    add(parent,geo.rotateZ(tilt).translate(x,y,z),color??boardColors[(index++*5)%boardColors.length],mat)
  }
  function bolt(parent:T.Group,x:number,y:number,z:number,r=.011){
    add(parent,new T.CylinderGeometry(r,r,.012,6).rotateX(Math.PI/2).translate(x,y,z),rivet,iron)
  }
  function tube(parent:T.Group,points:number[][],radius:number,color:string,mat:T.Material){
    const path=new T.CatmullRomCurve3(points.map(([x,y,z])=>new T.Vector3(x,y,z)))
    add(parent,new T.TubeGeometry(path,18,radius,7),color,mat)
  }
  function planks(parent:T.Group,x:number,y:number,z:number,width:number,height:number,depth:number,n:number){
    for(let i=0;i<n;i++)box(parent,x-width/2+(i+.5)*width/n,y,z,width/n-.0035,height,depth)
  }
  const t=.036,top=cabinet?h:h-.095
  box(root,0,.045,0,w-.038,.075,d-.035,'#584634')
  planks(root,0,top/2,-d/2+t/2,w-.035,top-.018,t,cabinet?5:7)
  for(const sign of [-1,1]){
    const x=sign*(w-t)/2
    for(let row=0;row<(cabinet?7:3);row++){
      const n=cabinet?7:3
      box(root,x,(row+.5)*top/n,0,t,top/n-.003,d)
    }
    for(const z of [-1,1])box(root,x,top/2,z*(d/2-.028),.064,top,.063,'#675039')
  }
  if(cabinet){
    box(root,0,h-.035,0,w,.067,d,'#705a40')
    for(const y of [.38,.83,1.30])box(root,0,y,0,w-.08,.037,d-.07)
    leaf.position.set(-w/2+.032,.075,d/2)
    const dw=w-.073,dh=h-.15
    planks(leaf,dw/2,dh/2,0,dw,dh,.05,6)
    for(const y of [.10,dh-.10])box(leaf,dw/2,y,.031,dw-.018,.094,.036,'#785b3e')
    const diagonal=Math.atan2(dh-.38,dw-.13)
    box(leaf,dw/2,dh/2,.04,Math.hypot(dw-.13,dh-.38),.076,.035,'#806044',wood,diagonal)
    for(const y of [.24,dh-.24]){
      box(leaf,.091,y,.065,.205,.052,.016,ironColor,iron);bolt(leaf,.16,y,.081)
      add(root,new T.CylinderGeometry(.023,.023,.11,9).translate(-w/2+.03,y+.075,d/2+.035),edgeColor,iron)
    }
    box(leaf,dw-.07,dh*.49,.065,.056,.18,.045,ironColor,iron)
    tube(leaf,[[dw-.07,dh*.49-.072,.08],[dw-.07,dh*.49-.059,.122],[dw-.07,dh*.49+.059,.122],[dw-.07,dh*.49+.072,.08]],.011,'#979285',iron)
    for(const [x,y,a] of [[dw*.43,dh*.72,-.06],[dw*.62,dh*.68,.09]]){
      box(leaf,x,y,.073,.228,.29,.007,'#d4c499',paper,a)
      for(let line=0;line<6;line++)
        box(leaf,x-.008,y+.065-line*.026,.078,.13-(line%3)*.02,.003,.002,'#776b54',paper,a)
      bolt(leaf,x,y+.115,.084,.008)
    }
    // A pencil floor plan pinned below the material tally.
    box(leaf,dw*.31,dh*.55,.067,.19,.16,.007,'#b8bdac',paper,-.05)
    for(const dx of [-.052,0,.052])box(leaf,dw*.31+dx,dh*.55,.072,.004,.082,.002,'#606d69',paper)
    for(const dy of [-.041,.006,.041])box(leaf,dw*.31,dh*.55+dy,.072,.107,.004,.002,'#606d69',paper)
    bolt(leaf,dw*.31+.065,dh*.55+.061,.077,.008)
  }else{
    const big=kind==='largeBox'
    for(let row=0;row<(big?4:3);row++){
      const n=big?4:3
      box(root,0,(row+.5)*top/n,d/2-t/2,w-.038,top/n-.004,t)
    }
    leaf.position.set(0,top,-d/2+.016)
    for(let i=0;i<(big?6:4);i++){
      const n=big?6:4
      box(leaf,0,.052,(i+.5)*d/n-.016,w,.079,d/n-.003)
    }
    for(const sign of [-1,1]){
      const x=sign*w*.36
      box(leaf,x,.091,d/2-.016,.06,.012,d-.015,ironColor,iron)
      box(root,x,top/2,d/2+.003,.061,top-.027,.012,big?ironColor:'#765c41',big?iron:wood)
      for(const y of [.065,top-.064])bolt(root,x,y,d/2+.015)
      box(root,sign*w*.32,top*.20,d/2+.012,w*.31,.052,.018,'#7a5c40')
      box(leaf,x,.039,-.005,.09,.071,.028,edgeColor,iron)
      add(root,new T.CylinderGeometry(.017,.017,.103,10).rotateZ(Math.PI/2).translate(x,top,-d/2+.003),rivet,iron)
      if(big){
        for(const z of [-1,1]){
          box(root,sign*(w/2-.042),.065,z*(d/2+.002),.083,.125,.018,edgeColor,iron)
          bolt(root,sign*(w/2-.04),.079,z*(d/2+.014))
        }
        const sx=sign*(w/2+.012)
        for(const z of [-.083,.083])box(root,sx,top*.58,z,.039,.043,.034,ironColor,iron)
        box(root,sx+sign*.025,top*.54,0,.027,.032,.192,rivet,iron)
        // Folded, bolted corner plates wrap the upper lip.
        for(const z of [-1,1]){
          const ex=sign*(w/2-.064),ez=z*(d/2-.016)
          box(leaf,ex,.052,ez+d/2-.016,.128,.082,.035,edgeColor,iron)
          box(leaf,sign*(w/2-.012),.052,ez-z*.052+d/2-.016,.026,.082,.136,ironColor,iron)
          bolt(leaf,ex,.058,ez+d/2+.005,.012)
        }
      }else{
        const sx=sign*(w/2+.008),y=top*.66
        tube(root,[[sx,y,-.077],[sx+sign*.034,y-.031,-.062],[sx+sign*.043,y-.064,.002],[sx+sign*.034,y-.032,.064],[sx,y,.077]],.014,'#9c8961',wood)
      }
    }
    box(root,0,top-.061,d/2+.014,.093,.112,.024,ironColor,iron)
    box(leaf,0,-.003,d-.003,.055,.11,.019,edgeColor,iron)
    bolt(leaf,0,.028,d+.012,.012)
    tube(root,[[-.025,top-.049,d/2+.033],[-.021,top-.078,d/2+.057],[.021,top-.078,d/2+.057],[.025,top-.049,d/2+.033]],.008,rivet,iron)
    if(big){
      const x=w*.22,y=top*.59,z=d/2+.016
      box(root,x,y,z,.19,.09,.015,'#596363',iron)
      box(root,x,y,z+.009,.135,.051,.004,'#c4b799',paper)
      for(let i=0;i<6;i++)box(root,x-.048+i*.018,y,z+.013,.003+(i%3)*.001,.027,.002,'#646157',paper)
      for(const dx of [-.083,.083])bolt(root,x+dx,y,z+.013,.006)
    }
  }
  for(const [parent,batches] of groups)for(const [mat,geos] of batches){
    const merged=mergeGeometries(geos)!,mesh=new T.Mesh(merged,mat)
    mesh.castShadow=mesh.receiveShadow=true;parent.add(mesh)
    geos.forEach(g=>g.dispose())
  }
  templates.set(kind,root);return root.clone()
}
