import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// All bind-pose measurements are in metres, with the character facing -Z.
export const upperArmLength = 0.302
export const forearmLength = 0.256
type Section = [height: number, halfWidth: number, depth: number, centerZ?: number]
type Surface = (p: T.Vector3, angle: number, row: number) => void

function rings(rows: Section[], sides = 32, sculpt?: Surface) {
  const vertices: number[] = [], uv: number[] = [], faces: number[] = []
  const p = new T.Vector3()
  rows.forEach(([y, width, depth, z = 0], row) => {
    for (let i = 0; i <= sides; i++) {
      const a = (i % sides) * Math.PI * 2 / sides
      p.set(width * Math.sin(a), y, z - depth * Math.cos(a))
      sculpt?.(p, a, row)
      vertices.push(p.x, p.y, p.z)
      uv.push(i / sides, (y - rows[0][0]) / (rows[rows.length - 1][0] - rows[0][0]))
      if (!row || !i) continue
      const d = row * (sides + 1) + i, b = d - sides - 1
      faces.push(b - 1, d - 1, b, b, d - 1, d)
    }
  })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(faces)
  g.computeVertexNormals()
  // The duplicated UV seam shares a surface normal.
  const n = g.getAttribute('normal'), other = new T.Vector3()
  for (let start = 0; start < n.count; start += sides + 1) {
    p.fromBufferAttribute(n, start).add(other.fromBufferAttribute(n, start + sides)).normalize()
    n.setXYZ(start, p.x, p.y, p.z)
    n.setXYZ(start + sides, p.x, p.y, p.z)
  }
  return g
}

function linenWeave() {
  const size = 64, data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const thread = ((x >> 2) + (y >> 2)) % 2 ? x : y
    const shade = 228 + 12 * Math.sin(thread * Math.PI / 2) + 5 * Math.sin((x * 3 + y) * Math.PI / 16)
    data.set([shade, shade, shade, 255], (y * size + x) * 4)
  }
  const map = new T.DataTexture(data, size, size)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.set(10, 5)
  map.generateMipmaps = true
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.colorSpace = T.SRGBColorSpace
  map.needsUpdate = true
  return map
}

const material = (color: number, roughness = 0.8) => new T.MeshStandardMaterial({ color, roughness })
function joint(parent: T.Object3D, x: number, y: number, z: number) {
  const bone = new T.Bone()
  bone.position.set(x, y, z)
  parent.add(bone)
  return bone
}

function createArm(side: number, skin: T.Material, shoulder:T.Bone, elbow:T.Bone, wrist:T.Bone) {
  const hand = new T.Group()
  wrist.add(hand)
  hand.rotation.x=-Math.PI/2
  const wristBlend=joint(elbow,0,-forearmLength,0)
  const palm = joint(hand,0,0,0)
  const knuckles = joint(palm,0,0,-.076)
  const middle = joint(knuckles,0,0,-.033), tips = joint(middle,0,0,-.025)
  const thumb = joint(palm,-side*.027,-.006,-.028), thumbTip = joint(thumb,0,0,-.037)
  const bones = [palm,knuckles,middle,tips,thumb,thumbTip,shoulder,elbow,wristBlend]
  // One surface runs from shoulder to fingertips. Distances along it are
  // measured from the wrist, with the forearm on the negative side.
  const armRows:Section[]=[
    [-.624,.001,.001],[-.622,.016,.018],[-.599,.048,.05],[-.566,.064,.07],
    [-.527,.066,.072],[-.480,.056,.06],[-.428,.053,.055],[-.368,.054,.054,.004],
    [-.308,.045,.044],[-.271,.040,.039,-.003],[-.249,.039,.038,-.004],
    [-.215,.048,.043],[-.172,.052,.047],[-.118,.044,.041],[-.058,.034,.032],
    [-.039,.032,.031],[-.024,.031,.030],[-.013,.030,.030],
  ]
  const palmRows: Section[] = [
    [-.008,.0296,.0296],[0,.030,.030],[.006,.031,.0295],[.014,.036,.027],
    [.029,.041,.028],[.044,.045,.027],[.059,.046,.024],[.071,.045,.022],
    [.078,.045,.0195],[.085,.0445,.017],[.096,.044,.014],[.104,.043,.013],
    [.11,.0425,.0135],[.117,.042,.012],[.128,.041,.0105],[.135,.04,.011],
    [.141,.04,.010],[.149,.038,.009],[.154,.036,.0065],[.157,.034,.0007],
  ]
  const pad = rings([...armRows,...palmRows],72,(p,a,row)=>{
    if (row<armRows.length) return
    const dist=p.y, [ ,w,h ]=palmRows[row-armRows.length]
    const s=Math.sin(a), c=Math.cos(a)
    const palmShape=T.MathUtils.smoothstep(dist,0,.023)
    const u=side*Math.sign(s)*Math.pow(Math.abs(s),1-.25*palmShape)
    p.x=side*w*u
    const fingers=T.MathUtils.smootherstep(dist,.059,.128)
    // Shallow grooves divide the curled edge without separating the fingers.
    const groove=Math.max(...[-.5,0,.5].map(v=>Math.exp(-((u-v)**2)/.003)))
    p.z=-h*Math.sign(c)*Math.pow(Math.abs(c),1-.42*palmShape)*(1-.30*fingers*groove)
    const padOfThumb=Math.exp(-((u+.52)**2/.14+(dist-.039)**2/.00045))
    p.z-=Math.max(c,0)*.007*padOfThumb
    const tipShape=.012*u*u+.006*u+.004*groove
    p.y-=fingers*tipShape
  }).rotateX(-Math.PI/2)
  const digit=rings([[-.012,.009,.011],[0,.016,.018],[.013,.016,.016],
    [.026,.014,.013],[.034,.0125,.0125],[.039,.012,.012],[.046,.011,.011],
    [.056,.0105,.0095],[.064,.009,.008],[.069,.006,.005],[.071,.001,.001]],24)
    .rotateX(-Math.PI/2).translate(thumb.position.x,thumb.position.y,thumb.position.z)
  function weight(g:T.BufferGeometry, joints:T.Bone[], blends:[number,number][]) {
    const pos=g.getAttribute('position'), indices: number[]=[], weights: number[]=[]
    const chain=joints.map(bone=>bones.indexOf(bone))
    for(let i=0;i<pos.count;i++) {
      const distance=-pos.getZ(i)
      let segment=0
      while(segment<blends.length-1 && distance>blends[segment][1])segment++
      const [start,end]=blends[segment]
      const t=T.MathUtils.smoothstep(distance,start,end)
      indices.push(chain[segment],chain[segment+1],0,0)
      weights.push(1-t,t,0,0)
    }
    g.setAttribute('skinIndex',new T.Uint16BufferAttribute(indices,4))
    g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
  }
  weight(pad,[shoulder,elbow,wristBlend,palm,knuckles,middle,tips],[
    [-forearmLength-.08,-forearmLength+.04],[-.05,0],[0,.029],[.065,.087],[.098,.120],[.123,.145],
  ])
  weight(digit,[palm,thumb,thumbTip],[[.017,.039],[.054,.076]])
  const mesh=new T.SkinnedMesh(mergeGeometries([pad,digit])!,skin)
  hand.add(mesh)
  shoulder.updateWorldMatrix(true,true)
  mesh.bind(new T.Skeleton(bones),mesh.matrixWorld)
  mesh.frustumCulled=false
  mesh.castShadow=mesh.receiveShadow=true
  function poseHand(amount: number) {
    // The intermediate rotation preserves wrist thickness as the palm turns.
    wristBlend.quaternion.identity().slerp(wrist.quaternion,.5)
    knuckles.rotation.x=-T.MathUtils.lerp(.10,1.36,amount)
    middle.rotation.x=-T.MathUtils.lerp(.17,1.55,amount)
    tips.rotation.x=-T.MathUtils.lerp(.12,.99,amount)
    thumb.rotation.set(-.26-.18*amount,side*(.96-1.38*amount),-side*.15,'YXZ')
    thumbTip.rotation.set(-.12-.40*amount,-side*.48*amount,0,'YXZ')
  }
  return {hand,poseHand}
}

export function createHumanModel() {
  const root = new T.Group(), head = new T.Group()
  root.add(head)
  const skin = material(0xb97e5f, 0.69), lip = material(0x965f50)
  const hair = material(0x362920), eye = material(0x493a2e)
  const cloth = new T.MeshStandardMaterial({color: 0xd8c6a1, map: linenWeave(), roughness: 0.97, side: T.DoubleSide})
  const trim = cloth.clone()
  trim.color.setHex(0xbca987)
  cloth.vertexColors = true

  // Bake rigid details per joint and material.
  const rigid = new Map<T.Object3D, Map<T.Material, T.BufferGeometry[]>>()
  function part(parent: T.Object3D, mat: T.Material, geometry: T.BufferGeometry) {
    let groups = rigid.get(parent)
    if (!groups) rigid.set(parent, groups = new Map())
    if (!groups.has(mat)) groups.set(mat, [])
    groups.get(mat)!.push(geometry)
  }
  function oval(parent: T.Object3D, mat: T.Material, x: number, y: number, z: number,
    w: number, h: number, d: number, roll = 0) {
    part(parent, mat, new T.SphereGeometry(1, 20, 14).scale(w, h, d).rotateZ(roll).translate(x, y, z))
  }
  function line(parent: T.Object3D, mat: T.Material, points: number[][], radius: number) {
    const path = new T.CatmullRomCurve3(points.map(([x,y,z]) => new T.Vector3(x,y,z)))
    part(parent, mat, new T.TubeGeometry(path, 12, radius, 6, false))
  }

  part(root, skin, rings([
    [0.89,.13,.09,.012],[1.00,.151,.112,.016],[1.08,.142,.104,.012],[1.16,.147,.109,.009],
    [1.23,.158,.119,.008],[1.29,.175,.126,.006],[1.34,.188,.136],[1.39,.199,.137],
    [1.44,.207,.119,.002],[1.47,.207,.099,.006],[1.49,.184,.085,.009],
    [1.515,.119,.068,.012],[1.535,.059,.057,.014],
  ], 56, (p,a) => {
    const front = Math.max(0, Math.cos(a)), x = Math.abs(p.x)
    const pec = Math.exp(-((x-.089)**2/.0032 + (p.y-1.387)**2/.0019))
    const abdomen = Math.exp(-((x-.039)**2/.0013)) * Math.exp(-((p.y-1.203)**2/.011))
    const clavicle = Math.exp(-((p.y-1.472-.07*x)**2/.00009 + (x-.103)**2/.0035))
    p.z -= front * (.021 * pec + .008 * abdomen + .010 * clavicle)
  }))
  part(head, skin, rings([[1.495,.066,.065,.015],[1.54,.057,.057,.013],[1.60,.052,.055,.009],
    [1.636,.061,.059,.01]]))
  const headRows: Section[] = [[1.568,.023,.041,-.029],[1.579,.048,.064,-.018],[1.6,.065,.078,-.006],
    [1.63,.074,.085,.002],[1.652,.08,.089,.003],[1.677,.082,.088,.006],[1.70,.081,.091,.006],
    [1.737,.081,.088,.008],[1.764,.07,.076,.01],[1.783,.047,.055,.011],[1.792,.002,.003,.011]]
  part(head, skin, rings(headRows))
  // Sample the scalp at each hairline height so the temples stay flush when seen in profile.
  const crown: Section[] = Array.from({length:12},(_,i)=>[i/11,1,1])
  part(head, hair, rings(crown,48,(p,a) => {
    const front = Math.cos(a)
    const hairline = 1.665+.057*T.MathUtils.smoothstep(front,.12,.8)+.044*Math.min(0,front)
    const y=T.MathUtils.lerp(hairline,1.792,p.y)
    const index=headRows.findIndex(row=>row[0]>=y)
    const low=headRows[index-1], high=headRows[index], t=(y-low[0])/(high[0]-low[0])
    p.set(Math.sin(a)*(T.MathUtils.lerp(low[1],high[1],t)+.002),
      y+.003*p.y,T.MathUtils.lerp(low[3]!,high[3]!,t)-front*(T.MathUtils.lerp(low[2],high[2],t)+.002))
  }))
  for (const s of [-1,1]) {
    oval(head,skin,s*.08,1.656,.009,.013,.026,.016,-s*.10)
    oval(head,lip,s*.09,1.657,.008,.003,.012,.008)
    oval(head,eye,s*.032,1.677,-.075,.014,.0038,.003,s*.06)
    line(head,hair,[[s*.016,1.69,-.083],[s*.032,1.693,-.079],[s*.049,1.689,-.068]],.0028)
  }
  part(head,skin,rings([[1.637,.008,.007,-.082],[1.643,.015,.013,-.086],[1.65,.012,.017,-.087],
    [1.673,.008,.009,-.081],[1.688,.005,.004,-.079]],20))
  line(head,lip,[[-.019,1.617,-.082],[0,1.615,-.086],[.019,1.617,-.082]],.002)

  const pelvis = joint(root,0,0,0)
  const limbs = ([-1, 1] as const).map(side => {
    const hip = joint(pelvis,side*.093,.891,.02)
    const knee = joint(hip,0,-.42,0), ankle = joint(knee,0,-.394,0)
    const shoulder = joint(root,side*.196,1.452,.003)
    const elbow = joint(shoulder,0,-upperArmLength,0), wrist = joint(elbow,0,-forearmLength,0)
    const {hand,poseHand} = createArm(side,skin,shoulder,elbow,wrist)

    part(ankle,skin,rings([[-.075,.036,.083,-.039],[-.069,.046,.110,-.052],
      [-.052,.048,.114,-.055],[-.033,.046,.097,-.042],[-.012,.036,.073,-.024],
      [.018,.028,.044,-.003],[.04,.024,.032]],28))
    for (let toe=0; toe<5; toe++) {
      const x=side*(-.032+.017*toe), z=-.156+.006*toe
      oval(ankle,skin,x,-.061,z,.013-.0012*toe,.013-.0012*toe,.026-.002*toe)
    }
    return {side, hip, knee, ankle, shoulder, elbow, wrist, hand, poseHand}
  })

  root.updateMatrixWorld(true)
  const bones = [pelvis,...limbs.flatMap(l => [l.hip,l.knee])]
  const skeleton = new T.Skeleton(bones)
  function deform(g: T.BufferGeometry, mat: T.Material, a: T.Bone, b: T.Bone, start: number, end: number) {
    const position = g.getAttribute('position'), indices: number[] = [], weights: number[] = []
    const first = bones.indexOf(a), second = bones.indexOf(b)
    for (let i=0; i<position.count; i++) {
      const t = T.MathUtils.smootherstep(position.getY(i),start,end)
      indices.push(first,second,0,0)
      weights.push(1-t,t,0,0)
    }
    g.setAttribute('skinIndex',new T.Uint16BufferAttribute(indices,4))
    g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
    const mesh = new T.SkinnedMesh(g,mat)
    root.add(mesh)
    mesh.bind(skeleton,new T.Matrix4())
    mesh.frustumCulled=false
    mesh.castShadow=mesh.receiveShadow=true
  }
  for (const {side,hip,knee} of limbs) {
    const leg = rings([[.052,.025,.028],[.085,.033,.036],[.13,.032,.039],[.21,.039,.047,.006],
      [.294,.052,.064,.016],[.345,.059,.065,.015],[.404,.05,.052,.005],[.452,.049,.051,-.004],
      [.479,.052,.059,-.007],[.509,.053,.056],[.564,.064,.068],[.65,.08,.081],
      [.731,.089,.093],[.835,.090,.096],[.91,.074,.076]],32).translate(hip.position.x,0,hip.position.z)
    deform(leg,skin,knee,hip,.428,.515)

    // Each half opens into the common seat at the crotch, then wraps its own thigh.
    const panels: Section[] = [[.647,.092,.102],[.656,.093,.103],[.708,.095,.109],[.772,.096,.114],
      [.81,.095,.119],[.852,.187,.132],[.903,.183,.134],[.954,.168,.124],[.995,.154,.117]]
    const shorts = rings(panels,40,(p,a,row) => {
      const split = T.MathUtils.smootherstep(p.y,.772,.852)
      const width = panels[row][1], sine = Math.sin(a)
      const legX = .096 + width*sine, seatX = (row < 5 ? .188 : width)*Math.max(0,sine)
      const crease = .0028*Math.sin(7*a+.9*row/8) * (1-.65*split)
      p.x = side*(T.MathUtils.lerp(legX,seatX,split)+crease*sine*(1-split))
      p.z += .017 - crease*Math.cos(a)
    })
    const index = shorts.getIndex()!, faces: number[] = []
    for (let i=0; i<index.count; i+=6) {
      const quad = i/6, row = Math.floor(quad/40), column = quad%40
      if (row >= 5 && column >= 20) continue
      for (let tri=i; tri<i+6; tri+=3) {
        faces.push(index.getX(tri),index.getX(tri+(side===1?1:2)),index.getX(tri+(side===1?2:1)))
      }
    }
    shorts.setIndex(faces)
    shorts.computeVertexNormals()
    const colors: number[] = []
    for (let i=0;i<shorts.getAttribute('position').count;i++) {
      const shade = i<41 ? .75 : i<82 ? .89 : 1
      colors.push(shade,shade,shade)
    }
    shorts.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    deform(shorts,cloth,hip,pelvis,.715,.925)
  }
  part(root,trim,rings([[.958,.166,.125,.017],[.965,.168,.126,.017],
    [.994,.157,.12,.017],[1.001,.153,.116,.017],[1.002,.148,.112,.017]],48))
  for (const s of [-1,1]) {
    line(root,trim,[[s*.008,.976,-.109],[s*.019,.95,-.113],[s*.013,.924,-.117]],.0028)
  }
  for (const [parent, groups] of rigid) for (const [mat, geometries] of groups) {
    const mesh = new T.Mesh(mergeGeometries(geometries)!,mat)
    mesh.castShadow = mesh.receiveShadow = true
    parent.add(mesh)
  }
  return {root,head,limbs}
}
