import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { along, lengthOf, reservedForScenery, roadside } from './infrastructureLayout'
import type { HarvestWorld } from './harvesting'
import { dockPoint, docks, routes, type Point } from './places'
import { heightAt, inlandWaterAt, seeded, slopeAt } from './terrain'
import type { Outcrops } from './outcrops'

const radius=.31, height=.91

function barrelGeometry() {
  // Rolled end seams and two raised hoops are part of the silhouette.
  const profile=[
    [0,0],[.298,0],[radius,.009],[radius,.021],[.296,.028],
    [.296,.262],[radius,.272],[radius,.287],[.296,.297],
    [.296,.593],[radius,.603],[radius,.618],[.296,.628],
    [.296,.88],[radius,.886],[radius,.901],[.303,.905],[.288,.905],[.283,.891],[0,.891],
  ]
  const shell=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),32)
  const uv=shell.attributes.uv
  for (let i=0;i<uv.count;i++) {
    const y=shell.attributes.position.getY(i)
    if (Math.abs(y-.891)<.0001) uv.setXY(i,.1,.985) // Flat lid inside the rolled rim.
    else uv.setY(i,y/height)
  }
  const parts:T.BufferGeometry[]=[shell]
  for (const [x,z,r] of [[.16,.08,.035],[-.17,-.08,.021]]) {
    const cap=new T.CylinderGeometry(r,r,.018,8).translate(x,.9,z)
    const uv=cap.attributes.uv
    for (let i=0;i<uv.count;i++) uv.setXY(i,.1,.31)
    parts.push(cap)
  }
  return mergeGeometries(parts)!
}

function barrelPaint() {
  const canvas=document.createElement('canvas')
  canvas.width=512;canvas.height=256
  const brush=canvas.getContext('2d')!, random=seeded(8101)
  const patina=brush.createLinearGradient(0,0,0,256)
  patina.addColorStop(0,'#9c493c');patina.addColorStop(.44,'#b75540');patina.addColorStop(1,'#854439')
  brush.fillStyle=patina;brush.fillRect(0,0,512,256)
  brush.fillStyle='#514d47'
  for (const [y,h] of [[0,8],[82,6],[175,6],[249,7]]) brush.fillRect(0,y,512,h)
  for (const x of [85,256,427]) {
    brush.fillStyle='#e9d6ae'
    brush.beginPath();brush.moveTo(x,102)
    brush.bezierCurveTo(x+3,114,x+16,127,x+16,137)
    brush.bezierCurveTo(x+16,157,x-16,157,x-16,137)
    brush.bezierCurveTo(x-16,127,x-3,114,x,102);brush.fill()
  }
  for (let i=0;i<1250;i++) {
    brush.fillStyle=i%3 ? 'rgba(80,53,38,.45)' : 'rgba(217,174,138,.42)'
    brush.fillRect(random()*512,random()*256,.6+random()**4*9,.5+random()*1.4)
  }
  const texture=new T.CanvasTexture(canvas)
  texture.colorSpace=T.SRGBColorSpace
  return texture
}

export function barrelSites(clear:(x:number,z:number)=>boolean) {
  // Fixed loading-yard points, outside doors, traffic lanes and the runway.
  const yards:Point[]=[
    [-404,-86],[-395,-77],[-378,-68], // factory
    [178,-850],[183,-841],[170,-830], // base
    [1626,-978],[1634,-975],[1614,-976], // airfield cargo area
    [837,-468],[841,-452],[833,-437], // power station service yard
  ]
  for (const dock of docks) yards.push(dockPoint(dock,-28,-7.4),dockPoint(dock,-34,-7.5))
  const sites=yards.filter(([x,z])=>clear(x,z))

  for (const [routeIndex,road] of routes.entries()) {
    const length=lengthOf(road), count=Math.max(1,Math.round(length/200))
    for (let i=0;i<count;i++) {
      const distance=(i+.5)*length/count, side=(i+routeIndex)%2 ? 1 : -1
      let placed=false
      for (const offset of [0,12,-12,24,-24]) {
        const pos=along(road,distance+offset)
        for (const sign of [side,-side]) {
          const point=roadside(pos,0,sign*(road.width/2+1.8))
          if (reservedForScenery(...point,.8) || !clear(...point)) continue
          sites.push(point);placed=true;break
        }
        if (placed) break
      }
    }
  }
  return sites
}

export function createOilBarrels(world:HarvestWorld,rocks:Outcrops) {
  const sites=barrelSites((x,z)=>{
    const y=heightAt(x,z)
    return y>.35 && slopeAt(x,z)<.23 && !inlandWaterAt(x,z,y) && !rocks.reserved(x,z,1) &&
      !world.obstacles.blocked(x,z,1,y-.10,y+1.85) && !world.pickupAt(x,z,y-.1,.8,y+height)
  })
  const mesh=new T.InstancedMesh(barrelGeometry(),new T.MeshStandardMaterial({
    map:barrelPaint(),metalness:.28,roughness:.76,
  }),sites.length)
  mesh.name='油桶'
  mesh.castShadow=mesh.receiveShadow=true
  const transform=new T.Object3D(), normal=new T.Vector3()
  const nodes=sites.map(([x,z],index)=>{
    const y=heightAt(x,z)
    const node=world.add('oilBarrel',x,z,y,radius,height)
    normal.set(heightAt(x-.5,z)-heightAt(x+.5,z),1,heightAt(x,z-.5)-heightAt(x,z+.5)).normalize()
    transform.position.set(x,y,z)
    transform.quaternion.setFromUnitVectors(T.Object3D.DEFAULT_UP,normal)
    transform.rotateY(index*2.4);transform.updateMatrix()
    mesh.setMatrixAt(index,transform.matrix)
    node.parts.push({mesh,index,near:true})
    return node
  })
  mesh.computeBoundingSphere()
  return {mesh,nodes}
}
