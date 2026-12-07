import { Vector3 } from 'three'
import { SiteMeshes, type Finish, type Shape } from './builtMeshes'
import { heightAt } from './terrain'

// Building and yard details share one local frame and the same solid bounds.
export function siteKit(batch:SiteMeshes,x:number,z:number,yaw:number,ground=heightAt(x,z)) {
  const cs=Math.cos(yaw),sn=Math.sin(yaw)
  function point(u:number,y:number,v:number) {
    return new Vector3(x+cs*u+sn*v,ground+y,z-sn*u+cs*v)
  }
  function part(shape:Shape,finish:Finish,color:string,u:number,y:number,v:number,w:number,h:number,d:number,tilt=0) {
    const p=point(u,y,v)
    batch.part(shape,finish,color,p.x,p.y,p.z,w,h,d,yaw,tilt)
  }
  function box(finish:Finish,color:string,u:number,y:number,v:number,w:number,h:number,d:number,solid=false) {
    part('box',finish,color,u,y,v,w,h,d)
    if(solid) {
      const p=point(u,y-h/2,v)
      batch.obstacles.addBox(p.x,p.z,w,d,yaw,h,p.y)
    }
  }
  function bar(color:string,a:[number,number,number],b:[number,number,number],width:number,finish:Finish='metal',depth=width) {
    batch.member(finish,color,point(...a),point(...b),width,depth)
  }
  function crate(u:number,y:number,v:number,w=1.15,h=.84,d=.92) {
    box('wood','#907752',u,y+h/2,v,w,h,d,true)
    for(const side of [-1,1]) {
      box('wood','#b0966e',u+side*w*.37,y+h/2,v,.095,h+.026,d+.034)
      bar('#aa916d',[u-w*.45,y+.09,v+side*(d/2+.025)],[u+w*.45,y+h-.09,v+side*(d/2+.025)],.075,'wood')
    }
  }
  function bench(u:number,v:number,w:number,d:number,color='#917955') {
    box('wood',color,u,.87,v,w,.14,d,true)
    for(const side of [-1,1])box('metal','#5c6965',u+side*(w/2-.12),.41,v,.13,.82,d*.88)
  }
  function sign(label:string,u:number,y:number,v:number,w:number,h:number,color:string) {
    const p=point(u,y,v)
    batch.sign(label,p.x,p.y,p.z,yaw,w,h,color)
  }
  return {part,box,bar,point,bench,crate,sign}
}
export type SiteKit=ReturnType<typeof siteKit>
