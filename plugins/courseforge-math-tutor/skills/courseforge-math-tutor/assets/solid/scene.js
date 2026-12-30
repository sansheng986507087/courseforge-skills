// Use one precision policy for labels and readouts, including very small sections.
function solidNumber(x) {
  if(x===0)return '0';
  return Math.abs(x)<.001||Math.abs(x)>9999?x.toExponential(2):String(Number(x.toFixed(3)));
}
function solidMeasure(name,x,symbolic=false) {
  if(symbolic){
    const n=Math.round(x*x);
    if(n>=1&&n<=2500&&Math.abs(n-x*x)<=1e-12*n){
      let p=Math.floor(Math.sqrt(n));
      while(n%(p*p)!==0)p--;
      const radical=(p===1&&n>1?'':String(p))+(p*p===n?'':'√'+n/(p*p));
      return name+' = '+radical;
    }
  }
  const text=solidNumber(x);
  return name+(Math.abs(Number(text)-x)>Math.abs(x)*1e-12?' ≈ ':' = ')+text;
}

function makeScene(lesson) {
  const m=lesson.solid, section=makeSection(m), desk=makeDesk(lesson,m);
  const model=Object.fromEntries(m.labels.map((k,i)=>[k,m.vertices[i]]));
  Object.assign(model,m.marks);
  const range=[0,1,2].map(i=>m.vertices.map(v=>v[i]));
  const middle=range.map(t=>(Math.min(...t)+Math.max(...t))*.5);
  const scale=2/Math.max(...range.map(t=>Math.max(...t)-Math.min(...t)));
  const ground=(middle[2]-Math.min(...range[2]))*scale;
  const diag=(p,q)=>Math.hypot(...p.map((x,i)=>x-q[i]));
  const size=Math.max(...m.vertices.map(p=>diag(p,middle)))*scale;
  const position=(p,rise=1)=>[(p[0]-middle[0])*scale,(p[1]-middle[1])*scale,((p[2]-middle[2])*scale+ground)*rise];
  const clamp=x=>Math.min(1,Math.max(0,x));
  const ease=(x,a,b)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
  function projector(cx,cy,dist,unit,angle,elevation,height) {
    const a=angle*Math.PI/180,e=elevation*Math.PI/180;
    const ca=Math.cos(a),sa=Math.sin(a),ce=Math.cos(e),se=Math.sin(e);
    const project=([x,y,z])=>{
      const u=x*ca+y*sa,v=-x*sa+y*ca,t=z-height;
      const depth=dist+v*ce-t*se;
      return [cx+u*dist*unit/depth,cy-(t*ce+v*se)*dist*unit/depth,depth];
    };
    project.eye=[dist*sa*ce,-dist*ca*ce,height+dist*se];
    return project;
  }
  function poly(g,list,close=false) {
    g.beginPath();list.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));if(close)g.closePath();
  }
  function diagram(canvas) {
    const g=canvas.getContext('2d'), p=projector(160,144,45,105/size,31,27,ground);
    g.clearRect(0,0,320,292);
    const vertices=m.vertices.map(v=>p(position(v)));
    const contour=section.at(0).points.map(q=>p(position(q)));
    poly(g,contour,true);g.fillStyle='#f2bb5588';g.fill();g.strokeStyle='#ad7225';g.lineWidth=2;g.stroke();
    g.font='italic 23px Georgia,serif';g.textAlign='center';g.textBaseline='middle';
    g.fillStyle=g.strokeStyle='#382411';
    for(const [index,[i,j]] of m.edges.entries()){
      const origin=position(m.vertices[i]);
      const visible=m.edgeNormals[index].some(normal=>
        normal.reduce((sum,v,k)=>sum+v*(p.eye[k]-origin[k]),0)>=-1e-9);
      g.setLineDash(visible?[]:[6,5]);
      poly(g,[vertices[i],vertices[j]]);g.stroke();
    }
    vertices.forEach(([x,y],i)=>g.fillText(m.labels[i],x+(x>160?13:-13),y+(y>145?13:-13)));
  }
  function draw(g,w,h,room,state) {
    const {camera,step,t,prev,poster,free,cut,labels,aids}=state;
    const has=k=>step.layers.includes(k);
    const reveal=(start,duration)=>t>=1?1:ease(t,start,Math.min(1,start+duration));
    const start=k=>prev&&prev.layers.includes(k);
    const rise=state.first&&!poster&&!free ? .015+.985*ease(t,0,.255) : 1;
    const covered=poster||free||has('section');
    const amount=poster||free||start('section')?1:ease(t,.28,.79);
    const fill=covered?(poster||free||start('section')?1:ease(t,.69,.88)):0;
    const showBall=!free&&!poster&&m.sphere?(has('sphere')?ease(t,.77,.92):start('sphere')?1-ease(t,.03,.18):0):0;
    const objSize=Math.min(w*.405,room*.404),unit=objSize*camera[2]/size;
    const cx=w*.5,cy=room*.52+5;
    const project=projector(cx,cy,10.7,unit,camera[0],camera[1],ground*(.5+rise*.5));
    desk(g,project,g.canvas.width/g.getTransform().a,h);
    const q=p=>project(position(p,rise));
    const vertices=m.vertices.map(q), thick=Math.max(2.65,unit*.035);
    const shadow=p=>{const [x,y,z]=position(p,rise);return project([x+.44*z,y-.11*z,0])};
    const points=cut.points.map(q),center=cut.center?q(cut.center):null;
    const stroke=(a,b,color,width)=>{
      poly(g,[a,b]);g.strokeStyle=color;g.lineWidth=width;g.stroke();
    };
    const lerp=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
    function arc(p,r) {
      g.beginPath();g.arc(p[0],p[1],r,0,Math.PI*2);
    }
    function bead(p,r,lit=false) {
      const [x,y]=p;
      const shade=g.createRadialGradient(x-r*.35,y-r*.52,.04*r,x,y,r);
      shade.addColorStop(0,'#ffffff');shade.addColorStop(.26,'#fff6bf');
      shade.addColorStop(.52,lit?'#ffd454':'#edc074');
      shade.addColorStop(.87,lit?'#d17c06':'#855121');shade.addColorStop(1,'#ffe2a0');
      arc(p,r);g.fillStyle=shade;g.fill();
      g.lineWidth=.65;g.strokeStyle='#713c128f';g.stroke();
      if(lit){g.save();g.shadowBlur=r*1.75;g.shadowColor='#fff291';arc(p,r*.5);g.fillStyle='#fff8c6';g.fill();g.restore()}
    }
    function rod(a,b,r=thick,hot=false){
      const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
      if(len<.5)return;
      const nx=-dy/len*r*.6,ny=dx/len*r*.6;
      const grad=g.createLinearGradient(a[0]-nx,a[1]-ny,a[0]+nx,a[1]+ny);
      const colors=hot?['#c97f18','#fff389','#fff','#ffed95','#ffbd34']:['#7a410e','#dea04c','#fff4bd','#ffe1a0','#995820'];
      colors.forEach((c,i)=>grad.addColorStop([0,.23,.46,.70,1][i],c));
      if(hot){g.save();g.shadowColor='#ffb414';g.shadowBlur=r*2;stroke(a,b,'#ffa81dbc',r*1.4);g.restore()}
      else stroke(a,b,'#68311566',r+1.3);
      stroke(a,b,grad,r);
    }
    g.save();g.lineCap='round';g.lineJoin='round';
    // Cast each member onto the same ground as the paper.
    for(const [i,j] of m.edges){
      const a=m.vertices[i],b=m.vertices[j],p=shadow(a),r=shadow(b);
      g.save();g.globalAlpha=.16;g.shadowBlur=thick;g.shadowColor='#54280b';stroke(p,r,'#4a2912',thick*1.18);g.restore();
    }
    if(fill&&cut.points.length>2){
      g.save();g.globalAlpha=.16*fill;poly(g,cut.points.map(shadow),true);g.fillStyle='#ed9c26';g.fill();g.restore();
    }
    const ball=m.sphere?q(m.sphere):null;
    const radius=m.sphere?diag(m.sphere,m.vertices[0]):0;
    if(showBall){
      const [x,y,d]=ball,r=showBall*radius*scale*unit*10.7/Math.sqrt(Math.max(1,d*d-(radius*scale)**2));
      g.save();g.globalAlpha=showBall;
      const skin=g.createRadialGradient(x-r*.18,y-r*.21,r*.15,x,y,r);
      skin.addColorStop(0,'#fff6de11');skin.addColorStop(.79,'#ffaf3829');skin.addColorStop(.96,'#ffba4c75');skin.addColorStop(1,'#ffedbbad');
      arc(ball,r);g.fillStyle=skin;g.fill();g.strokeStyle='#ffebb9';g.lineWidth=2;g.stroke();
      g.beginPath();g.arc(x,y,r*.97,3.65,4.39);g.strokeStyle='#fffbe7c2';g.lineWidth=3;g.stroke();g.restore();
    }
    // Split the rods at the moving plane to composite the translucent face in depth order.
    const back=[],front=[];
    const height=p=>p.reduce((d,x,i)=>d+(x-cut.center[i])*section.normal[i],0);
    const facing=center&&q(cut.center.map((x,i)=>x+section.normal[i]))[2]<center[2]?1:-1;
    for(const [i,j] of m.edges){
      let a=m.vertices[i],b=m.vertices[j];
      if(!center||!fill){back.push([vertices[i],vertices[j]]);continue}
      let da=height(a)*facing,db=height(b)*facing;
      if(da*db<0){
        const p=q(lerp(a,b,da/(da-db)));
        (da>0?front:back).push([vertices[i],p]);(db>0?front:back).push([vertices[j],p]);
      }else ((da+db)>0?front:back).push([vertices[i],vertices[j]]);
    }
    function rods(lines){
      lines.sort(([a,b],[c,d])=>c[2]+d[2]-a[2]-b[2]);
      for(const [a,b] of lines){g.globalAlpha=1-.26*clamp(((a[2]+b[2])/2-10.55)/1.6);rod(a,b,thick*21.4/(a[2]+b[2]))}
      g.globalAlpha=1;
    }
    rods(back);
    if(covered&&center&&!poster&&!free&&prev&&aids&&!start('section')&&amount<1){
      for(const [a,b] of prev.segments.slice(0,prev.dashed)){
        if(Math.abs(height(model[a]))<1e-6&&Math.abs(height(model[b]))<1e-6)
          rod(q(model[a]),q(model[b]),thick*.89,true);
      }
    }
    if(covered&&points.length>=3&&center){
      if(fill){
        g.save();g.globalAlpha=fill;
        const glaze=g.createRadialGradient(center[0],center[1],0,center[0],center[1],unit*1.5);
        glaze.addColorStop(0,'#ffe86fa6');glaze.addColorStop(.68,'#ffb521bd');glaze.addColorStop(1,'#ffcb47ad');
        poly(g,points,true);g.fillStyle=glaze;g.fill();
        g.shadowBlur=17;g.shadowColor='#ffac10';g.strokeStyle='#ffe98f';g.lineWidth=thick;g.stroke();g.restore();
      }
      const fan=has('fan')&&!free&&aids;
      for(let i=0;i<points.length;i++){
        const a=points[i],b=points[(i+1)%points.length],f=clamp(points.length*amount-i);
        if(f)rod(a,lerp(a,b,f),thick*.89,true);
        if(fan){
          const r=reveal(Math.min(.03,.7/points.length)*i,.2);
          if(!r)continue;
          g.save();g.globalAlpha=r;
          if(i%2===0){poly(g,[a,b,center],true);g.fillStyle='#fffaac62';g.fill()}
          g.setLineDash([6,4]);stroke(center,lerp(center,a,r),'#804002c7',Math.max(1.4,thick*.44));g.restore();
        }
      }
    }
    rods(front);
    vertices.forEach(p=>bead(p,thick*1.15));
    const explore=free||has('explore');
    if(!poster&&!explore&&aids) {
      step.segments.forEach(([ka,kb],i)=>{
        const f=reveal(step.cues?.segments?.[i]??(.08+.48*i/step.segments.length),.13);
        const a=q(model[ka]),b=q(model[kb]);
        if(!f)return;
        if(i<step.dashed)rod(a,lerp(a,b,f),thick*1.08,true);
        else{g.save();g.setLineDash([thick*1.9,thick]);stroke(a,lerp(a,b,f),'#8b4512',Math.max(2,thick*.64));g.restore()}
      });
    }
    if(covered&&points.length===1)bead(points[0],thick*1.72,true);
    if(covered&&points.length===2)rod(points[0],points[1],thick*1.15,true);
    if(covered&&points.length>=3)points.forEach((p,i)=>{if(amount*points.length>=i)bead(p,thick*1.42,true)});
    const fs=Math.max(13,Math.min(26,unit*.146));
    let occupied=[];
    function label(k,p,marked){
      const [x,y]=p,f=marked?fs*1.06:fs;
      const a=Math.atan2(y-cy,x-cx);
      g.font='italic 700 '+f+'px Georgia, "Times New Roman", serif';
      const width=g.measureText(k).width;
      let xp,yp;
      for(const offset of [0,.68,-.68,1.25,-1.25,2.1,-2.1,3.14]){
        xp=Math.max(width/2+3,Math.min(w-width/2-3,x+Math.cos(a+offset)*f*1.19));
        yp=Math.max(.75*f,Math.min(room-f*.66,y+Math.sin(a+offset)*f*1.15));
        if(!occupied.some(([u,v])=>Math.abs(u-xp)<width*1.18&&Math.abs(v-yp)<f*1.2)
           && ![...vertices,...points].some(([u,v])=>Math.hypot(u-xp,v-yp)<f*.75))break;
      }
      occupied.push([xp,yp]);g.lineWidth=Math.max(2.4,f*.19);g.strokeStyle='#fff4d6ed';g.strokeText(k,xp,yp);
      g.fillStyle=marked?'#873b07':'#432710';g.fillText(k,xp,yp);
    }
    g.textAlign='center';g.textBaseline='middle';
    if(labels&&rise>.55)m.labels.forEach((k,i)=>{
      const overlap=center&&(has('fan')||has('sphere'))&&Math.hypot(vertices[i][0]-center[0],vertices[i][1]-center[1])<fs*1.76;
      if(!overlap)label(k,vertices[i],false);
    });
    const marked=step.show;
    if(!explore||Math.abs(state.offset)<1e-8){
      marked.forEach((k,i)=>{
        if(m.labels.includes(k))return;
        const p=q(model[k]),exists=prev?.show.includes(k);
        const f=poster||free||exists?1:reveal(step.cues?.show?.[i]??.32,.12);
        if(!f)return;
        g.globalAlpha=f;bead(p,thick*1.52,true);if(labels)label(k,p,true);g.globalAlpha=1;
      });
    }
    if(explore&&points.length>=3&&Math.abs(state.offset)>1e-8&&labels&&!free){
      const text=(cut.regular?'正':'')+(['','','','三','四','五','六','七','八','九','十'][points.length]||points.length)+'边形';
      const x=cx,y=Math.max(50,Math.min(...vertices.map(p=>p[1]))-fs*2.8);
      g.font='600 '+Math.max(13,fs*.85)+'px sans-serif';g.fillStyle='#fff4def5';
      const width=g.measureText(text).width+26;
      g.beginPath();g.roundRect(x-width*.5,y-15,width,30,12);g.fill();
      g.fillStyle='#653109';g.fillText(text,x,y+1);
    }
    if(labels&&!poster&&!free){
      function tag(text,anchor,toRight,level,alpha){
        g.save();g.globalAlpha=alpha;
        const font=Math.max(13,fs*.95);
        g.font='bold '+font+'px Georgia, "Songti SC", serif';
        const bw=g.measureText(text).width+1.5*font,bh=font*1.97;
        let x=toRight?w-bw-1.25*font:1.25*font;
        let y=room*level;
        const cost=z=>[...occupied,...vertices,...points].filter(([u,v])=>u>=x-font&&u<=x+bw+font&&Math.abs(z-v)<bh).length;
        for(const off of [0,1,-1,2,-2,3,-3]){
          const z=y+off*bh*.92;
          if(z>58+bh/2&&z<room-bh/2&&!cost(z)){y=z;break}
        }
        g.setLineDash([3,3]);stroke(anchor,[toRight?x:x+bw,y],'#714112b3',1.25);g.setLineDash([]);
        arc(anchor,3.8);g.fillStyle='#fff0b2';g.fill();g.strokeStyle='#844410';g.stroke();
        g.beginPath();g.roundRect(x,y-bh/2,bw,bh,.48*font);g.shadowBlur=9;g.shadowColor='#74421452';g.shadowOffsetY=2;g.fillStyle='#fffbecf7';g.fill();g.shadowColor='transparent';
        g.fillStyle='#5e330c';g.fillText(text,x+bw/2,y);g.restore();
      }
      if(has('fan')&&t>.27&&points.length>1&&cut.regular){
        const idx=points.reduce((k,p,i)=>p[0]>points[k][0]?i:k,0);
        tag(solidMeasure('边长',cut.sides[idx],true),lerp(points[idx],points[(idx+1)%points.length],.5),true,.63,ease(t,.27,.36));
        if(t>.78)tag(solidMeasure('S',cut.area,true),lerp(center,points.reduce((p,q)=>p[0]<q[0]?p:q),.68),false,.36,ease(t,.78,.88));
      }
      if(showBall>.8&&has('sphere'))tag(solidMeasure('外接球  R',radius,true),lerp(ball,vertices.reduce((p,q)=>p[0]>q[0]?p:q),.77),true,.18,ease(showBall,.80,1));
    }
    g.restore();
  }
  return {draw,section,diagram};
}
