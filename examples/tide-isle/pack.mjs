import * as T from 'three';
import {gzipSync} from 'node:zlib';
import {world} from './world.mjs';
import {writeFileSync} from 'node:fs';
import {bake} from './shade.mjs';
const families=['paint','metal','stone','roof','glass','lamp','leaf','steam','foam','sail','sand','cliff','pine','cloud','seaRock','buoy'];
const root=world(), records=[],V=new T.Vector3(),N=new T.Vector3(),C=new T.Color(),dims=new T.Vector3(),helper=new T.Matrix4();
function bucket(node,parent){
 const rec={id:records.length,parent:parent?.id??-1,name:node.name,local:node.userData,
  transform:new T.Matrix4().copy(parent?parent.inverse:new T.Matrix4()).multiply(node.matrixWorld).toArray(),
  inverse:node.matrixWorld.clone().invert(),world:node.matrixWorld.clone(),pos:[],norm:[],ink:[],indices:[],shade:[],min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};
 records.push(rec);
 function traverse(m){
   if(m!==node&&(m.userData.mover||m.userData.layer)){bucket(m,rec);return}
   if(m.isMesh){
    const bg=m.geometry,mat=m.material,k=families.indexOf(mat.userData.kind);
    if(k<0)throw Error('Unknown material '+mat.userData.kind);
    if(mat.map||Array.isArray(mat)||!bg.attributes.normal)throw Error('Use plain mesh with normals');
    const M=helper.multiplyMatrices(rec.inverse,m.matrixWorld),neg=M.determinant()<0,normal=new T.Matrix3().getNormalMatrix(M);
    C.copy(mat.color).convertLinearToSRGB();
    const rgb=C.toArray().map(n=>Math.max(0,Math.min(255,Math.round(n*255))));
    const pos=bg.getAttribute('position'),norm=bg.getAttribute('normal'),indices=bg.getIndex(),triCount=indices?indices.count:pos.count;
    const table=new Map(),curve=[];
    for(let i=0;i<pos.count;i++){
      V.fromBufferAttribute(pos,i).applyMatrix4(M);
      N.fromBufferAttribute(norm,i).applyMatrix3(normal).normalize();
      const nx=Math.round(N.x*127),ny=Math.round(N.y*127),nz=Math.round(N.z*127);
      const key=[Math.round(V.x*1e5),Math.round(V.y*1e5),Math.round(V.z*1e5),nx,ny,nz].join();
      let id=table.get(key);
      if(id===undefined){
       id=rec.pos.length/3;table.set(key,id);
       rec.pos.push(V.x,V.y,V.z);
       rec.norm.push(nx,ny,nz);
       rec.ink.push(...rgb,k);
       for(let d=0;d<3;d++){const x=V.getComponent(d);rec.min[d]=Math.min(x,rec.min[d]);rec.max[d]=Math.max(x,rec.max[d])}
      }
      curve.push(id);
    }
    const at=i=>curve[indices?indices.getX(i):i];
    for(let j=0;j<triCount;j+=3){
      const a=at(j),b=at(j+1),c=at(j+2);
      if(a!==b&&b!==c&&a!==c)rec.indices.push(a,neg?c:b,neg?b:c);
    }
   }
   for(const child of m.children)traverse(child)
 }
 traverse(node);rec.n=rec.pos.length/3;rec.m=rec.indices.length;
}
root.children.forEach(o=>bucket(o,null));
console.log('draw groups',records.length,'vertices',records.reduce((a,b)=>a+b.n,0),'triangles',records.reduce((a,b)=>a+b.m/3,0));
const pieces=records.filter(r=>r.n);
if(!process.argv.includes('--draft')) bake(pieces);
const out=[],buf=[];
for(const r of records){
  const {id,parent,name,local,transform,pos,norm,ink,indices,min,max,n,m}=r;
  if(!n){out.push({id,parent,name,local,transform,n,m});continue}
  const span=max.map((v,i)=>v-min[i]||1);
  out.push({id,parent,name,local,transform,n,m,min,span});
  const coords=new Uint16Array(n*3),attrib=new Uint8Array(n*8);
  for(let j=0;j<n;j++){
   for(let d=0;d<3;d++){
    coords[j*3+d]=Math.round((pos[j*3+d]-min[d])*65535/span[d]);
    attrib[j*8+d]=127+norm[j*3+d];attrib[j*8+4+d]=ink[j*4+d];
   }
   attrib[j*8+3]=r.shade[j]??235;attrib[j*8+7]=ink[j*4+3];
  }
  buf.push(Buffer.from(coords.buffer),Buffer.from(attrib.buffer),Buffer.from((n<65536?new Uint16Array(indices):new Uint32Array(indices)).buffer));
}
const payload=Buffer.concat(buf),compressed=gzipSync(payload,{level:6});
writeFileSync('qa/baked.json',JSON.stringify({records:out,packed:compressed.toString('base64')}));
console.log('compressed MB',compressed.length/1e6);
