import {T,model,entries,v,id} from './runtime.mjs';
const objects=new Map(),triangle=new T.Triangle(),near=v(),M=new T.Matrix4(),point=v(),cu=v(),cv=v(),cw=v();
const read=(o,i,a)=>a.fromBufferAttribute(o.geometry.attributes.position,o.geometry.index.array[i]);
function construct(o){
 const g=o.geometry,idx=g.index.array,N=idx.length/3,centers=new Float64Array(N*3),ids=new Uint32Array(N);
 for(let j=0;j<N;j++){
   const p=read(o,j*3,cu),q=read(o,j*3+1,cv),r=read(o,j*3+2,cw);ids[j]=j*3;
   centers[j*3]=p.x+q.x+r.x;centers[j*3+1]=p.y+q.y+r.y;centers[j*3+2]=p.z+q.z+r.z;
 }
 function tree(lo,hi){
  const b=new T.Box3();
  for(let j=lo;j<hi;j++){
     const k=ids[j];
     for(let p=0;p<3;p++)b.expandByPoint(read(o,k+p,cu))
  }
  if(hi-lo<=12)return {b,lo,hi};
  const d=b.getSize(cu),ax=d.x>=d.y&&d.x>=d.z?0:d.y>=d.z?1:2;
  ids.subarray(lo,hi).sort((x,y)=>centers[x+ax]-centers[y+ax]);
  const mid=lo+((hi-lo)>>1);
  return {b,left:tree(lo,mid),right:tree(mid,hi)}
 }
 const root=tree(0,N);return {root,ids}
}
function boxDist(b,p){
 const a=b.min,d=b.max;
 const x=Math.max(0,a.x-p.x,p.x-d.x),y=Math.max(0,a.y-p.y,p.y-d.y),z=Math.max(0,a.z-p.z,p.z-d.z);
 return x*x+y*y+z*z
}
export function nearest(o,p,limit=20){
 const local=point.copy(p).applyMatrix4(M.copy(o.matrixWorld).invert()),e=o.matrixWorld.elements;
 const sx=Math.hypot(e[0],e[1],e[2]),sy=Math.hypot(e[4],e[5],e[6]),sz=Math.hypot(e[8],e[9],e[10]);
 const scale=Math.min(sx,sy,sz);
 if(boxDist(o.geometry.boundingBox,local)*scale*scale>limit*limit)return Infinity;
 let distance=Infinity;
 const search=objects.get(o)||construct(o);
 objects.set(o,search);
 const {root,ids}=search;
 function descend(node,d){
   if(d*scale*scale>Math.min(distance,limit*limit))return;
   if(node.left){
     const l=boxDist(node.left.b,local),r=boxDist(node.right.b,local);
     if(l<r){descend(node.left,l);descend(node.right,r)}
     else{descend(node.right,r);descend(node.left,l)}
   }else{
     for(let j=node.lo;j<node.hi;j++){
       const i=ids[j];read(o,i,triangle.a);read(o,i+1,triangle.b);read(o,i+2,triangle.c);
       triangle.a.sub(local);triangle.b.sub(local);triangle.c.sub(local);
       const normalScale=cu.set(sx,sy,sz);triangle.a.multiply(normalScale);triangle.b.multiply(normalScale);triangle.c.multiply(normalScale);
       triangle.closestPointToPoint(cv.set(0,0,0),near);
       distance=Math.min(distance,near.lengthSq())
     }
   }
 }
 descend(root,0);return Math.sqrt(distance)
}
export function category(o){
 const part=o.userData.partId,mover=o.userData.mover;
 if(part==='horizon')return mover==='wing'?'gull':mover||'outer-islands';
 if(part==='rail')return !mover?'viaduct':mover==='steam'?'steam':'train';
 return part
}
