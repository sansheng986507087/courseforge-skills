// Painting coordinates are 1500 × 780. The camera uses the normalized CourseForge 800 × 520 frame.
const $=s=>document.getElementById(s), work=JSON.parse($('data').textContent), {duration,steps,question,scene}=work;
const viewKeys=lens(work.camera), W=1500,H=780, screen=$('scene'), ctx=screen.getContext('2d',{alpha:false});
let c=ctx;
const PI=Math.PI, TAU=2*PI, sin=Math.sin,cos=Math.cos, exp=Math.exp;
function randomFn(seed){return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}}
let rand=randomFn(81205);
const pick=list=>list[Math.floor(rand()*list.length)], rr=(l,h)=>mix(l,h,rand());
function path(d,fill,stroke,width=1){
  const p=typeof d==='string'?new Path2D(d):d;
  if(fill){c.fillStyle=fill;c.fill(p)}
  if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke(p)}
  return p;
}
function points(a,close=false){
  const p=new Path2D();a.forEach(([x,y],i)=>i?p.lineTo(x,y):p.moveTo(x,y));if(close)p.closePath();return p;
}
const poly=(a,col)=>path(points(a,true),col);
const line=(a,col,w=1)=>path(points(a),null,col,w);
function ellipse(x,y,w,h,col,rot=0,stroke=null,b=1){
  if(w<=0||h<=0)return;c.beginPath();c.ellipse(x,y,w,h,rot,0,TAU);if(col){c.fillStyle=col;c.fill()}
  if(stroke){c.lineWidth=b;c.strokeStyle=stroke;c.stroke()}
}
function box(x,y,w,h,col,r=0){c.fillStyle=col;if(r){c.beginPath();c.roundRect(x,y,w,h,r);c.fill()}else c.fillRect(x,y,w,h)}
function grad(g,palette){palette.forEach((v,i)=>Array.isArray(v)?g.addColorStop(v[0],v[1]):g.addColorStop(i/(palette.length-1),v));return g}
const vert=(top,bot,...cl)=>grad(c.createLinearGradient(0,top,0,bot),cl);
const linear=(x1,y1,x2,y2,...cl)=>grad(c.createLinearGradient(x1,y1,x2,y2),cl);
const glow=(x,y,r,...cl)=>grad(c.createRadialGradient(x,y,0,x,y,r),cl);
function group(x,y,s,draw,angle=0){c.save();c.translate(x,y);c.rotate(angle);c.scale(s,s);draw();c.restore()}
function withAlpha(a,draw){if(a<=0)return;c.save();c.globalAlpha*=clamp(a);draw();c.restore()}
function clip(p,draw){c.save();c.clip(typeof p==='string'?new Path2D(p):p);draw();c.restore()}
function layer(fn,scale=1.55){
  const el=document.createElement('canvas');el.width=Math.round(W*scale);el.height=Math.round(H*scale);
  const before=c;c=el.getContext('2d');c.scale(scale,scale);c.lineCap='round';c.lineJoin='round';fn();c=before;return el
}
const ink=el=>c.drawImage(el,0,0,W,H);
function flecks(count,x,y,w,h,palette,sz=1,stretch=2){
  for(let i=0;i<count;i++){
    const u=x+w*rand(),v=y+h*rand(),r=rr(.3,1.9)*sz;
    ellipse(u,v,r*stretch,r,pick(palette),rr(-.32,.32));
  }
}
function paperTexture(){
  const el=document.createElement('canvas');el.width=el.height=196;
  const tex=el.getContext('2d'),img=tex.createImageData(196,196),r=randomFn(4526);
  for(let i=0;i<img.data.length;i+=4){
    let q=r()*2-1;img.data[i]=q>0?255:12;img.data[i+1]=q>0?252:52;img.data[i+2]=q>0?230:86;img.data[i+3]=Math.abs(q)*17
  }
  tex.putImageData(img,0,0);return ctx.createPattern(el,'repeat')
}
const grain=paperTexture();
const sky=layer(()=>{
  box(0,0,W,H,vert(0,495,'#3095d5',[.34,'#60c7ec'],[.72,'#a6e8ea'],'#fff1c3'));
  box(0,0,W,530,glow(410,196,580,'#ffe295ec','#fff7b874','#fff5ae00'));
  ellipse(423,154,167,167,glow(423,154,166,'#ffffde','#fff6aebe','#fff9d600'));
  for(let i=0;i<14;i++){
    const a=i*TAU/14+.17;
    group(423,154,1,()=>path('M63 -2 Q78 -4 92 0 Q80 3 63 2Z','#fffcd995'),a);
  }
  for(const {keys,radius,fill} of scene.layers){
    const {x,y}=keys[0];ellipse(x,y,radius,radius,fill);
  }
  for(let i=0;i<21;i++){
    const x=rr(-50,1500),y=rr(24,342),sz=rr(.22,1);
    group(x,y,sz,()=>path('M-98 4 Q-23 1 4 -6 Q53 -20 125 -13 C62 -14 73 -7 0 0 Q-40 5 -98 4Z','#fffdf439'))
  }
  for(let i=0;i<24;i++){
    const x=rr(0,W),y=rr(333,443);
    path('M'+x+' '+y+'q 32 -4 122 -4q-88 4 -122 4','#ffffff52')
  }
});
// A single cloud silhouette uses overlapping sunlit and shaded layers, with animated wisps.
const cloudShapes=[
'M-165 0C-152 -7 -136 -9 -127 -11C-133 -23 -109 -37 -97 -34C-95 -55 -69 -69 -48 -60C-43 -85 -13 -120 17 -111C44 -110 57 -91 60 -72Q77 -79 88 -68Q104 -61 100 -45Q131 -48 134 -25Q154 -23 155 -13Q168 -11 181 -9Q142 2 92 2Q47 7 4 3Q-32 8 -66 4Q-108 7 -165 0Z',
'M-144 0Q-128 -5 -121 -10Q-114 -25 -97 -20Q-88 -52 -61 -41C-56 -64 -31 -91 -3 -88Q24 -94 41 -66Q56 -67 64 -53C88 -60 109 -44 107 -31Q133 -37 142 -18Q157 -17 175 -6Q145 -3 105 -2C88 7 56 0 45 4Q12 9 -9 3Q-51 10 -83 2Q-116 5 -144 0Z'
];
function cloud(x,y,scale,kind=0,storm=0,stretch=1){
  group(x,y,scale,()=>{
    c.scale(stretch,1);
    const shell=cloudShapes[kind%2];
    path(shell,vert(-110,5,'#fffce8','#feffef','#e8f5f1','#aadce6'));
    clip(shell,()=>{
      path('M-160 6Q-143 -24 -108 -19Q-102 -48 -72 -42Q-55 -60 -26 -40Q-18 -78 15 -71Q47 -74 51 -48Q84 -64 98 -35Q123 -49 134 -22L155 -35L188 17L-155 25Z',vert(-74,6,'#e5f3f5','#add9ec','#85c4e4'));
      path('M-38 -92C0 -117 52 -98 48 -69Q29 -81 8 -70Q-3 -67 -5 -54Q-22 -66 -43 -58Q-51 -76 -38 -92Z','#fffdf44d');
      path('M-100 -10C-95 -34 -64 -36 -59 -28Q-50 -52 -23 -38Q0 -42 3 -23Q19 -34 28 -18C53 -42 74 -24 78 -14Q102 -18 109 -4L90 7H-110Z','#edf9f4a9');
      path('M-150 1Q-102 -11 -84 -5Q-72 -15 -51 -11C-46 -20 -24 -28 -11 -20Q2 -19 8 -10Q18 -14 27 -9Q51 -18 66 -5Q90 -8 105 -4Q137 -16 184 -9L177 14H-160Z','#eefaf2b9');
      if(storm)withAlpha(storm,()=>box(-190,-135,400,160,vert(-122,12,'#fffaee0a','#629ec274','#375e8cd1','#394f7fef')));
    });
    path('M-154 8 Q-107 4 -79 9 L-113 10Z M108 7 Q135 1 156 3L139 6Z M-67 12Q-40 7 -24 11Z','#edffff9a');
  })
}
function longCloud(x,y,s,t){
  group(x,y,s,()=>{
    cloud(-64+sin(t*.19)*4,1,.36,1,0,1.7);
    cloud(25,-7,.73,0,0,1.25);
    cloud(104+sin(t*.12)*6,-2,.34,1,0,1.25);
    path('M-231 -2Q-170 -8 -115 -2Q-84 -10 -31 -6Q42 -2 59 -9Q121 -4 205 -9Q91 3 -4 1Q-66 9 -231 -2Z','#fbffefbc')
  });
}
function airy(t){
  withAlpha(.73,()=>{
    longCloud(27+t*1.1,234,.92,t);
    cloud(744+t*1.6,243,.51,1,0,1.75);
    cloud(1360+t*1.7,112,.7,1,0,1.8);
    cloud(50+t*2.8,350,.75,0,0,1.4);
    cloud(1010+t*1.4,292,.46,0,0,1.7);
  });
  longCloud(119+t*2.1,143,1.23,t);
  longCloud(867+t*1.4,120,.71,t);
  cloud(1553+t*1.85,228,1.09,0);
  cloud(653+t*2.5,328,.65,0,0,1.42);
  cloud(146+t*2.4,328,.67,1,0,1.5);
  for(const [x,y,s] of [[194,175,.23],[783,159,.24],[665,107,.32],[1092,103,.2],[261,329,.25]]){
    cloud(x+t*2.4,y,s,1,0,1.23)
  }
  // Sun shafts reach only the bay. The sun stays at the same world anchor.
  for(const [x,w,o] of [[85,145,.09],[190,95,.045],[347,290,.075],[546,78,.08],[651,255,.08],[923,63,.054]]){
    withAlpha(o*(1+.16*sin(x+t*.57)),()=>poly([[418,158],[425,153],[x+w,640],[x,661]],'#fff8b6'))
  }
}
function contour(arr,x){
  for(let j=1;j<arr.length;j++)if(x<=arr[j][0]){
    const [a,b]=arr[j-1],[e,f]=arr[j],u=clamp((x-a)/(e-a));
    return mix(b,f,.27*smooth(u)+.73*u)
  }
  return arr.at(-1)[1]
}
function ridge(arr,fill,rough=1,forest=null){
  const a=[], start=arr[0][0],end=arr.at(-1)[0],seed=rand()*6;
  for(let x=start;x<=end;x+=2){
    let y=contour(arr,x)+rough*(1.6*sin(.062*x+seed)+1.15*sin(.14*x)+rr(-1,1));
    a.push([x,y]);
    if(forest&&rand()<.8){
      let r=rr(2,8)*rough;
      poly([[x-r*.34,y+3],[x,y-r],[x+r*.34,y+3]],forest)
    }
  }
  return path(points([...a,[end,570],[start,570]],true),fill)
}
function peaks(){
  ridge([[-10,354],[86,367],[136,395],[243,418],[306,401],[391,434],[507,445],[580,436],[704,388],[739,392],[810,344],[877,350],[987,274],[1044,313],[1102,321],[1243,263],[1450,334],[1510,338]],vert(310,453,'#72b2cb','#b4dfdc'),1.34);
  ridge([[-10,391],[58,410],[98,398],[147,419],[174,409],[247,436],[263,449],[550,455],[742,413],[787,386],[863,385],[923,346],[989,362],[1066,316],[1168,361],[1276,314],[1510,405]],vert(349,454,'#478eaf','#7ec3c7'),1.32);
  const summit=[[620,461],[706,405],[786,363],[819,357],[866,312],[901,323],[970,277],[1030,317],[1081,306],[1136,347],[1205,284],[1257,218],[1287,241],[1300,239],[1370,308],[1422,280],[1510,232]];
  const mountain=ridge(summit,linear(960,211,948,464,'#367cac','#337fa5','#57aaac'),1.7);
  clip(mountain,()=>{
    for(const [x,y,w,h] of [[868,311,151,126],[970,276,162,157],[1082,302,140,124],[1257,215,240,206],[1300,234,118,156],[1423,279,138,123],[1522,210,191,233]]){
      const f=[[x,y-4],[x-10,y+h*.13],[x+6,y+h*.2],[x-7,y+h*.27],[x-16,y+h*.45],[x-41,y+h*.6],[x-38,y+h*.74],[x-w*.55,y+h*.8],[x-w,y+h],[x-w,y+h*.72],[x-w*.44,y+h*.37]];
      poly(f,linear(x,y,x-w*.5,y+h,'#94cdc5','#73b4ba','#60a7b9'));
      for(let n=0;n<40;n++){
        const xx=x-rr(-30,w*.92),yy=y+rr(5,h);
        const r=rr(11,89);
        poly([[xx,yy],[xx-r*.55,yy+r*.45],[xx-r*.23,yy+r*.27]],pick(['#bbe2bd47','#226ba53e','#409cb95a']))
      }
      for(let n=0;n<9;n++){
        const xx=x+rr(-7,w*.43),yy=y+rr(1,h*.85),r=rr(9,57);
        poly([[xx,yy],[xx+r*.41,yy+r*.65],[xx+r*.1,yy+r*.25]],'#b0dfd42b')
      }
    }
    path('M1181 300L1234 237L1255 204L1319 226L1378 287L1324 275L1306 267L1286 252L1281 275L1266 257L1254 282L1249 269L1227 289L1231 270Z','#e9f9f1');
    path('M1257 218l-5 23 11 11 -9 30 11-22 15 16 6-23 26 22 19 2 -29-41Z','#a6d5e8');
    flecks(1550,651,217,850,260,['#d2f6e436','#39598623','#8cdae754'],.68,1.6)
  });
  ridge([[546,481],[670,433],[714,418],[830,381],[888,363],[951,382],[1039,349],[1141,389],[1255,359],[1326,323],[1414,351],[1510,296]],vert(336,461,'#1a7e91','#66b9a1'),1.37,'#267e90');
  ridge([[462,488],[560,461],[669,445],[767,420],[823,408],[910,414],[986,384],[1052,393],[1120,408],[1184,397],[1300,410],[1422,353],[1512,331]],vert(368,502,'#267c79','#74b784'),1.65,'#277f7c');
  ridge([[-20,396],[72,410],[107,403],[182,431],[239,442],[324,459]],vert(390,461,'#498fa2','#4999a1'),1.22,'#4d96a4');
  box(0,440,W,19,vert(440,459,'#fff7d200','#ddf9da45'));
}
const horizon=458;
const seascape=layer(()=>{
  peaks();
  box(0,horizon,W,H-horizon,vert(horizon,H,'#5abed1',[.17,'#2ab8cc'],[.47,'#18b2b9'],[.72,'#139caa'],'#116e95'));
  box(0,horizon,878,H-horizon,glow(430,455,357,'#ffffbdc7','#b7f5d167','#ccffe400'));
  for(let i=0;i<1140;i++){
    const x=rand()*1480,y=horizon+Math.pow(rand(),1.51)*350,d=(y-horizon)/280;
    const w=rr(5,119)*(.3+d);
    path('M'+x+' '+y+'q '+w*.47+' -2 '+w+' 0q -'+w*.54+' '+(1.65+rr(.2,5.5)*d)+' -'+w+' 0',
      pick(['#efffe64a','#b8ffea51','#24eed62e','#fffbe82a','#0e79a531','#01598e1f','#137aa537']))
  }
  line([[0,horizon],[875,horizon]],'#f9ffe1a8',1.8);
  for(let i=0;i<120;i++){
    const x=rr(-35,862),y=rr(463,493);
    ellipse(x,y,rr(3,34),rr(.2,.68),'#d1f7e6ab')
  }
  path('M-3 530 Q38 515 75 521 Q131 522 253 520Q294 520 350 531Q316 538 227 541Q47 537 -3 540Z','#166c85b9');
  path('M-10 552Q118 531 226 550Q101 548 10 562Z','#48dbb89a');
  path('M-10 652Q73 640 149 649T368 655Q252 670 -12 673Z','#1bd3bc54');
  path('M-37 737Q94 659 284 720Q425 774 582 707Q476 788 311 777L-5 813Z','#10d2b552');
  flecks(750,0,horizon,905,334,['#edffed52','#9fffff33','#117fa844'],.6,3.9)
});
function pine(x,y,h,dark=false){
  const r=h*.31;
  let a=pick(dark?['#084c51','#0d5653','#135764']:['#157968','#317958','#25865e','#207261']);
  let b=pick(dark?['#13675b','#18806a','#227e6c']:['#72ae54','#99be4c','#66a447','#4f9d57']);
  ellipse(x+r*.44,y,r*.98,r*.18,'#0a44424b');
  box(x-r*.05,y-h*.29,r*.1,h*.29,'#584937');
  const left=[],right=[];
  const bx=rr(-.1,.1)*r;
  for(let k=0;k<7;k++){
    const v=k/7,off=(.14+v*.74)*r,cy=y-h*(.9-v*.87),tx=x+bx*(1-v);
    left.push([tx-off*(k%2?.55:.5),cy],[tx-off*rr(.82,1.22),cy+h*.09]);
    right.push([tx+off*.51,cy],[tx+off*rr(.92,1.23),cy+h*.09])
  }
  poly([[x+bx,y-h],...left,[x,y-h*.04],...right.reverse()],a);
  poly([[x+bx,y-h],...left,[x-r*.22,y-h*.13],[x-r*.39,y-h*.31],[x-r*.1,y-h*.29],[x-r*.26,y-h*.5],[x,y-h*.44]],b)
}
function bush(x,y,r,near=false){
  const a=pick(near?['#116950','#176044','#065353']:['#408f53','#599a3a','#59a74b']);
  const b=pick(near?['#3f9e57','#5ca748','#349964']:['#add43f','#b6d658','#86c955','#a9cc4f']);
  const p=new Path2D();for(let j=0;j<18;j++){
    const a=TAU*j/18,q=r*rr(.85,1.13),u=x+cos(a)*q,v=y+sin(a)*q*.84;j?p.lineTo(u,v):p.moveTo(u,v)
  }
  path(p,a);clip(p,()=>{
    ellipse(x-r*.4,y-r*.4,r*.82,r*.82,b);
    flecks(17,x-r,y-r,r*2,r*1.5,[a,b,'#ffef835b','#e9ff9c50'],r/20,1.35)
  })
}
function cottage(x,y,s,roof='#ed5e37',facing=1){
  group(x,y,s,()=>{
    c.scale(facing,1);
    path('M-27 1L42 0L67 -8L9 -10Z','#164b4f55');
    path('M-25 0V-28L-8 -45L9 -28V0Z','#fff2ca');
    path('M9 -27H48V0H9Z','#e9bf88');
    path('M-31 -26L-9 -48H34L53 -26H9L-9 -42L-25 -26Z',roof);
    path('M-32 -26L-9 -49L12 -26M-9 -49L35 -49',null,'#ffb273',2.4);
    path('M10 -26H51L49 -23H10Z','#9e453d');
    box(27,-54,6,13,'#eae5c4');box(26,-55,8,3,'#a85242');
    box(-13,-16,9,16,'#44636d',1.5);ellipse(-8,-28,3.4,3.4,'#325a68');
    for(const dx of [16,32]){box(dx,-17,8,9,'#176177',1);box(dx+3,-17,1,9,'#f9ebbc')}
  })
}
function lighthouse(){
  group(144,481,1,()=>{
    path('M-31 0L-19 -102H19L32 0Z',linear(-32,0,32,0,'#fffadf','#fff4c6','#c3d7d3','#77a8af'));
    const stripes='M-22 -79L22 -79L24 -60H-24Z M-27 -38H27L29 -18H-29Z';
    path(stripes,linear(-27,0,29,0,'#ff8050','#f85033','#dc3632','#b23340'));
    path('M-23 -100L23 -100L29 -107H-29Z','#164763');
    box(-28,-109,56,4,'#27536a',1);
    for(let k=-27;k<=27;k+=9)box(k,-120,1.7,11,'#285167');
    box(-28,-121,56,2,'#184e6d',1);
    box(-16,-142,32,32,'#335c67',1);
    box(-13,-138,26,25,linear(-12,-130,12,-130,'#ffed8d','#fff7bb','#ef9952'));
    for(const x of [-7,6])box(x,-138,2,25,'#336072');
    path('M-24 -141Q-6 -156 0 -161Q6 -156 24 -141Z',linear(-22,0,22,0,'#ff9d63','#ee5436','#ab2e39'));
    box(-22,-142,44,3,'#243f59');box(-1,-172,2,15,'#32465d');
    ellipse(0,-170,3,3,'#d54234');
    for(const y of [-91,-53])box(-6,y,7,10,'#2a5369',2);
    box(-11,-14,11,15,'#294b69',3);
    path('M-29 0H31L36 5H-36Z','#46555b');
    path('M-20 -99L-14 -99L-22 -5L-28 -5Z','#fffcea79')
  })
}
function crag(x,y,w,h){
  const a=rr(-.31,.18);
  poly([[x-w,y],[x-w*.65,y-h*.82],[x+w*a,y-h],[x+w*.77,y-h*.51],[x+w,y],[x,y+h*.1]],'#365766');
  poly([[x-w,y],[x-w*.65,y-h*.82],[x+w*a,y-h],[x+w*.04,y-h*.23]],'#718b85');
  poly([[x-w*.71,y-h*.74],[x+w*a,y-h],[x+w*.58,y-h*.69],[x-w*.37,y-h*.62]],'#c6ce8e')
}
function coastIsland(){
  for(let i=0;i<50;i++)ellipse(rr(0,295),rr(525,545),rr(1,26),rr(.2,1.6),pick(['#fffde4','#9deed6','#c4f1deac']));
  for(let i=0;i<23;i++){let x=rr(-15,261);crag(x,rr(517,530),rr(16,61),rr(20,46))}
  path('M-10 504L-10 450Q35 454 71 473Q137 465 172 478Q214 485 250 501L191 500L178 507L99 497L63 505L16 500Z',vert(460,510,'#489355','#9dbc3a','#d0c74e'));
  for(let i=0;i<18;i++)pine(rr(-20,103),rr(469,487),rr(25,88),true);
  lighthouse();
  cottage(191,490,.65,'#ee5933');
  for(let i=0;i<13;i++)bush(rr(-20,116),rr(485,502),rr(8,24));
  for(let i=0;i<7;i++)bush(rr(161,259),rr(491,507),rr(5,11));
  for(let j=0;j<2;j++){
    const x=j?330:289,y=j?538:528;
    crag(x,y,j?18:28,j?11:18);ellipse(x,y+2,25,1.3,'#f4ffec');
  }
}
const streamD='M1179 402C1176 427 1149 427 1154 440C1160 464 1287 458 1241 483C1195 510 1017 501 1034 531C1049 558 1237 543 1151 591C1075 631 907 593 842 635C808 657 777 670 719 675';
const streamGuide=document.createElementNS('http://www.w3.org/2000/svg','path');streamGuide.setAttribute('d',streamD);
const streamLen=streamGuide.getTotalLength(),stream=[];
for(let n=0;n<=440;n++){
  const u=n/440,d=u*streamLen,p=streamGuide.getPointAtLength(d),a=streamGuide.getPointAtLength(Math.max(0,d-2)),b=streamGuide.getPointAtLength(Math.min(streamLen,d+2)),ang=Math.atan2(b.y-a.y,b.x-a.x);
  stream.push({x:p.x,y:p.y,tx:cos(ang),ty:sin(ang),w:2.3+u*5+u*u*18})
}
function streamPoint(u,lateral=0,pix=0){
  let i=clamp(u)*440,p=stream[Math.floor(i)],q=stream[Math.min(440,Math.floor(i)+1)],r=i%1,off=lateral*p.w+pix;
  return [mix(p.x,q.x,r)-p.ty*off,mix(p.y,q.y,r)+p.tx*off]
}
function creek(){
  function strip(a,b,ext,fill){
    const pts=stream.map((p,i)=>streamPoint(i/440,a,ext));
    poly([...pts,...stream.map((p,i)=>streamPoint(i/440,b,-ext)).reverse()],fill)
  }
  strip(1,-1,4,'#c0cc76');
  strip(1,-1,2.2,'#fff2ba');
  strip(1,-1,.4,vert(402,685,'#9eecfa','#21b9db','#4fdad8','#1ec4bf'));
  strip(.87,.64,0,'#147eb597');
  strip(-.99,-.81,0,'#e9ffeebb');
  for(let i=0;i<100;i++){
    const u=rr(.01,.95),v=rr(-.78,.8),len=rr(.001,.021);
    line([streamPoint(u,v),streamPoint(u+len*.5,v+.02),streamPoint(u+len,v)],pick(['#fffde9a4','#eeffc3bf','#0c98a158','#54e9ed']),rr(.4,1.6));
  }
}
function lands(){
  coastIsland();
  path('M604 485Q803 487 830 503Q852 513 802 524Q749 547 966 554Q985 568 922 584Q734 608 820 626Q860 636 740 662L741 682Q831 727 740 743L733 800H1530V414L841 441Z',vert(456,765,'#87d9aa','#73d6bb','#67ddc7'));
  const beach=path('M600 480Q658 472 689 450Q747 418 808 423Q877 423 983 400Q1081 383 1172 403Q1269 411 1510 331V792H719Q749 754 813 739C965 710 718 706 780 650Q813 622 898 611C733 604 866 585 930 574C1000 558 880 550 829 545Q771 537 861 517Q892 501 745 498Q610 495 600 480Z',vert(401,721,'#87ba64','#e8df8e','#f9dd89','#ffdfaa'));
  path('M600 480Q610 495 745 498Q892 501 861 517Q771 537 829 545C880 550 1000 558 930 574C866 585 733 604 898 611Q813 622 780 650C718 706 965 710 813 739Q749 754 719 792',null,'#fffde4',4.2);
  clip(beach,()=>{
    const meadow=path('M655 473Q746 430 915 389L1510 294V780H757Q1050 708 836 681Q777 670 861 644Q916 621 989 603Q772 602 1005 564Q998 544 863 535Q927 516 884 500Q878 491 756 488Z',vert(412,701,'#649d48','#9fc749','#c4d44c','#8ecc54','#71af51'));
    clip(meadow,()=>{
      for(let i=0;i<62;i++){
        const x=rr(687,1530),y=rr(392,685);
        ellipse(x,y,rr(27,160),rr(1,14),pick(['#fee1634b','#f9e77777','#458f4e4b','#19895f49','#fec74053']),rr(-.19,.11))
      }
      for(let i=0;i<12;i++){
        const x=1320+i*17;
        path('M'+x+' 487Q'+(x-32)+' 512 '+(x-142)+' 530',null,i%2?'#f6cf63':'#efae4c',8)
      }
      flecks(1300,680,407,836,321,['#fffd9d8a','#f6e984bd','#74a2518a','#49885e78'],.66,2);
    });
    for(let n=0;n<240;n++){
      let x=rr(636,1540),y=rr(395,437)-Math.max(0,x-1200)*.14;
      if(x<840)y+=Math.max(0,839-x)*.14;
      if(x>1105&&x<1218)continue;
      pine(x,y,rr(5,35));
    }
    for(let n=0;n<75;n++){
      let x=rr(1232,1550),y=rr(426,484)-(x-1288)*.1;
      pine(x,y,rr(15,73),n%2===1);
    }
    path('M1401 362Q1456 327 1518 318V612Q1400 562 1271 556Q1354 513 1399 464Q1309 473 1273 459Q1337 441 1401 362',vert(364,530,'#1a8260','#439e41','#96c94b'));
    for(let i=0;i<28;i++){const x=rr(1342,1517);pine(x,rr(476,553)-(x-1350)*.22,rr(33,134),true)}
    path('M909 481Q1015 472 1133 475Q1279 481 1331 579',null,'#f4de86',5);
    for(let i=0;i<55;i++){
      const x=rr(818,1090),y=rr(435,470);bush(x,y,rr(3,12));
    }
    for(const a of [[838,461,.41,'#c94f35'],[890,450,.57,'#be4335'],[974,448,.55,'#ee6535'],[1032,460,.63,'#b65134',-1],[939,475,.71,'#ec6034'],[865,479,.48,'#ea7d37',-1],[1081,483,.6,'#ed5236']])cottage(...a);
    for(let n=0;n<25;n++){let x=rr(724,1110);bush(x,rr(466,487),rr(3.5,10))}
    for(let n=0;n<10;n++){let x=rr(887,970);pine(x,rr(511,532),rr(15,41))}
    for(let n=0;n<21;n++){let x=rr(1160,1345);bush(x,rr(522,537),rr(5,15))}
    cottage(1274,569,.98,'#ef5433');
    cottage(1360,550,.83,'#ec8636');
    for(let i=0;i<16;i++)bush(rr(1210,1421),rr(562,579),rr(6,16));
    for(let n=0;n<12;n++)bush(rr(950,1019),rr(578,592),rr(4,10));
    for(let n=0;n<80;n++){const x=rr(827,1561);bush(x,rr(674,726),rr(9,32))}
    flecks(320,779,558,720,182,['#fed85e','#fff7a3','#9b79392e'],.75,1.8)
  });
  creek();
  c.save();c.globalCompositeOperation='destination-out';
  box(650,618,185,96,linear(725,0,823,0,'#000',[.45,'#000000ed'],'#00000000'));
  c.restore();
  bridge();
  for(let j=0;j<14;j++){
    const x=rr(888,1110),y=rr(632,664);let r=rr(3,9);
    ellipse(x,y,r,r*.32,'#43864443');ellipse(x,y-4,r*.35,r*.19,'#fff4ba',.26)
  }
  ellipse(776,669,79,17,linear(702,0,825,0,'#20bdb900','#22bdbc9c','#20c5c200'),-.28);
  for(let i=0;i<36;i++){const x=rr(703,794),y=rr(658,691);ellipse(x,y,rr(1,17),rr(.5,1.5),pick(['#f2ffdeb2','#36d5c8','#119fad']))}
}
function bridge(){
  group(1200,492,.94,()=>{
    path('M-21 -14Q0 -13 17 16L30 10Q12 -18 -13 -19Z','#9f633d');
    path('M-23 -16Q0 -18 17 11L30 6Q12 -19 -13 -21Z','#f8bd6e');
    for(let i=0;i<=6;i++){const u=i/6,px=mix(-21,17,u),py=-13+24*u*u;box(px,py-7,2,9,'#8d593a')}
    path('M-21 -21Q0 -21 17 4',null,'#af5535',2)
  });
}
const land=layer(lands);
function daisy(x,y,r,col){
  for(let k=0;k<5;k++){
    const a=TAU*k/5;ellipse(x+r*.71*cos(a),y+r*.71*sin(a),r*.63,r*.36,col,a)
  }
  ellipse(x,y,r*.39,r*.4,'#ffc43c')
}
function front(){
  path('M-3 596Q25 608 57 635Q96 670 164 695Q252 726 346 783H-6Z','#0a6360');
  for(let i=0;i<28;i++){
    const x=rr(1120,1562),y=rr(710,804)-Math.max(0,x-1210)*.32;
    pine(x,y,rr(48,Math.min(198,61+Math.max(0,x-1170))),true)
  }
  for(let i=0;i<5;i++)pine(rr(1362,1510),rr(661,742),rr(218,358),true);
  path('M737 798Q782 730 960 711C1090 706 1167 612 1233 631Q1325 661 1510 539V791Z',linear(888,664,948,792,'#8cc243','#28834f','#145751'));
  for(let i=0;i<116;i++){
    const right=i>41,x=right?rr(854,1535):rr(-69,297),y=right?rr(707,824)-(x-882)*.17:rr(648,722)+x*.43;
    bush(x,y,rr(17,62),true)
  }
  for(let n=0;n<620;n++){
    const right=n>215,x=right?rr(808,1520):rr(-15,336),y=right?rr(730,818)-(x-881)*.13:rr(671,779)+x*.38;
    let h=rr(10,48),tip=x+rr(-31,32),leaf=pick(['#8fba34','#1e8463','#9cbd36','#4f9f46','#127660','#72ab34','#085855','#086051']);
    let l=new Path2D();l.moveTo(x,y);l.quadraticCurveTo(x-6,y-h*.51,tip,y-h);l.quadraticCurveTo(x+8,y-h*.5,x,y);
    path(l,leaf);
    if(rand()<.19)daisy(tip,y-h,rr(2,7),pick(['#fff4cd','#ff9761','#ffc642','#fff8c9','#ff7344']))
  }
}
const foreground=layer(front);
