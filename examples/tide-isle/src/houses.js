// A miniature island street, facing +Z. All ornaments are solid geometry.
import * as T from 'three';
import { mat } from './palette.js';

const PI=Math.PI, pair=[-1,1];
const ivory='#fff3cd', plaster='#ffebbb', biscuit='#deb37c', dark='#55322a', brass='#ffba44',
  bronze='#a05427', ink='#293e45', blueGlass='#3e8da4', water='#6cc2ce', clay='#be573d';
const looks={
 library:{w:2.32,d:1.85,r:1.255,ridge:2.815,depth:2.08,wall:'#ffdea0',base:'#ba7754',paint:'#148a84',deep:'#105058',tile:['#eb4836','#f45137','#e13831','#f76442','#fc6847'],edge:'#a33028'},
 bakery:{w:2.02,d:1.65,r:.965,ridge:2.49,depth:2.23,wall:'#ffd27e',base:'#b77749',paint:'#2f9982',deep:'#17565e',tile:['#15a396','#2abaa1','#1db09f','#42c5a8','#239b96'],edge:'#176c6d'},
 post:{w:1.72,d:1.50,r:.947,ridge:2.156,depth:1.73,wall:'#fff0c8',base:'#bc8765',paint:'#237fbc',deep:'#195783',tile:['#389dda','#2695d7','#2e87ce','#50afe1','#308cd5'],edge:'#245c94'}
};
function at(p,o,x=0,y=0,z=0){
 o.position.set(x,y,z);p.add(o);return o
}
function group(p,x=0,y=0,z=0,ry=0){
 const g=at(p,new T.Group(),x,y,z);g.rotation.y=ry;return g
}
function piece(p,geom,color,x,y,z,kind='paint'){
 return at(p,new T.Mesh(geom,mat(color,kind)),x,y,z)
}
// Flat central planes with 12 softened edges and 8 corner facets, 44 triangles.
function chamfer(w,h,d,r){
 const half=[w/2,h/2,d/2],positions=[],normals=[];
 const vertex=(a,s)=>({
  p:new T.Vector3(...half.map((v,i)=>s[i]*(v-(a===i?0:r)))),
  n:new T.Vector3(...half.map((_,i)=>i===a?s[i]:0))
 });
 function face(a,b,c,q){
  const cross=new T.Vector3().crossVectors(b.p.clone().sub(a.p),c.p.clone().sub(a.p));
  const reverse=cross.dot(a.p)<0;
  const tri=(x,y,z)=>{for(const v of (reverse?[x,z,y]:[x,y,z])){positions.push(...v.p.toArray());normals.push(...v.n.toArray())}};
  tri(a,b,c);if(q)tri(a,c,q)
 }
 for(let i=0;i<3;i++){
  const j=(i+1)%3,k=(i+2)%3;
  for(const side of pair){
   const corner=(u,v)=>{const s=[];s[i]=side;s[j]=u;s[k]=v;return s};
   face(...[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>vertex(i,corner(x,y))));
   for(const t of pair){
    const l=corner(t,-1),r=corner(t,1);
    face(vertex(i,l),vertex(j,l),vertex(j,r),vertex(i,r))
   }
  }
 }
 for(const x of pair)for(const y of pair)for(const z of pair)face(...[0,1,2].map(i=>vertex(i,[x,y,z])));
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
 geo.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(positions.length*2/3),2));
 return geo
}
function box(p,x,y,z,w,h,d,c,b=0,k='paint'){
 return piece(p,b>0?chamfer(w,h,d,Math.min(b,w*.45,h*.45,d*.45)):new T.BoxGeometry(w,h,d),c,x,y,z,k)
}
function cyl(p,x,y,z,r,h,c,k='paint',s=10,rt=r){
 return piece(p,new T.CylinderGeometry(rt,r,h,s,1),c,x,y,z,k)
}
function disc(p,x,y,z,r,h,c,k='paint',n=16){
 const m=cyl(p,x,y,z,r,h,c,k,n);m.rotation.x=PI/2;return m
}
function oval(p,x,y,z,rx,ry,rz,c,k='paint',s=8,r=5){
 const m=piece(p,new T.SphereGeometry(1,s,r),c,x,y,z,k);
 m.scale.set(rx,ry,rz);return m
}
function ring(p,x,y,z,r,t,c,k='paint',s=20){
 return piece(p,new T.TorusGeometry(r,t,6,s),c,x,y,z,k)
}
function stick(p,a,b,rad,c,k='paint',s=6){
 const A=new T.Vector3(...a),B=new T.Vector3(...b);
 const mid=A.clone().lerp(B,.5);
 const o=cyl(p,mid.x,mid.y,mid.z,rad,A.distanceTo(B),c,k,s);
 o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),B.sub(A).normalize());return o
}
function poly(p,points,z,depth,c,k='paint'){
 const shape=new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)));
 return piece(p,new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:5}),c,0,0,z-depth*.5,k)
}
function arch(p,x,y,z,w,h,thick,c,k='paint',rise=w*.5){
 const pts=[[x-w/2,y],[x+w/2,y]];
 for(let i=0;i<=12;i++){
  const a=PI*i/12;pts.push([x+w*.5*Math.cos(a),y+h-rise+rise*Math.sin(a)])
 }
 return poly(p,pts,z,thick,c,k)
}
function foliage(p,x,y,z,s,angle,color){
 // Low-poly tapered leaves keep the planters light.
 const o=piece(p,new T.IcosahedronGeometry(1,0),color,x,y,z,'leaf');
 o.scale.set(.04*s,.085*s,.04*s);o.rotation.z=angle;o.rotation.x=.32;return o
}
function bloom(p,x,y,z,c,size=.033){
 const o=piece(p,new T.IcosahedronGeometry(size,0),c,x,y,z,'leaf');o.scale.y=.84
}
function planter(p,x,y,z,w,tone){
 const g=group(p,x,y,z),count=Math.round(w/.105);
 box(g,0,0,0,w,.085,.142,tone,0,'paint');
 box(g,0,.043,0,w+.025,.032,.167,'#f19b61');
 box(g,0,.061,0,w-.04,.01,.123,'#673c2e');
 for(const t of pair)box(g,t*(w*.34),-.019,.074,.021,.092,.017,bronze,0,'metal');
 for(let i=0;i<count;i++){
  const x=(i-(count-1)/2)*.098;
  foliage(g,x-.016,.103,.024,1,-.63,'#27965a');
  foliage(g,x+.026,.118,-.008,1.04,.6,'#6dac3d');
  foliage(g,x-.022,.08,.071,.87,i%2?.85:-.6,'#70ba47').rotation.x=1.04;
  bloom(g,x,.151+i%2*.017,.046,['#ff5261','#fff3d4','#ffbe30','#fb6683'][i%4],.045)
 }
}
function trailing(p,x,y,z,len,toward=1){
 const n=Math.round(len/.096);
 for(let i=0;i<=n;i++){
  const X=x+toward*(.05*Math.sin(i*.8)+i*.009),Y=y-i*.092;
  if(i<n)stick(p,[X,Y,z],[x+toward*(.05*Math.sin((i+1)*.8)+(i+1)*.009),Y-.092,z],.009,'#39803e','leaf',5);
  foliage(p,X+.029*(i%2?-1:1),Y,z+.024,.92,i%2?-1:1.1,i%3?'#358c4b':'#78b63a');
  if(i%3===0)bloom(p,X-.014,Y,z+.069,'#ff8798',.032)
 }
}
function roundWindow(p,x,y,z,r,c){
 disc(p,x,y,z,r,.045,c.deep,'paint',24);
 disc(p,x,y,z+.028,r*.82,.023,blueGlass,'glass',24);
 ring(p,x,y,z+.04,r*.875,r*.115,ivory,'paint',24);
 ring(p,x,y,z+.052,r*.76,r*.034,brass,'metal',20);
 for(const a of [0,PI/2])box(p,x,y,z+.058,r*1.56,r*.12,.031,ivory).rotation.z=a;
 disc(p,x,y,z+.078,r*.11,.02,brass,'metal',8);
}
function windowUnit(p,x,y,w,h,c,{arched=false,shutters=false,flowers=false,grid=2}={}){
 const g=group(p,x,y,0);
 const layer=(W,H,depth,Z,material,type,offset=0)=>{
  if(arched)arch(g,0,-H/2+offset,Z,W,H,depth,material,type,.137);
  else box(g,0,offset,Z,W,H,depth,material,0,type)
 };
 layer(w+.102,h+.099,.057,.018,biscuit,'stone');
 layer(w+.079,h+.08,.055,.05,ivory,'paint');
 layer(w+.008,h+.009,.034,.081,c.deep,'paint');
 layer(w-.052,h-.052,.025,.098,blueGlass,'glass');
 const xTop=arched?h*.5-.145:h*.5-.032;
 box(g,0,.028,.116,.031,h-.07,.024,ivory);
 for(let i=1;i<grid;i++)box(g,0,-h*.5+(h-.025)*i/grid,.117,w-.013,.028,.025,ivory);
 if(arched)box(g,0,xTop,.118,w-.02,.032,.03,ivory);
 if(shutters){
  for(const s of pair){
   const X=s*(w/2+.13);
   box(g,X,-.038,.056,.144,h-.018,.044,c.deep);
   box(g,X,-.036,.084,.128,h-.048,.019,c.paint);
   for(let i=0;i<5;i++)box(g,X,-.037+(i-2)*(h-.11)/5,.099,.113,.022,.018,'#64bb9f').rotation.x=-.26;
   for(const t of pair)box(g,X,-.037+t*(h-.08)/2,.103,.139,.035,.019,c.deep)
  }
 }
 box(g,0,-h/2-.045,.083,w+.16,.065,.177,ivory,.011,'stone');
 if(!arched)box(g,0,h/2+.057,.054,w+.14,.058,.124,plaster);
 if(flowers)planter(g,0,-h/2-.08,.168,w+.092,clay);
 return g
}
function lamp(p,x,y,z){
 const g=group(p,x,y,z);
 box(g,0,0,.014,.056,.19,.059,dark);
 box(g,0,.054,.064,.036,.044,.119,bronze);
 cyl(g,0,-.005,.119,.048,.132,'#ffdd7e','lamp',8,.063);
 cyl(g,0,.076,.119,.081,.052,copper,'metal',8,.025);
 cyl(g,0,-.081,.119,.061,.031,bronze,'metal',8);
 for(const s of pair)stick(g,[s*.04,-.069,.149],[s*.052,.063,.153],.007,bronze,'metal',5)
}
const copper='#9a5434';
function door(p,x,c,w=.49,arched=true){
 const g=group(p,x,.141,0),h=1.032;
 function layer(W,H,Z,C,type='paint'){
  if(arched)arch(g,0,0,Z,W,H,.061,C,type,W*.44);
  else box(g,0,H*.5,Z,W,H,.061,C,0,type)
 }
 layer(w+.155,h+.095,.025,biscuit,'stone');
 layer(w+.127,h+.082,.053,ivory);
 layer(w+.041,h+.03,.083,c.deep);
 layer(w,h,.106,c.paint);
 if(arched){
  arch(g,0,h-.25,.148,w-.085,.214,.023,ink,'paint',.17);
  arch(g,0,h-.234,.161,w-.126,.178,.014,water,'glass',.151);
  for(let a=-1;a<=1;a++)stick(g,[0,h-.23,.175],[a*(w-.15)*.398,h-(a?.135:.054),.175],.011,ivory);
  box(g,0,h-.24,.175,w-.05,.026,.024,brass,0,'metal');
 }else{
  box(g,0,.724,.145,w-.09,.417,.024,c.deep);
  box(g,0,.724,.158,w-.143,.36,.02,water,0,'glass');
  box(g,0,.722,.175,w-.112,.02,.025,ivory);
  box(g,0,.722,.175,.022,.404,.024,ivory)
 }
 const ph=arched?.548:.38;
 for(const s of pair){
  box(g,s*w*.222,ph*.5+.054,.145,w*.392,ph,.021,c.deep);
  box(g,s*w*.222,ph*.5+.054,.159,w*.31,ph-.043,.018,c.paint)
 }
 if(arched){
  box(g,0,.669,.155,w*.36,.05,.031,brass,.009,'metal');
  box(g,0,.669,.173,w*.26,.014,.009,dark)
 }
 disc(g,w*.342,.474,.175,.038,.029,bronze,'metal',10);
 oval(g,w*.342,.474,.202,.031,.031,.03,brass,'metal',7,4);
 box(g,0,-.1105,.214,w+.324,.061,.416,'#ba8b68',.014,'stone');
 box(g,0,-.061,.147,w+.259,.078,.316,'#efc491',.013,'stone');
 box(g,0,-.009,.112,w+.182,.049,.245,plaster,.011,'stone');
}


function roof(p,c,small=false){
 const {r,ridge,depth}=c;
 const eave=small?c.eave:1.58;
 const angle=Math.atan2(ridge-eave,r),span=Math.hypot(r,ridge-eave);
 const over=small?.024:.06;
 const count=small?4:Math.ceil(depth/.233),rows=small?2:Math.max(4,Math.round(span/.254));
 const tileWidth=depth/count,step=span/rows;
 const wings=[];
 for(const s of pair){
  const wing=group(p,0,ridge,0);wing.rotation.z=-angle*s;wings.push(wing);
  box(wing,s*span*.5,-over*.25,0,span,over*1.7,depth,c.edge,0,'roof');
  for(let i=0;i<rows;i++){
   for(let j=0;j<count;j++){
    const tone=c.tile[(13*i+3*j+Math.floor((7*j+i*i+11*i*j)/8)+(s>0?0:2))%c.tile.length];
    const a=tileWidth*.488,thick=over*.33;
    const tile=poly(wing,[[-a,0],[a,0],[a,thick],[a*.77,thick*1.55],[a*.18,thick*1.84],[-a*.45,thick*1.45],[-a,thick*.85]],s*(i+.5)*step,step+.006,tone,'roof');
    tile.geometry.translate(0,0,-(step+.006)*.5);
    tile.rotation.order='ZYX';tile.rotation.z=s*(small?.044:.087);tile.rotation.y=PI/2;
    tile.position.set(s*(i+.5)*step,over*.59,(j-(count-1)*.5)*tileWidth)
   }
  }
  const fascia=small?.054:.106;
  for(const t of pair){
   const z=t*(depth*.5+.001);
   box(wing,s*(span*.5),-.005,z,span+.012,fascia,small?.037:.06,c.edge,small?.006:.009,'roof');
   box(wing,s*(span*.496),-.014,z+t*(small?.019:.03),span*.987,fascia*.51,small?.012:.019,ivory,0,'paint');
  }
  box(wing,s*span,-over*.24,0,over*.86,over*1.59,depth+.018,c.edge,0,'roof');
  if(!small){
   for(let i=0;i<5;i++){
    const z=depth*(i-2)/5;
    box(wing,s*(span-.125),-.09,z,.226,.08,.079,biscuit);
   }
  }
 }
 const cap=small?.038:.082;
 for(let i=0;i<count;i++){
  const z=(i-(count-1)*.5)*tileWidth;
  const o=disc(p,0,ridge+cap*.31,z,cap,tileWidth+.012,c.tile[(i+3)%5],'roof',10);
  if(i%2)o.scale.x=1.04;
 }
 for(const s of pair)disc(p,0,ridge+cap*.27,s*(depth/2+.012),cap*1.03,.045,c.edge,'roof',12);
 return wings
}
function stack(p,x,z,base,top,c,s=.255){
 const g=group(p,x,base,z);const h=top-base;
 box(g,0,h*.5,0,s,h,s,c.base,.012,'stone');
 for(let i=0;i<Math.floor(h/.092);i++){
  const t=i%2?1:-1;
  if(i>0)box(g,0,i*.092,0,s+.008,.009,s+.008,'#eeaf87',0,'stone');
  for(const sign of pair){
   box(g,t*s*.18,(i+.5)*.092,sign*(s*.5+.003),s*.47,.072,.012,i%3?'#da7152':'#f0a174',0,'stone');
   box(g,sign*(s*.5+.003),(i+.5)*.092,-t*s*.17,.012,.072,s*.48,'#cc624a',0,'stone');
  }
 }
 box(g,0,h-.078,0,s+.06,.073,s+.061,ivory,.012,'stone');
 box(g,0,h-.026,0,s+.073,.052,s+.072,c.edge,.012,'roof');
 box(g,0,h+.001,0,s*.74,.009,s*.74,dark);
}
function dormer(p,c,x,y,z,yaw,w=.57,sign=false){
 const g=group(p,x,y,z,yaw);
 const edge=sign?.381:.367,peak=sign?.676:.591;
 poly(g,[[-w*.5,0],[w*.5,0],[w*.5,edge],[0,peak],[-w*.5,edge]],-.253,.524,c.wall,'stone');
 box(g,0,.022,.021,w+.056,.055,.109,plaster,.008,'stone');
 const cap=group(g,0,0,-.274);
 roof(cap,{...c,r:w*.5+.062,ridge:peak+.025,eave:edge-.016,depth:.748},true);
 if(!sign){
  roundWindow(g,0,.249,.027,.18,c);
  box(g,0,.055,.073,w*.91,.039,.116,ivory)
 }
 else{
  arch(g,0,.068,.025,w-.056,.454,.062,ivory,'paint',.185);
  arch(g,0,.087,.061,w-.106,.406,.027,c.deep,'paint',.163);
  const lo=group(g,0,.249,.116);croissant(lo);
 }
}
function envelope(p,x,y,z,w){
 const g=group(p,x,y,z);g.scale.setScalar(w);
 const red='#e24734';
 box(g,0,0,0,1,.636,.066,red,.023);
 box(g,0,.002,.033,.916,.55,.038,'#fff8e8',.014);
 for(const s of pair){
  stick(g,[s*.446,-.258,.053],[s*.043,.031,.055],.012,'#ee8262');
 }
 poly(g,[[-.449,.269],[.449,.269],[0,-.087]],.059,.011,ivory);
 for(const s of pair)stick(g,[s*.455,.265,.071],[0,-.092,.071],.027,red,'paint',8);
 disc(g,0,-.075,.081,.081,.038,'#d32e32','paint',12);
 disc(g,0,-.075,.101,.041,.011,brass,'metal',10);
 return g
}
function openBook(p,x,y,z){
 const g=group(p,x,y,z);
 // A cloth spine, gold-leaf edging and two separately curved folios.
 poly(g,[[-.47,-.151],[.47,-.151],[.47,.137],[.26,.213],[0,.173],[-.26,.213],[-.47,.137]],-.021,.081,'#763526');
 for(const s of pair){
  const mirrored=points=>points.map(([u,v])=>[u*s,v]);
  poly(g,mirrored([[0,-.208],[.12,-.163],[.27,-.127],[.463,-.149],[.463,.143],[.274,.201],[.095,.147],[0,.1]]),.033,.054,brass,'metal');
  poly(g,mirrored([[0,-.164],[.114,-.126],[.26,-.094],[.425,-.111],[.425,.174],[.26,.193],[.112,.158],[0,.101]]),.074,.041,'#ffe090');
  poly(g,mirrored([[.007,-.13],[.102,-.092],[.233,-.072],[.391,-.094],[.391,.167],[.256,.207],[.131,.188],[.007,.134]]),.099,.03,'#fff9df');
  for(let j=0;j<3;j++){
   const h=.091-j*.055;
   const line=mirrored([[.064,h],[.152,h+.033],[.258,h+.043],[j===2?.278:.347,h+.028],[j===2?.278:.347,h+.01],[.253,h+.024],[.155,h+.015],[.064,h-.019]]);
   poly(g,line,.117,.009,j===0?'#c97231':'#c59463')
  }
  stick(g,[s*.353,-.152,-.018],[s*.353,.151,-.251],.023,bronze,'metal')
 }
 box(g,0,-.008,.111,.025,.305,.028,brass,.005,'metal');
 poly(g,[[.183,.205],[.236,.204],[.236,-.198],[.209,-.169],[.183,-.197]],.125,.013,'#db3b29')
}
function croissant(p){
 const crust='#cc6526',dough='#ffbd48';
 for(const s of pair){
  const tip=oval(p,s*.227,-.055,.018,.053,.106,.063,crust);
  tip.rotation.z=-s*.15;
  oval(p,s*.209,-.037,.052,.054,.098,.056,dough).rotation.z=-s*.15;
  oval(p,s*.176,.026,.026,.079,.127,.084,crust).rotation.z=s*.55;
  oval(p,s*.174,.032,.048,.068,.113,.082,dough).rotation.z=s*.55;
  oval(p,s*.101,.07,.032,.087,.13,.093,crust).rotation.z=s*.34;
  oval(p,s*.104,.076,.055,.07,.116,.087,'#ffb34b').rotation.z=s*.34
 }
 oval(p,0,.096,.045,.104,.119,.103,crust);
 oval(p,0,.104,.069,.093,.106,.096,'#ffca54');
 oval(p,-.017,.15,.151,.045,.016,.008,'#fff1ae','paint',6,3);
}
function loaf(p,x,y,z,a=0,sz=1){
 const g=group(p,x,y,z);g.rotation.z=a;g.scale.setScalar(sz);
 oval(g,0,0,0,.049,.182,.053,'#dd7d27','paint',7,5);
 oval(g,0,.006,.015,.046,.176,.047,'#ffb547','paint',7,5);
 for(let i=-1;i<=1;i++)oval(g,0,i*.068,.06,.034,.008,.007,'#ffedb0','paint',6,3).rotation.z=.43
}
function awning(p,width){
 const g=group(p,0,1.425,.01);
 const n=11,dx=width/n;
 for(let i=0;i<n;i++){
  const x=(i-(n-1)*.5)*dx,c=i%2?'#fff6d9':'#ff7834';
  const slab=box(g,x,-.092,.185,dx+.001,.041,.401,c);
  slab.rotation.x=.422;
  const points=[[x-dx/2,-.144],[x+dx/2,-.144]];
  for(let j=0;j<=8;j++)points.push([x+dx/2*Math.cos(j*PI/8),-.212-.078*Math.sin(j*PI/8)]);
  poly(g,points,.368,.052,c)
 }
 for(const t of pair)stick(g,[t*(width*.47),-.346,.034],[t*(width*.47),-.181,.344],.019,bronze,'metal',7);
 box(g,0,.003,.021,width+.036,.059,.084,'#ab4e30',.011)
}


function mailPillar(p,x,z){
 const g=group(p,x,0,z);
 cyl(g,0,.045,0,.145,.09,ink,'metal',14,.129);
 cyl(g,0,.34,0,.117,.52,'#d43528','paint',16);
 cyl(g,0,.13,0,.132,.049,'#a82520','metal',14);
 cyl(g,0,.575,0,.142,.049,'#a32720','metal',16);
 oval(g,0,.596,0,.136,.089,.136,'#f3442d','paint',14,5);
 box(g,0,.475,.113,.156,.055,.038,brass,.009,'metal');
 box(g,0,.475,.136,.114,.027,.014,ink);
 envelope(g,0,.309,.123,.159);
}
function porch(p,c){
 const cap=group(p,0,1.432,.196);
 box(cap,0,0,0,1.028,.072,.399,c.edge,.011,'roof');
 box(cap,0,-.037,.009,1.002,.058,.396,plaster,.009);
 for(let i=-3;i<=3;i++)box(cap,i*.144,.043,0,.141,.043,.39,c.tile[(i+5)%5],.013,'roof').rotation.x=.091;
 for(const s of pair){
  box(p,s*.419,.735,.269,.059,1.274,.068,ivory,.009);
  box(p,s*.419,.128,.269,.107,.256,.119,biscuit,.013,'stone');
  box(p,s*.419,.254,.269,.119,.067,.122,plaster,.009,'stone');
  box(p,s*.419,1.334,.269,.124,.088,.124,'#eeaf5c',.013);
  stick(p,[s*.416,1.164,.266],[s*.249,1.342,.266],.021,bronze)
 }
 openBook(p,0,1.663,.289);
}
function displayWindow(p,c){
 const g=group(p,.314,.736,0);
 box(g,0,0,.035,1.119,.827,.091,ivory,.027);
 box(g,0,0,.074,1.036,.742,.055,c.deep);
 box(g,0,0,.105,.984,.693,.021,blueGlass,0,'glass');
 for(const t of pair){
  box(g,t*.191,0,.138,.029,.693,.039,ivory);
  box(g,0,t*.167+.04,.147,1.061,.034,.054,ivory)
 }
 box(g,0,-.414,.101,1.182,.079,.21,c.paint,.01);
 box(g,0,-.149,.159,1.057,.041,.208,'#d68a49');
 for(let i=0;i<4;i++)loaf(g,-.457+i*.068,.012,.169,(i-2)*.13,.92);
 box(g,-.349,-.072,.233,.277,.124,.102,'#a0542d',.016);
 box(g,-.349,-.021,.245,.294,.031,.106,'#ec9548');
 for(const sx of [0,.332]){
  oval(g,sx,-.069,.186,.131,.092,.089,'#c57526','paint',8,5);
  oval(g,sx,-.05,.196,.126,.082,.081,'#ffc053','paint',8,5);
  for(const t of pair)oval(g,sx+t*.027,-.012,.263,.011,.025,.011,'#ffefb2','paint',6,3).rotation.z=.38
 }
 for(let i=0;i<6;i++)box(g,(i-2.5)*.15,-.273,.132,.113,.147,.04,i%2?c.deep:c.paint)
}
function stonework(p,w,c,front=false){
 for(let i=0;i<8;i++){
  const x=-w/2+w/8*(i+.5);
  if(front&&Math.abs(x)<.36)continue;
  box(p,x,.127,.016,w/8-.012,.173,.052,i%3===1?c.base:biscuit,0,'stone');
 }
 for(const t of pair){
  for(let i=0;i<6;i++){
   if(i===2||i===4)continue;
   const width=i%2?.138:.191;
   box(p,t*(w/2-width/2-.011),.31+i*.209,.022,width,.115,.063,i%3?'#f5c68e':'#efad79',0,'stone')
  }
 }
}
function shell(p,c,bakery){
 const {w,d,ridge,r}=c;
 box(p,0,.825,0,w,1.65,d,c.wall,.041,'stone');
 box(p,0,.103,0,w+.038,.206,d+.039,c.base,.01,'stone');
 box(p,0,.242,0,w+.058,.062,d+.061,biscuit,.009,'stone');
 box(p,0,1.484,0,w+.067,.079,d+.064,ivory,.012);
 const top=group(p,0,0,0,bakery?PI/2:0);
 const a=(bakery?d:w)*.5,dep=bakery?w:d;
 const y=ridge-a*(ridge-1.58)/r;
 poly(top,[[-a,1.57],[a,1.57],[a,y],[0,ridge],[-a,y]],0,dep,c.wall,'stone');
 const wings=roof(top,c);
 return wings;
}
function rearAndSides(p,c,id){
 const rear=group(p,0,0,-c.d*.5,PI);
 stonework(rear,c.w,c);
 for(const s of pair){
  const side=group(p,s*c.w*.5,0,0,s*PI/2);
  side.scale.z=id==='library'?.78:id==='bakery'?.72:.595;
  stonework(side,c.d,c);
  for(const t of pair)windowUnit(side,t*c.d*.236,.895,id==='library'?.457:.385,.644,c,{arched:id==='library'});
  trailing(side,-c.d*.394,1.412,.069,.47);
  if(id==='bakery')roundWindow(side,0,1.894,.005,.193,c)
 }
 if(id==='library'){
  for(const t of pair)windowUnit(rear,t*.565,.903,.527,.685,c,{shutters:true,flowers:true,arched:true});
  roundWindow(rear,0,2.054,.009,.249,c);
  trailing(rear,-1.003,1.432,.096,.63);
 }else if(id==='bakery'){
  windowUnit(rear,-.427,.93,.531,.594,c,{grid:2,flowers:true});
  const entry=group(rear,.463,.102,0);
  arch(entry,0,0,.028,.506,1.13,.079,c.deep);
  arch(entry,0,.02,.078,.413,1.04,.06,c.paint);
  disc(entry,.129,.455,.132,.03,.038,brass,'metal',8);
  roundWindow(entry,0,.785,.096,.136,c);
  box(entry,0,-.051,.088,.613,.102,.194,biscuit,.012,'stone');
  box(entry,0,.009,.088,.635,.042,.204,ivory,.008,'stone');
 }else{
  windowUnit(rear,-.387,.859,.432,.689,c,{arched:true,flowers:true});
  windowUnit(rear,.387,.859,.432,.689,c,{arched:true,flowers:false});
  envelope(rear,0,1.705,.059,.418)
 }
}
function library(p,front,c){
 for(const s of pair){
  windowUnit(front,s*.786,.854,.411,.642,c,{arched:true,flowers:true});
  for(const t of pair)box(front,s*.786+t*.286,.851,.074,.075,.603,.084,c.paint,.01);
  lamp(front,s*.499,1.154,.099);
  for(const t of pair)box(front,s*.786+t*.286,.635,.122,.077,.024,.023,brass,0,'metal');
 }
 door(front,0,c,.511);
 porch(front,c);
 roundWindow(front,0,2.204,.035,.247,c);
 for(const s of pair)trailing(front,s*1.04,1.456,.149,.312,-s);
 for(const s of pair)dormer(p,c,s*.876,1.903,.192,s*PI/2,.539);
 stack(p,-.42,-.573,2.132,3.095,c);
}
function bakery(p,front,c){
 door(front,-.609,c,.433,false);
 displayWindow(front,c);
 awning(front,1.92);
 dormer(p,c,0,1.752,.851,0,.774,true);
 lamp(front,-.917,.831,.036);
 trailing(front,.926,1.101,.131,.452,-1);
 stack(p,-.64,-.359,1.997,2.728,c,.224);
}
function post(p,front,c,wings){
 door(front,-.29,c,.415,true);
 windowUnit(front,.363,.884,.446,.594,c,{arched:true});
 envelope(front,0,1.689,.057,.6);
 trailing(front,.75,1.43,.085,.425,-1);
 lamp(front,-.663,1.05,.065);
 mailPillar(front,.618,.269);
 const slope=wings[1];
 const logo=group(slope,.553,.091,.01);
 logo.rotation.x=-PI/2;
 envelope(logo,0,0,0,.788);
}
export function house(id){
 const c=looks[id];
 if(!c)throw new RangeError('Unknown island building '+id);
 const p=new T.Group();p.name=id;
 const wings=shell(p,c,id==='bakery'),front=group(p,0,0,c.d*.5);
 stonework(front,c.w,c,true);rearAndSides(p,c,id);
 ({library,bakery,post})[id](p,front,c,wings);
 return p;
}
