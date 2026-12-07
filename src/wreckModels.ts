import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { workshop, type Point } from './vehicleWorkshop'
import { wreckSizes, type WreckKind } from './wreckLayout'

export function wreckGeometry(kind:WreckKind,wear:number) {
  const {hull,box,rounded,rod,skin,shell,seat,paint:m}=workshop()
  const [width,length,height]=wreckSizes[kind],w=width/2,l=length/2
  const cargo=kind==='truck'||kind==='pickup', delivery=kind==='van', tug=kind==='tug'
  const large=kind==='truck', radius=large?.51:delivery||cargo?.39:tug?.32:.335
  const body=new T.MeshStandardMaterial({color:({
    sedan:['#ad7865','#71928b','#a8a58b'],wagon:['#739398','#9c8264','#9faaa1'],
    pickup:['#8a9a8b','#678382','#ad795a'],truck:['#9a956e','#78836c','#927b5e'],
    van:['#c0bba3','#b1987b','#8c9f94'],tug:['#b49d69','#beae7d','#a7aba1'],
  })[kind][wear]})
  const sill=radius*.98, belt=height*(tug?.54:.59)
  const front=-l+.08, end=l-.12, cabFront=tug?-l*.31:cargo||delivery?-l*.81:-l*.47
  const rear=cargo?-l*.09:tug?l*.42:kind==='sedan'?l*.47:l*.85
  const roofFront=cabFront+(tug?.06:cargo||delivery?.30:.48),roofEnd=rear-(kind==='sedan'?.33:.12)
  const top=large?height*.88:height
  shell([[front,w*.78,sill+.085,belt-.13],[front+.25,w*.99,sill,belt-.04],
    [cabFront,w,sill,belt],[end-.24,w,sill,belt-.025],[end,w*.91,sill+.045,belt-.095]],body)
  for(const s of [-1,1]) {
    box(s*(w+.006),sill+.12,0,.035,.092,length*.86,m.dark)
    box(0,sill+.068,s*(l-.055),2*w-.08,.145,.21,m.iron)
    for(const endSign of [-1,1]) {
      const z=endSign<0?front-.015:end+.015
      rounded(s*w*.68,belt-.20,z,width*.19,.13,.065,.025,endSign<0?m.ivory:m.ochre)
    }
  }
  function pane(quad:Point[]) {
    // The glass is part of a single opaque batch. Give the thin panel both faces.
    skin([[quad[0],quad[1]],[quad[3],quad[2]]],m.glass)
    skin([[quad[1],quad[0]],[quad[2],quad[3]]],m.glass)
  }
  const trim=m.dark, sw=w*.93,rw=w*.79
  for(const s of [-1,1]) {
    rod([s*sw,belt,cabFront],[s*rw,top-.08,roofFront],.047,body)
    rod([s*sw,belt,rear],[s*rw,top-.08,roofEnd],.052,body)
    rod([s*sw,belt,cabFront],[s*sw,belt,rear],.035,trim)
    const split=roofFront+(roofEnd-roofFront)*.55
    if(!tug) {
      rod([s*sw,belt,split],[s*rw,top-.08,split],.045,body)
      for(const [a,b] of [[roofFront,split],[split,roofEnd]]) {
        if(wear===2 && s===-1 || delivery && a===split)continue
        pane([[s*sw,belt+.02,a===roofFront?cabFront:a],[s*sw,belt+.02,b===roofEnd?rear:b],
          [s*rw,top-.08,b],[s*rw,top-.08,a]])
      }
      if(delivery)box(s*w*.95,(belt+top)/2,split+(roofEnd-split)/2,.09,top-belt,roofEnd-split,body)
      for(const z of [cabFront+.12,split,rear-.10])rod([s*(w+.012),belt-.035,z],[s*(w+.012),sill+.12,z+.07],.012,m.iron)
      rod([s*sw,belt+.035,cabFront+.14],[s*sw,belt+.035,rear-.06],.018,m.alloy)
      box(s*(w+.024),belt-.105,split-.20,.05,.045,.19,m.iron)
      rod([s*sw,belt+.04,cabFront+.21],[s*(w+.09),belt+.13,cabFront+.21],.019,trim)
      box(s*(w+.10),belt+.15,cabFront+.22,.09,.11,.17,trim)
    }
    seat(s*w*.44,belt-.26,cabFront+(rear-cabFront)*.38,.48)
  }
  if(wear!==2) pane([[-sw,belt,cabFront],[sw,belt,cabFront],[rw,top-.08,roofFront],[-rw,top-.08,roofFront]])
  if(wear!==2 && !tug) {
    for(const s of [-1,1])rod([s*w*.67,belt+.035,cabFront-.012],[s*w*.24,belt+.12,cabFront+.027],.014,m.dark)
    if(wear===1) {
      const crack=(u:number,v:number):Point=>[u,belt+v*(top-.08-belt),cabFront+(roofFront-cabFront)*v-.009]
      for(const [u,v] of [[.18,.64],[.57,.85],[.71,.49],[.36,.29]])rod(crack(.39,.54),crack(u,v),.006,m.ivory)
    }
  }
  if(!tug)pane([[sw,belt,rear],[-sw,belt,rear],[-rw,top-.08,roofEnd],[rw,top-.08,roofEnd]])
  rounded(0,top-.05,(roofEnd+roofFront)/2,rw*2+.095,.12,roofEnd-roofFront+.14,.055,body)
  if(wear===1 && !delivery && !tug) {
    const hood=(cabFront-front)*.77
    box(0,belt+.04,front+hood*.64,sw*1.75,.035,hood,m.dark)
    box(0,belt+.23,front+hood*.67,sw*1.78,.07,hood,body).rotation.x=.49
  }
  if(cargo) {
    const bedStart=rear+.15,bedLen=end-bedStart
    box(0,belt+.018,(bedStart+end)/2,width*.89,.06,bedLen,m.iron)
    for(const s of [-1,1]) {
      for(let j=0;j<(large?3:2);j++)
        box(s*w*.93,belt+.12+j*.18,bedStart+bedLen/2,.085,.16,bedLen,large?m.fabric:body)
      for(const z of [bedStart+.06,bedStart+bedLen*.5,end-.06])
        box(s*w*.98,belt+.23,z,.055,large?.58:.40,.085,m.iron)
    }
    box(0,belt+.16,end-.01,width*.94,.34,.085,body)
  }
  for(const s of [-1,1])for(const z of [-l*.61,l*.60,...(large?[l*.29]:[])]) {
    const stripped=wear===2 && s===-1 && z<0, flat=wear===1 && s===1 && z>0
    const x=s*(w-.105), y=radius*(flat?.82:1)
    if(!stripped) {
      const tire=rod([x-.135,y,z],[x+.135,y,z],radius,m.rubber,hull,radius,18)
      if(flat)tire.scale.x=.84
    }
    const face=s*(w+.046)
    rod([x,y,z],[face,y,z],radius*.57,stripped?m.iron:m.alloy,hull,radius*.56,14)
    for(let n=0;n<5;n++) {
      const a=n*Math.PI*2/5
      box(face+s*.009,y+Math.sin(a)*radius*.32,z+Math.cos(a)*radius*.32,.023,.04,.044,m.iron)
    }
    if(stripped)box(x,.115,z,.40,.23,.46,m.fabric)
  }
  for(let i=-3;i<=3;i++)box(i*.103,belt-.21,front-.025,.045,.123,.027,trim)
  box(0,sill+.11,end+.045,.43,.12,.025,m.ivory)
  const pieces:T.BufferGeometry[]=[], silhouette:T.BufferGeometry[]=[]
  for(const part of hull.children as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>[]) {
    part.updateMatrix()
    const geometry=part.geometry.index?part.geometry.toNonIndexed():part.geometry
    geometry.applyMatrix4(part.matrix)
    const mat=part.material, color=mat===m.glass?new T.Color('#526d70'):mat.color
    const colors=[],masks=[]
    for(let i=0;i<geometry.attributes.position.count;i++){colors.push(color.r,color.g,color.b);masks.push(mat===body?1:0)}
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    geometry.setAttribute('paintMask',new T.Float32BufferAttribute(masks,1))
    pieces.push(geometry)
    geometry.computeBoundingBox()
    const extent=geometry.boundingBox!.getSize(new T.Vector3()).toArray().sort((a,b)=>b-a)
    if(extent[0]*extent[1]>.14)silhouette.push(geometry)
  }
  const result={near:mergeGeometries(pieces),far:mergeGeometries(silhouette)}
  for(const g of pieces)g.dispose()
  body.dispose()
  return result
}
