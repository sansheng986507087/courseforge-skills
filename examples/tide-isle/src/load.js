import * as T from 'three';
import {marine} from './marine.js';
import {animateRail} from './rail.js';
import {animateLandmark} from './landmarks.js';
import spec from './work.json';
export {spec};

const railTypes=['axle','rod','train','steam'];
export async function unpack(material){
 const d=document.getElementById('data'),encoded=JSON.parse(d.textContent);d.remove();
 const zip=new Blob([Uint8Array.from(atob(encoded.packed),x=>x.charCodeAt(0))]);
 const buffer=await new Response(zip.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 const world=new T.Scene(),nodes=[],layers=new Map(),movers=[],pick=[],buildings=new Map(),anchors=new Map();
 let p=0;
 for(const r of encoded.records){
  let obj;
  if(r.n){
   const {n,m,span,min}=r,raw=new Uint16Array(buffer,p,3*n);p+=6*n;
   const style=new Uint8Array(buffer,p,8*n);p+=8*n;
   const ind=n<65536?new Uint16Array(buffer,p,m):new Uint32Array(buffer.slice(p,p+4*m));p+=ind.byteLength;
   const geo=new T.BufferGeometry(),pos=new Float32Array(3*n),normal=new Int8Array(3*n),ink=new Uint8Array(4*n),info=new Uint8Array(n);
   for(let i=0;i<n;i++){
    for(let j=0;j<3;j++){
     pos[3*i+j]=min[j]+span[j]*raw[3*i+j]/65535;
     normal[3*i+j]=style[8*i+j]-127;ink[4*i+j]=style[i*8+j+4];
    }
    ink[4*i+3]=style[8*i+3];info[i]=style[8*i+7]
   }
   geo.setAttribute('position',new T.BufferAttribute(pos,3));
   geo.setAttribute('normal',new T.BufferAttribute(normal,3,true));
   geo.setAttribute('ink',new T.BufferAttribute(ink,4,true));
   geo.setAttribute('kind',new T.BufferAttribute(info,1));
   geo.setIndex(new T.BufferAttribute(ind,1));geo.computeBoundingSphere();geo.computeBoundingBox();
   obj=new T.Mesh(geo,material);obj.castShadow=true;obj.receiveShadow=true;
   pick.push(obj);
  }else obj=new T.Group();
  obj.name=r.name;
  // Keep yaw continuous through +/-90 degrees. XYZ decomposition flips
  // the locomotive and the far-side dial hands when their yaw exceeds 90°.
  obj.rotation.order='YXZ';
  new T.Matrix4().fromArray(r.transform).decompose(obj.position,obj.quaternion,obj.scale);
  const parent=nodes[r.parent];obj.userData={...r.local,partId:r.local.layer||parent?.userData.partId};
  if(r.local.mover)movers.push(obj);
  if(r.local.layer)layers.set(r.local.layer,obj);
  (parent||world).add(obj);nodes.push(obj);
 }
 if(p!==buffer.byteLength)throw new Error('模型分段长度异常');
 for(let i=0;i<spec.parts.length;i++){
  const part=spec.parts[i],root=layers.get(part.id);
  const home=root.position.clone(),offset=new T.Vector3(...part.explode);
  buildings.set(part.id,{root,home,offset,part,index:i});
  anchors.set(part.id,new T.Vector3(...part.center).sub(home));
 }
 function move(t,explode){
  for(const b of buildings.values())b.root.position.copy(b.home).addScaledVector(b.offset,explode);
  for(const node of movers){
   const m=node.userData.mover;
   if(railTypes.includes(m))animateRail(node,t);
   else if(!marine(node,t))animateLandmark(node,t)
  }
  world.updateMatrixWorld(true)
 }
 function center(id){return anchors.get(id).clone().add(layers.get(id).position)}
 return {world,nodes,layers,movers,pick,buildings,move,center};
}
