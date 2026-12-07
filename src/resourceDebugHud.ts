import { Vector3, type PerspectiveCamera } from 'three'
import { resources, type HarvestWorld, type ResourceNode } from './harvesting'

export function resourceDebugHud(world:HarvestWorld) {
  const toggle=document.querySelector<HTMLInputElement>('#resource-debug')!
  const layer=document.querySelector<HTMLElement>('#resource-labels')!
  const nearby:ResourceNode[]=[]
  const projected=new Vector3()
  const labels:{element:HTMLSpanElement;x:number;y:number}[]=[]
  const range=50
  toggle.checked=false
  toggle.addEventListener('change',()=>{ layer.hidden=!toggle.checked })

  return (camera:PerspectiveCamera, observer:Vector3)=>{
    if (!toggle.checked) return
    camera.updateMatrixWorld()
    world.nearby(observer,range,nearby)
    const width=innerWidth, height=innerHeight
    let count=0
    for (const node of nearby) {
      projected.set(node.x,node.base,node.z)
      const metres=Math.round(projected.distanceTo(observer))
      projected.y+=Math.min(2,node.height)+.16
      projected.project(camera)
      if (Math.abs(projected.x)>1 || Math.abs(projected.y)>1 || Math.abs(projected.z)>1) continue
      const x=Math.max(44,Math.min(width-44,(projected.x+1)*width/2))
      const anchor=Math.max(9,Math.min(height-9,(1-projected.y)*height/2))
      let y=anchor
      // Keep a name close to its pickup, even when two anchors overlap.
      for (let step=0;step<=2*count;step++) {
        const candidate=anchor+Math.ceil(step/2)*(step%2 ? -18 : 18)
        if (candidate<9 || candidate>height-9) continue
        if (labels.some((label,i)=>i<count && Math.abs(label.x-x)<88 && Math.abs(label.y-candidate)<17)) continue
        y=candidate
        break
      }
      if (!labels[count]) {
        const element=document.createElement('span')
        layer.append(element)
        labels.push({element,x,y})
      }
      const label=labels[count++], element=label.element
      label.x=x;label.y=y
      const text=resources[node.kind].name+' '+metres+' m'
      if (element.textContent!==text) element.textContent=text
      if (element.className!==node.kind) element.className=node.kind
      element.style.transform='translate('+Math.round(x)+'px,'+Math.round(y)+'px) translate(-50%,-50%)'
      element.hidden=false
    }
    for (let i=count;i<labels.length;i++) labels[i].element.hidden=true
  }
}
