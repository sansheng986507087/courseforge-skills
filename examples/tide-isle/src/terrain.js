import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mat} from './palette.js';
const pi=Math.PI,tau=pi*2,{sin,cos}=Math;
let seed=97539824;
const rand=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296),range=(a,b)=>a+(b-a)*rand(),pick=a=>a[Math.floor(rand()*a.length)];
const variants={};
const geo=(id,f)=>variants[id]||(variants[id]=f());
const group=(parent,x=0,y=0,z=0,mover='')=>{
 const o=new T.Group();o.position.set(x,y,z);parent.add(o);if(mover)o.userData.mover=mover;return o;
};
function mesh(g,geom,x,y,z,col,k='stone'){
 const o=new T.Mesh(geom,mat(col,k));o.position.set(x,y,z);g.add(o);return o
}
function block(g,x,y,z,w,h,d,c,k='stone',bevel=0){
 if(bevel>0)return mesh(g,geo([w,h,d,bevel].join('/'),()=>new RoundedBoxGeometry(w,h,d,1,bevel)),x,y,z,c,k);
 const o=mesh(g,geo('cube',()=>new T.BoxGeometry()),x,y,z,c,k);o.scale.set(w,h,d);return o
}
function rock(g,x,y,z,w,h,d,c,detail=0,k='stone'){
 const o=mesh(g,geo('ico'+detail,()=>new T.IcosahedronGeometry(1,detail)),x,y,z,c,k);o.scale.set(w,h,d);o.rotation.set(range(-.25,.25),range(0,tau),range(-.18,.18));return o
}
function cyl(g,x,y,z,rt,rb,h,c,k='stone',n=14){
 return mesh(g,geo([rt,rb,h,n,'cy'].join('/'),()=>new T.CylinderGeometry(rt,rb,h,n)),x,y,z,c,k)
}
function rod(g,a,b,r,c,k='paint',n=7){
 const v=new T.Vector3(...a),u=new T.Vector3(...b),dir=u.clone().sub(v),mid=v.add(u).multiplyScalar(.5);
 const o=mesh(g,geo('r'+n,()=>new T.CylinderGeometry(1,1,1,n)),mid.x,mid.y,mid.z,c,k);
 o.scale.set(r,dir.length(),r);o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),dir.normalize());return o
}
function geom(positions,indices,smooth=true){
 const o=new T.BufferGeometry();
 o.setAttribute('position',new T.Float32BufferAttribute(positions,3));o.setIndex(indices);
 const result=smooth?o:o.toNonIndexed();result.computeVertexNormals();return result
}
function slab(g,profile,n,c,k,rough=0) {
 const vs=[],idx=[];
 for(let i=0;i<n;i++){
  const a=tau*i/n,q=1+rough*(.61*sin(a*5)+.25*sin(a*11)+.16*cos(a*14));
  for(const [y,w,d] of profile)vs.push(w*q*sin(a),y,d*q*cos(a));
 }
 for(let i=0;i<n;i++)for(let j=0;j<profile.length-1;j++){
  let a=i*profile.length+j,b=(i+1)%n*profile.length+j;
  idx.push(a,b,a+1,b,b+1,a+1);
 }
 return mesh(g,geom(vs,idx),0,0,0,c,k);
}
const green=['#4b9c48','#67ac3e','#218559','#26855c','#378b45','#4f9643','#6fb133','#3a9857'];
const bushCol=['#9dc92e','#75b939','#91c23c','#61ad37','#75b548','#319052'];
const petals=['#fff0cb','#ffb01a','#ffe833','#f66334','#ff8aaf','#f6e492','#ff6146','#fffbed'];
function flower(g,x,y,z,h,c){
 const o=mesh(g,geo('bud',()=>new T.IcosahedronGeometry(1)),x,y+h,z,c,'leaf');
 o.scale.set(h*.38,h*.32,h*.39);
}
function shrub(g,x,y,z,h,floral=false){
 rock(g,x,y+h*.52,z,h*.83,h*.66,h*.71,pick(bushCol),0,'leaf');
 if(floral)for(let i=0;i<4;i++)flower(g,x+range(-.44,.44)*h,y+h*.86,z+range(.015,.44)*h,h*range(.26,.49),pick(petals))
}
function tree(g,x,z,h,type=0,y=1.78){
 const o=group(g,x,y,z);o.scale.setScalar(h);o.rotation.y=range(0,tau);
 cyl(o,0,.3,0,.034,.067,.6,'#815038','paint',8);
 if(type===1){
   for(let i=0;i<3;i++){
    const col=['#146552','#227851','#36984f'][i];
    cyl(o,0,.45+i*.17,0,.01,.239-i*.033,.45-i*.017,col,'leaf',9);
    cyl(o,0,.21+i*.18,0,.238-i*.033,.12,.042,col,'leaf',9)
   }
 }else if(type===2){
   const col=pick(['#226c40','#217446','#26834f','#256d52','#226944']);
   const o1=rock(o,0,.68,0,.161,.49,.16,col,1,'leaf');o1.rotation.z=range(-.04,.04);o1.rotation.x=.01;
   const o2=rock(o,.023,.53,.016,.16,.305,.164,'#408737',0,'leaf');o2.rotation.z=-.02
 }else{
   const family=pick([['#257546','#468e39','#66ac38','#3d963c'],['#128065','#279353','#5db94e','#268e52'],['#638f28','#89b837','#afd334','#98c42d'],['#498631','#6b9e32','#92bd35','#7caf2d']]);
   for(let i=0;i<3;i++){
    const a=i*tau/3;
    rod(o,[0,.23,0],[.18*sin(a),.62,.18*cos(a)],.028,'#90603e');
    rock(o,.205*sin(a),.6+range(-.04,.09),.205*cos(a),.235,.24,.231,family[i?i===1?1:3:0],1,'leaf')
   }
   rock(o,.017,.803,.01,.297,.285,.278,family[2],1,'leaf')
 }
}
const cobbles=['#f4cd96','#ffd999','#f5c58c','#ffdcab','#ffd39d','#fac889','#f1c286'];
function path(g,ax,az,bx,bz,width){
 const len=Math.hypot(bx-ax,bz-az),o=group(g,(ax+bx)/2,1.78,(az+bz)/2);o.rotation.y=Math.atan2(bx-ax,bz-az);
 block(o,0,.004,0,width+.08,.022,len+.04,'#d79e68');
 const nx=Math.max(2,Math.round(width/.3)),dx=width/nx,nz=Math.ceil(len/.28),dz=len/nz;
 for(let i=0;i<nz;i++)for(let j=0;j<nx;j++){
  block(o,-width/2+(j+.5)*dx,.014,-len/2+(i+.5)*dz,dx-.008,.015+rand()*.009,dz-.007,pick(cobbles))
 }
}
function streetlight(g,x,z,s=1){
 const o=group(g,x,1.78,z);o.scale.setScalar(s);
 cyl(o,0,.105,0,.075,.125,.21,'#294851','metal',8);
 cyl(o,0,.51,0,.028,.04,.77,'#274359','metal',8);
 cyl(o,0,.89,0,.13,.09,.072,'#a66327','metal',6);
 cyl(o,0,1.044,0,.134,.09,.245,'#ffdf94','lamp',6);
 for(let j=0;j<4;j++){
  const a=j*pi*.5+pi*.25;
  rod(o,[.089*sin(a),.905,.089*cos(a)],[.13*sin(a),1.17,.13*cos(a)],.011,'#344b53','metal',5)
 }
 cyl(o,0,1.21,0,.035,.18,.132,'#24434b','metal',8);
 rock(o,0,1.303,0,.043,.048,.043,'#ffbd52',0,'metal');
}
function bench(g,x,z,r=0){
 const o=group(g,x,1.78,z);o.rotation.y=r;
 for(const a of [-.28,.28]){
  block(o,a,.13,0,.055,.26,.28,'#314754','metal');
  block(o,a,.29,-.13,.049,.46,.04,'#314754','metal')
 }
 for(let i=0;i<3;i++)block(o,0,.278,.1-i*.1,.86,.052,.093,'#c07238','paint');
 for(let i=0;i<2;i++)block(o,0,.396+i*.119,-.104,.86,.102,.048,'#d39142','paint')
}
export function townBase(){
 const g=new T.Group();
 slab(g,[[-.45,6.6,5.35],[.19,6.69,5.37],[.44,6.52,5.27],[1.23,6.37,5.08],[1.65,6.27,4.97],[1.69,.001,.001]],74,'#ba8e66','stone',.027);
 slab(g,[[1.48,6.48,5.14],[1.62,6.54,5.17],[1.76,6.47,5.1],[1.78,6.41,5.03],[1.78,.001,.001]],92,'#91ba3e','leaf',.017);
 const stone=['#a8826d','#e8b381','#daa375','#c7875e','#f1c297','#b58a6d','#ad846d','#efc795'];
 for(let i=0;i<65;i++){
  const a=i*tau/65,px=6.29*sin(a),pz=5.02*cos(a);
  let h=range(.52,1.45);
  rock(g,px,.42,pz,range(.36,.7),h*.71,range(.41,.68),pick(stone),0);
  if(i%2===0)rock(g,px,.88,pz,range(.4,.7),.58,range(.43,.7),pick(stone),0);
 }
 // Quay masonry follows the oval. Each block keeps its own weathered tint.
 for(let i=0;i<68;i++){
  const a=tau*i/68,px=6.39*sin(a),pz=5.12*cos(a);
  const edge=group(g,px,1.4,pz);edge.rotation.y=Math.atan2(5.12*sin(a),6.39*cos(a));
  block(edge,0,0,0,Math.hypot(6.39*cos(a),5.12*sin(a))*tau/68,.35,.25,pick(stone),'stone',.028);
 }
 path(g,-5.16,0,5.16,0,1.10);
 path(g,-4.73,3.51,4.73,3.51,.57);
 path(g,-1.62,.6,-1.62,3.19,.56);path(g,1.57,.6,1.57,3.19,.55);
 path(g,-1.62,-3.74,-1.62,-.6,.58);path(g,1.57,-3.66,1.57,-.6,.54);
 path(g,-4.45,-.59,-4.46,-2.73,.47);
 for(let i=0;i<3;i++)cyl(g,3.62,1.84+.125*i,-2.18,1.18-i*.063,1.23-i*.065,i===2?.141:.135,i===2?'#eddcb6':'#cf9966','stone',20);
 for(const [x,z,h,k] of [[-5.7,-.75,1.8,2],[-5.13,-1.92,2.08,1],[-4.02,-3.14,1.94,0],[-2.96,-3.62,2.92,1],[-1.89,-4.07,2.42,1],[-1.24,-3.6,1.5,2],[-.44,-4.24,1.56,1],[.24,-3.86,2.11,0],[1.04,-4.13,1.94,2],[1.97,-3.58,2.71,1],[2.2,-2.63,1.76,2],[2.08,-1.46,1.5,1],[4.85,-1.54,1.77,2],[5.48,-.52,1.4,0],[5.29,.69,1.92,2],[4.68,1.52,1.12,0],[-5,1.98,1.51,2],[-4.88,1.21,1.52,0],[-4.34,.66,.87,1],[-4.38,2.74,1.08,2],[-3.64,3.67,.93,0],[3.66,3.74,.99,2],[4.55,2.77,.86,0],[-1.22,3.9,.69,2],[1.32,3.87,.79,2],[-5.66,.41,.97,1]]){
   tree(g,x,z,h,k)
 }
 for(let i=0;i<126;i++){
   const a=i*tau/126+range(-.033,.033),r=range(.915,.986);
   if(cos(a)>.87&&Math.abs(sin(a))<.19)continue;
   shrub(g,r*6.36*sin(a),1.73,r*4.97*cos(a),range(.17,.51),rand()>.54)
 }
 for(let i=0;i<150;i++){
   const a=range(0,tau),r=range(.8,.95),x=r*6.34*sin(a),z=r*4.94*cos(a);
   if(Math.abs(z)<.68||Math.abs(z-3.51)<.43)continue;
   flower(g,x,1.8,z,range(.08,.17),pick(petals))
 }
 for(const s of [-1,1]){
  for(let j=0;j<11;j++){
   const a=(.16+j*.037)*s,b=(.16+(j+1)*.037)*s;
   const px=Math.sin(a)*6.23,pz=Math.cos(a)*4.91;
   block(g,px,1.989,pz,.072,.45,.072,'#fff3d1','paint');
   if(j!==10)for(const y of [1.94,2.11])rod(g,[px,y,pz],[6.23*sin(b),y,4.91*cos(b)],.029,'#ffefc4','paint')
  }
  streetlight(g,s*.86,4.34,.83);streetlight(g,s*4.06,3.04,.83);
  streetlight(g,s*2.3,.59,.87);streetlight(g,s*4.8,-.59,.86);
  bench(g,s*2.22,4.03,pi+s*.18)
 }
 bench(g,-2.64,-.72);bench(g,-1.013,-.776,-.126);
 // A compass rose and the little stone stair on the seaward edge.
 cyl(g,0,1.80,4.21,.55,.59,.064,'#c38a47','metal',24);
 cyl(g,0,1.845,4.21,.48,.48,.047,'#fff2d5','stone',24);
 for(let i=0;i<4;i++){
   const o=group(g,0,1.872,4.21);o.rotation.y=pi*i/2;
   const pts=[-.109,0,.02,0,0,.43,.109,0,.02];
   mesh(o,geom(pts,[0,1,2]),0,0,0,i===0?'#e85224':'#136781','paint');
 }
 for(let i=0;i<5;i++)block(g,0,1.736-.145*i,4.81+.166*i,1.17,.173,.225,'#ffcf9b','stone',.021);
 return g;
}
// Boats, islands and balloons are ordinary meshes. They use the same camera, depth
// buffer and reflected geometry as the village. Positive local Z is the bow.
function sailboat(g,a,r,scale,c,other,speed){
 const o=group(g,0,0,0,'boat');
 Object.assign(o.userData,{a,r,speed,s:scale});
 o.scale.setScalar(scale);
 const honey='#ae6240',milk='#fff7dd',hull='#1b4d69',yellow='#ffb51f';
 slab(o,[[-.12,.24,.69],[.098,.35,.94],[.181,.367,.97],[.206,.367,.97]],22,hull,'paint');
 slab(o,[[.133,.361,.954],[.193,.374,.98],[.204,.371,.98]],22,c,'paint');
 slab(o,[[.2,.368,.981],[.27,.39,1.006],[.284,.383,.99],[.285,.01,.02]],22,milk,'paint');
 cyl(o,0,.287,0,.94,.957,.014,'#d28b50','paint',22).scale.x=.365;
 for(const side of [-1,1])for(let i=-1;i<=1;i++){
  const px=side*.37*(i===0?1:.9);
  cyl(o,px,.17,i*.39,.061,.061,.018,'#ffd77a','metal',10).rotation.z=pi/2;
  cyl(o,px+side*.012,.17,i*.39,.043,.043,.016,hull,'glass',10).rotation.z=pi/2;
 }
 block(o,0,.358,-.22,.485,.172,.487,milk,'sail',.027);
 block(o,0,.453,-.239,.542,.046,.496,other,'paint',.014);
 rod(o,[0,.29,.10],[0,2.372,.10],.027,honey);
 rod(o,[0,.619,.11],[0,.603,-.88],.023,honey);
 rod(o,[0,.31,.926],[0,1.984,.1],.009,milk);
 rod(o,[0,.316,-.91],[0,2.23,.1],.009,milk);
 // Two curved, two-sided sails with woven bands.
 function sail(x0,z0,base,height,width,pal){
  const layers=[0,.126,.252,.384,.53,.71,1];
  for(let j=0;j<layers.length-1;j++){
   const verts=[],idx=[];
   for(const v of [layers[j],layers[j+1]])for(let i=0;i<=5;i++){
    const f=i/5,z=z0+width*(1-v*.986)*f;
    verts.push(x0+(.26*sin(pi*f)+.041*f)*(1-v),base+height*v-.035*f*(1-v),z);
   }
   for(let i=0;i<5;i++)idx.push(i,i+1,i+6,i+1,i+7,i+6);
   const rev=[];for(let i=0;i<idx.length;i+=3)rev.push(idx[i+2],idx[i+1],idx[i]);
   const col=pal[j];
   mesh(o,geom(verts,idx),0,0,0,col,'sail');
   mesh(o,geom(verts,rev),0,0,0,col,'sail');
  }
 }
 sail(.002,.036,.652,1.547,-.942,[c,milk,c,milk,milk,milk]);
 sail(-.005,.167,.51,1.324,.627,[other,milk,milk,milk,milk,milk]);
 for(const ind of [[0,1,2],[2,1,0]])mesh(o,geom([0,2.169,.088,0,2.376,.088,.074,2.286,-.423],ind),0,0,0,c,'paint');
 rock(o,0,2.388,.099,.051,.049,.051,yellow,1,'metal');
 const ring=mesh(o,geo('life',()=>new T.TorusGeometry(.095,.029,6,12)),0,.319,-.754,c,'paint');ring.rotation.x=-.86;
}
function balloon(g,x,y,z,size,pal,phase){
 const o=group(g,x,y,z,'air');
 Object.assign(o.userData,{x,y,z,s:size,a:phase});
 o.scale.setScalar(size);
 const profile=[[0,.222],[.13,.254],[.37,.429],[.61,.608],[.851,.826],[1.16,.967],[1.495,1],[1.68,.962],[1.93,.823],[2.13,.617],[2.265,.332],[2.32,.013]];
 const cream='#fff1b7',gold='#f79b20',rope='#84442b';
 const m=14;
 for(let i=0;i<m;i++){
  const vs=[],idx=[];
  for(let j=0;j<profile.length;j++){
   const [h,r]=profile[j];
   for(let l=0;l<=5;l++){
    const u=l/5,a=(i+u)*tau/m,f=r*(.971+.05*sin(u*pi));
    vs.push(f*sin(a),h,f*cos(a));
    if(l&&j){const k=j*6+l;idx.push(k-7,k-6,k-1,k-6,k,k-1)}
   }
  }
  mesh(o,geom(vs,idx),0,0,0,pal[i%pal.length],'sail');
  const a=i*tau/m;
  if(i%2===0)rod(o,[.18*sin(a),-.432,.18*cos(a)],[.241*sin(a),.06,.241*cos(a)],.012,rope,'paint',5)
 }
 cyl(o,0,2.318,0,.088,.186,.051,gold,'metal',16);
 cyl(o,0,.016,0,.247,.235,.079,rope,'paint');
 cyl(o,0,-.069,0,.125,.055,.19,'#ffbc5b','lamp',7);
 cyl(o,0,-.542,0,.227,.18,.238,'#c87526','paint',10);
 for(let i=0;i<4;i++)cyl(o,0,-.644+i*.057,0,.194+i*.012,.193+i*.012,.022,i===3?cream:rope,'paint',10);
 for(let j=0;j<14;j++){
  const a=tau*j/14;
  rock(o,.211*sin(a),-.487,.211*cos(a),.022,.07,.022,gold,0,'paint');
 }
 for(let j=0;j<m;j++){
  const a=tau*j/m;rock(o,.866*sin(a),.873,.866*cos(a),.038,.043,.038,cream,0,'metal')
 }
}
function gull(g,phase,r,height,scale){
 const o=group(g,0,0,0,'gull');o.scale.setScalar(scale);
 Object.assign(o.userData,{a:phase,r,y:height,s:scale});
 const white='#fffef1',tip='#2c4d67';
 const body=rock(o,0,0,0,.065,.067,.174,white,1,'sail');body.rotation.set(0,0,0);
 rock(o,0,.039,.119,.064,.068,.075,white,1,'sail');
 const beak=cyl(o,0,.024,.226,.004,.028,.112,'#ff9d01','paint',6);beak.rotation.x=pi/2;
 for(const s of [-1,1]){
  const wing=group(o,.03*s,0,.019,'wing');
  Object.assign(wing.userData,{a:phase,side:s});
  const pts=[[0,0,.053],[.236,.107,.065],[.393,.071,.017],[.601,-.052,-.151],[.361,.038,-.089],[.189,.065,-.082],[.002,.006,-.114]].flat();
  for(let i=0;i<pts.length;i+=3)pts[i]*=s;
  for(const [col,idx] of [[white,[0,1,5,0,5,6,1,2,4,1,4,5]],[tip,[2,3,4]]]){
   mesh(wing,geom(pts,idx),0,0,0,col,'sail');
   mesh(wing,geom(pts,idx.slice().reverse()),0,0,0,col,'sail');
  }
  const tail=rock(o,.031*s,.017,-.155,.039,.014,.095,white,0,'sail');tail.rotation.set(.18,s*-.24,0);
 }
}
function outcrop(g,x,z,s){
 const o=group(g,x,0,z);o.scale.setScalar(s);
 const stone=['#837c78','#8b827a','#957e72','#708085','#ba9980'];
 const rx=range(1.09,1.49),rz=range(.91,1.38);
 slab(o,[[-.21,rx*1.34,rz*1.34],[.08,rx*1.24,rz*1.24],[.28,rx,rz],[.29,.001,.001]],27,'#ffc782','sand',.17);
 for(let i=0;i<10;i++){
  const a=i*tau/10,b=range(.73,1.24);
  rock(o,sin(a)*b*rx,.103,cos(a)*b*rz,.51,range(.31,.87),.47,pick(stone),0,'seaRock')
 }
 rock(o,0,.255,0,rx*1.12,.68,rz*1.05,'#459555',1,'leaf');
 for(let i=0;i<9;i++){
  const a=tau*i/9,b=range(.1,.928);
  tree(o,rx*b*sin(a),rz*b*cos(a),range(.75,1.46)*(1.51-b),pick([1,1,1,1,2]),.68)
 }
}
export function surrounding(){
 const o=new T.Group();
 for(const [a,r,s] of [[-1.58,21,1.17],[-1.93,17,.58],[-1.83,24,1.43],[-2.24,32,.88],[-2.68,38,1.34],[2.73,30,1.79],[2.68,24,.84],[2.31,23,1.16],[1.1,32,1.63],[.85,31,.68],[.17,32,1.58],[-.45,19,.59],[-.74,27,1.37]]){
  outcrop(o,r*sin(a),r*cos(a),s);
 }
 sailboat(o,-.501,9.495,.84,'#ff472f','#ffc233',.034);
 sailboat(o,1.941,9.65,.86,'#f79018','#2798af',-.033);
 sailboat(o,-2.185,18.6,.64,'#f4614c','#408ca0',.012);
 balloon(o,-12.06,6.181,-.85,1.182,['#f03526','#fff2c5'],.21);
 balloon(o,7.37,5.26,-18.65,.874,['#10afbe','#ffd34f'],1.74);
 balloon(o,11.7,6.2,12.41,.938,['#ff8052','#ffda5d'],2.89);
 for(const [a,r,h,s] of [[-1.37,11.43,5.14,.95],[-1.49,11.73,5.653,.73],[-1.64,11.14,5.239,.56],[2.035,14.74,5.77,.82],[2.165,14.98,5.23,.75]])gull(o,a,r,h,s);
 return o
}
