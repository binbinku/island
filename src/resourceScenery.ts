import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

function colored(geometry:T.BufferGeometry, hex:number) {
  const colors=new Float32Array(geometry.attributes.position.count*3), tone=new T.Color(hex)
  for (let i=0;i<colors.length;i+=3) tone.toArray(colors,i)
  geometry.setAttribute('color',new T.BufferAttribute(colors,3))
  return geometry
}

export function fallenBranch() {
  const stem=new T.CylinderGeometry(.046,.065,.78,7).rotateZ(-Math.PI/2).translate(0,.068,0)
  const limb=new T.CylinderGeometry(.018,.034,.36,6).rotateZ(-Math.PI/2).rotateY(-.68).translate(.075,.074,.11)
  const end=new T.CircleGeometry(.046,7).rotateY(Math.PI/2).translate(.391,.068,0)
  return mergeGeometries([colored(stem,0x795339),colored(limb,0x916642),colored(end,0xceaa73)])
}

export function looseStone() {
  return colored(new T.DodecahedronGeometry(.22).scale(1.22,.55,.9).translate(0,.075,0),0x92968f)
}
