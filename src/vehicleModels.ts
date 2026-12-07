import * as T from 'three'
import { workshop, type Point, type Workshop } from './vehicleWorkshop'
import { carLights, helicopterLights } from './vehicleLights'

// Local +Y is up and -Z is forward. The four wheel pivots match the Rapier suspension.
function trailWheel(w:Workshop,side:number,group:T.Group) {
  const {mesh,rod,box,paint:m}=w
  const profile=[[.19,-.13],[.29,-.137],[.36,-.116],[.40,-.088],[.403,.088],
    [.36,.116],[.29,.137],[.19,.13],[.19,-.13]]
  mesh(new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),28),m.rubber,0,0,0,group).rotation.z=Math.PI/2
  for(let i=0;i<24;i++) for(const shoulder of [-1,1]) {
    const angle=2*Math.PI*(i+shoulder*.17)/24
    const tread=box(shoulder*.075,.402*Math.cos(angle),.402*Math.sin(angle),.14,.032,.071,m.tread,group)
    tread.rotation.set(angle,shoulder*.33,0,'XYZ')
  }
  rod([-.13,0,0],[.13,0,0],.226,m.alloy,group,.226,24)
  const face=side*.14
  rod([side*.13,0,0],[face,0,0],.185,m.iron,group,.185,24)
  rod([face,0,0],[side*.17,0,0],.093,m.alloy,group,.073,12)
  for(let i=0;i<6;i++) {
    const a=i*Math.PI/3,y=Math.cos(a),z=Math.sin(a)
    rod([face,y*.123,z*.123],[side*.153,y*.123,z*.123],.018,m.ivory,group,.018,6)
    rod([face,y*.163,z*.163],[side*.144,y*.163,z*.163],.026,m.dark,group,.026,8)
  }
}

function buildCar() {
  const w=workshop()
  const {hull,paint:m,box,rounded,rod,rail,mesh,skin,shell,seat}=w
  shell([[-1.57,.61,.53,.88],[-1.37,.71,.49,1.00],[-.57,.73,.49,1.07],
    [-.34,.70,.48,.69],[.80,.70,.48,.72],[1.14,.74,.51,.96],[1.48,.70,.57,.96]],m.teal)
  shell([[-1.59,.60,.84,.93],[-1.32,.68,.91,1.035],[-.57,.68,.96,1.09]],m.teal)
  for(const z of [-1.06,1.09]) {
    rod([-.82,.405,z],[.82,.405,z],.058,m.iron)
    rounded(0,.405,z,.32,.25,.22,.075,m.iron)
  }
  rod([0,.41,-1.04],[0,.41,1.04],.046,m.alloy)
  // Recessed cargo tray with raised ribs and a latched field toolbox.
  rounded(0,.91,1.04,1.14,.14,.61,.045,m.dark)
  for(let i=-3;i<=3;i++) box(i*.13,.985,1.08,.035,.024,.48,m.iron)
  rounded(-.23,1.065,.99,.60,.18,.35,.025,m.ivory)
  box(-.23,1.105,.99,.608,.018,.358,m.iron)
  for(const x of [-.42,-.04]) box(x,1.085,1.175,.052,.07,.018,m.alloy)
  let wheelIndex=0
  for(const side of [-1,1]) {
    const x=side*.71
    for(const z of [-1.06,1.09]) {
      const wheel=new T.Group()
      wheel.name='wheel-'+wheelIndex++
      wheel.position.set(side*.84,.42,z)
      hull.add(wheel)
      trailWheel(w,side,wheel)
      const fender=shell([[z-.52,.15,.62,.69],[z-.36,.18,.86,.93],[z-.20,.19,.92,.99],
        [z+.22,.19,.92,.99],[z+.39,.18,.84,.91],[z+.50,.16,.63,.70]],m.teal)
      fender.position.x=side*.80
      box(side*.84,.50,z+.47,.30,.27,.045,m.rubber).rotation.x=-.12
      rod([side*.30,.43,z],[side*.74,.53,z],.037,m.iron)
      rod([side*.57,.46,z],[side*.69,.83,z+.09],.036,m.ochre)
      const coil:T.Vector3[]=[]
      for(let i=0;i<=40;i++) {
        const t=i/40, a=t*Math.PI*8
        coil.push(new T.Vector3(side*(.60+t*.075)+.051*Math.cos(a),.55+t*.23,z+.025+t*.06+.051*Math.sin(a)))
      }
      mesh(new T.TubeGeometry(new T.CatmullRomCurve3(coil),40,.010,5,false),m.iron)
    }
    rail([[x,.57,-1.34],[x,.64,-.68],[x,1.72,-.29],[x,1.76,.58],[x,1.00,1.09],[x,.74,1.34]],.048,m.dark)
    rail([[side*.70,.57,-.63],[side*.88,.48,-.48],[side*.88,.48,.60],[side*.70,.57,.79]],.035,m.alloy)
    // Half doors leave the seats and the frame visible through the open sides.
    const door=shell([[-.57,.043,.65,1.05],[-.38,.045,.62,1.06],[-.12,.045,.62,.90],
      [.34,.045,.62,.91],[.56,.045,.64,1.03],[.71,.045,.68,1.03]],m.teal)
    door.position.x=x
    rail([[x+side*.049,.94,-.50],[x+side*.049,.77,-.32],[x+side*.049,.77,.41]],.013,m.ivory)
    box(x+side*.052,.95,.49,.035,.037,.15,m.iron)
    rail([[x,1.17,-.48],[side*.89,1.22,-.48],[side*.93,1.32,-.51]],.018,m.iron)
    rounded(side*.94,1.35,-.51,.067,.145,.18,.023,m.iron)
    box(side*.94,1.35,-.412,.058,.118,.012,m.alloy)
    seat(side*.32,.77,.04,.48)
    box(side*.49,.79,-1.55,.26,.24,.10,m.iron)
    rod([side*.49,.805,-1.59],[side*.49,.805,-1.628],.108,m.ivory,hull,.104,20)
    rod([side*.49,.805,-1.627],[side*.49,.805,-1.637],.082,m.lamp,hull,.082,16)
    rounded(side*.675,.82,1.49,.20,.16,.077,.025,m.iron)
    box(side*.675,.846,1.535,.16,.061,.016,m.red)
    box(side*.631,.785,1.535,.066,.043,.016,m.amber)
    box(side*.712,.785,1.535,.074,.043,.016,m.white)
    rail([[side*.62,.62,-1.66],[side*.62,.76,-1.72],[side*.58,.96,-1.66]],.032,m.alloy)
  }
  rounded(0,.54,-1.61,1.82,.12,.16,.042,m.iron)
  rod([-.58,.96,-1.66],[.58,.96,-1.66],.03,m.alloy)
  rounded(0,.67,-1.65,.43,.17,.15,.035,m.dark)
  rod([-.13,.69,-1.74],[.13,.69,-1.74],.041,m.alloy)
  box(0,.795,-1.576,.65,.18,.034,m.dark)
  for(let i=-4;i<=4;i++) box(i*.068,.795,-1.599,.025,.15,.026,m.alloy)
  for(const x of [-.54,.54]) box(x,1.01,-1.27,.045,.025,.13,m.iron)
  for(const x of [-.37,.37]) {
    for(let i=0;i<5;i++) box(x,1.079-i*.0036,-.70-i*.052,.25,.018,.018,m.dark)
    box(x,1.086,-.61,.12,.024,.070,m.alloy)
  }
  // The screen rakes back to the front of the ivory hardtop.
  skin([[[-.68,1.075,-.58],[.68,1.075,-.58]],[[-.68,1.70,-.31],[.68,1.70,-.31]]],m.glass)
  rod([-.70,1.075,-.58],[.70,1.075,-.58],.038,m.dark)
  rod([0,1.075,-.58],[0,1.70,-.31],.018,m.dark)
  rail([[-.49,1.10,-.583],[-.28,1.31,-.492],[-.05,1.39,-.461]],.012,m.dark)
  rounded(0,1.045,-.465,1.27,.18,.20,.038,m.dark)
  for(const [x,r] of [[-.39,.066],[-.23,.052],[.11,.041]]) {
    rod([x,1.08,-.363],[x,1.08,-.349],r,m.ivory,hull,r,16)
    rod([x,1.08,-.347],[x+r*.49,1.08+r*.34,-.346],.007,m.iron)
  }
  rod([-.32,1.08,-.40],[-.32,1.13,-.20],.03,m.iron)
  const steering=mesh(new T.TorusGeometry(.15,.019,8,24),m.rubber,-.32,1.13,-.20)
  steering.rotation.x=-.32
  rod([-.46,1.14,-.20],[-.18,1.14,-.20],.013,m.alloy)
  rod([.02,.71,-.13],[.035,.96,-.08],.012,m.alloy)
  rounded(.035,.97,-.08,.045,.045,.045,.011,m.dark)
  rounded(0,1.75,.14,1.54,.105,1.18,.045,m.ivory)
  for(const x of [-.62,.62]) {
    rail([[x,1.79,-.32],[x,1.91,-.27],[x,1.91,.62],[x,1.79,.66]],.021,m.iron)
  }
  for(const z of [-.25,.18,.59]) rod([-.63,1.85,z],[.63,1.85,z],.018,m.iron)
  rounded(0,1.93,.32,.88,.16,.39,.054,m.fabric)
  for(const x of [-.28,.28]) rail([[x,1.85,.10],[x,2.016,.15],[x,2.016,.49],[x,1.85,.54]],.018,m.dark)
  for(const x of [-.28,.28]) box(x,1.94,.522,.055,.052,.018,m.alloy)

  box(0,.83,1.43,1.37,.32,.11,m.teal)
  rounded(0,.54,1.50,1.68,.12,.14,.035,m.iron)
  const spare=new T.Group()
  spare.position.set(-.17,1.03,1.59)
  spare.rotation.y=-Math.PI/2
  spare.scale.setScalar(.93)
  // The spare is fixed, so its parts can batch with the tailgate.
  trailWheel(w,1,spare)
  spare.updateMatrix()
  for(const part of [...spare.children]) {part.applyMatrix4(spare.matrix);hull.add(part)}
  rounded(.46,.99,1.57,.30,.49,.19,.044,m.ochre)
  rail([[.39,1.22,1.57],[.39,1.29,1.57],[.53,1.29,1.57],[.53,1.22,1.57]],.022,m.iron)
  for(const sign of [-1,1]) rod([.46+sign*.105,.83,1.669],[.46-sign*.105,1.13,1.669],.015,m.ochre)
  box(.46,1.00,1.674,.31,.045,.014,m.dark)
  return w.finish()
}

let carTemplate:T.Group|undefined
export function scoutCar() {
  const hull=(carTemplate??=buildCar()).clone()
  const wheels=Array.from({length:4},(_,i)=>hull.getObjectByName('wheel-'+i) as T.Group)
  return {hull,wheels,updateLights:carLights(hull)}
}

function buildHelicopter() {
  const w=workshop()
  const {hull,paint:m,box,rounded,rod,rail,skin,shell,seat}=w
  // Longitudinal stations give the cabin a rounded nose and a narrowing keel.
  shell([[-1.49,.15,.98,1.09],[-1.38,.35,.81,1.10],[-1.12,.54,.67,1.08],
    [-.59,.63,.52,1.04],[.16,.64,.53,1.04],[.64,.57,.68,1.12],[1.16,.36,.94,1.22]],m.orange)
  const glazing:Point[][]=[]
  const canopyStations=[
    [-1.49,.15,1.08,1.14],[-1.36,.36,1.08,1.43],[-1.08,.55,1.06,1.74],
    [-.71,.625,1.04,1.95],[-.33,.64,1.035,2.025],[.12,.61,1.035,2.04],[.44,.55,1.05,1.95],
  ]
  for(const [z,width,sill,crown] of canopyStations) {
    const ring:Point[]=[]
    for(let i=0;i<=12;i++) {
      const a=i*Math.PI/12
      ring.push([width*Math.cos(a),sill+(crown-sill)*Math.sin(a)**.76,z])
    }
    glazing.push(ring)
  }
  skin(glazing,m.glass)
  // A curved centre mullion and the rear door posts follow the actual glazing.
  rail(glazing.map(ring=>ring[6]),.023,m.ivory)
  for(const i of [3,6]) rail(glazing[i],i===3?.018:.035,m.dark)
  for(const i of [0,12]) rail(glazing.map(ring=>ring[i]),.027,m.ivory)
  seat(0,.81,-.32,.49)
  rounded(0,1.10,-.97,.66,.22,.24,.065,m.dark).rotation.x=-.25
  for(const [x,y,r] of [[-.15,1.15,.069],[.015,1.16,.058],[.16,1.15,.048]]) {
    rod([x,y,-.86],[x,y,-.83],r,m.ivory,hull,r,16)
    rod([x,y,-.828],[x+.019,y+.027,-.828],.006,m.iron)
  }
  rail([[0,.72,-.65],[0,.90,-.67],[.03,1.10,-.59]],.023,m.iron)
  rod([-.055,1.10,-.59],[.10,1.10,-.59],.028,m.dark)
  shell([[.42,.54,.79,1.94],[.61,.55,.84,1.93],[.94,.46,.91,1.78],[1.29,.27,1.11,1.62]],m.ivory)
  rounded(0,1.934,.63,.44,.13,.32,.045,m.iron)
  for(let i=-3;i<=3;i++) box(i*.050,1.985,.63,.025,.036,.29,m.alloy)
  // Landing lamp is inset under the nose, ahead of the curved lower glazing.
  rod([0,.92,-1.39],[0,.918,-1.465],.081,m.iron,hull,.087,18)
  rod([0,.918,-1.465],[0,.916,-1.476],.066,m.lamp,hull,.066,18)
  for(const s of [-1,1]) {
    const x=s*.75
    rail([[x,.31,-1.48],[x,.16,-1.30],[x,.105,-1.08],[x,.105,1.15],[x,.17,1.30]],.064,m.alloy)
    for(const z of [-.79,.76]) {
      rail([[x,.14,z],[s*.64,.20,z],[s*.46,.57,z+.055],[s*.34,.66,z+.09]],.046,m.iron)
    }
    rail([[s*.57,.84,-.60],[s*.76,.59,-.56],[s*.76,.59,.09],[s*.61,.84,.14]],.021,m.alloy)
    rail([[s*.625,1.02,-.69],[s*.60,.83,-.60],[s*.61,.75,-.35],[s*.615,.76,.11],
      [s*.62,.83,.29],[s*.56,1.055,.43]],.012,m.dark)
    rod([s*.625,1.07,.04],[s*.61,1.07,.17],.021,m.iron)
    const stripe:Point[][]=[
      [[s*.365,.989,-1.36],[s*.365,1.026,-1.36]],
      [[s*.549,.981,-1.12],[s*.549,1.018,-1.12]],
      [[s*.634,.946,-.59],[s*.634,.983,-.59]],
      [[s*.646,.944,.16],[s*.646,.981,.16]],
      [[s*.575,1.00,.62],[s*.575,1.037,.62]],
    ]
    skin(s>0?stripe:stripe.map(row=>row.reverse()),m.ivory)
    rounded(s*.51,1.56,.71,.077,.32,.36,.035,m.iron)
    for(let i=0;i<5;i++) box(s*.552,1.445+i*.054,.71,.022,.019,.29,m.alloy).rotation.z=s*.20
    const a:Point=[s*.29,1.56,1.06], b:Point=[s*.31,1.70,1.38]
    rod(a,b,.083,m.iron,hull,.096,16)
    rod(b,[s*.312,1.704,1.390],.077,m.dark,hull,.077,16)
  }
  // A banded, tapered tail boom terminates in a swept fin and a tailplane.
  shell([[1.03,.25,1.18,1.62],[1.44,.19,1.26,1.63],[2.33,.13,1.34,1.62]],m.orange)
  shell([[2.33,.13,1.34,1.62],[2.55,.12,1.36,1.62]],m.ivory)
  shell([[2.55,.12,1.36,1.62],[3.30,.083,1.42,1.62],[3.83,.065,1.46,1.65]],m.orange)
  rail([[0,1.69,1.15],[0,1.654,1.48],[0,1.644,2.55],[0,1.644,3.29],[0,1.69,3.56]],.022,m.iron)
  shell([[3.22,.06,1.49,1.59],[3.63,.064,1.40,2.14],[3.84,.052,1.20,2.27],
    [3.98,.026,1.14,2.24]],m.ivory)
  shell([[3.63,.066,2.125,2.14],[3.84,.054,2.11,2.28],[3.98,.028,2.10,2.25]],m.orange)
  shell([[2.86,.17,1.52,1.57],[3.03,.69,1.50,1.56],[3.24,.65,1.50,1.54]],m.ivory)
  for(const s of [-1,1]) {
    box(s*.63,1.55,3.13,.10,.055,.21,m.orange)
    rounded(s*.65,1.07,-.04,.055,.065,.11,.018,s<0?m.red:m.green)
  }
  rounded(0,2.19,3.979,.06,.07,.038,.014,m.white)
  rod([0,1.70,.21],[0,2.47,.18],.064,m.alloy)
  rod([0,1.93,.20],[0,2.13,.19],.15,m.iron,hull,.11,16)
  rod([0,2.23,.18],[0,2.29,.18],.14,m.alloy,hull,.14,16)
  for(const s of [-1,1]) rod([s*.14,2.04,.17],[s*.094,2.42,.17],.014,m.iron)
  const rotor=new T.Group(),tail=new T.Group()
  rotor.name='main-rotor'; rotor.position.set(0,2.52,.18)
  tail.name='tail-rotor'; tail.position.set(.14,1.65,3.72)
  hull.add(rotor,tail)
  // Offset the leading edge at the tip so each blade has a visible swept profile.
  for(let i=0;i<3;i++) {
    const blade=new T.Group()
    blade.rotation.y=i*2*Math.PI/3
    rod([0,0,0],[.32,0,0],.042,m.alloy,blade)
    rod([.13,-.08,-.07],[.32,0,-.06],.016,m.alloy,blade)
    const section=(x:number,y:number,lead:number,trail:number):Point[]=>[
      [x,y-.019,lead],[x,y+.021,lead],[x,y+.006,trail],[x,y-.007,trail],
    ]
    const tip=section(3.18,.029,-.083,.10)
    skin([section(.27,0,-.075,.075),section(.47,0,-.13,.12),section(2.99,.02,-.12,.09),tip],m.iron,true,blade)
    skin([tip,section(3.43,.04,-.02,.11)],m.ochre,true,blade)
    rod([.25,-.032,0],[.25,.047,0],.052,m.dark,blade)
    // Rotation about X keeps the tail rotor in the vertical YZ plane.
    const a=i*2*Math.PI/3, dy=Math.cos(a), dz=Math.sin(a)
    const paddle=rounded(0,.26*dy,.26*dz,.032,.45,.115,.012,m.iron,tail)
    paddle.rotation.x=a
    box(0,.455*dy,.455*dz,.035,.070,.11,m.ivory,tail).rotation.x=a
    blade.updateMatrix()
    for(const part of [...blade.children]) {part.applyMatrix4(blade.matrix);rotor.add(part)}
  }
  rod([0,-.085,0],[0,.054,0],.115,m.iron,rotor,.105,16)
  rod([-.02,0,0],[.09,0,0],.069,m.alloy,tail,.047,12)
  return w.finish()
}

let heliTemplate:T.Group|undefined
export function scoutHelicopter() {
  const hull=(heliTemplate??=buildHelicopter()).clone()
  const rotor=hull.getObjectByName('main-rotor') as T.Group
  const tail=hull.getObjectByName('tail-rotor') as T.Group
  return {hull,rotor,tail,updateLights:helicopterLights(hull)}
}
