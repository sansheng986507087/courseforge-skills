import * as T from 'three';
// Visibility integral in object space, with cosine weighting. This is an offline
// lighting pass only. Runtime still projects and shades the actual 3-D meshes.
export function bake(input){
 const res=1200, scale=(res-2)/20, views=76, pivot=3;
 const parts=input.filter(p=>p.local.layer!=='horizon'&&!['boat','gull','air','wing','steam','buoy'].includes(p.local.mover));
 const N=parts.reduce((s,p)=>s+p.n,0),I=parts.reduce((s,p)=>s+p.m,0);
 const world=new Float32Array(N*3),normal=new Float32Array(N*3),indices=new Int32Array(I);
 const light=new Float32Array(N),wt=new Float32Array(N),depth=new Float32Array(res*res);
 const xs=new Float32Array(N),ys=new Float32Array(N),zs=new Float32Array(N);
 const v=new T.Vector3();
 let nv=0,ni=0;
 for(const p of parts){
  const M=new T.Matrix3().getNormalMatrix(p.world);
  for(let i=0;i<p.n;i++){
   v.fromArray(p.pos,i*3).applyMatrix4(p.world);v.y-=pivot;v.toArray(world,(nv+i)*3);
   v.fromArray(p.norm,i*3).applyMatrix3(M).normalize().toArray(normal,(nv+i)*3)
  }
  // Bake self shading on wheels and windows but never leave a train shadow on an empty rail.
  if(!p.local.mover||!['train','axle','rod','wind'].includes(p.local.mover))for(const i of p.indices)indices[ni++]=i+nv;
  nv+=p.n
 }
 for(let pass=0;pass<views;pass++){
  const y=1-2*(pass+.5)/views,r=Math.sqrt(1-y*y),a=pass*Math.PI*(3-Math.sqrt(5)),s=Math.sin(a),c=Math.cos(a),x=s*r,z=c*r;
  for(let i=0,k=0;i<N;i++,k+=3){
   const A=world[k],B=world[k+1],C=world[k+2],d=A*s+C*c;
   xs[i]=(A*c-C*s)*scale+res*.5;ys[i]=(r*B-d*y)*scale+res*.5;zs[i]=r*d+y*B;
  }
  depth.fill(-1000);
  for(let t=0;t<ni;t+=3){
   const i=indices[t],j=indices[t+1],k=indices[t+2],ax=xs[i],ay=ys[i],az=zs[i],bx=xs[j],by=ys[j],cx=xs[k],cy=ys[k];
   const l=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),rt=Math.min(res-1,Math.floor(Math.max(ax,bx,cx)));
   const b=Math.max(0,Math.ceil(Math.min(ay,by,cy))),top=Math.min(res-1,Math.floor(Math.max(ay,by,cy)));
   if(l>rt||b>top)continue;
   const den=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);if(Math.abs(den)<1e-5)continue;
   const ux=(cy-ay)/den,uy=(ax-cx)/den,vx=(ay-by)/den,vy=(bx-ax)/den,db=zs[j]-az,dc=zs[k]-az;
   for(let y0=b;y0<=top;y0++){
    let u=(l-ax)*ux+(y0-ay)*uy,w=(l-ax)*vx+(y0-ay)*vy;
    for(let x0=l,o=y0*res+l;x0<=rt;x0++,o++,u+=ux,w+=vx){
     if(u<0||w<0||u+w>1)continue;
     const d=az+db*u+dc*w;if(d>depth[o])depth[o]=d;
    }
   }
  }
  for(let i=0,k=0;i<N;i++,k+=3){
   const dot=x*normal[k]+y*normal[k+1]+z*normal[k+2];if(dot<=0)continue;
   wt[i]+=dot;
   const ix=Math.round(xs[i]),iy=Math.round(ys[i]);
   const dz=depth[iy*res+ix]-zs[i];
   if(dz>.017+.018/dot)light[i]+=dot/(1+dz*dz*.72)
  }
 }
 let q=0;
 for(const p of parts)for(let i=0;i<p.n;i++,q++)p.shade[i]=Math.round(255*(1-Math.min(1,light[q]/Math.max(.0001,wt[q]))));
 console.log('AO',N,views,'directions');
}
