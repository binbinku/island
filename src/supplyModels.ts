import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { storageModel } from './storageModel'
import { isStorage, type Item } from './survival'
import { furnaceModel } from './furnaceModel'

const templates = new Map<Item,T.Group>()

// Model space is in metres with the grip at the origin. Inventory icons use these same meshes.
export function supplyModel(item: Item) {
  const template = templates.get(item)
  if (template) return template.clone()
  const group = new T.Group()
  function mesh(g: T.BufferGeometry, color: number, x=0, y=0, z=0) {
    const part = new T.Mesh(g,new T.MeshStandardMaterial({color,roughness:.72}))
    part.castShadow = part.receiveShadow = true
    part.position.set(x,y,z)
    group.add(part)
    return part
  }
  function cylinder(top: number,bottom: number,height: number,y: number,color: number) {
    return mesh(new T.CylinderGeometry(top,bottom,height,24),color,0,y)
  }
  if(isStorage(item)){
    const model=storageModel(item)
    model.scale.setScalar(item==='cupboard'?.13:.19)
    model.position.y=-.045;group.add(model)
  } else if (item === 'water') {
    const profile = [[.001,-.082],[.029,-.082],[.034,-.076],[.034,-.057],[.032,-.054],
      [.034,-.051],[.034,.045],[.032,.052],[.019,.069],[.014,.073],[.014,.084],[.001,.084]]
    mesh(new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),24),0x70b4ca).material.roughness=.33
    cylinder(.0346,.0346,.046,-.006,0xd7efed)
    cylinder(.0349,.0349,.009,-.021,0x427b8e)
    cylinder(.016,.016,.017,.085,0x2b5369)
    cylinder(.016,.016,.003,.0735,0x315f72)
  } else if (item === 'ration') {
    mesh(new RoundedBoxGeometry(.082,.118,.039,2,.008),0xb66d32)
    mesh(new RoundedBoxGeometry(.084,.062,.041,2,.006),0xe9ca88,0,.004)
    for (const y of [-.058,.058]) {
      mesh(new T.BoxGeometry(.084,.009,.033),0x87522d,0,y)
      for (let i=-4;i<=4;i++) mesh(new T.BoxGeometry(.002,.009,.035),0xc18c4f,i*.008,y)
    }
    for (const z of [-.021,.021]) {
      for (let i=0;i<3;i++) {
        const stripe=mesh(new T.BoxGeometry(.034-i*.006,.003,.001),0x97653b,0,.012-i*.009,z)
        stripe.rotation.z=-.15
      }
    }
  } else if (item === 'bandage') {
    const roll = mesh(new T.CylinderGeometry(.038,.038,.059,36),0xe8dabe)
    roll.rotation.z=Math.PI/2
    for (const side of [-1,1]) {
      const core=mesh(new T.CylinderGeometry(.010,.010,.001,24),0x715b45,side*.030)
      core.rotation.z=Math.PI/2
      for (const radius of [.014,.022,.031,.036]) {
        const seam=mesh(new T.TorusGeometry(radius,.0007,5,32),0xbca78c,side*.0303)
        seam.rotation.y=Math.PI/2
      }
    }
    mesh(new RoundedBoxGeometry(.056,.005,.053,2,.002),0xd8c9aa,0,-.035,.026).rotation.x=.12
    const wrap=mesh(new T.CylinderGeometry(.0386,.0386,.015,36),0xa96351)
    wrap.rotation.z=Math.PI/2
  } else if (item === 'fuel') {
    // The grip is at the origin so the can hangs from the player's hand.
    const enamel=0xb78239, seam=0x795b34
    mesh(new RoundedBoxGeometry(.20,.23,.107,3,.018),enamel,0,-.153)
    mesh(new RoundedBoxGeometry(.203,.014,.110,2,.005),seam,0,-.256)
    for (const x of [-.038,.069]) mesh(new RoundedBoxGeometry(.018,.051,.032,2,.006),enamel,x,-.027)
    mesh(new RoundedBoxGeometry(.125,.018,.032,2,.006),enamel,.015)
    mesh(new T.CylinderGeometry(.023,.023,.021,12),0x49443a,-.071,-.034).rotation.z=.22
    for (const z of [-.053,.053]) for (const angle of [-.69,.69]) {
      mesh(new RoundedBoxGeometry(.009,.16,.007,1,.003),seam,0,-.15,z).rotation.z=angle
    }
  } else if (item === 'wood') {
    const bark=mesh(new T.CylinderGeometry(.025,.037,.24,8),0x75543b)
    bark.rotation.z=-.22
    const cut=mesh(new T.CylinderGeometry(.025,.025,.003,8),0xcc9b65,.026,.118)
    cut.rotation.z=-.22
    mesh(new T.CylinderGeometry(.009,.019,.092,6),0x816042,-.027,.043).rotation.z=.76
  } else if (item === 'stone' || item === 'metalOre') {
    const rock=mesh(new T.IcosahedronGeometry(.066,0),item==='stone' ? 0x94948d : 0x5b5860)
    rock.scale.set(1.35,.78,1)
    if (item==='metalOre') {
      for (const [x,y,z] of [[-.035,.031,0],[.002,.043,.006],[.034,.030,.016]]) {
        const grain=mesh(new T.IcosahedronGeometry(.024,0),0xc59763,x,y,z)
        grain.scale.set(1,.68,.74)
        grain.material.metalness=.55
      }
    }
  } else if (item==='blueprint') {
    const roll=cylinder(.019,.019,.23,.02,0xe3d0a0)
    roll.rotation.z=.10
    mesh(new T.BoxGeometry(.17,.207,.006),0x456779,.085,.02)
    for(const x of [.022,.063,.104,.145])mesh(new T.BoxGeometry(.002,.153,.008),0xabc5bb,x,.02)
    for(const y of [-.056,-.013,.031,.075])mesh(new T.BoxGeometry(.134,.002,.008),0xabc5bb,.084,y)
    mesh(new T.BoxGeometry(.101,.005,.009),0xffdfa5,.086,.035).rotation.z=.72
  } else if (item==='hammer') {
    cylinder(.017,.022,.32,.065,0x805733)
    for(const y of [-.065,-.052,-.039,-.026])cylinder(.023,.023,.007,y,0x59452e)
    mesh(new RoundedBoxGeometry(.163,.079,.074,2,.009),0x62615a,0,.201)
    for(const x of [-.075,.067])mesh(new T.BoxGeometry(.023,.083,.078),0x90928a,x,.201)
  } else if (item==='furnace') {
    const miniature=furnaceModel()
    miniature.scale.setScalar(.14);miniature.position.y=-.07
    group.add(miniature)
  } else if (item==='metalFragments') {
    for (const [x,y,z,turn] of [[-.032,0,0,-.4],[.025,-.005,.012,.6],[0,.014,-.018,-.12]]) {
      const chip=mesh(new RoundedBoxGeometry(.076,.023,.036,1,.006),0x9d9e97,x,y,z)
      chip.rotation.set(.15,turn,.18);chip.material.metalness=.55;chip.material.roughness=.48
    }
  } else {
    const axe=item==='stoneAxe'
    cylinder(.018,.022,.43,.095,0x88633e)
    cylinder(.023,.024,.12,-.037,0x654c36)
    const outline=axe
      ? [[-.062,.284],[-.046,.337],[.049,.333],[.136,.298],[.122,.203],[.083,.218],[.031,.257]]
      : [[-.153,.217],[-.116,.286],[-.051,.325],[.018,.336],[.079,.323],[.143,.284],[.191,.203],[.112,.264],[.036,.281],[-.041,.276],[-.102,.252]]
    const shape=new T.Shape(outline.map(([x,y])=>new T.Vector2(x,y)))
    const head=mesh(new T.ExtrudeGeometry(shape,{depth:.032,bevelThickness:.009,bevelSize:.008,bevelSegments:1}),0x737b7c,0,0,-.016)
    head.material.flatShading=true
    for (const y of [.262,.279,.296]) {
      const binding=cylinder(.026,.026,.012,y,0xc2a374)
      binding.scale.z=1.35
      binding.rotation.z=.17
    }
  }
  templates.set(item,group)
  return group.clone()
}
