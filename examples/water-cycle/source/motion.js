// All particles, weather, highlights and wavelets use the absolute lesson time.
const rnd=randomFn(72226), particles=(n,fn)=>Array.from({length:n},(_,i)=>fn(rnd(),rnd(),rnd(),rnd(),i));
const sunRays=particles(220,(a,b,q,p)=>[a*330+455,(b-.5)*(120+a*350),q*30+2,p*TAU]),
waves=particles(120,(a,b,q,p)=>[a*818,464+b*b*317,q*41+3,p*6]),
drizzle=particles(180,(a,b,q,p)=>[a,b,q,p]),
droplets=particles(54,(a,b,q,p)=>[cos(a*TAU)*Math.sqrt(b)*82,sin(a*TAU)*Math.sqrt(b)*76,1.5+2*q,1.42*p]);
const phase=(t,l,h)=>smooth(between(l,h,t)),gate=(t,a,b,d,e)=>phase(t,a,b)*(1-phase(t,d,e)),wrap=v=>v-Math.floor(v);
function sparkle(x,y,r,col='#ffffdb'){
  group(x,y,r,()=>path('M0 -1Q.1 -.08 .76 0Q.09 .06 0 1Q-.06 .06 -.76 0Q-.08 -.06 0 -1',col))
}
function water(t){
  for(const [y,v,w,p] of sunRays){
    let f=Math.pow(.5+.5*sin(p*7+t*3),1.7);
    let x=423+v+sin(y*.04+t)*16;
    withAlpha(.2+.69*f,()=>{
      ellipse(x,y,w*(.15+f),.26+f*1.5,'#fffed2');
      if(f>.71&&w>25)sparkle(x,y,8*(f-.71)*5);
    });
  }
  for(const [x,y,l,p] of waves){
    const u=x+sin(y+t*1.3)*6,v=y+cos(x+t*1.1);
    withAlpha(.19+.33*(.5+.5*sin(t*1.9+p)),()=>{
      path('M'+u+' '+v+'q'+l*.35+' -3 '+l+' -.2',null,'#defff5',.55+(y-463)/245)
    })
  }
}
function bird(x,y,s,t,w,ink){
  group(x,y,s,()=>{
    let a=sin(t*3.5+w)*8;
    path('M-19 '+(a-5)+'Q-10 '+(a*.5-5)+' 0 1Q7 '+(a*.48-9)+' 17 '+(a-7)+'Q8 '+(a*.44-6)+' 0 5Q-8 '+(a*.5-3)+' -19 '+(a-5),ink);
    ellipse(1,2,3.6,2,ink)
  },sin(t+w)*.12)
}
function life(t){
  for(const [x,y,s,p] of [[230,261,1.02,1],[272,245,.75,.15],[298,271,.57,1.4],[650,217,.59,1],[681,211,.43,0],[740,345,.43,0]]){
    bird(x+t*7,y+5*sin(.79*t+p),s,t,p,'#255674')
  }
  const x=256+t*3.05,y=622+sin(t*1.8)*2;
  for(let i=0;i<15;i++){
    const a=wrap(i*.236+t*.33);
    ellipse(x-60-a*133,y-2+sin(i*31)*a*11,rrWave(i,t)*11,.85,'#c7fbe9aa')
  }
  function rrWave(i,t){return 1.2+.4*sin(3*i+t*2)}
  ellipse(x,y+6,75,5,'#0971928c');
  for(let i=0;i<17;i++){
    const u=wrap(i*.641+t*.23);
    ellipse(x+cos(i*9+t*2)*24,y+8+u*55,28*(1-u),1.1,i%3?'#ffe58370':'#f5593455')
  }
  group(x,y,1,()=>{
    path('M-61 -19L61 -20L47 -2Q10 10 -47 -1Z','#10496a');
    path('M-62 -19L63 -21L58 -14L-59 -12Z','#fff4be');
    path('M-48 -8L56 -11L51 -5L-40 0Z','#ed5431');
    box(-8,-146,4,129,'#274861');
    path('M-7 -141Q-23 -147 -33 -139L-27 -138L-35 -130Q-24 -136 -7 -132Z','#fa6336');
    path('M-11 -129Q-41 -75 -53 -29L-12 -24Z','#fff9d9');
    path('M-12 -94Q-31 -70 -48 -33L-12 -27Z','#f9e5a9');
    path('M-1 -130Q36 -91 52 -36L0 -26Z','#ff663a');
    path('M-1 -130Q12 -83 0 -26L52 -36Q44 -71 -1 -130Z','#ff8a39');
    path('M3 -101Q19 -86 29 -73L3 -68Z M3 -57L39 -63L44 -53L3 -46Z','#fff5c8');
    line([[-10,-24],[54,-36]],'#784835',1.9);
    box(-34,-30,26,10,'#a34b29',1);box(-32,-28,20,5,'#fff2ca',1);
  },sin(t*1.8+.72)*.028);
  for(let k=0;k<6;k++)ellipse(x+(k-2)*21,y+2+sin(t*4+k)*1.6,14+k,1.5,'#e5ffebbc');
  bird(551+12*t,387-3*t+sin(t*1.26)*7,.73,t,.1,'#fffdf0');
  bird(580+12*t,420-3*t+sin(t*1.26)*5,.48,t,.82,'#fffef2')
}
function flowArrow(pts,t,shade='#db6716',s=1){
  const p=points(pts),end=pts.at(-1),before=pts.at(-2),a=Math.atan2(end[1]-before[1],end[0]-before[0]);
  c.save();c.setLineDash([11*s,10*s]);c.lineDashOffset=-t*26;
  path(p,null,'#fff8daf5',6.4*s);path(p,null,shade,3.3*s);c.restore();
  group(...end,s,()=>path('M8 0L-10 -9L-7 0L-10 9Z',shade,'#fff9db',2),a)
}
function route(p,t,amount,thickness=1,col){
  let pts=[];if(amount<.025)return;
  for(let i=0;i<=60;i++){
    let u=i/60*amount,m=1-u;
    pts.push(p[0].map((_,j)=>p[0][j]*m**3+3*p[1][j]*u*m**2+3*p[2][j]*u*u*m+p[3][j]*u**3));
  }
  flowArrow(pts,t,col,thickness);
}
function bubble(x,y,r,blue=true){
  if(r<=0)return;
  ellipse(x,y,r,r,blue?glow(x-r*.25,y-r*.35,r*1.5,'#f8ffff','#7de5ff','#1687d7','#0759a1'):'#efffff',0,'#f2fff9',Math.min(2,r*.14));
  ellipse(x-r*.34,y-r*.36,r*.28,r*.18,'#ffffff',-.8)
}
function heat(t){
  const a=gate(t,3.65,4.3,8.4,10.1);
  withAlpha(a,()=>{
    for(let j=0;j<9;j++){
      const u=wrap(j*.33+t*.35),x=420+j*4+(j-3)*35*u,y=207+u*345;
      withAlpha(sin(u*PI)*.69,()=>sparkle(x,y,rrWave(j)*6,'#fffb98'))
    }
    function rrWave(j){return 1+sin(j*4+t*1.5)*.28}
    for(let j=-1;j<=1;j++){
      let x=493+j*72,y=552+j*16;
      for(let n=0;n<2;n++){
        const u=wrap(t*.63+j*.247+n*.5);
        withAlpha((1-u),()=>ellipse(x,y,12+u*41,3+u*9,null,0,'#fffbd5',3))
      }
    }
  });
  withAlpha(gate(t,4.55,5.2,10.3,11.95),()=>{
    for(let j=-1;j<=1;j++){
      const x=493+j*72,y=549+j*16;
      route([[x,y-15],[x-8,y-86],[x+74,y-86],[x+40,y-186]],t,phase(t,4.68+j*.26,7.18+j*.26),.97)
    }
  });
  withAlpha(gate(t,9,10,14.3,15.4),()=>{
    for(let j=-1;j<=1;j++){
      const x=551+j*59,y=363+j*37;
      route([[x,y],[x+125,y-25],[x+275,y+48],[1006+j*62,209+j*28]],t,phase(t,9.08+j*.15,13.09+j*.15),1.05,'#127899')
    }
    for(let j=0;j<7;j++){
      const u=wrap(t*.29+j*.22);
      withAlpha(sin(u*Math.PI),()=>group(613+u*341,356-j*13-u*u*95,.63,()=>path('M-46 0H25Q50 0 49 -15C48 -27 31 -24 33 -14Q36 -7 41 -13M-65 7H18Q34 7 32 17Q28 25 20 17',null,'#ffffffdb',3),-.4*u))
    }
  })
}
function weather(t){
  const m=phase(t,16.35,19.7),storm=gate(t,19,22.9,27.1,32),d=1-phase(t,27.3,33);
  if(m<.001||d<.001)return;
  const x=1086+Math.min(102,(t-16.35)*11.4),y=199;
  withAlpha(m*d,()=>{
    for(let k=-2;k<=2;k++){
      const off=k*60+5*sin(k+t);
      cloud(x+off,y-14*cos(k*2+t*.35),(.26+.66*m)*(.74+.33*cos(k*1.4)),k+2,storm,1.43)
    }
    cloud(x+27,y+16,.89*(.2+.8*m),1,storm,1.45);
  })
}
function targetRing(x,y){
  ellipse(x,y,20,20,'#06538d63',0,'#064986',7.6);
  ellipse(x,y,20,20,null,0,'#ffef68',4.4);bubble(x,y,12)
}
function falling(t){
  const amt=gate(t,23.05,24.1,27.52,29.31);
  if(!amt)return;
  withAlpha(amt,()=>{
    const wind=Math.min(1,phase(t,23,24.6));
    for(const [a,b,q,p] of drizzle){
      const x=996+a*331,y=202+p*10,v=(t-23.02-q*.67)*(.56+b*.51);
      if(v<0)continue;
      const u=wrap(v),f=.4*u+.6*u*u,limit=190+b*64;
      const xx=x-23*f,yy=y+limit*f;
      line([[xx,yy],[xx-1.45*wind,yy+6+7*b]],'#0879b87b',2.75);
      line([[xx,yy],[xx-1.45*wind,yy+6+7*b]],'#d1f8ffec',1.65);
      if(u>.91&&t>24.9)ellipse(xx,yy+6,1.66,2.64,'#b4edff');
    }
  });
  const f=phase(t,22.96,23.44);
  if(t<25.1){
    const u=between(23.05,25.1,t),x=mix(1191,1179,u),y=mix(213,402,.2*u+.8*u*u);
    withAlpha(f,()=>{targetRing(x,y)})
  }
  withAlpha(gate(t,25.1,25.27,26.7,27.6),()=>{
    targetRing(1179,402);
    for(let j=0;j<4;j++){
      const u=wrap((t-25.1)*.82+j*.25);withAlpha(1-u,()=>ellipse(1179,402,8+u*32,2+u*9,null,0,'#fff9bf',3))
    }
  });
}
function magnifier(t){
  const a=gate(t,14.27,15.13,22.82,23.27);
  if(a<=0)return;
  withAlpha(a,()=>{
    const x=791,y=197,r=108,pt=[1070+Math.max(0,t-16)*5,176];
    line([[896,155],pt,[893,236]],'#275984a8',3.8);
    line([[896,155],pt,[893,236]],'#f9fcf5',2.4);
    ellipse(...pt,10,10,null,0,'#fff59a',3.3);
    ellipse(x,y+5,r+6,r+6,'#19507935');
    ellipse(x,y,r,r,glow(x+21,y-48,r*1.6,'#599cba','#247da6','#174d85'),0,'#ffffec',5);
    ellipse(x,y,r-6,r-6,null,0,'#abf5fa8c',1.2);
    const k=phase(t,16.35,18);
    for(let j=0;j<droplets.length;j++){
      const [px,py,sz,d]=droplets[j],alpha=phase(t,16.35+d,17.04+d),u=phase(t,19.5,22.11);
      if(!alpha)continue;
      const w=1-u*(j%3?1:.08),xx=px*w+sin(t+d*7)*3,yy=py*w+cos(t*2+px)*3;
      if(j%3&&u>.97)continue;
      withAlpha(alpha,()=>bubble(x+xx,y+yy,sz*(.92+.35*k)*alpha))
    }
    for(let n=0;n<5;n++){
      const angle=TAU*n/5+t*.15,u=phase(t,19.87+n*.17,21.05+n*.25),dist=(1-u)*45;
      if(u<.95&&k>0)bubble(x+cos(angle)*dist,y+sin(angle)*dist,5.2*k)
    }
    bubble(x,y+phase(t,22.2,23.3)*58,5*k+17*phase(t,20.94,22.34));
    path('M704 148Q720 117 749 108',null,'#ffffff77',3);
  })
}
function runoff(t){
  if(t<26.1)return;
  const a=gate(t,26.1,26.75,34.7,36.3);
  if(!a)return;
  const u=between(26.6,34.6,t);
  withAlpha(a,()=>{
    let pts=[];
    for(let i=0;i<=72;i++)pts.push(streamPoint(u*i/72));
    if(u>.004){path(points(pts),null,'#11659096',6.25);path(points(pts),null,'#fff0a4',3.7)}
    for(let i=0;i<26;i++){
      const q=u-.039*i;if(q<0||q>1)continue;
      const xy=streamPoint(q,.24*sin(i));
      sparkle(...xy,4.3,'#fffde8')
    }
    let [x,y]=streamPoint(u);
    bridge();
    if(t>34.6)x-=(t-34.6)*33;
    targetRing(x,y);
  })
}
function animateCreek(t){
  for(let j=0;j<28;j++){
    const x=wrap(t*(.07+.0015*j)+j*.058),y=(j%5-2)*.28;
    withAlpha(Math.min(1,12*x,12*(1-x))*.9,()=>line([streamPoint(x,y),streamPoint(x+.008,y)],'#f9ffed',1.7))
  }
}
function note(t){
  if(t<3.92||t>=36.6)return '';
  if(t<10.1)return '虚线表示水蒸气的去向';
  if(t<14.7)return '虚线表示空气流动';
  if(t<16.98)return '放大观察 · 水蒸气看不见';
  if(t<19.8)return '放大观察 · 小水滴出现了';
  if(t<23.18)return '放大观察 · 水滴越碰越大';
  if(t<25.1)return '跟着黄圈看雨滴';
  if(t<26.6)return '雨滴落进山溪';
  return '黄线标出溪水的流向'
}
function paint(t){
  const [cx,cy,cw,ch]=viewport(viewKeys,t),x=cx*W/800,y=cy*H/520,w=cw*W/800,h=ch*H/520;
  c=ctx;c.setTransform(screen.width/w,0,0,screen.height/h,-x*screen.width/w,-y*screen.height/h);
  c.lineCap='round';c.lineJoin='round';c.imageSmoothingEnabled=true;
  ink(sky);airy(t);ink(seascape);water(t);ink(land);animateCreek(t);life(t);ink(foreground);
  heat(t);weather(t);falling(t);runoff(t);magnifier(t);
  c.resetTransform();box(0,0,screen.width,screen.height,grain);
  $('note').textContent=note(t);$('note').hidden=!note(t);
}
