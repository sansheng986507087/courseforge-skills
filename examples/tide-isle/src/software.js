// Depth-buffered fallback for browsers with WebGL2 disabled. This renderer uses
// the unpacked geometry directly, including articulated parts and baked occlusion.
import * as T from 'three';

const {min,max,floor,ceil,abs,sin,cos,sqrt,round}=Math;
const clamp=(n,a=0,b=1)=>n<a?a:n>b?b:n;
const smooth=(a,b,t)=>{const v=clamp((t-a)/(b-a));return v*v*(3-2*v)};
const mix=(a,b,k)=>a+(b-a)*k;
const rgb=(r,g,b)=>0xff000000|(clamp(b,0,255)<<16)|(clamp(g,0,255)<<8)|clamp(r,0,255);
const V=T.Vector3,M=T.Matrix4;
const SUN=new V(-.633,1,.795).normalize();
const MAP=768, SCALE=MAP/26;
const LEN=8;

// Screen-space depth is 1 - NDC.z, affine after division even in a hybrid
// camera. Larger values are in front. Pixel centres are at (x+.5,y+.5).
function target(w,h,shadow=false){
  const depth=new Float32Array(w*h);
  if(shadow)return {w,h,depth};
  const image=new ImageData(w,h),pixels=new Uint32Array(image.data.buffer);
  return {w,h,depth,image,pixels};
}
function triangle(dst,p,a,b,c,side,depthOnly){
  const ax=p[a],ay=p[a+1],bx=p[b],by=p[b+1],cx=p[c],cy=p[c+1];
  const ux=bx-ax,uy=by-ay,vx=cx-ax,vy=cy-ay;
  const det=ux*vy-vx*uy;
  if(side?(det*side>-.00001):(abs(det)<.00001))return;
  const {w,h,depth,pixels}=dst;
  const lo=max(0,ceil(min(ay,by,cy)-.5)),hi=min(h-1,floor(max(ay,by,cy)-.5));
  if(hi<lo)return;
  const left=max(0,ceil(min(ax,bx,cx)-.5)),right=min(w-1,floor(max(ax,bx,cx)-.5));
  if(right<left)return;
  const inv=1/det,du=vy*inv,dv=-uy*inv;
  const za=p[a+2],zu=p[b+2]-za,zv=p[c+2]-za;
  const ra=p[a+3],ga=p[a+4],ba=p[a+5];
  const ru=p[b+3]-ra,gu=p[b+4]-ga,bu=p[b+5]-ba;
  const rv=p[c+3]-ra,gv=p[c+4]-ga,bv=p[c+5]-ba;
  // Close-up roofs and long rails can create very thin triangles with large
  // bounding boxes. Restrict those to the exact edge intersections per row.
  const scan=right-left>14 && hi-lo>5;
  const su=ux/uy,sv=vx/vy,sw=(cx-bx)/(cy-by);
  for(let y=lo;y<=hi;y++){
    const yy=y+.5,dy=yy-ay;
    let start=left,end=right;
    if(scan){
      const ab=(ay<=yy)!==(by<=yy),ac=(ay<=yy)!==(cy<=yy);
      const k=ab?ax+dy*su:ax+dy*sv;
      const l=ab&&ac?ax+dy*sv:bx+(yy-by)*sw;
      start=max(start,ceil(min(k,l)-.500002));end=min(end,floor(max(k,l)-.499998));
    }
    let u=((start+.5-ax)*vy-dy*vx)*inv,v=(ux*dy-uy*(start+.5-ax))*inv;
    let j=y*w+start;
    for(let x=start;x<=end;x++,u+=du,v+=dv,j++){
      if(u<-.000002||v<-.000002||u+v>1.000002)continue;
      const z=za+zu*u+zv*v;
      if(z<=depth[j])continue;
      depth[j]=z;
      if(!depthOnly){
        pixels[j]=0xff000000|((ba+bu*u+bv*v)<<16)|((ga+gu*u+gv*v)<<8)|(ra+ru*u+rv*v);
      }
    }
  }
}
// Clip in homogeneous space before dividing. Large piers intersect the water
// and airborne details occasionally cross the near plane during a fly-through.
function clipTriangle(dst,p,a,b,c,flags,side,tmp){
  let poly=[];
  for(const n of [a,b,c]){
    const w=p[n+6];
    poly.push([p[n]*w,p[n+1]*w,p[n+2]*w,p[n+3],p[n+4],p[n+5],w,p[n+7]]);
  }
  for(const bit of [16,32,64]){
    if(!(flags&bit))continue;
    const dist=bit===16?v=>2*v[6]-v[2]:bit===32?v=>v[7]+.009:v=>v[2];
    let prev=poly[poly.length-1],old=dist(prev);
    const next=[];
    for(const curr of poly){
      const now=dist(curr);
      if((now<0)!==(old<0)){
        const f=old/(old-now),v=[];
        for(let j=0;j<8;j++)v.push(mix(prev[j],curr[j],f));
        next.push(v)
      }
      if(now>=0)next.push(curr);
      prev=curr;old=now;
    }
    if(next.length<3)return;
    poly=next;
  }
  for(let j=0;j<poly.length;j++){
    const v=poly[j],n=j*LEN,w=v[6];
    if(w<=1e-9)return;
    tmp[n]=v[0]/w;tmp[n+1]=v[1]/w;tmp[n+2]=v[2]/w;
    tmp[n+3]=v[3];tmp[n+4]=v[4];tmp[n+5]=v[5];
  }
  for(let j=2;j<poly.length;j++)triangle(dst,tmp,0,(j-1)*LEN,j*LEN,side,false)
}
function raster(dst,b,side,depthOnly=false){
  const {idx,p,flags,tmp}=b;
  for(let i=0;i<idx.length;i+=3){
    const a=idx[i],u=idx[i+1],v=idx[i+2];
    const aa=flags[a],bb=flags[u],cc=flags[v];
    if((aa&bb&cc)!==0)continue;
    const special=(aa|bb|cc)&112;
    if(special&&!depthOnly)clipTriangle(dst,p,a*LEN,u*LEN,v*LEN,special,side,tmp);
    else triangle(dst,p,a*LEN,u*LEN,v*LEN,side,depthOnly)
  }
}
function batch(obj){
  const attrs=obj.geometry.attributes,raw=attrs.position.array,n=raw.length/3;
  let moving=false;
  for(let q=obj;q;q=q.parent)if(q.userData.mover)moving=true;
  const b={
    obj,moving,id:obj.userData.partId,raw,ink:attrs.ink.array,k:attrs.kind.array,norm:attrs.normal.array,
    idx:obj.geometry.index.array,world:new Float32Array(raw.length),normal:new Float32Array(raw.length),
    lit:new Float32Array(n*6),p:new Float32Array(n*LEN),flags:new Uint8Array(n),tmp:new Float32Array(56),
    lamps:[],matrix:new M(),normalMat:new T.Matrix3(),ready:false
  };
  // In one draw group a lamp can contribute many vertices. Cluster them into
  // light sources in object space, so the train carries its own headlight.
  if(b.id!=='horizon'){
    for(let i=0;i<n;i++){
      const k=b.k[i];
      if(k!==5&&k!==4)continue;
      const point=new V(raw[i*3],raw[i*3+1],raw[i*3+2]);
      const r=k===4?.58:.38;
      let light=b.lamps.find(l=>l.k===k&&l.first.distanceToSquared(point)<r*r);
      if(!light){
        light={k,first:point,box:new T.Box3()};b.lamps.push(light)
      }
      light.box.expandByPoint(point);
    }
    for(const l of b.lamps){
      l.pos=l.box.getCenter(new V());
      const r=l.box.getSize(new V()).length()*.48;
      l.radius=l.k===5?.33+2.65*r:.28+1.3*r;l.push=l.k===5?r*1.18:r*.45;
      l.gain=l.k===5?.8:.23;
      if(l.k===5&&b.id==='rail'&&obj.userData.mover==='train'){l.gain=1.13;l.radius=1.32}
      if(l.k===5&&b.id==='light'&&abs(l.pos.y-4.28)<.42){l.radius=2.31;l.gain=.64;l.push=.47}
    }
  }
  return b
}
function updateWorld(b){
  const {raw,norm,world,normal}=b,m=b.obj.matrixWorld;
  if(b.ready&&!b.moving&&m.equals(b.matrix))return false;
  b.matrix.copy(m);b.ready=true;
  const a=m.elements,q=b.normalMat.getNormalMatrix(m).elements;
  for(let j=0;j<raw.length;j+=3){
    const x=raw[j],y=raw[j+1],z=raw[j+2];
    world[j]=a[0]*x+a[4]*y+a[8]*z+a[12];
    world[j+1]=a[1]*x+a[5]*y+a[9]*z+a[13];
    world[j+2]=a[2]*x+a[6]*y+a[10]*z+a[14];
    const u=norm[j],v=norm[j+1],w=norm[j+2];
    const nx=q[0]*u+q[3]*v+q[6]*w,ny=q[1]*u+q[4]*v+q[7]*w,nz=q[2]*u+q[5]*v+q[8]*w;
    const factor=1/sqrt(nx*nx+ny*ny+nz*nz+1e-18);
    normal[j]=nx*factor;normal[j+1]=ny*factor;normal[j+2]=nz*factor;
  }
  return true;
}
function cast(b,shadow){
  if(b.id==='horizon'||b.moving)return;
  const {world,p,flags}=b;
  for(let j=0,n=0,i=0;j<world.length;j+=3,n+=LEN,i++){
    const y=world[j+1];
    p[n]=(world[j]+.633*y+13)*SCALE;
    p[n+1]=(world[j+2]-.795*y+13)*SCALE;
    p[n+2]=y+1;
    flags[i]=0;
  }
  raster(shadow,b,0,true)
}
function shade(heights,x,y,z,lit){
  if(lit<=0)return 1;
  const u=(x+.633*y+13)*SCALE|0,v=(z-.795*y+13)*SCALE|0;
  if(u<2||v<2||u>=MAP-2||v>=MAP-2)return 1;
  const a=v*MAP+u,k=y+1.042+.045*(1-lit);
  return 1-((heights[a]>k)*2+(heights[a+1]>k)+(heights[a-1]>k)+(heights[a+MAP]>k)+(heights[a-MAP]>k))*.147;
}
function bake(b,heights,lens){
  const {normal,world,lit,k,ink}=b;
  for(let j=0,i=0,v=0;j<world.length;j+=3,i++,v+=6){
    const nx=normal[j],ny=normal[j+1],nz=normal[j+2];
    const x=world[j],y=world[j+1],z=world[j+2];
    const tag=k[i],a=i*4,r=ink[a],g=ink[a+1],blue=ink[a+2],ao=.47+.53*ink[a+3]/255;
    const hemi=ny*.5+.5;
    const nd=max(0,nx*SUN.x+ny*SUN.y+nz*SUN.z);
    const vis=b.id==='horizon'?1:shade(heights,x,y,z,nd);
    const sun=(.52*nd+.48*sqrt(nd))*vis;
    const direct=.554*sun*(.62+.38*ao),ambient=.88*ao,bounce=max(0,-ny)*.16;
    const grit=tag===2||tag===3||tag===11?((i*15473&15)-7)*.35:0;
    let dr=r*((.69+.041*hemi)*ambient+bounce+direct)+grit;
    let dg=g*((.541+.315*hemi)*ambient+bounce*.61+direct*.839)+grit;
    let db=blue*((.455+.605*hemi)*ambient+bounce*.25+direct*.65)+grit;
    dr=dr*(.905+.095*dr/255)+3;dg=dg*(.905+.095*dg/255)+6;db=db*(.905+.095*db/255)+13-8*sun;
    const moon=max(0,-.185*nx+.647*ny-.74*nz);
    const ax=abs(x),dy=y-2.53,dx=ax-.86,dz=z-4.34,sx=ax-4.06,sz=z-3.04,ux=ax-2.3,uz=z-.59;
    const lx=x-lens.x,ly=y-lens.y,lz=z-lens.z;
    let warm=.23/(.23+dx*dx+dy*dy+dz*dz)+.28/(.28+sx*sx+dy*dy+sz*sz)+.31/(.31+ux*ux+dy*dy+uz*uz)+1.22/(.7+lx*lx+ly*ly+lz*lz);
    if(b.id==='rail'){
      const radius=sqrt(x*x*.701+z*z)-6.83;
      warm+=.52/(1+5*radius*radius+5*(y-1.7)*(y-1.7));
    }
    let nr=r*(.122+.127*hemi+.245*moon)*ao+4+(59+r*.77)*warm;
    let ng=g*(.171+.179*hemi+.349*moon)*ao+7+(31+g*.405)*warm;
    let nb=blue*(.344+.263*hemi+.57*moon)*ao+23+(7+blue*.1)*warm;
    if(tag===4){dr+=13;dg+=23;db+=30;nr=255;ng=141+g*.34;nb=35+g*.36}
    else if(tag===5){dr=dr*.34+168;dg=dg*.34+159;db=db*.34+114;nr=284;ng=241;nb=155}
    else if(tag===6){dr+=36*hemi*(1-sun)*ao;dg+=33*hemi*(1-sun)*ao}
    else if(tag===7){dr=dr*.55+114;dg=dg*.55+113;db=db*.55+108;nr*=.82;ng*=.82;nb*=.82}
    else if(tag===9){dr+=34;dg+=27;db+=22}
    if(b.id==='horizon'){
      const haze=.74*smooth(10.5,45,sqrt(x*x+z*z));
      dr=mix(dr,119,haze);dg=mix(dg,200,haze);db=mix(db,224,haze);
      nr=mix(nr,30,haze);ng=mix(ng,54,haze);nb=mix(nb,106,haze)
    }
    lit[v]=dr;lit[v+1]=dg;lit[v+2]=db;lit[v+3]=nr;lit[v+4]=ng;lit[v+5]=nb;
  }
}
function project(b,matrix,out,eye,night,selected,mirror,eyeDepth){
  const {world,normal,lit,p,flags,k}=b,e=matrix.elements;
  const hot=selected===b.id?1:0,hor=b.id==='horizon';
  const nearLimit=b.obj.userData.mover==='air'?10.5:3.83;
  const W=out.w*.5,H=out.h*.5;
  const vx=eye.x,vy=eye.y,vz=eye.z,hy=vy+SUN.y,hx=vx+SUN.x,hz=vz+SUN.z;
  const mag=1/sqrt(hx*hx+hy*hy+hz*hz+1e-12);
  const day=1-night, reuse=mirror&&b.drawn;
  for(let j=0,n=0,i=0,v=0;j<world.length;j+=3,n+=LEN,i++,v+=6){
    const x=world[j],h=world[j+1],y=mirror?-h:h,z=world[j+2];
    const cx=e[0]*x+e[4]*y+e[8]*z+e[12],cy=e[1]*x+e[5]*y+e[9]*z+e[13];
    const cz=e[2]*x+e[6]*y+e[10]*z+e[14],w=e[3]*x+e[7]*y+e[11]*z+e[15];
    const q=w===0?1e-10:w,iw=1/q;
    p[n]=(1+cx*iw)*W;p[n+1]=(1-cy*iw)*H;p[n+2]=(w-cz)*iw;
    p[n+6]=q;p[n+7]=h;
    flags[i]=(cx<-w?1:cx>w?2:0)|(cy<-w?4:cy>w?8:0)|(cz< -w?16:cz>w?64:0)|(h<-.009?32:0)|(hor&&eyeDepth-vx*x-vy*h-vz*z<nearLimit?128:0);
    if(reuse)continue;
    const nx=normal[j],ny=normal[j+1],nz=normal[j+2];
    let edge=clamp(1-nx*vx-ny*vy-nz*vz);
    edge*=edge*edge;
    let spec=max(0,(nx*hx+ny*hy+nz*hz)*mag);
    spec*=spec;spec*=spec;spec*=spec;spec=spec*spec*spec;
    const shiny=k[i]===4||k[i]===1;
    const gloss=spec*(19+(shiny?76*spec*spec:0))*day;
    const glow=hot*(36+137*edge),rim=edge*(.8+.5*ny);
    p[n+3]=clamp(lit[v]*day+lit[v+3]*night+glow+gloss+rim*(20+25*night),0,255);
    p[n+4]=clamp(lit[v+1]*day+lit[v+4]*night+glow*.71+gloss*.87+rim*(23+47*night),0,255);
    p[n+5]=clamp(lit[v+2]*day+lit[v+5]*night+glow*.18+gloss*.7+rim*(25+81*night),0,255);
  }
  raster(out,b,mirror?-1:1)
}


// Periodic value-noise and wave tables avoid a random or trig call for each
// fragment. Their phase is derived from scene time, so reset is reproducible.
function oceanTables(){
  const noise=new Float32Array(65536),waves=new Float32Array(65536),sine=new Float32Array(1024);
  let seed=323410;
  for(let i=0;i<noise.length;i++){seed=(seed*1664525+1013904223)>>>0;noise[i]=seed/4294967296}
  for(let i=0;i<sine.length;i++)sine[i]=sin(i*Math.PI/512);
  function field(x,y){
    const i=floor(x),j=floor(y),u=x-i,v=y-j;
    const a=i&255,b=i+1&255,r=(j&255)<<8,s=(j+1&255)<<8;
    return mix(mix(noise[r+a],noise[r+b],u),mix(noise[s+a],noise[s+b],u),v)
  }
  for(let z=0;z<256;z++)for(let x=0;x<256;x++){
    waves[z*256+x]=field(x/32,z/16)*.4+field(x/16,z/8)*.24+field(x/8,z/4)*.18+field(x/4,z/2)*.11+noise[(z<<8)+x]*.07
  }
  return {field,noise,waves,sine}
}
function atmosphere(out,cam,state,mirror,table,heights,lightPos){
  const {night=0,t=0,map=0}=state;
  const {w,h,depth,pixels}=out;
  const {waves,noise,field,sine}=table,day=1-night;
  const inv=new M().multiplyMatrices(cam.matrixWorld,cam.projectionMatrixInverse).elements;
  const aa=1/(inv[15]-inv[11]),bb=1/(inv[15]+inv[11]);
  const dx=2/w,px0=-1+1/w;
  const ux=inv[0]*aa*dx,uz=inv[2]*aa*dx;
  const vx=inv[0]*bb*dx-ux,vz=inv[2]*bb*dx-uz;
  const moving=!state.precise,land=map>.985;
  const horizontal=abs(cam.matrixWorld.elements[10])>.6;
  const gridScale=1/max(.00001,sqrt(ux*ux+uz*uz));
  const angle=t*.62+1.645,ax=sin(angle),az=cos(angle);
  const offx=floor(7.78*t),offz=floor(10.8*t);
  const phase=t*335;
  for(let y=0;y<h;y++){
    const sy=1-(2*y+1)/h;
    const rx=inv[0]*px0+inv[4]*sy+inv[12];
    const ry=inv[1]*px0+inv[5]*sy+inv[13];
    const rz=inv[2]*px0+inv[6]*sy+inv[14];
    const x0=(rx-inv[8])*aa,y0=(ry-inv[9])*aa,z0=(rz-inv[10])*aa;
    const dx0=(rx+inv[8])*bb-x0,dy=(ry+inv[9])*bb-y0,dz0=(rz+inv[10])*bb-z0;
    const plane=dy<-.000001&&y0>-.01?-y0/dy:0;
    const sea=plane>0;
    const wx=x0+plane*dx0,wz=z0+plane*dz0,wxStep=ux+plane*vx,wzStep=uz+plane*vz;
    const isTop=abs(dy)>abs(dx0)+abs(dz0);
    const gy=isTop?z0:y0,gridY=abs(gy-round(gy))*gridScale;
    const baseG=mix(128+69*y/h,24+41*y/h,night);
    const baseB=mix(233+15*y/h,51+63*y/h,night);
    const waterBand=!isTop&&y0<0;
    const baseR=waterBand?mix(90,25,night):mix(102+92*y/h,12+35*y/h,night);
    const gMix=map>.24?smooth(.24,.985,map)*(isTop?.78:1):0;
    const reflectRow=mirror?floor((y+.5)*mirror.h/h):0;
    for(let x=0,j=y*w;x<w;x++,j++){
      if(depth[j]>0)continue;
      if(moving&&map<.18&&(x&1)&&!depth[j-1]){pixels[j]=pixels[j-1];continue}
      let r=0,g=0,b=0;
      if(!land||isTop){
        const dxr=dx0+x*vx,dzr=dz0+x*vz;
        const invlen=1/sqrt(dxr*dxr+dy*dy+dzr*dzr);
        const X=dxr*invlen,Y=dy*invlen,Z=dzr*invlen;
        if(!sea){
          const above=max(0,Y);
          const fog=1/(1+above*12)**2,high=smooth(.025,.47,above);
          r=day*(77+180*fog-37*high)+night*(15+89*fog-7*high);
          g=day*(193+49*fog-47*high)+night*(36+37*fog-19*high);
          b=day*(249-54*fog-16*high)+night*(91+46*fog-36*high);
          const a=X/(.115+above)*2.63-t*.038+6.42,d=Z/(.115+above)*2.63+.011*t+9.3;
          const puff=.566*field(a,d)+.276*field(a*2.11+12,d*2.11)+.158*field(a*5.1,d*5.1+8);
          const cloud=smooth(.522,.666,puff)*smooth(.0,.059,above)*(.84-.42*night);
          r=mix(r,244-160*night,cloud);g=mix(g,244-157*night,cloud);b=mix(b,242-102*night,cloud);
          if(night>.001){
            const mx=X+.101,my=Y-.0794,mz=Z+.9918;
            const d2=mx*mx+my*my+mz*mz;
            const disk=1-smooth(.000894,.001012,d2),halo=1/(1+340*d2);
            const starx=(X+Z*.316)*57,stary=Y*58;
            const ix=round(starx),iy=round(stary),v=noise[(ix&255)+((iy&255)<<8)];
            const st=v>.927?max(0,1-((starx-ix)**2+(stary-iy)**2)*106):0;
            const lum=(st*(.71+.28*sine[(phase+v*17000)&1023])+halo*.49)*night;
            r=mix(r+150*lum,252,night*disk);g=mix(g+198*lum,240,night*disk);b=mix(b+239*lum,190,night*disk);
          }
          if(above<.061){
            for(let k=0;k<3;k++){
              const z=field(X*(6+2*k)+k*15,Z*(6+k*2));
              const ridge=.004+z*z*(.058-.009*k)-.004*k;
              if(above<ridge){
                const amount=min(.9,(ridge-above)*480);
                r=mix(r,(209-37*k)*day+(72-18*k)*night,amount);
                g=mix(g,(226-17*k)*day+(69-16*k)*night,amount);
                b=mix(b,(229-7*k)*day+(125-14*k)*night,amount);
              }
            }
          }
        }else{
          const px=wx+wxStep*x,pz=wz+wzStep*x;
          const xx=floor(px*36),zz=floor(pz*46);
          const a=waves[((xx+offx)&255)+(((zz-offz)&255)<<8)];
          const c=waves[((zz+xx-offz)&255)+(((zz*2+offx)&255)<<8)];
          const n=(a-.5)*.76+(c-.5)*.45;
          const radius=sqrt(px*px*.7+pz*pz);
          const near=1-smooth(7.05,12.7,radius+1.65*n);
          const contact=1-smooth(5.35,7.48,radius);
          const shine=(1+Y)*(1+Y)*(1+Y);
          const foam=1-smooth(.01,.177,abs(radius+n-.094*sine[(phase+xx)&1023]-6.38));
          const surface=1-smooth(.002,.089,abs(radius+n*.56-7.12));
          const ripple=sine[(n*1790+radius*530-phase)&1023];
          const spark=max(0,(a-.58)*3.5)*max(0,(c-.44)*3);
          const sparkle=clamp((a-.432)*4.3+c-.5);
          const glint=sparkle*sparkle*sparkle;
          const rippleWhite=(max(0,ripple-.84)*1.09+surface*.19+max(0,.085-abs(n-.041*ripple)*2.1))*near+foam*.31+spark*.27;
          const noiseAmt=n*(.68+near*.25);
          const horizon=1-smooth(0,.075,-Y);
          const shallow=near*(1-shine*.33);
          let shadow=0;
          if(radius<9.3){
            const u=(px+13)*SCALE|0,v=(pz+13)*SCALE|0,k=u+v*MAP;
            shadow=.047*((heights[k]>1.085)+(heights[k-1]>1.085)+(heights[k+MAP]>1.085)+(heights[k+1]>1.085))*day;
          }
          const weight=1-contact*.28-shadow;
          r=day*(9+23*shallow+163*shine+44*noiseAmt)+night*(7+13*shine+19*noiseAmt);
          g=day*(145+64*shallow+87*shine+92*noiseAmt)+night*(28+69*shallow+26*shine+32*noiseAmt);
          b=day*(211-5*shallow+42*shine+53*noiseAmt)+night*(76+62*shallow+44*shine+46*noiseAmt);
          r=r*weight+190*rippleWhite*(1-.73*night);g=g*weight+88*rippleWhite;b=b*weight+55*rippleWhite;
          if(mirror&&radius<22){
            const mx=floor((x+.5)*mirror.w/w+(c-.5)*6),my=reflectRow+round((a-.5)*(5+9*near));
            const mj=mx+my*mirror.w;
            if(mx>=0&&mx<mirror.w&&my>=0&&my<mirror.h&&mirror.depth[mj]>0){
              const other=mirror.pixels[mj];
              const f=.255+night*.248+.14*shine+.09*ripple;
              r=mix(r,other&255,f);g=mix(g,other>>8&255,f);b=mix(b,other>>16&255,f);
            }
          }
          if(night>.001){
            const dx=px-lightPos.x,dz=pz-lightPos.z;
            const focus=(dx*ax+dz*az)/sqrt(dx*dx+dz*dz+.0001);
            const beam=smooth(.98,.9996,focus)*smooth(7.6,11.8,radius);
            const spec=max(0,1-abs(X+.102)*5.3)*(1-smooth(.10,.48,-Y));
            const moon=(glint*(.76+.6*spec)+.018)*spec*night;
            const on=night*(spark*.46+.046);
            r+=on*270*beam+141*moon;g+=on*156*beam+173*moon;b+=on*35*beam+208*moon;
          }else if(-Y<.52){
            const on=max(0,1-abs(X+.532)*3.35)*max(0,1-abs(Y+.217)*4.2)*(spark*.3+.93*glint+.059);
            r+=on*253;g+=on*226;b+=on*183;
          }
          if(horizon>.001){
            r=mix(r,171-120*night,horizon);g=mix(g,216-154*night,horizon);b=mix(b,242-127*night,horizon);
          }
        }
      }
      if(gMix>0){
        const gx=horizontal||isTop?x0+ux*x:z0+uz*x;
        const sep=abs(gx-round(gx))*gridScale;
        const dot=max(0,1-(sep*sep+gridY*gridY)*.37),line=max(0,1-min(sep,gridY));
        const grid=44*dot+15*line;
        r=mix(r,baseR+grid,gMix);
        g=mix(g,(waterBand?mix(206,81,night):baseG+68*day)+grid,gMix);
        b=mix(b,(waterBand?mix(225,130,night):baseB)+grid,gMix);
      }
      pixels[j]=rgb(r,g,b);
    }
  }
}
function halos(out,all,cam,vp,night,map,t,light){
  if(night<.002)return;
  const {w,h,depth,pixels}=out;
  const q=new T.Vector4(),wp=new V();
  function screen(pos){
    q.set(pos.x,pos.y,pos.z,1).applyMatrix4(vp);
    if(q.w<=0||q.z<-q.w||q.z>q.w)return null;
    return {x:(q.x/q.w+1)*w/2,y:(1-q.y/q.w)*h/2,z:1-q.z/q.w,s:h*.5*cam.projectionMatrix.elements[5]/q.w}
  }
  function add(i,f){
    const px=pixels[i];pixels[i]=rgb((px&255)+266*f,(px>>8&255)+147*f,(px>>16&255)+50*f)
  }
  for(const b of all){
    for(const lamp of b.lamps){
      wp.copy(lamp.pos).applyMatrix4(b.obj.matrixWorld);
      const d=wp.distanceTo(cam.position);if(d<lamp.push+.075)continue;
      wp.lerp(cam.position,lamp.push/d);
      const o=screen(wp);if(!o)continue;
      const rad=min(.42*h,o.s*lamp.radius),inv=1/(rad*rad);
      if(rad<1)continue;
      const x0=max(0,floor(o.x-rad)),x1=min(w-1,ceil(o.x+rad));
      const y0=max(0,floor(o.y-rad)),y1=min(h-1,ceil(o.y+rad));
      const bright=night*lamp.gain;
      for(let y=y0;y<=y1;y++){
        const sy=(y-o.y)**2;
        for(let x=x0,i=x0+y*w;x<=x1;x++,i++){
          if(depth[i]>o.z+.000005)continue;
          const d2=(sy+(x-o.x)**2)*inv;
          if(d2>=1)continue;
          add(i,bright*(1-d2)**2/(1+81*d2));
        }
      }
    }
  }
  if(map>.73)return;
  const start=screen(light),end=screen(wp.set(light.x+12*sin(t*.62+1.645),light.y-1.62,light.z+12*cos(t*.62+1.645)));
  if(!start||!end)return;
  const dx=end.x-start.x,dy=end.y-start.y,L=dx*dx+dy*dy;
  if(L<30)return;
  const radius=max(start.s*.3,end.s*1.82);
  const x0=max(0,floor(min(start.x,end.x)-radius)),x1=min(w-1,ceil(max(start.x,end.x)+radius));
  const y0=max(0,floor(min(start.y,end.y)-radius)),y1=min(h-1,ceil(max(start.y,end.y)+radius));
  for(let y=y0;y<=y1;y++)for(let x=x0,i=x0+y*w;x<=x1;x++,i++){
    const u=x-start.x,v=y-start.y,f=(u*dx+v*dy)/L;
    if(f<=0||f>=1||depth[i]>mix(start.z,end.z,f))continue;
    const r=mix(start.s*.3,end.s*1.82,f),dist=abs(u*dy-v*dx)/sqrt(L);
    if(dist<r)add(i,night*.32*(1-f*f)*(1-dist/r)**1.5);
  }
}


// High contrast features smaller than one sample (railings, frames and
// weather vanes) benefit from a directional filter. Keep straight lines sharp.
function soften(out,copy){
  const {pixels:p,depth,w,h}=out;
  copy.set(p);
  for(let y=1;y<h-1;y++){
    for(let x=1,j=y*w+1;x<w-1;x++,j++){
      if(!depth[j]&&!depth[j-1]&&!depth[j+1]&&!depth[j-w]&&!depth[j+w])continue;
      const a=copy[j],l=copy[j-1],r=copy[j+1],u=copy[j-w],d=copy[j+w];
      const ax=a>>8&255,lx=l>>8&255,rx=r>>8&255,ux=u>>8&255,dx=d>>8&255;
      const hor=abs(lx-rx),vert=abs(ux-dx);
      const corner=hor>24&&vert>24;
      const fine=abs(4*ax-lx-rx-ux-dx)>322;
      if(!corner&&!fine)continue;
      const f=corner?.097:.059,rest=1-4*f;
      p[j]=rgb(rest*(a&255)+f*((l&255)+(r&255)+(u&255)+(d&255)),
        rest*ax+f*(lx+rx+ux+dx),rest*(a>>16&255)+f*((l>>16&255)+(r>>16&255)+(u>>16&255)+(d>>16&255)));
    }
  }
}
function glints(out,vp,noise,t,night){
  const {w,h,depth,pixels}=out,ndc=new T.Vector4();
  for(let i=0;i<450;i++){
    const rad=8.33+noise[i*3]*13.55,angle=noise[i*3+1]*6.283;
    const pulse=sin(t*(1.3+noise[i*3+2]*1.38)+i*5.045);
    if(pulse<.824)continue;
    ndc.set(rad*1.09*sin(angle),.008,rad*cos(angle),1).applyMatrix4(vp);
    if(ndc.w<=0||abs(ndc.x)>ndc.w||abs(ndc.y)>ndc.w)continue;
    const x=(1+ndc.x/ndc.w)*w*.5,y=(1-ndc.y/ndc.w)*h*.5;
    const size=clamp(.0044*w/ndc.w,1.3,9),amp=(pulse-.824)*5.68;
    const fromX=max(0,floor(x-size)),toX=min(w-1,ceil(x+size));
    const fromY=max(0,floor(y-size)),toY=min(h-1,ceil(y+size));
    for(let py=fromY;py<=toY;py++)for(let px=fromX,j=py*w+px;px<=toX;px++,j++){
      if(depth[j]>0)continue;
      const dx=abs(px-x),dy=abs(py-y),across=min(dx,dy),r=max(dx,dy);
      const a=max(0,1-r/size)*amp/(.42+across*across*5.2);
      const c=pixels[j];pixels[j]=rgb((c&255)+a*(171-59*night),(c>>8&255)+170*a,(c>>16&255)+193*a);
    }
  }
}
export function software(canvas){
  const ctx=canvas.getContext('2d',{alpha:false,desynchronized:false});
  if(!ctx)throw new Error('当前浏览器无法启动二维绘图。');
  const material=new T.MeshBasicMaterial();
  const heights=target(MAP,MAP,true),ocean=oceanTables();
  const vp=new M(),cachedVP=new M(),frustum=new T.Frustum(),reflectedFrustum=new T.Frustum(),mirrored=new M(),flip=new M().makeScale(1,-1,1);
  const bounds=new T.Box3();let eyeDepth=0;
  const eye=new V(),lens=new V();
  let scene,all=[],still=[],mobile=[],ready=false;
  let width=0,height=0,scale=1,frame,base,mirrorBase,mirror;
  let lastNight=-1,lastAmount,lastShadow,lastSelection,lastMap,lastVis,hasBase=false,limit=854,cost=0;
  const stats={};
  let edgeBuffer;
  function use(model){
    scene=model;all=model.pick.map(batch);still=all.filter(b=>!b.moving);mobile=all.filter(b=>b.moving);
    ready=hasBase=false;
  }
  function size(w,h,ratio=1){
    width=max(1,w);height=max(1,h);scale=clamp(ratio,.25,3);
    hasBase=false;
  }
  function resize(precise){
    const factor=min(scale,(precise?1280:limit)/max(width,height));
    const w=max(1,round(width*factor)),h=max(1,round(height*factor));
    if(frame&&w===frame.w&&h===frame.h)return;
    canvas.width=w;canvas.height=h;frame=target(w,h);base=target(w,h);edgeBuffer=new Uint32Array(w*h);
    const rw=max(1,round(w*.3125)),rh=max(1,round(h*.3125));
    mirrorBase=target(rw,rh);mirror=target(rw,rh);hasBase=false;
  }
  function draw(items,output,reflection,night,selected,map){
    for(const b of items){
      if(!reflection)b.drawn=false;
      if(!b.obj.visible)continue;
      if(b.id==='horizon'&&(map>.67||!scene.layers.get('horizon')?.visible))continue;
      if(reflection){
        bounds.copy(b.obj.geometry.boundingBox).applyMatrix4(b.obj.matrixWorld);
        if(!reflectedFrustum.intersectsBox(bounds))continue;
      }else if(!frustum.intersectsObject(b.obj))continue;
      if(reflection&&b.id==='horizon'&&!b.moving)continue;
      project(b,vp,output,eye,night,selected,reflection,eyeDepth);
      if(!reflection)b.drawn=true;
    }
  }
  function copy(from,to){
    to.pixels.set(from.pixels);to.depth.set(from.depth);
  }
  function render(cam,state){
    const begin=performance.now();
    const {night=0,t=0,map=0,selected='',explode=0}=state;
    const precise=state.precise||(state.paused&&!state.busy&&!state.touring&&(night===0||night===1));
    resize(precise);scene.hot=selected;
    vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
    frustum.setFromProjectionMatrix(vp);
    eye.setFromMatrixColumn(cam.matrixWorld,2).normalize();eyeDepth=eye.dot(cam.position);
    reflectedFrustum.setFromProjectionMatrix(mirrored.multiplyMatrices(vp,flip));
    lens.copy(scene.layers.get('light').position);lens.y+=4.28;
    const visibility=scene.layers.get('horizon')?.visible;
    const reflect=map<.96&&cam.position.y>.05&&eye.y<.96;
    if(!ready||lastAmount!==explode||(precise&&lastShadow!==explode)){
      for(const b of still)updateWorld(b);
      if(!ready||explode===0||explode===1||precise){
        heights.depth.fill(0);
        for(const b of still)cast(b,heights);lastShadow=explode;
      }
      for(const b of still)bake(b,heights.depth,lens);
      lastAmount=explode;ready=true;hasBase=false;
    }
    const bakeMs=performance.now();
    const dirty=!hasBase||!cachedVP.equals(vp)||lastSelection!==selected||lastVis!==visibility||lastNight!==night||lastMap!==map;
    if(dirty){
      base.depth.fill(0);base.pixels.fill(0);
      draw(still,base,false,night,selected,map);
      if(reflect){
        mirrorBase.depth.fill(0);mirrorBase.pixels.fill(0);
        draw(still,mirrorBase,true,night,selected,map);
      }
      hasBase=true;cachedVP.copy(vp);lastNight=night;lastMap=map;lastSelection=selected;lastVis=visibility;
    }
    const fixedMs=performance.now();
    copy(base,frame);
    for(const b of mobile){updateWorld(b);bake(b,heights.depth,lens)}
    draw(mobile,frame,false,night,selected,map);
    if(reflect){copy(mirrorBase,mirror);draw(mobile,mirror,true,night,selected,map)}
    const modelMs=performance.now();
    atmosphere(frame,cam,state,reflect?mirror:null,ocean,heights.depth,lens);
    const bgMs=performance.now();
    halos(frame,all,cam,vp,night,map,t,lens);
    if(map<.72)glints(frame,vp,ocean.noise,t,night);
    if(precise)soften(frame,edgeBuffer);
    ctx.putImageData(frame.image,0,0);
    const finish=performance.now();
    stats.total=finish-begin;stats.bake=bakeMs-begin;stats.static=fixedMs-bakeMs;stats.dynamic=modelMs-fixedMs;stats.background=bgMs-modelMs;stats.lights=finish-bgMs;
    stats.width=frame.w;stats.height=frame.h;
    if(!precise){
      cost=cost?.8*cost+.2*stats.total:stats.total;
      if(cost>42&&limit>630){limit=max(630,limit-80);cost=34}
      else if(cost<21&&limit<1060){limit=min(1060,limit+75);cost=32}
    }
  }
  return {kind:'cpu',material,use,size,render,stats};
}
