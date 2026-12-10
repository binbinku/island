import * as T from 'three'
import { SiteMeshes } from './builtMeshes'
import type { Building } from './places'
import { heightAt } from './terrain'
import type { ObstacleGrid } from './obstacles'

type Deck={x:number;z:number;w:number;d:number;start:number;end:number}
type LevelSite={b:Building; ground:number; cs:number; sn:number; decks:Deck[]}
export class BuildingLevels {
  built?:{height:(x:number,z:number,limit:number,above?:boolean)=>number}
  readonly floors:T.Mesh[]=[]
  private readonly sites:LevelSite[]=[]

  // Each height query is relative to the traveller, so a walkway can have
  // another traversable surface directly below it.
  height(x:number,z:number,limit:number,above=false,builtStep=0) {
    let best=this.built?.height(x,z,limit+builtStep,above) ?? (above?Infinity:-Infinity)
    for(const {b,ground,cs,sn,decks} of this.sites) {
      const dx=x-b.x,dz=z-b.z
      const lx=cs*dx-sn*dz, lz=sn*dx+cs*dz
      if(Math.abs(lx)>b.width/2+1 || Math.abs(lz)>b.depth/2+1)continue
      for(const d of decks) {
        if(Math.abs(lx-d.x)>d.w/2+.0001 || Math.abs(lz-d.z)>d.d/2+.0001)continue
        const y=ground+d.start+(d.end-d.start)*((lz-d.z)/d.d+.5)
        if(above ? y>limit && y<best : y<=limit && y>best)best=y
      }
    }
    return best
  }
  build(b:Building,batch:SiteMeshes,grid:ObstacleGrid) {
    const tower=b.style==='tower'
    if(!tower && b.style!=='mill' && b.style!=='generator')return
    const ground=heightAt(b.x,b.z),yaw=b.turn*Math.PI/2,cs=Math.cos(yaw),sn=Math.sin(yaw)
    const point=(x:number,y:number,z:number)=>new T.Vector3(b.x+cs*x+sn*z,ground+y,b.z-sn*x+cs*z)
    const floor=new SiteMeshes(grid), decks:Deck[]=[]
    this.sites.push({b,ground,cs,sn,decks})
    function box(target:SiteMeshes,x:number,y:number,z:number,w:number,h:number,d:number,color:string) {
      const p=point(x,y,z)
      target.part('box','metal',color,p.x,p.y,p.z,w,h,d,yaw)
    }
    function rail(x:number,z1:number,z2:number,y1:number,y2:number) {
      const count=Math.ceil(Math.abs(z2-z1)/1.8)
      for(let i=0;i<=count;i++) {
        const z=T.MathUtils.lerp(z1,z2,i/count), y=T.MathUtils.lerp(y1,y2,i/count),p=point(x,y,z)
        box(batch,x,y+.52,z,.055,1.04,.055,'#706d59')
        if(i<count) {
          const nextZ=T.MathUtils.lerp(z1,z2,(i+1)/count)
          const mid=point(x,y,(z+nextZ)/2)
          grid.addBox(mid.x,mid.z,.09,Math.abs(z2-z1)/count,yaw,1.13,ground+y)
        }
        if(i===0 || i===count)batch.part('tube','metal','#a49d77',p.x,p.y+1.04,p.z,.086,.085,.086)
      }
      for(const h of [.48,1.02])batch.member('metal','#a2996c',point(x,y1+h,z1),point(x,y2+h,z2),.055,.055,'tube')
    }
    function deck(x:number,z:number,w:number,d:number,y:number) {
      decks.push({x,z,w,d,start:y,end:y})
      box(floor,x,y-.09,z,w,.18,d,'#737c75')
      const p=point(x,y,z)
      grid.addBox(p.x,p.z,w,d,yaw,.18,ground+y-.18).walkableTop=true
    }
    function flight(x:number,z1:number,z2:number,w:number,y1:number,y2:number) {
      const d=Math.abs(z2-z1), n=Math.ceil((y2-y1)/.17)
      decks.push({x,z:(z1+z2)/2,w,d,start:z1<z2?y1:y2,end:z1<z2?y2:y1})
      for(let i=0;i<n;i++) {
        const t=(i+.5)/n,y=T.MathUtils.lerp(y1,y2,t),z=T.MathUtils.lerp(z1,z2,t)
        box(floor,x,y-.045,z,w,.09,d/n,'#858983')
        box(floor,x,y+.003,z+(z2>z1?-1:1)*(d/n-.038)/2,w,.01,.038,'#bcab73')
      }
      for(const side of [-1,1]) {
        const sx=x+side*(w/2-.05)
        batch.member('metal','#596561',point(sx,y1-.12,z1),point(sx,y2-.12,z2),.09,.17)
        rail(sx,z1,z2,y1,y2)
      }
    }
    if(tower) {
      const rise=b.height/4
      for(let i=0;i<4;i++) {
        const z=i%2?-2.8:2.8, x=i%2?-.8:-2.8
        flight(x,z,-z,1.86,rise*i,rise*(i+1))
        deck(-1.8,-z-Math.sign(z)*.85,3.86,1.7,rise*(i+1))
      }
      // A full-height stairwell remains open through the control-room floor.
      deck(2.68,0,5.1,9,b.height)
      rail(.17,-4.4,2.70,b.height,b.height)
      box(batch,3.75,b.height+.76,-1.1,1.05,1.4,4.7,'#626d65')
      const consoleBase=point(3.75,b.height,-1.1)
      grid.addBox(consoleBase.x,consoleBase.z,1.05,4.7,yaw,1.5,consoleBase.y)
      for(const z of [-2.6,-1.1,.4]) {
        box(batch,3.64,b.height+1.52,z,.17,.25,.23,'#68726a')
        box(batch,3.62,b.height+1.86,z,.18,.52,.86,'#515b52')
        box(batch,3.52,b.height+1.87,z,.028,.42,.73,'#294147')
        for(let i=0;i<5;i++)box(batch,3.33,b.height+1.48,z+(i-2)*.13,.17,.07,.08,i===4?'#ad7554':'#a5ae9d')
      }
    } else {
      const x=-b.width*.5+3.0, top=3.2
      flight(x,5,-1.4,2.1,0,top)
      deck(x,-3.9,2.1,5,top)
      deck(x+3.5,-5.4,4.9,2,top)
      rail(x-1,-6.3,-1.45,top,top)
      for(const dx of [-.85,.85])for(const z of [-5.9,-1.9])
        box(batch,x+dx,top/2,z,.14,top,.16,'#5f6865')
    }
    this.floors.push(...floor.finish())
  }
}
