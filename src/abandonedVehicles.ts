import * as T from 'three'
import { sampleBiome } from './biomes'
import { heightAt } from './terrain'
import { wrecks } from './infrastructureLayout'
import { wreckSizes, type Wreck } from './wreckLayout'
import { wreckGeometry } from './wreckModels'
import type { ObstacleGrid } from './obstacles'

function oxidizedPaint() {
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.86,metalness:.15})
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float paintMask; varying float painted; varying vec3 carPos,carEnv,carNormal;\n'+shader.vertexShader
      .replace('#include <color_vertex>','vColor=vec4(color,1.0); carEnv=instanceColor; painted=paintMask; carPos=position; carNormal=normal;')
    shader.fragmentShader=`
      varying float painted;
      varying vec3 carPos,carEnv,carNormal;
      float carHash(vec2 p){return fract(sin(dot(p,vec2(31.3,61.7)))*4175.92);}
      float patina(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(carHash(i),carHash(i+vec2(1,0)),f.x),mix(carHash(i+vec2(0,1)),carHash(i+1.),f.x),f.y);
      }
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 uv=vec2(carPos.x*.88+carPos.z,carPos.y+carPos.z*.21)+carEnv.z*29.;
      float corrosion=patina(uv*3.2)*.55+patina(uv*12.)*.29+patina(uv*54.)*.16;
      float chip=smoothstep(.56,.69,corrosion+(1.-smoothstep(.35,.85,carPos.y))*.11)*painted;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.235,.102,.049)*(.58+corrosion),chip);
      float upper=smoothstep(.28,.86,carNormal.y);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.47,.36,.23),carEnv.y*(.12+.3*upper)*corrosion);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.77,.82,.81),carEnv.x*upper*smoothstep(.22,.61,corrosion)*.92);
    `)
  }
  return material
}
export function createAbandonedVehicles(grid:ObstacleGrid) {
  const shapes=new Map<string,ReturnType<typeof wreckGeometry>>(), groups=new Map<string,Wreck[]>()
  for(const w of wrecks) {
    const key=[w.kind,w.wear,Math.floor(w.x/450),Math.floor(w.z/450)].join('/')
    if(!groups.has(key))groups.set(key,[])
    groups.get(key)!.push(w)
  }
  const paint=oxidizedPaint(), meshes:T.InstancedMesh[]=[]
  const distant:T.InstancedMesh[]=[]
  for(const cars of groups.values()) {
    const first=cars[0],key=first.kind+first.wear
    if(!shapes.has(key))shapes.set(key,wreckGeometry(first.kind,first.wear))
    const geometry=shapes.get(key)!
    const mesh=new T.InstancedMesh(geometry.near,paint,cars.length)
    const far=new T.InstancedMesh(geometry.far,paint,cars.length)
    cars.forEach(({kind,x,z,yaw,wear},i)=>{
      const [width,length,h]=wreckSizes[kind], cs=Math.cos(yaw), sn=Math.sin(yaw)
      const ground=(u:number,v:number)=>heightAt(x+cs*u+sn*v,z-sn*u+cs*v)
      const u=width*.42,v=length*.30, lf=ground(-u,-v),rf=ground(u,-v),lr=ground(-u,v),rr=ground(u,v)
      const cross=(rf+rr-lf-lr)/(4*u),along=(lr+rr-lf-rf)/(4*v)
      const level=(lf+rf+lr+rr)/4
      const pose=new T.Object3D()
      pose.position.set(x,level-.025,z)
      pose.rotation.set(-Math.atan(along),yaw,Math.atan(cross)+(wear===2?.024:0),'YXZ')
      pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix)
      const biome=sampleBiome(x,z,level)
      mesh.setColorAt(i,new T.Color().setRGB(biome.snow,biome.desert,Math.abs(Math.sin(x+z))))
      grid.addBox(x,z,width+.15,length+.1,yaw,h+.10,level-.08)
    })
    mesh.castShadow=mesh.receiveShadow=true;mesh.computeBoundingSphere()
    far.instanceMatrix=mesh.instanceMatrix;far.instanceColor=mesh.instanceColor
    far.boundingSphere=mesh.boundingSphere;far.receiveShadow=far.castShadow=true
    far.visible=false
    meshes.push(mesh);distant.push(far)
  }
  return {meshes:[...meshes,...distant],blockers:meshes,update(p:T.Vector3) {
    meshes.forEach((mesh,i)=>{
      const bounds=mesh.boundingSphere!
      mesh.visible=bounds.center.distanceToSquared(p)<(bounds.radius+120)**2
      distant[i].visible=!mesh.visible
    })
  }}
}
