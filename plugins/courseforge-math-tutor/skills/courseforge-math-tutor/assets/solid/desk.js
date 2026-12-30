// The table, the test sheet and the constructions share the same ground plane.
function makeDesk(lesson,solid){
  let seed=81713;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function surface(width,height){
    const c=document.createElement('canvas');
    c.width=width;c.height=height;
    return c.getContext('2d');
  }
  function fiber(g,amount){
    const {width:w,height:h}=g.canvas,img=g.getImageData(0,0,w,h),data=img.data;
    for(let i=0;i<data.length;i+=4){
      const n=amount*(random()-.5);
      data[i]+=n;data[i+1]+=n;data[i+2]+=n;
    }
    g.putImageData(img,0,0);
  }
  function wood(){
    const w=1536,h=1024,g=surface(w,h);
    g.fillStyle='#df8a3c';g.fillRect(0,0,w,h);
    // Multiple scales of growth rings and shorter pores, periodic on both axes.
    for(let i=0;i<9300;i++){
      const y=random()*h,x=random()*w,len=18+random()**3*w;
      const ring=i<700,span=ring?w:len;
      const phase=random()*6.28,fluct=random()*.75;
      g.lineWidth=ring?1+16*random()**2:.42+1.8*random()**4;
      g.strokeStyle=random()>.55?'#fff3b7':'#772d0b';
      g.globalAlpha=ring ? .017+random()*.049 : .013+.176*random()**2;
      const start=ring?0:x;
      for(let xp=start;xp+span>0;xp-=w){
        for(let yp=y-((y>h-18)?h:0);yp<h+18;yp+=h){
          g.beginPath();
          const n=1+Math.ceil(span/38);
          for(let j=0;j<=n;j++){
            const X=xp+span*j/n,t=2*Math.PI*X/w,v=2*Math.PI*yp/h;
            const offset=6*Math.sin(t+5*v)+2*Math.cos(3*t+15*v)+1.1*Math.cos(6*t+13*v)+fluct*Math.sin(5*t+phase);
            g.lineTo(X,yp+offset);
          }
          g.stroke();
        }
      }
    }
    fiber(g,16);
    return g.canvas;
  }
  function diagram(g,x,y,size){
    const uv=solid.vertices.map(([a,b,c])=>[a+.47*b,-c-.32*b]);
    const xx=uv.map(v=>v[0]),yy=uv.map(v=>v[1]);
    const left=Math.min(...xx),top=Math.min(...yy),w=Math.max(...xx)-left,h=Math.max(...yy)-top;
    const k=size/Math.max(w,h,1e-10);
    const points=uv.map(([u,v])=>[x+(u-left-w/2)*k,y+(v-top-h/2)*k]);
    g.save();g.lineWidth=2.5;g.strokeStyle='#392d24';
    g.beginPath();
    for(const [a,b] of solid.edges){
      g.moveTo(...points[a]);g.lineTo(...points[b]);
    }
    g.stroke();
    if(solid.labels&&points.length<=10){
      g.fillStyle='#493b2e';g.textAlign='center';g.textBaseline='middle';
      g.font='italic 19px "Times New Roman",serif';
      points.forEach(([u,v],i)=>{
        const theta=Math.atan2(v-y,u-x);
        g.fillText(solid.labels[i],u+15*Math.cos(theta),v+15*Math.sin(theta),29);
      });
    }
    g.restore();
  }
  function sheet(){
    const W=1104,H=1552,P=64,g=surface(W+2*P,H+2*P);
    g.translate(P,P);
    const paper=g.createLinearGradient(0,0,W,H);
    paper.addColorStop(0,'#fff6dd');paper.addColorStop(.36,'#fff4da');
    paper.addColorStop(.86,'#f2dfbb');paper.addColorStop(1,'#fff1ce');
    g.fillStyle=paper;
    for(const blur of [24,6]){
      g.shadowColor=blur===24?'#5d280976':'#50220468';
      g.shadowOffsetX=blur*.45;g.shadowOffsetY=blur*.6;g.shadowBlur=blur;
      g.fillRect(0,0,W,H);
    }
    g.shadowColor='transparent';
    const ink='#3c3025',serif='"Times New Roman","Songti SC","STSong",SimSun,"Noto Serif CJK SC",serif';
    function text(s,x,y,px=31,weight=500,align='left',width=W){
      g.textAlign=align;g.font=weight+' '+px+'px '+serif;g.fillText(s,x,y,width);
    }
    function line(x,y,X,Y,width=1){
      g.lineWidth=width;g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.stroke();
    }
    function paragraph(str,x,y,width,height=53){
      let row='';
      g.font='500 31px '+serif;
      for(const ch of str){
        if(row&&g.measureText(row+ch).width>width&&!/[，。；、？！）]/.test(ch)){
          if(y+height>1400){text(row+'…',x,y);return 1450;}
          text(row,x,y);y+=height;row='';
        }
        row+=ch;
      }
      if(y<=1400)text(row,x,y);
      return y+height;
    }
    g.fillStyle='#74563c';g.strokeStyle='#997757';
    g.setLineDash([12,10]);line(105,38,105,H-38);g.setLineDash([]);
    Array.from('考号姓名班级').forEach((s,i)=>text(s,60,145+Math.floor(i/2)*392+34*(i%2),24,500,'center'));
    for(let i=0;i<3;i++)line(58,210+i*392,58,480+i*392);
    g.fillStyle=ink;g.strokeStyle='#786853';
    text(lesson.badge||lesson.title,159,100,26,600,'left',400);
    text('姓 名',796,100,24);line(881,106,1030,106);
    text('数    学',595,184,61,800,'center');
    line(157,211,1035,211,3);line(157,219,1035,219);
    text(lesson.title,160,283,36,800,'left',870);
    let y=paragraph(lesson.lead,159,351,602);
    diagram(g,905,440,196);
    y=Math.max(602,y+15);
    lesson.questions.forEach((q,i)=>{if(y<=1400)y=paragraph('（'+(i+1)+'）'+q,160,y,860)+14;});
    if(y<1280){
      g.fillStyle='#826c52';g.strokeStyle='#72573756';
      text('解：',160,y+28,33,650);
      for(let j=y+73;j<1410;j+=94)line(161,j,1032,j);
    }
    g.fillStyle='#70543e';g.strokeStyle='#957658';
    line(152,1440,1030,1440);
    text('数 学   ·   答 题 区',596,1490,22,500,'center');
    fiber(g,9);
    return g.canvas;
  }
  function room(){
    const g=surface(300,136);
    g.fillStyle='#723914';g.fillRect(0,0,300,136);
    for(let i=0;i<57;i++){
      g.fillStyle=['#391606','#f2a842','#9b4116','#ffe3a2'][i%4];
      g.globalAlpha=.24+random()*.58;
      g.fillRect(random()*300,-2,6+random()*22,50+random()*94);
    }
    g.fillStyle='#491c0a';g.globalAlpha=.53;
    for(const y of [29,91])g.fillRect(0,y,300,10);
    for(let i=0;i<33;i++){
      g.fillStyle=i%4?'#ffdc94':'#ffeeb2';g.globalAlpha=.24+random()*.46;
      g.beginPath();g.arc(300*random(),126*random(),3+random()*7,0,Math.PI*2);g.fill();
    }
    const result=surface(300,136);result.filter='blur(3.8px)';
    result.drawImage(g.canvas,-14,-14,328,164);
    return result.canvas;
  }
  function patterns(ctx,tex,repeat){
    const levels=[ctx.createPattern(tex,repeat)];
    // Prefilter small text and wood grain for grazing views.
    while(levels.length<4){
      const g=surface(tex.width/2,tex.height/2);
      g.drawImage(tex,0,0,g.canvas.width,g.canvas.height);
      levels.push(ctx.createPattern(g.canvas,repeat));
      tex=g.canvas;
    }
    return levels;
  }
  const oak=wood(),paper=sheet(),blur=room();
  let owner,grain,print;
  const matrix=new DOMMatrix();
  return function drawDesk(ctx,project,w,h){
    if(owner!==ctx){
      owner=ctx;grain=patterns(ctx,oak,'repeat');print=patterns(ctx,paper,'no-repeat');
    }
    const [x,y,d]=project([0,0,0]),u=project([1,0,0]),v=project([0,1,0]);
    const dx=u[2]-d,dy=v[2]-d,n=Math.hypot(dx,dy);
    // Resolve the screen-right and forward axes in world coordinates. On a
    // level camera each scanline intersects the desk at a constant depth.
    const rx=n>1e-7?dy/n:1,ry=n>1e-7?-dx/n:0;
    const right=project([rx,ry,0]),far=project([-ry,rx,0]);
    const k=n/d,s=right[0]-x,t=(far[0]-x)*(1+k),b=(far[1]-y)*(1+k);
    const edge=Math.max(0,Math.min(h,y+10*b/(1+10*k)));
    ctx.save();
    ctx.fillStyle='#d48d48';ctx.fillRect(0,0,w,h);
    if(edge>0){
      const span=Math.max(w*1.13,(edge+1)*300/136);
      ctx.drawImage(blur,(w-span)*(.5+.26*ry),edge+1-span*136/300,span,span*136/300);
    }
    if(b<-.001&&s>0){
      const dpr=ctx.getTransform().a;
      // Linearize the perspective within small horizontal bands. Align to
      // physical pixels so there are no seams on fractional-DPR displays.
      function plane(levels,tex,scale,angle,y0,y1,step){
        const co=(rx*Math.cos(angle)+ry*Math.sin(angle))/scale;
        const si=(rx*Math.sin(angle)-ry*Math.cos(angle))/scale;
        const end=Math.ceil(y1*dpr),count=Math.max(1,Math.round(step*dpr));
        for(let row=Math.floor(y0*dpr);row<end;row+=count){
          const height=Math.min(end-row,count)/dpr,cy=row/dpr+height*.5;
          const q=1-k*(cy-y)/b,depth=(cy-y)/(b*q);
          const sx=s*q,sy=b*q*q,tx=t*q*q;
          const shrink=scale/(dpr*Math.sqrt(-sx*sy));
          const level=shrink>6.4?3:shrink>3.2?2:shrink>1.6?1:0;
          const factor=1<<level,pattern=levels[level];
          matrix.a=co*sx+si*tx;matrix.b=si*sy;
          matrix.c=si*sx-co*tx;matrix.d=-co*sy;
          matrix.e=x+t*(cy-y)/b-depth*tx-(matrix.a*tex.width+matrix.c*tex.height)/2;
          matrix.f=cy-depth*sy-(matrix.b*tex.width+matrix.d*tex.height)/2;
          matrix.a*=factor;matrix.b*=factor;matrix.c*=factor;matrix.d*=factor;
          pattern.setTransform(matrix);ctx.fillStyle=pattern;
          ctx.fillRect(0,row/dpr,w,height);
        }
      }
      plane(grain,oak,175,.17,edge,h,5);
      if(edge>0){
        const light=ctx.createLinearGradient(0,edge,0,edge+h*.13);
        light.addColorStop(0,'#ffdb8f9c');light.addColorStop(.13,'#ffd6875c');light.addColorStop(1,'#ffd68700');
        ctx.fillStyle=light;ctx.fillRect(0,edge,w,h*.13);
      }
      plane(print,paper,250,.195,Math.max(edge,y+4.3*b/(1+4.3*k)),h,2);
    }
    const glow=ctx.createRadialGradient(.26*w,.08*h,0,.3*w,.32*h,Math.max(w,h)*.84);
    glow.addColorStop(0,'rgba(255,218,153,.19)');glow.addColorStop(.52,'rgba(255,219,152,0)');
    glow.addColorStop(1,'rgba(91,38,7,.22)');
    ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
    ctx.restore();
  };
}
