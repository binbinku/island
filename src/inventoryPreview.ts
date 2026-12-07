import * as T from 'three'
import { PlayerAvatar } from './playerAvatar'
import { supplyModel } from './supplyModels'
import { items, type Item } from './survival'

export function inventoryPreview(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({ canvas, alpha:true, antialias:true })
  renderer.setClearColor(0,0)
  renderer.toneMapping = T.ACESFilmicToneMapping
  const scene = new T.Scene()
  const key = new T.DirectionalLight(0xfff3df,2.8), rim = new T.DirectionalLight(0xe0f4ff,1.3)
  key.position.set(-2,4,-3)
  rim.position.set(2,2,1)
  scene.add(key,rim,new T.HemisphereLight(0xffffff,0xc4bbaa,1.8))
  const camera = new T.OrthographicCamera(-1,1,1,-1,.01,15)
  const icons = new Map<Item,string>()
  renderer.setSize(144,144,false)
  for (const item of Object.keys(items) as Item[]) {
    const prop=supplyModel(item)
    prop.rotation.z=item==='bandage' ? -.37 : -.24
    scene.add(prop)
    const box=new T.Box3().setFromObject(prop), center=box.getCenter(new T.Vector3())
    const half=box.getSize(new T.Vector3()).length()*.51
    Object.assign(camera,{left:-half,right:half,top:half,bottom:-half})
    camera.position.copy(center).add(new T.Vector3(1,.58,1.65))
    camera.lookAt(center)
    camera.updateProjectionMatrix()
    renderer.render(scene,camera)
    icons.set(item,canvas.toDataURL())
    scene.remove(prop)
  }

  const avatar=new PlayerAvatar()
  scene.add(avatar.body)
  avatar.setView(true,false)
  let priorWidth=0, priorHeight=0, priorItem: Item | null | undefined
  function render(item: Item | null, force=false) {
    const width=canvas.clientWidth, height=canvas.clientHeight
    if (!width || !height || (!force && priorItem===item && priorWidth===width && priorHeight===height)) return
    priorItem=item; priorWidth=width; priorHeight=height
    const ratio=Math.min(window.devicePixelRatio,1.6)
    renderer.setSize(Math.round(width*ratio),Math.round(height*ratio),false)
    avatar.standForPreview(item)
    const half=Math.max(1.01,.36*height/width)
    Object.assign(camera,{top:half,bottom:-half,left:-half*width/height,right:half*width/height})
    camera.position.set(.85,1.15,-3.8)
    camera.lookAt(0,.89,0)
    camera.updateProjectionMatrix()
    renderer.render(scene,camera)
  }
  return {icons,render}
}
