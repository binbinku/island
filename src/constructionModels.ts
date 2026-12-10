import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { apothem, doorHeight, doorWidth, foundation, foundationDepth, platform, rise, side, triangular, type Part } from './constructionRules'

const palette=[
  ['#756044','#aa8759','#8d714e','#c8ad7a','#594731'],
  ['#78583f','#977251','#8b6745','#ac8560','#5a493b'],
  ['#787970','#8b887d','#99948a','#797d79','#625f59'],
  ['#596969','#7c6555','#71817c','#8d7362','#424b49'],
]
const cache=new Map<string,T.BufferGeometry>()
const materials=palette.map((_,grade)=>{
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:grade===3?.65:.95,metalness:grade===3?.48:0})
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vPiecePos;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvPiecePos=position;')
    const grain=grade<2?'vec3(18.,2.5,22.)':grade===2?'vec3(7.,7.,7.)':'vec3(5.,1.5,6.)'
    shader.fragmentShader=`varying vec3 vPiecePos;
      float grainHash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
      float grainNoise(vec3 p){vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(mix(grainHash(i),grainHash(i+vec3(1,0,0)),f.x),mix(grainHash(i+vec3(0,1,0)),grainHash(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(grainHash(i+vec3(0,0,1)),grainHash(i+vec3(1,0,1)),f.x),mix(grainHash(i+vec3(0,1,1)),grainHash(i+1.),f.x),f.y),f.z);}
      `+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        float wear=grainNoise(vPiecePos*${grain}); diffuseColor.rgb*=.69+.45*wear+.18*grainNoise(vPiecePos*41.);
        ${grade===1?`vec2 board=vec2(vPiecePos.x+vPiecePos.z,vPiecePos.y);
          float rings=sin(board.x*207.+6.*grainNoise(vec3(board*vec2(4.5,1.8),.7))+1.8*sin(board.y*7.));
          diffuseColor.rgb*=.87+.13*smoothstep(-.93,.3,rings);`:''}
        ${grade===3?`float rust=smoothstep(.56,.87,wear+.10*grainNoise(vPiecePos*57.));
          diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.25,.60,.36),rust*.85);`:''}
      `)
  }
  mat.customProgramCacheKey=()=>String(grade)
  return mat
})

export function pieceMesh(kind:Part,grade:number,variant:number) {
  const key=[kind,grade,variant%3].join('/')
  let geometry=cache.get(key)
  if(!geometry){geometry=makeGeometry(kind,grade,variant%3);cache.set(key,geometry)}
  const mesh=new T.Mesh(geometry,materials[grade])
  mesh.castShadow=mesh.receiveShadow=true
  return mesh
}

function makeGeometry(kind:Part,g:number,variant:number) {
  const pieces:T.BufferGeometry[]=[], colors=palette[g]
  let seed=173+variant*241+g*367
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296
  const tint=()=>colors[Math.floor(random()*4)]
  const v=(x:number,y:number,z:number)=>new T.Vector3(x,y,z)
  function add(src:T.BufferGeometry,color:string) {
    const geo=src.index?src.toNonIndexed():src
    geo.deleteAttribute('uv')
    const col=new T.Color(color),buffer=new Float32Array(geo.attributes.position.count*3)
    for(let i=0;i<buffer.length;i+=3)col.toArray(buffer,i)
    geo.setAttribute('color',new T.BufferAttribute(buffer,3));pieces.push(geo)
  }
  function box(x:number,y:number,z:number,w:number,h:number,d:number,color=tint()){
    add(new T.BoxGeometry(w,h,d).translate(x,y,z),color)
  }
  function member(a:T.Vector3,b:T.Vector3,w:number,d:number,color:string,round=false){
    const axis=b.clone().sub(a),len=axis.length()
    const geo=round?new T.CylinderGeometry(w*.43,w*.53,len,7):new T.BoxGeometry(w,len,d)
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(v(0,1,0),axis.normalize()))
    add(geo.translate((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2),color)
  }
  function ties(x:number,y:number,z:number,r:number) {
    for(let i=-1;i<=1;i++)
      add(new T.TorusGeometry(r,.012,4,9).rotateX(Math.PI/2+i*.11).translate(x,y+i*.021,z),'#bfaa78')
  }
  function rock(x:number,y:number,z:number,w:number,h:number,d:number){
    // Chipped edges keep individual courses readable, including in silhouette.
    const a=w/2,b=d/2,cut=Math.min(w,d)*(.09+random()*.12)
    const outline=[[-a+cut,-b],[a-cut*.8,-b],[a,-b+cut],[a,b-cut],[a-cut,b],[-a+cut,b],[-a,b-cut],[-a,-b+cut*.7]]
    const ring=(scale:number,dy:number)=>outline.map(([xx,zz])=>v(x+xx*scale,y+dy+(random()-.5)*h*.055,z+zz*scale))
    const rings=[ring(.91,-h/2),ring(1,-h*.32),ring(.995,h*.33),ring(.91,h/2)]
    const coords:number[]=[]
    function face(a:T.Vector3,b:T.Vector3,c:T.Vector3){coords.push(...a.toArray(),...b.toArray(),...c.toArray())}
    for(let j=0;j<3;j++)for(let i=0;i<8;i++){
      const k=(i+1)%8,l=rings[j],u=rings[j+1]
      face(l[i],u[i],l[k]);face(l[k],u[i],u[k])
    }
    for(let i=1;i<7;i++){face(rings[3][0],rings[3][i+1],rings[3][i]);face(rings[0][0],rings[0][i],rings[0][i+1])}
    const geo=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(coords,3))
    geo.computeVertexNormals();add(geo,tint())
  }
  function panel(x:number,y:number,w:number,h:number,depth=.16) {
    if(g===0){
      const n=Math.max(2,Math.round(w/.12))
      for(let i=0;i<n;i++){
        const bx=x-w/2+(i+.5)*w/n,lean=(random()-.5)*.075
        member(v(bx,y,0),v(bx+lean,y+h,0),.074+random()*.04,.08,tint(),true)
      }
      for(let row=0;row<Math.floor(h/.14);row++){
        let a=v(x-w/2,y+.08+row*.14,.045)
        for(let i=1;i<=4;i++){
          const b=v(x-w/2+w*i/4,y+.08+row*.14+(random()-.5)*.045,(i+row)%2?.055:-.050)
          member(a,b,.023+random()*.014,.03,colors[(i+row)%3],true);a=b
        }
      }
      for(const t of [.10,.51,.89]){
        member(v(x-w/2,y+h*t,-.045),v(x+w/2,y+h*t+.025,-.045),.09,.09,colors[0],true)
        for(const dx of [-.4,0,.4])ties(x+w*dx,y+h*t,0,.06)
      }
      member(v(x-w*.46,y+.04,.055),v(x+w*.46,y+h-.04,.055),.105,.1,colors[1],true)
    }else if(g===1){
      const n=Math.max(2,Math.round(w/.23))
      for(let i=0;i<n;i++){
        const bx=x-w/2+(i+.5)*w/n, cut=h*(.26+random()*.52)
        box(bx,y+cut/2,0,w/n-.009,cut-.007,depth+random()*.018)
        box(bx,y+(h+cut)/2,0,w/n-.009,h-cut-.007,depth)
      }
      for(const t of [.13,.84])box(x,y+t*h,.09,w,.124,.07,colors[4])
      member(v(x-w*.44,y+.11,-.095),v(x+w*.44,y+h-.11,-.095),.13,.06,colors[1])
      for(const sx of [-.42,.42])for(const t of [.13,.84])box(x+sx*w,y+t*h,.13,.024,.024,.012,'#423f37')
    }else if(g===2){
      box(x,y+h/2,0,w-.01,h-.012,depth*.80,'#555650')
      const rows=Math.max(1,Math.round(h/.33))
      for(let j=0;j<rows;j++){
        let left=-w/2
        while(left<w/2-.015){
          const width=Math.min(w/2-left,(left===-w/2 && j%2?.31:.55)+random()*.21)
          rock(x+left+width/2,y+(j+.5)*h/rows,0,Math.max(.012,width-.012),h/rows-.012,depth+.10+random()*.045)
          left+=width
        }
      }
    }else{
      const n=Math.max(1,Math.round(w/.85))
      for(let i=0;i<n;i++){
        const cx=x-w/2+(i+.5)*w/n
        box(cx,y+h/2,0,w/n-.008,h,.085,tint())
        for(let rib=0;rib<5;rib++)box(cx+(rib-2)*w/n/5,y+h/2,0,.039,h,.15,colors[2])
      }
      if(w>1.1 && h>1.1){
        const cx=x+w*(.15+random()*.10),cy=y+h*(.22+random()*.28)
        box(cx,cy,.088,.41,.29,.026,'#8d7059')
        for(const dx of [-.175,.175])for(const dy of [-.115,.115])box(cx+dx,cy+dy,.107,.025,.025,.018,'#b2a898')
      }
      for(const t of [.055,.94]){
        box(x,y+t*h,0,w,.09,.185,colors[4])
        const n=Math.max(2,Math.ceil(w/.36))
        for(let i=0;i<n;i++)for(const z of [-.10,.10])
          add(new T.CylinderGeometry(.018,.019,.018,6).rotateX(Math.PI/2).translate(x+w*((i+.5)/n-.5),y+t*h,z),'#acaaa0')
      }
    }
  }
  const h=side/2
  if(platform(kind)){
    const a=apothem(kind),tri=triangular(kind),z0=-a,z1=tri?2*a:h
    const half=(z:number)=>tri?h*Math.max(0,1-(z+a)/(3*a)):h
    // Clip each plank/stone course to the triangle instead of overhanging its sockets.
    function strip(from:number,to:number,left:number,right:number,top:number,depth:number,color:string){
      let poly=[[-half(from),from],[half(from),from],[half(to),to],[-half(to),to]]
      for(const [bound,sign] of [[left,1],[right,-1]]){
        const clipped:number[][]=[]
        for(let i=0;i<poly.length;i++){
          const p=poly[i],q=poly[(i+1)%poly.length],inside=(p[0]-bound)*sign>=0,next=(q[0]-bound)*sign>=0
          if(inside)clipped.push(p)
          if(inside!==next)clipped.push([bound,p[1]+(q[1]-p[1])*(bound-p[0])/(q[0]-p[0])])
        }
        poly=clipped
      }
      if(poly.length<3)return
      const shape=new T.Shape(poly.map(([x,z])=>new T.Vector2(x,z)))
      add(new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false}).rotateX(Math.PI/2).translate(0,top,0),color)
    }
    const deep=foundation(kind)?foundationDepth:.15
    strip(z0,z1,-h,h,-.07,foundation(kind) && g<2?.12:deep-.07,colors[4])
    const rows=g===0?24:g===1?14:g===2?8:6
    for(let i=0;i<rows;i++){
      const lo=z0+(z1-z0)*i/rows+.004, hi=z0+(z1-z0)*(i+1)/rows-.004
      const seam=g===2?(i%2?.32:-.21):g===1?(random()-.5)*2:0
      strip(lo,hi,-h,seam-.005,0,.081,tint());strip(lo,hi,seam+.005,h,0,.08,tint())
      if(g===3)strip(lo,lo+.025,-h,h,.014,.022,colors[2])
    }
    const corners=tri?[[-h,-a],[h,-a],[0,2*a]]:[[-h,-h],[h,-h],[h,h],[-h,h]]
    for(let i=0;i<corners.length;i++){
      const [x,z]=corners[i],[xx,zz]=corners[(i+1)%corners.length]
      member(v(x,-.084,z),v(xx,-.084,zz),.12,.13,colors[1],g===0)
      if(foundation(kind)){
        if(g===2){
          for(let n=0;n<5;n++){
            const t=(n+.5)/5,p=v(x+(xx-x)*t,-deep/2-.035,z+(zz-z)*t)
            const before=pieces.length;rock(0,0,0,.59,deep-.09,.25)
            pieces[before].rotateY(Math.atan2(z-zz,xx-x)).translate(p.x,p.y,p.z)
          }
          continue
        }
        if(g<2){
          member(v(x,-deep+.08,z),v((x+xx)/2,-.09,(z+zz)/2),.09,.09,colors[1],g===0)
          member(v((x+xx)/2,-.09,(z+zz)/2),v(xx,-deep+.08,zz),.09,.09,colors[1],g===0)
        }
        for(let n=0;n<5;n++){
          const t=(n+.5)/5,cx=x+(xx-x)*t,cz=z+(zz-z)*t
          member(v(cx,-deep,cz),v(cx,-.065,cz),g===2?.50:.11,g===2?.22:.11,tint(),g===0)
        }
        member(v(x,-deep+.05,z),v(xx,-deep+.05,zz),.10,.10,colors[0],g===0)
      }
    }
  }else if(kind==='wall')panel(0,0,side,rise)
  else if(kind==='frame'){
    const w=(side-doorWidth)/2
    for(const s of [-1,1])panel(s*(side-w)/2,0,w,doorHeight)
    panel(0,doorHeight,side,rise-doorHeight)
    box(0,doorHeight+.045,0,doorWidth+.19,.09,.26,colors[4])
  }else if(kind==='door'){
    // The stone-tier gate uses a timber leaf and forged straps.
    if(g===2){
      for(let i=0;i<7;i++)box((i-3)*doorWidth/7,doorHeight/2,0,doorWidth/7-.013,doorHeight-.025,.14,i%2?'#755d47':'#65513f')
    }else panel(0,.012,doorWidth-.035,doorHeight-.024,.10)
    if(g===1 || g===2){
      member(v(-doorWidth*.42,.36,.097),v(doorWidth*.42,doorHeight-.34,.097),.135,.055,'#766044')
      for(const side of [-1,1])box(side*(doorWidth/2-.045),doorHeight/2,0,.062,doorHeight-.045,.19,'#534a3c')
    }
    for(const t of [.18,.80]){
      box(-doorWidth*.22,doorHeight*t,.12,doorWidth*.53,.072,.037,'#4c504b')
      add(new T.CylinderGeometry(.043,.043,.15,9).translate(-doorWidth*.46,doorHeight*t,.12),'#68675e')
    }
    for(const s of [-1,1]){
      box(.44,1.02,s*.123,.10,.19,.03,'#4a4941')
      box(.39,1.05,s*.157,.17,.035,.06,'#b8a17b')
    }
  }else{
    const n=15
    for(let i=0;i<n;i++){
      const z=h-(i+.5)*side/n,y=(i+1)*rise/n
      if(g===0){
        for(const dz of [-.053,.052])member(v(-1.44,y-.045,z+dz),v(1.44,y-.045,z+dz),.109,.11,tint(),true)
      }else box(0,y-.06,z,side-.12,.12,side/n+.012)
      if(g===1)for(const dx of [-1.29,1.29])box(dx,y+.004,z,.023,.009,.023,'#493e32')
      if(g===2)box(0,y-.145,z-.012,side-.18,.17,side/n-.025,colors[4])
      if(g===3)for(const dx of [-.85,0,.85])box(dx,y+.005,z,.51,.009,.024,colors[2])
    }
    for(const x of [-1.36,1.36]){
      member(v(x,-.08,h),v(x,rise-.08,-h),.13,.17,colors[4],g===0)
      for(const t of [.04,.5,.96])member(v(x,rise*t,h-side*t),v(x,rise*t+.72,h-side*t),.065,.07,colors[0],g===0)
      member(v(x,.72,h),v(x,rise+.72,-h),.07,.075,colors[1],g===0)
    }
  }
  return mergeGeometries(pieces)!
}
