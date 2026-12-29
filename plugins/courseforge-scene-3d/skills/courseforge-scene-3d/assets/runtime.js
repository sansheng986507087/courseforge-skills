(function(){
  'use strict';
  const directions={
    front:{label:'正面',yaw:0,pitch:0,axis:2},
    right:{label:'右面',yaw:-90,pitch:0,axis:0},
    top:{label:'俯视',yaw:0,pitch:90,axis:1}
  };
  const initial=view=>({yaw:view.yaw??-22,pitch:view.pitch??14,zoom:1});
  const aligned=(camera,key)=>camera.pitch===directions[key].pitch&&
    (camera.yaw-directions[key].yaw)%360===0;
  const separation=part=>part.explode??[0,0,0];
  function datum(part){
    const offset=part.pieces[0].center||[0,0,0];
    return part.center.map((v,i)=>v+offset[i]);
  }
  const tolerance=1e-9;
  function measure(a,b,view){
    const axis=directions[view].axis;
    const delta=b.map((v,i)=>v-a[i]);
    const gap=Math.hypot(...delta.filter((v,i)=>i!==axis));
    const d=delta[axis];
    return {distance:Math.hypot(...delta),gap,alignment:gap<=tolerance,
      depth:Math.abs(d)<=tolerance?'same':(d>0?'to':'from')};
  }
  // Keep exact model values for comparisons. Readouts must agree with the
  // alignment tolerance and should not suggest equality after rounding.
  function distanceReading(value){
    const rounded=n=>n<=tolerance ? 0 : Number(n.toPrecision(5));
    const gap=rounded(value.gap),distance=rounded(value.distance);
    return {gap,distance,roundedTie:value.depth!=='same'&&gap===distance};
  }
  function ready(camera,view,amount,target){
    return amount===0&&target===0&&aligned(camera,view);
  }
  if(typeof document==='undefined'){
    if(typeof module!=='undefined') module.exports={directions,initial,aligned,separation,datum,measure,distanceReading,ready};
    return;
  }
  const $=id=>document.getElementById(id);
  const model=JSON.parse($('data').textContent);
  const {parts,view={}}=model;
  const canSplit=parts.some(part=>part.explode!==undefined);
  if(!canSplit){
    $('explode').hidden=true;
    $('obscured').textContent='定位点被遮挡或移出画面。转动或缩小看看。';
  }
  const stage=$('stage'), canvas=$('gl'), fallback=$('flat');
  const radians=degrees=>degrees*Math.PI/180;
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
  const center=(bounds)=>bounds.min.map((v,i)=>(v+bounds.max[i])/2);
  const bounds=()=>({min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]});
  const include=(box,point)=>{
    for(let i=0;i<3;i++){
      box.min[i]=Math.min(box.min[i],point[i]);
      box.max[i]=Math.max(box.max[i],point[i]);
    }
  };

  // A part is a group of local solids. Construct its vertices and normals just once.
  function geometry(piece,emit){
    const [a,b,c]=piece.size;
    if(piece.shape==='box'){
      const radius=[a/2,b/2,c/2];
      for(let axis=0;axis<3;axis++) for(const sign of [-1,1]){
        const normal=[0,0,0];normal[axis]=sign;
        const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>{
          const p=[0,0,0],i=(axis+1)%3,j=(axis+2)%3;
          p[axis]=radius[axis]*sign;p[i]=u*radius[i];p[j]=v*radius[j];
          return p;
        });
        for(const i of [0,1,2,0,2,3])emit(corners[i],normal);
      }
      return;
    }
    if(piece.shape==='sphere'){
      const point=(u,v)=>{
        const lon=u*Math.PI*2/30,lat=(v/16-.5)*Math.PI;
        const n=[Math.sin(lon)*Math.cos(lat),Math.sin(lat),Math.cos(lon)*Math.cos(lat)];
        emit(n.map(x=>a*x),n);
      };
      for(let u=0;u<30;u++) for(let v=0;v<16;v++){
        point(u,v);point(u+1,v);point(u+1,v+1);
        point(u,v);point(u+1,v+1);point(u,v+1);
      }
      return;
    }
    const bottom=a,top=piece.shape==='frustum'?b:piece.shape==='cone'?0:a;
    const height=piece.shape==='frustum'?c:b, slope=(bottom-top)/height;
    const norm=Math.hypot(1,slope);
    function ring(i,upper){
      const angle=i*Math.PI/20,x=Math.sin(angle),z=Math.cos(angle);
      const radius=upper?top:bottom;
      return {p:[radius*x,upper?height/2:-height/2,radius*z],n:[x/norm,slope/norm,z/norm]};
    }
    for(let i=0;i<40;i++){
      const s=ring(i,false),t=ring(i+1,false),u=ring(i,true),v=ring(i+1,true);
      for(const vertex of [s,t,v]) emit(vertex.p,vertex.n);
      if(top) for(const vertex of [s,v,u]) emit(vertex.p,vertex.n);
      for(const p of [[0,-height/2,0],t.p,s.p]) emit(p,[0,-1,0]);
      if(top) for(const p of [[0,height/2,0],u.p,v.p]) emit(p,[0,1,0]);
    }
  }
  function rotation(angles=[0,0,0]){
    const [ax,ay,az]=angles.map(radians);
    const [cx,cy,cz]=[ax,ay,az].map(Math.cos),[sx,sy,sz]=[ax,ay,az].map(Math.sin);
    return ([x,y,z])=>{
      const y1=y*cx-z*sx,z1=y*sx+z*cx;
      const x1=x*cy+z1*sy,z2=-x*sy+z1*cy;
      return [x1*cz-y1*sz,x1*sz+y1*cz,z2];
    };
  }
  const world=[bounds(),bounds()];
  const mesh=parts.map(part=>{
    const raw=[],delta=separation(part);
    for(const piece of part.pieces){
      const transform=rotation(piece.rotate);
      const color=piece.color.slice(1).match(/../g).map(x=>parseInt(x,16)/255);
      const origin=add(part.center,piece.center||[0,0,0]);
      geometry(piece,(pos,normal)=>{
        const p=add(origin,transform(pos));
        include(world[0],p);include(world[1],add(p,delta));
        raw.push(...p,...transform(normal),...color);
      });
    }
    return {vertices:new Float32Array(raw),anchor:datum(part),delta};
  });
  const centers=world.map(center);
  // Bound both poses with a sphere so orbiting never cuts off an assembled model.
  const radii=centers.map((origin,end)=>{
    let radius=0;
    for(const {vertices,delta} of mesh) for(let i=0;i<vertices.length;i+=9){
      radius=Math.max(radius,Math.hypot(vertices[i]+end*delta[0]-origin[0],
        vertices[i+1]+end*delta[1]-origin[1],vertices[i+2]+end*delta[2]-origin[2]));
    }
    return radius;
  });
  const count=mesh.reduce((n,part)=>n+part.vertices.length/9,0);
  const screen=new Float32Array(count*6);
  const group=new Uint8Array(count/3);
  const resetView=()=>initial(view);
  let camera=resetView(),selected=0,amount=0,target=0,animation=null;
  let width=1,height=1,marker=[0,0];

  // Both renderers, the label and the hit test use exactly this projection.
  function project(){
    const center=centers[0].map((x,i)=>x+(centers[1][i]-x)*amount);
    const radius=radii[0]+amount*(radii[1]-radii[0]);
    const p=radians(camera.pitch),y=radians(camera.yaw);
    const cy=Math.cos(y),sy=Math.sin(y),cp=Math.cos(p),sp=Math.sin(p);
    const scale=.91*Math.min(width,height)*camera.zoom/radius;
    const kx=scale/width,ky=scale/height,kz=-.93/radius;
    const focus=mesh[selected];
    const [fx,fy,fz]=focus.anchor.map((x,i)=>x+focus.delta[i]*amount-center[i]);
    const bias=clamp((camera.zoom-1)*1.25,0,1);
    const shiftX=(fx*cy+fz*sy)*bias,shiftY=(fy*cp-(fz*cy-fx*sy)*sp)*bias;
    let cursor=0,low=1;
    for(let id=0;id<mesh.length;id++){
      const {vertices:v,delta}=mesh[id];
      const [dx,dy,dz]=delta.map((d,i)=>d*amount-center[i]);
      const highlight=id===selected;
      if(highlight){
        marker=[((fx*cy+fz*sy-shiftX)*kx+1)*width/2,
          (1-(fy*cp-(fz*cy-fx*sy)*sp-shiftY)*ky)*height/2];
      }
      for(let i=0;i<v.length;i+=9){
        const x=v[i]+dx,y=v[i+1]+dy,z=v[i+2]+dz;
        const z0=z*cy-x*sy;
        if(cursor%18===0)group[cursor/18]=id;
        screen[cursor++]=(x*cy+z*sy-shiftX)*kx;
        screen[cursor++]=(y*cp-z0*sp-shiftY)*ky;
        low=Math.min(low,screen[cursor-1]);
        screen[cursor++]=(y*sp+z0*cp)*kz;
        const nx=v[i+3]*cy+v[i+5]*sy,nz0=v[i+5]*cy-v[i+3]*sy;
        const ny=v[i+4]*cp-nz0*sp,nz=v[i+4]*sp+nz0*cp;
        const diffuse=Math.max(0,-.52*nx+.69*ny+.5*nz);
        const glint=Math.pow(Math.max(0,-.3*nx+.4*ny+.866*nz),28)*.19;
        const light=.68+.4*diffuse+.07*ny;
        const rim=highlight ? .095*Math.pow(1-Math.max(0,nz),3) : 0;
        screen[cursor++]=Math.min(1,v[i+6]*light+glint+rim+.022);
        screen[cursor++]=Math.min(1,v[i+7]*light+.92*glint+.75*rim+.036);
        screen[cursor++]=Math.min(1,v[i+8]*light+.81*glint+.064);
      }
    }
    $('shadow').style.top=((1-low)*50-4.4)+'%';
  }

  // The GPU consumes clip-space XYZ and RGB. Nearer fragments win a depth test.
  function gpu(){
    const gl=canvas.getContext('webgl',{alpha:true,antialias:true,depth:true});
    if(!gl)return null;
    function shader(type,src){
      const result=gl.createShader(type);
      gl.shaderSource(result,src);gl.compileShader(result);
      if(!gl.getShaderParameter(result,gl.COMPILE_STATUS))throw Error('Shader unavailable');
      return result;
    }
    const program=gl.createProgram();
    gl.attachShader(program,shader(gl.VERTEX_SHADER,`
      attribute vec3 point;
      attribute vec3 rgb;
      varying mediump vec3 color;
      void main(){ gl_Position=vec4(point,1.0); color=rgb; }`));
    gl.attachShader(program,shader(gl.FRAGMENT_SHADER,`
      precision mediump float;
      varying mediump vec3 color;
      void main(){ gl_FragColor=vec4(color,1.0); }`));
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Program unavailable');
    gl.useProgram(program);
    const buffer=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    for(const [key,offset] of [['point',0],['rgb',12]]){
      const slot=gl.getAttribLocation(program,key);
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot,3,gl.FLOAT,false,24,offset);
    }
    gl.enable(gl.DEPTH_TEST);
    return ()=>{
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.bufferData(gl.ARRAY_BUFFER,screen,gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES,0,count);
    };
  }

  // Software 2D projection with barycentric interpolation and a depth buffer.
  // A one-pixel pass on pointer release also identifies the visible part in WebGL.
  const ctx=fallback.getContext('2d');
  let pixels=null,depth=null;
  function raster(pickX,pickY){
    const picking=pickX!==undefined,w=fallback.width,h=fallback.height;
    if(!picking){
      if(!pixels||pixels.width!==w||pixels.height!==h){
        pixels=ctx.createImageData(w,h);
        depth=new Float32Array(w*h);
      }
      pixels.data.fill(0);depth.fill(Infinity);
    }
    let winner=-1,nearest=Infinity;
    const px=Math.floor(pickX*w/width),py=Math.floor(pickY*h/height);
    const s=screen;
    for(let i=0;i<s.length;i+=18){
      const ax=(s[i]+1)*w*.5,ay=(1-s[i+1])*h*.5;
      const bx=(s[i+6]+1)*w*.5,by=(1-s[i+7])*h*.5;
      const cx=(s[i+12]+1)*w*.5,cy=(1-s[i+13])*h*.5;
      if(picking&&(px+.5<Math.min(ax,bx,cx)||px+.5>Math.max(ax,bx,cx)||
         py+.5<Math.min(ay,by,cy)||py+.5>Math.max(ay,by,cy)))continue;
      const det=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);
      if(Math.abs(det)<1e-6)continue;
      const x1=picking?px:Math.max(0,Math.floor(Math.min(ax,bx,cx)));
      const x2=picking?px:Math.min(w-1,Math.ceil(Math.max(ax,bx,cx)));
      const y1=picking?py:Math.max(0,Math.floor(Math.min(ay,by,cy)));
      const y2=picking?py:Math.min(h-1,Math.ceil(Math.max(ay,by,cy)));
      for(let y=y1;y<=y2;y++)for(let x=x1;x<=x2;x++){
        const a=((by-cy)*(x+.5-cx)+(cx-bx)*(y+.5-cy))/det;
        if(a<-.000001)continue;
        const b=((cy-ay)*(x+.5-cx)+(ax-cx)*(y+.5-cy))/det;
        const c=1-a-b;
        if(b<-.000001||c<-.000001)continue;
        const z=a*s[i+2]+b*s[i+8]+c*s[i+14];
        if(picking){
          if(z<nearest){nearest=z;winner=group[i/18];}
          continue;
        }
        const k=y*w+x;
        if(z>=depth[k])continue;
        depth[k]=z;
        for(let j=0;j<3;j++)pixels.data[k*4+j]=255*(a*s[i+j+3]+b*s[i+j+9]+c*s[i+j+15]);
        pixels.data[k*4+3]=255;
      }
    }
    if(picking)return winner;
    ctx.putImageData(pixels,0,0);
  }
  const dims=piece=>{
    const [a,b,c]=piece.size;
    return ({
      cylinder:`圆柱 · 半径 ${a}，高 ${b}`,
      cone:`圆锥 · 底面半径 ${a}，高 ${b}`,
      sphere:`球 · 半径 ${a}`,
      frustum:`圆台 · 底面半径 ${a}，顶面半径 ${b}，高 ${c}`,
      box:`长方体 · 宽 ${a}，高 ${b}，深 ${c}`
    })[piece.shape];
  };
  const tag=$('tag');
  if(model.theme==='sea')$('sea').removeAttribute('hidden');
  $('meta').textContent=['3D 演示',model.grade].filter(Boolean).join(' · ');
  $('task').textContent=model.task;
  $('note').textContent=model.note;

  // A deliberate pick can answer a question. Initial selection, camera changes
  // and reset only change the view, so exploring never loses a solved question.
  function startQuiz(questions){
    document.body.classList.add('quizzing');
    $('hint').before($('task'));
    $('hint').textContent='拖动旋转，点选部件。双指或加减键缩放。';
    $('quiz').hidden=false;
    const advance=$('advance'),feedback=$('feedback');
    const marks=questions.map(()=>$('track').appendChild(document.createElement('i')));
    let index=0,solved=false;
    function update(mark,text){
      feedback.dataset.mark=mark;
      feedback.textContent=text;
      marks.forEach((flag,i)=>{
        flag.className=i<index||(i===index&&solved)?'solved':i===index?'active':'';
      });
      advance.disabled=!solved;
    }
    function ask(){
      solved=false;
      $('quizcount').textContent=`找一找 · ${index+1} / ${questions.length}`;
      $('question').textContent=questions[index].prompt;
      advance.textContent=index===questions.length-1?'再来一次':'下一题';
      update('idle','点模型或部件名称来回答。');
    }
    advance.onclick=()=>{
      if(!solved)return;
      index++;
      if(index===questions.length){index=0;reset();}
      ask();
      $('question').focus({preventScroll:true});
      $('question').scrollIntoView({block:'nearest'});
    };
    ask();
    return id=>{
      if(solved)return;
      const q=questions[index];
      solved=id===q.answer;
      if(!solved)update('again','再找找。'+q.hint);
      else update('yes',(index===questions.length-1?'全部答对了！':'答对了！')+q.explanation);
    };
  }
  const answer=model.questions?startQuiz(model.questions):null;
  function pick(i){
    select(i);
    if(answer)answer(parts[i].id);
  }
  const buttons=parts.map((part,i)=>{
    const button=document.createElement('button'),swatch=document.createElement('span');
    swatch.style.background=part.pieces[0].color;
    button.append(swatch,part.name);
    button.addEventListener('click',()=>pick(i));
    $('parts').appendChild(button);
    return button;
  });
  function select(index){
    selected=index;
    buttons.forEach((item,i)=>item.setAttribute('aria-pressed',i===selected?'true':'false'));
    const part=parts[selected];
    $('num').textContent=`${answer?'部件 ':''}${index+1} / ${parts.length}`;
    $('current').textContent=part.name;
    tag.textContent=part.name;
    $('description').textContent=part.description;
    $('dimensions').textContent=dims(part.pieces[0])+`（${model.unit}）`;
    draw();
  }
  // These controls affect the camera only. They cannot submit quiz answers.
  function aim(key){
    camera=initial(key?directions[key]:view);
    draw();
  }
  for(const key of Object.keys(directions)){
    $('view-'+key).onclick=()=>aim(key);
  }
  $('view-home').onclick=()=>aim(null);

  function observe(rows){
    const panel=$('observations'),reveal=$('measure'),result=$('result');
    panel.hidden=false;
    let index=0,row,from,to,face,previousHint=null;
    const questions={
      alignment:'两个定位点在这个方向看会重合吗？',
      depth:'哪个定位点离你更近？也可能一样近。',
      distance:'两个定位点在图上相隔多远？空间直线距离也一样吗？'
    };
    function ask(){
      row=rows[index];
      from=parts.find(p=>p.id===row.from);
      to=parts.find(p=>p.id===row.to);
      face=directions[row.view].label;
      $('pair').textContent='观察 '+(index+1)+' / '+rows.length+' · '+face+' · '+from.name+' 和 '+to.name;
      $('compare').textContent=questions[row.kind];
      $('aim').textContent='对准'+face;
      $('nextObservation').textContent=index+1===rows.length?'回到第一组':'下一组';
      previousHint=null;
      update();
    }
    function update(){
      const ok=ready(camera,row.view,amount,target);
      const message=ok?'先想一想，再核对。':amount||target?'请先合起来，再对准'+face+'。':'请对准'+face+'再核对。';
      if(previousHint===message)return;
      previousHint=message;
      reveal.disabled=!ok;
      $('observeHint').textContent=message;
      result.hidden=true;
      result.textContent='';
    }
    $('aim').onclick=()=>{
      aim(row.view);
      stage.scrollIntoView({block:'nearest'});
    };
    reveal.onclick=()=>{
      if(!ready(camera,row.view,amount,target))return;
      const value=measure(datum(from),datum(to),row.view);
      let conclusion;
      if(row.kind==='alignment'){
        conclusion=value.alignment?'定位点的投影重合。':'定位点的投影分开。';
      }else if(row.kind==='depth'){
        conclusion=value.depth==='same'?'两个定位点一样近。':
          (value.depth==='from'?from:to).name+'的定位点更近。';
      }else{
        const {gap,distance,roundedTie}=distanceReading(value);
        const length=v=>v+' '+model.unit;
        conclusion='按模型比例，投影距离约为 '+length(gap)+'，空间直线距离约为 '+length(distance)+'。';
        if(roundedTie)conclusion+='两点还有前后距离，空间直线更长。读数因舍入显示相同。';
      }
      result.textContent=conclusion+row.explanation;
      result.hidden=false;
    };
    $('nextObservation').hidden=rows.length<2;
    $('nextObservation').onclick=()=>{index=(index+1)%rows.length;ask();};
    ask();
    return update;
  }
  const updateObservation=model.observations?observe(model.observations):null;

  function positionTag(){
    const [x,y]=marker;
    $('anchor').setAttribute('cx',x);$('anchor').setAttribute('cy',y);
    // Never point through a front part to a hidden one.
    const visible=x>=0&&y>=0&&x<width&&y<height&&raster(x,y)===selected;
    tag.hidden=!visible;
    $('line').toggleAttribute('hidden',!visible);
    $('obscured').hidden=visible;
    if(!visible)return;
    const w=tag.offsetWidth,h=tag.offsetHeight;
    const right=y<height*.34 || (x<width*.43 && y<height*.62);
    const left=right?width-w-width*.055:width*.055;
    const top=clamp(y-h/2-height*.08,right?10:60,height-h-9);
    tag.style.left=left+'px';tag.style.top=top+'px';
    const path=`M${x} ${y} L${left+(right?-13:w+13)} ${top+h/2} H${left+w/2}`;
    $('under').setAttribute('d',path);$('lead').setAttribute('d',path);
  }

  let renderGL=null;
  try{renderGL=gpu();}catch{ /* Keep every task available on the canvas. */ }
  let flat=!renderGL;
  function draw(){
    if(!width||!height)return;
    canvas.hidden=flat;
    fallback.hidden=!flat;
    $('mode').textContent=!renderGL?'二维投影':flat?'切到 3D':'二维投影';
    $('mode').disabled=!renderGL;
    $('mode').setAttribute('aria-pressed',String(flat));
    $('zoom').value=Math.round(camera.zoom*100)+'%';
    $('minus').disabled=camera.zoom<=.6;
    $('plus').disabled=camera.zoom>=1.8;
    $('explode').setAttribute('aria-pressed',String(!!target));
    $('verb').textContent=target?'合起来':'拆开看';
    for(const key of Object.keys(directions)){
      $('view-'+key).setAttribute('aria-pressed',String(aligned(camera,key)));
    }
    if(updateObservation)updateObservation();
    project();
    if(flat)raster();
    else renderGL();
    positionTag();
  }
  function resize(){
    width=stage.clientWidth;height=stage.clientHeight;
    if(!width||!height)return;
    const ratio=Math.min(Math.max(1.5,devicePixelRatio),2,1450/Math.max(width,height));
    for(const c of [canvas,fallback]){
      c.width=Math.round(width*ratio);c.height=Math.round(height*ratio);
    }
    draw();
  }
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();renderGL=null;flat=true;draw();
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    try{renderGL=gpu();}catch{renderGL=null;}
    draw();
  });
  $('mode').onclick=()=>{if(renderGL){flat=!flat;draw();}};
  function stop(){
    if(animation!==null)cancelAnimationFrame(animation);
    animation=null;
  }
  function split(){
    if(!canSplit)return;
    stop();
    target=1-target;
    const from=amount,start=performance.now();
    function advance(now){
      const t=reduced.matches?1:clamp((now-start)/530,0,1);
      amount=from+(target-from)*t*t*(3-2*t);
      animation=t<1?requestAnimationFrame(advance):null;
      draw();
    }
    advance(start);
  }
  function reset(){
    stop();
    camera=resetView();
    amount=target=0;
    select(0);
  }
  function orbit(dx,dy){
    camera.yaw=(camera.yaw+dx)%360;
    camera.pitch=clamp(camera.pitch+dy,-90,90);
    draw();
  }
  function zoom(level){
    camera.zoom=clamp(Math.round(level*100)/100,.6,1.8);
    draw();
  }
  $('reset').onclick=reset;
  $('explode').onclick=split;
  $('left').onclick=()=>orbit(-30,0);
  $('right').onclick=()=>orbit(30,0);
  $('plus').onclick=()=>zoom(camera.zoom+.15);
  $('minus').onclick=()=>zoom(camera.zoom-.15);
  stage.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey)return;
    const action={ArrowLeft:()=>orbit(-10,0),ArrowRight:()=>orbit(10,0),
      ArrowUp:()=>orbit(0,10),ArrowDown:()=>orbit(0,-10),
      '=':$('plus').onclick,'+':$('plus').onclick,'-':$('minus').onclick,Home:reset}[e.key];
    if(action){e.preventDefault();action();}
  });
  stage.addEventListener('wheel',e=>{
    if(e.ctrlKey||e.metaKey)return;
    e.preventDefault();
    zoom(camera.zoom-Math.sign(e.deltaY)*.08);
  },{passive:false});
  const pointers=new Map();
  let press=null,span=0;
  function distance(){
    const [a,b]=pointers.values();
    return Math.hypot(a[0]-b[0],a[1]-b[1]);
  }
  stage.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    stage.setPointerCapture(e.pointerId);
    const p=[e.clientX,e.clientY];
    pointers.set(e.pointerId,p);
    press=pointers.size===1?p:null;
    if(pointers.size>=2)span=distance();
  });
  stage.addEventListener('pointermove',e=>{
    const old=pointers.get(e.pointerId);
    if(!old)return;
    const x=e.clientX,y=e.clientY;
    pointers.set(e.pointerId,[x,y]);
    if(pointers.size>=2){
      const next=distance();
      if(span>1)zoom(camera.zoom*next/span);
      span=next;
      return;
    }
    if(press&&Math.hypot(x-press[0],y-press[1])<4)return;
    const start=press||old;
    press=null;
    orbit((x-start[0])*260/width,(y-start[1])*160/height);
  });
  function finish(e){
    if(!pointers.delete(e.pointerId))return;
    if(e.type==='pointerup'&&press&&Math.hypot(e.clientX-press[0],e.clientY-press[1])<5){
      const rect=stage.getBoundingClientRect();
      const hit=raster(e.clientX-rect.left,e.clientY-rect.top);
      if(hit>=0)pick(hit);
    }
    press=null;
    if(pointers.size>=2)span=distance();
  }
  for(const name of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(name,finish);
  window.addEventListener('pagehide',()=>{stop();amount=target;});
  window.addEventListener('pageshow',resize);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){stop();amount=target;}
    else resize();
  });
  new ResizeObserver(resize).observe(stage);
  resize();
  select(0);
})();
