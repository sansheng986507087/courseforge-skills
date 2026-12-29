// Portable fallback. Keep the exact model, poses, depth and picking. Complex
// floor reflection and halos can be omitted without changing the task.
function software(canvas,model){
  const {min,max,floor,ceil,abs,sqrt,round}=Math;
  const mix=(a,b,k)=>a+(b-a)*k;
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
    // Thin triangles can create very thin triangles with large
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
  // Clip triangles crossing the near or far plane before division.
  function clipTriangle(dst,p,a,b,c,flags,side,tmp){
    let poly=[];
    for(const n of [a,b,c]){
      const w=p[n+6];
      poly.push([p[n]*w,p[n+1]*w,p[n+2]*w,p[n+3],p[n+4],p[n+5],w,p[n+7]]);
    }
    for(const bit of [16,64]){
      if(!(flags&bit))continue;
      const dist=bit===16?v=>2*v[6]-v[2]:v=>v[2];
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
    const b={
      obj,id:obj.userData.id,raw,ink:attrs.ink.array,k:attrs.kind.array,norm:attrs.normal.array,
      idx:obj.geometry.index.array,world:new Float32Array(raw.length),normal:new Float32Array(raw.length),
      p:new Float32Array(n*LEN),flags:new Uint8Array(n),tmp:new Float32Array(56),
      matrix:new M(),normalMat:new T.Matrix3(),ready:false
    };
    return b;
  }
  function updateWorld(b){
    const {raw,norm,world,normal}=b,m=b.obj.matrixWorld;
    if(b.ready&&m.equals(b.matrix))return false;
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

  const batches=model.pick.map(batch),ctx=canvas.getContext('2d',{alpha:false});
  const vp=new M(),eye=new V(),halfway=new V();
  const shadow=target(512,512,true),sun=vector(model.stage.light||[-.633,1,.795]).normalize();
  const {center,radius}=model,scale=shadow.w/(2.3*radius);
  const horizontal=new V(0,1,0);
  if(sun.y>.995)horizontal.set(0,0,-1);
  horizontal.cross(sun).normalize();
  const vertical=new V().crossVectors(sun,horizontal);
  function cast(b){
    const {world,p,flags}=b;
    for(let j=0,n=0,i=0;j<world.length;j+=3,n+=LEN,i++){
      const x=world[j]-center.x,y=world[j+1]-center.y,z=world[j+2]-center.z;
      p[n]=(horizontal.x*x+horizontal.y*y+horizontal.z*z)*scale+shadow.w/2;
      p[n+1]=(vertical.x*x+vertical.y*y+vertical.z*z)*scale+shadow.h/2;
      p[n+2]=sun.x*x+sun.y*y+sun.z*z+radius*2;
      flags[i]=0;
    }
    raster(shadow,b,0,true);
  }
  function visible(x,y,z){
    x-=center.x;y-=center.y;z-=center.z;
    const u=round((horizontal.x*x+horizontal.y*y+horizontal.z*z)*scale+shadow.w/2);
    const v=round((vertical.x*x+vertical.y*y+vertical.z*z)*scale+shadow.h/2);
    if(u<1||v<1||u>=shadow.w-1||v>=shadow.h-1)return 1;
    const i=v*shadow.w+u,k=sun.x*x+sun.y*y+sun.z*z+radius*2.01,d=shadow.depth;
    return 1-.22*((d[i]>k)*2+(d[i-1]>k)+(d[i+1]>k));
  }
  function draw(b,out,state){
    const e=vp.elements,{world,normal,p,ink,k,flags}=b;
    const hot=state.selected&&state.selected===b.id?1:0,W=out.w*.5,H=out.h*.5;
    const {Key,Fill,Accent,glow}=state.palette;
    const fill=Fill.toArray(),key=Key.toArray(),accent=Accent.toArray();
    for(let j=0,n=0,i=0;j<world.length;j+=3,n+=LEN,i++){
      const x=world[j],y=world[j+1],z=world[j+2];
      const cx=e[0]*x+e[4]*y+e[8]*z+e[12],cy=e[1]*x+e[5]*y+e[9]*z+e[13];
      const cz=e[2]*x+e[6]*y+e[10]*z+e[14],w=e[3]*x+e[7]*y+e[11]*z+e[15];
      const q=w===0?1e-10:w,iw=1/q;
      p[n]=(1+cx*iw)*W;p[n+1]=(1-cy*iw)*H;p[n+2]=(w-cz)*iw;
      p[n+6]=q;p[n+7]=y;
      flags[i]=(cx<-w?1:cx>w?2:0)|(cy<-w?4:cy>w?8:0)|(cz< -w?16:cz>w?64:0);
      const nx=normal[j],ny=normal[j+1],nz=normal[j+2];
      const nd=max(0,nx*sun.x+ny*sun.y+nz*sun.z);
      const light=nd*.52+sqrt(nd)*.48;
      const ao=1-.53*(1-ink[4*i+3]/255)*(1-state.explode);
      const hemi=.5+.5*ny;
      let edge=clamp(1-nx*eye.x-ny*eye.y-nz*eye.z);
      edge*=edge*edge;
      let spec=max(0,nx*halfway.x+ny*halfway.y+nz*halfway.z);
      spec*=spec;spec*=spec;spec*=spec;spec=spec*spec*spec;
      const gloss=spec*(19+((k[i]===1||k[i]===4)?76*spec*spec:0));
      for(let c=0;c<3;c++){
        const base=ink[4*i+c];
        let color=base*(fill[c]*ao*(.52+.36*hemi)+key[c]*(.55*light+.11*max(0,-ny)));
        if(k[i]===5)color=mix(color,base*(1+.26*glow)+23*glow,min(1,.25+.82*glow));
        p[n+3+c]=clamp(color+gloss*key[c]+edge*21+hot*accent[c]*(38+151*edge)+4,0,255);
      }
    }
    raster(out,b,1);
  }
  // Shadow lookup after visibility, in world space. A shadow on one corner
  // of a broad polygon must not bleed across a whole triangle.
  function contact(out){
    const inv=vp.clone().invert().elements,{depth,pixels,w,h}=out;
    for(let y=0,i=0;y<h;y++){
      const b=1-(y+.5)*2/h;
      const wx=inv[4]*b+inv[12],wy=inv[5]*b+inv[13],wz=inv[6]*b+inv[14],ww=inv[7]*b+inv[15];
      for(let x=0;x<w;x++,i++){
        if(!depth[i])continue;
        const a=(x+.5)*2/w-1,z=1-depth[i],k=1/(inv[3]*a+inv[11]*z+ww);
        const lit=visible((inv[0]*a+inv[8]*z+wx)*k,(inv[1]*a+inv[9]*z+wy)*k,
                          (inv[2]*a+inv[10]*z+wz)*k);
        if(lit>=1)continue;
        const c=pixels[i],f=.64+.36*lit;
        pixels[i]=0xff000000|(((c>>16&255)*f)<<16)|(((c>>8&255)*f)<<8)|((c&255)*f);
      }
    }
  }
  const packColor=(r,g,b)=>0xff000000|((b|0)<<16)|((g|0)<<8)|(r|0);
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
        p[j]=packColor(rest*(a&255)+f*((l&255)+(r&255)+(u&255)+(d&255)),
          rest*ax+f*(lx+rx+ux+dx),rest*(a>>16&255)+f*((l>>16&255)+(r>>16&255)+(u>>16&255)+(d>>16&255)));
      }
    }
  }

  // Deterministic directions on a sphere. Only the camera rotates the stars.
  const stars=[];
  if(model.stage.backdrop==='stars'){
    for(let i=0;i<15000;i++){
      const a=i*2.3999632297,y=1-(i+.5)/7500,r=sqrt(1-y*y);
      stars.push(new V(Math.cos(a)*r,y,Math.sin(a)*r));
    }
  }
  function sky(out,cam,amount){
    if(!stars.length||amount>=.99)return;
    const e=cam.projectionMatrix.elements,inv=cam.quaternion.clone().invert(),p=new V();
    const {w,h,pixels}=out;
    function paint(i,q){
      const c=pixels[i],mix=q*(1-amount);
      pixels[i]=packColor((c&255)*(1-mix)+210*mix,
        ((c>>8)&255)*(1-mix)+233*mix,((c>>16)&255)*(1-mix)+255*mix);
    }
    for(let i=0;i<stars.length;i++){
      p.copy(stars[i]).applyQuaternion(inv);
      if(p.z>=-.01)continue;
      const x=(1+(p.x*e[0]+p.z*e[8])/(p.z*e[11]))*w*.5;
      const y=(1-(p.y*e[5]+p.z*e[9])/(p.z*e[11]))*h*.5;
      if(x<1||x>=w-1||y<1||y>=h-1)continue;
      const f=x-floor(x),g=y-floor(y),j=floor(y)*w+floor(x);
      const gain=.25+.7*((i*937)%100)/100;
      paint(j,gain*(1-f)*(1-g));paint(j+1,gain*f*(1-g));
      paint(j+w,gain*(1-f)*g);paint(j+w+1,gain*f*g);
    }
  }
  let out,copy,width=1,height=1,ratio=1;
  function size(w,h,r){width=w;height=h;ratio=r}
  function render(cam,state){
    const limit=state.precise?1700000:545000;
    const scale=min(state.precise?max(1.75,ratio):ratio,sqrt(limit/(width*height)));
    const w=max(1,round(width*scale)),h=max(1,round(height*scale));
    if(!out||w!==out.w||h!==out.h){
      out=target(w,h);copy=new Uint32Array(w*h);canvas.width=w;canvas.height=h;
    }
    let changed=false;
    for(const b of batches)if(updateWorld(b))changed=true;
    if(changed){
      shadow.depth.fill(0);
      for(const b of batches)cast(b);
    }
    const {Sky,Fog}=state.palette;
    for(let y=0;y<h;y++){
      const c=Sky.clone().lerp(Fog,y/h).multiplyScalar(255);
      const color=0xff000000|(round(c.z)<<16)|(round(c.y)<<8)|round(c.x);
      out.pixels.fill(color,y*w,(y+1)*w);
    }
    sky(out,cam,state.map||0);
    out.depth.fill(0);
    vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
    eye.set(0,0,1).applyQuaternion(cam.quaternion);halfway.copy(eye).add(sun).normalize();
    for(const b of batches)draw(b,out,state);
    contact(out);
    soften(out,copy);
    ctx.putImageData(out.image,0,0);
  }
  return {size,render,kind:'canvas2d'};
}
