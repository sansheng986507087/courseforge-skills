// Tide Island | architectural studies. All dimensions in island units, Y up, the main doors face +Z.
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mat} from './palette.js';

const PI=Math.PI, TAU=2*PI, sin=Math.sin, cos=Math.cos;
const chalk='#FFF0CD', porcelain='#FFF8DF', biscuit='#E6B66E';
const ink='#193554', night='#183867', teal='#157B83';
const copper='#AA592B', bronze='#AE642D', gold='#E39E34', gilt='#FFCF5A', iron='#283E50';
const red='#E44330', berry='#AD2420', vermilion='#FF6335', wood='#884522', oak='#BF6A30';
const s='stone',m='metal',r='roof',g='glass',p='paint',l='lamp';
function group(parent,x=0,y=0,z=0,yaw=0,mover=''){
 const a=new THREE.Group();a.position.set(x,y,z);a.rotation.y=yaw;
 if(mover)a.userData.mover=mover;
 if(parent)parent.add(a);return a
}
function mesh(parent,geo,color,kind,x,y,z){
 const node=new THREE.Mesh(geo,mat(color,kind));node.position.set(x,y,z);
 node.castShadow=kind!==l;node.receiveShadow=true;parent.add(node);return node
}
function box(parent,color,kind,x,y,z,w,h,d,bevel=0){
 return mesh(parent,bevel?new RoundedBoxGeometry(w,h,d,1,bevel):new THREE.BoxGeometry(w,h,d),color,kind,x,y,z)
}
function cone(parent,col,kind,lo,hi,y0,y1,n=32,x=0,z=0){
 return mesh(parent,new THREE.CylinderGeometry(hi,lo,y1-y0,n),col,kind,x,(y1+y0)/2,z)
}
function drum(parent,col,kind,radius,y,h,n=32,x=0,z=0){
 return cone(parent,col,kind,radius,radius,y-h/2,y+h/2,n,x,z)
}
function disk(parent,col,kind,x,y,z,radius,depth,n=24){
 const a=mesh(parent,new THREE.CylinderGeometry(radius,radius,depth,n),col,kind,x,y,z);
 a.rotation.x=PI/2;return a
}
function ball(parent,col,kind,x,y,z,radius,n=12){
 return mesh(parent,new THREE.SphereGeometry(radius,n,Math.max(5,n>>1)),col,kind,x,y,z)
}
function pipe(parent,col,kind,start,end,radius,n=7){
 const a=new THREE.Vector3(...start),b=new THREE.Vector3(...end),d=b.clone().sub(a),center=a.clone().lerp(b,.5);
 const node=mesh(parent,new THREE.CylinderGeometry(radius,radius,d.length(),n),col,kind,...center.toArray());
 node.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());return node
}
function ring(parent,col,kind,x,y,z,R,tube,n=36,flat=false){
 const a=mesh(parent,new THREE.TorusGeometry(R,tube,6,n),col,kind,x,y,z);
 if(flat)a.rotation.x=PI/2;return a
}
function cut(parent,col,kind,x,y,z,pts,depth,bevel=0){
 const shape=new THREE.Shape(pts.map(([u,v])=>new THREE.Vector2(u,v)));
 const geom=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:bevel>0,bevelThickness:bevel,bevelSize:bevel,bevelSegments:1,steps:1});
 return mesh(parent,geom,col,kind,x,y,z-depth/2)
}
function star(parent,col,kind,x,y,z,R,n=5,t=.40,depth=.024){
 return cut(parent,col,kind,x,y,z,Array.from({length:2*n},(_,i)=>{
  const a=PI*i/n,k=R*(i%2?t:1);return [k*sin(a),k*cos(a)]
 }),depth)
}
function arch(parent,col,kind,x,y,z,w,h,d,N=10){
 const radius=w/2;
 const pts=[[-radius,0],[radius,0]];
 for(let k=0;k<=N;k++){const t=PI*k/N;pts.push([radius*cos(t),h-radius+radius*sin(t)])}
 return cut(parent,col,kind,x,y,z,pts,d)
}
function opening(parent,x,y,z,w,h,door=false,color=teal){
 const a=group(parent,x,y,z);
 const edge=w*.126;
 arch(a,chalk,s,0,0,.02,w,h,.105);
 arch(a,door?wood:ink,p,0,edge*.56,.071,w-edge,h-edge*1.25,.036);
 arch(a,door?color:'#4D9BB0',door?p:g,0,edge*.66,.092,w-edge*1.76,h-edge*1.89,.034);
 box(a,door?biscuit:porcelain,s,0,.016,.068,w+.056,.063,.174,.018);
 if(door){
  box(a,wood,p,0,h*.39,.114,.023,h*.63,.024);
  box(a,wood,p,0,h*.67,.115,w*.774,.036,.026);
  disk(a,ink,p,0,h*.79,.122,w*.108,.021,14);
  disk(a,gilt,g,0,h*.79,.137,w*.073,.018,14);
  for(const u of [-1,1]){
   box(a,bronze,m,w*.285*u,h*.22,.117,w*.19,.026,.027);
   disk(a,gilt,m,u*w*.071,h*.4,.141,.027,.045,9);
  }
 }else{
  box(a,chalk,s,0,h*.46,.111,.024,h*.74,.023);
  box(a,chalk,s,0,h*.57,.109,w*.82,.026,.027);
 }
 return a
}
// A scalloped course is real relief. The curved lower lip casts a separate shadow on the course underneath.
function shingles(parent,profile,colors,count=16,scallop=.026){
 const all=colors.map(()=>[]);
 const face=(dst,a,b,c,d)=>dst.push(...a,...b,...c,...a,...c,...d);
 for(let j=0;j<profile.length-1;j++){
  const [y0,a]=profile[j],[y1,b]=profile[j+1],N=a<.34?Math.max(8,count>>1):count;
  cone(parent,colors[0],r,Math.max(.005,a-.043),Math.max(.005,b-.045),y0-.021,y1+.008,N*2);
  for(let k=0;k<N;k++){
   const at=(k+(j%2)*.5)*TAU/N;
   const dst=all[(k*11+j*7+Math.floor(k*.36))%colors.length];
   let last;
   for(let t=0;t<=4;t++){
    const f=t/4,angle=at+(.006+f*.988)*TAU/N,arc=sin(f*PI);
    const pos=(rad,h)=>[rad*sin(angle),h,rad*cos(angle)];
    const q=[pos(a+.009*arc,y0-scallop*arc),pos(b-.026+.004*arc,y1+.008),pos(Math.max(.01,a-.054),y0-scallop*arc+.014)];
    if(last){
     face(dst,last[0],q[0],q[1],last[1]);
     face(dst,last[2],q[2],q[0],last[0]);
    }
    if(t===0||t===4){
     const innerHigh=pos(Math.max(.008,b-.054),y1-.011);
     if(t===0)face(dst,q[2],q[0],q[1],innerHigh);else face(dst,q[0],q[2],innerHigh,q[1]);
    }
    last=q
   }
  }
 }
 all.forEach((a,k)=>{
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(a,3));geo.computeVertexNormals();
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(a.length/3*2),2));
  mesh(parent,geo,colors[k],r,0,0,0)
 })
}
function crescent(parent,x,y,z,size){
 const pts=[];
 for(let j=0;j<=22;j++){
  const a=(.273+1.454*j/22)*PI;pts.push([size*cos(a),size*sin(a)])
 }
 const px=cos(.273*PI),py=sin(.273*PI),cx=.458,R=Math.hypot(px-cx,py),limit=Math.atan2(py,px-cx);
 for(let j=1;j<18;j++){
  const a=TAU-limit-(TAU-2*limit)*j/18;
  pts.push([size*(cx+R*cos(a)),size*R*sin(a)])
 }
 return cut(parent,gilt,m,x,y,z,pts,.058,.007)
}
function dial(parent){
 const a=group(parent,0,2.585,.815);
 disk(a,ink,p,0,0,.006,.693,.144,48);
 disk(a,gold,m,0,0,.080,.663,.058,48);
 disk(a,night,p,0,0,.116,.624,.058,48);
 disk(a,porcelain,g,0,0,.147,.529,.026,48);
 disk(a,'#F6CB75',p,0,0,.163,.376,.018,40);
 disk(a,'#256582',p,0,0,.176,.345,.022,40);
 for(let k=0;k<12;k++){
  const ang=TAU*k/12,u=sin(ang),v=cos(ang),cardinal=k%3===0;
  const marker=box(a,ink,p,u*.452,v*.452,.173,cardinal?.055:.035,cardinal?.123:.084,.022);
  marker.rotation.z=-ang;
  if(cardinal)star(a,gilt,m,u*.58,v*.58,.155,.057,4,.39,.023);
  else disk(a,gilt,m,u*.581,v*.581,.151,.021,.021,7);
 }
 for(const [x,y,h] of [[-.19,-.06,.041],[-.08,.2,.041],[.182,.1,.034],[.093,-.156,.055],[-.084,-.237,.028]]){
  star(a,'#FFDA7C',m,x,y,.193,h,4,.34,.018)
 }
 disk(a,bronze,m,0,0,.237,.049,.14,12);
 const hour=group(a,0,0,.222,0,'hour');
 cut(hour,ink,p,0,0,0,[[-.034,-.092],[.034,-.092],[.038,.19],[.066,.232],[0,.378],[-.066,.232],[-.038,.19]],.034);
 cut(hour,gilt,m,0,0,.024,[[-.018,-.04],[.018,-.04],[.033,.216],[0,.313],[-.033,.216]],.016);
 const minute=group(a,0,0,.282,0,'minute');
 cut(minute,ink,p,0,0,0,[[-.027,-.094],[.027,-.094],[.025,.357],[0,.496],[-.025,.357]],.028);
 box(minute,gilt,m,0,.151,.019,.022,.447,.016);
 disk(a,gold,m,0,0,.307,.079,.065,18);
 disk(a,red,p,0,0,.343,.044,.019,14);
}
function observatory(){
 const a=group();a.name='星月天文钟楼';
 box(a,bronze,m,0,.075,0,2.06,.15,2.06,.055);
 box(a,chalk,s,0,.203,0,1.996,.145,1.996,.035);
 box(a,'#E9A451',s,0,1.742,0,1.68,3.116,1.68,.065);
 box(a,chalk,s,0,1.702,0,1.963,.176,1.963,.038);
 box(a,bronze,m,0,1.825,0,1.929,.075,1.929,.023);
 box(a,'#F6BB66',s,0,2.575,0,1.726,1.438,1.726,.071);
 for(let i=0;i<4;i++){
  const side=group(a,0,0,0,i*PI/2);
  // Four corner piers, with local plinths and capitals.
  box(side,chalk,s,.816,.937,.816,.208,1.377,.208,.035);
  box(side,porcelain,s,.816,.356,.816,.267,.24,.267,.024);
  box(side,biscuit,s,.816,1.5,.816,.263,.162,.263,.027);
  box(side,porcelain,s,.82,2.581,.82,.192,1.474,.192,.032);
  if(i===0){
   opening(side,0,.274,.853,.852,1.218,true,'#137C83');
   for(const sign of [-1,1]){
    const lamp=group(side,sign*.573,1.014,.849);
    disk(lamp,bronze,m,0,.05,.008,.065,.062,10);
    box(lamp,ink,m,0,.057,.083,.036,.038,.158);
    cone(lamp,bronze,m,.086,.026,.136,.203,6,0,.168);
    cone(lamp,'#FFD26A',g,.055,.073,-.026,.137,6,0,.168);
    cone(lamp,ink,m,.036,.067,-.078,-.025,6,0,.168);
    ball(lamp,gilt,m,0,-.086,.168,.024,7);
    for(const x of [-1,1])pipe(lamp,bronze,m,[x*.046,-.033,.169],[x*.066,.135,.169],.009,5)
   }
   box(side,chalk,s,0,.182,1.006,1.009,.118,.306,.019);
   box(side,biscuit,s,0,.06,1.029,1.096,.12,.284,.021);
  }else{
   for(const sign of [-1,1])opening(side,sign*.311,.443,.829,.442,.946)
  }
  for(const sign of [-1,1]){
   box(side,copper,m,sign*.581,1.42,.868,.094,.177,.071).rotation.z=.77;
   for(const h of [1.977,3.163])star(side,porcelain,s,sign*.599,h,.884,.099,4,.46,.051)
  }
  dial(side)
 }
 box(a,chalk,s,0,3.345,0,1.982,.127,1.982,.032);
 box(a,ink,p,0,3.456,0,2.096,.135,2.096,.033);
 box(a,gold,m,0,3.529,0,2.029,.046,2.029,.016);
 // Octagonal belfry, real eave profiles and a change in tile colour near the crown.
 cone(a,night,r,1.121,.817,3.546,3.665,8).rotation.y=PI/8;
 drum(a,'#165064',p,.797,3.791,.342,8).rotation.y=PI/8;
 for(let i=0;i<8;i++){
  const side=group(a,0,0,0,i*PI/4);
  arch(side,chalk,s,0,3.655,.755,.405,.252,.094,8);
  arch(side,'#5182A1',g,0,3.662,.809,.304,.202,.036,8);
  box(side,gold,m,0,3.749,.838,.024,.168,.036);
  drum(side,bronze,m,.045,3.779,.248,8,.292,.735);
 }
 drum(a,gold,m,1.146,3.942,.076,40);
 cone(a,ink,r,1.117,1.158,3.968,4.027,40);
 shingles(a,[[4.026,1.161],[4.148,.927],[4.28,.742],[4.416,.603],[4.545,.513]],['#16315D','#25467A','#1B416D','#275586'],16,.029);
 cone(a,gold,m,.569,.533,4.503,4.562,40);
 ring(a,gilt,m,0,4.514,0,.552,.012,36,true);
 shingles(a,[[4.57,.524],[4.73,.416],[4.885,.326],[5.05,.234],[5.255,.107]],['#0D566B','#087A79','#138F86','#176D76'],14,.02);
 // Brass ribs follow the slope breaks in the roof.
 for(let i=0;i<8;i++){
  const side=group(a,0,0,0,i*PI/4);
  const pts=[[4.024,1.163],[4.148,.942],[4.28,.753],[4.417,.616],[4.568,.536],[4.887,.336],[5.255,.114]];
  for(let j=1;j<pts.length;j++)pipe(side,gold,m,[0,...pts[j-1]],[0,...pts[j]],.013,5);
  ball(side,gilt,m,0,3.995,1.136,.033,7)
 }
 cone(a,bronze,m,.142,.077,5.219,5.335,18);
 ball(a,gold,m,0,5.367,0,.114,14);
 drum(a,gold,m,.028,5.52,.214,12);
 const vane=group(a,0,5.545,0,0,'vane');
 box(vane,gold,m,0,0,0,.902,.038,.042);
 cut(vane,gilt,m,0,0,0,[[.349,-.076],[.536,0],[.349,.076]],.057);
 cut(vane,gilt,m,0,0,0,[[-.523,-.091],[-.333,-.06],[-.291,0],[-.333,.06],[-.523,.091],[-.461,0]],.054);
 crescent(vane,-.022,.166,0,.205);
 pipe(vane,gold,m,[.026,.009,-.01],[.09,.184,-.01],.013,6);
 star(vane,gilt,m,.088,.181,0,.118,5,.46,.063);
 return a
}

function windmill(){
 const a=group();a.name='帆翼磨坊';
 drum(a,wood,p,.937,.063,.126,36);
 cone(a,biscuit,s,.943,.889,.122,.263,36);
 cone(a,'#FFF0CB',s,.878,.585,.223,2.302,40);
 cone(a,'#D37A3D',s,.899,.88,.265,.391,36);
 cone(a,chalk,s,.888,.846,.391,.465,36);
 cone(a,'#CA7542',p,.772,.756,1.176,1.274,40);
 cone(a,porcelain,s,.762,.747,1.272,1.326,40);
 cone(a,wood,p,.655,.645,2.115,2.274,36);
 // Door frame and side windows lean with the tapered plaster wall.
 const entry=group(a,0,.124,.857);entry.rotation.x=-.14;
 const doorFrame=opening(entry,0,.018,-.011,.612,.921,true,'#188481');doorFrame.scale.z=.696;
 for(let n=0;n<8;n++){
  const angle=n*PI/4,side=group(a,0,0,0,angle);
  if(n%2===0&&n){
   const base=group(side,0,.515,.806);base.rotation.x=-.14;
   opening(base,0,0,-.028,.417,.561);
   for(const k of [-1,1]){
    box(base,'#21837A',p,k*.257,.221,.007,.098,.392,.059,.014);
    box(base,'#075967',p,k*.257,.118,.044,.114,.029,.023);
    box(base,'#075967',p,k*.257,.331,.044,.114,.029,.023)
   }
  }
  if(n!==0&&n!==4){
   const frame=group(side,0,1.44,.709);frame.rotation.x=-.14;
   opening(frame,0,0,-.035,.289,.44);
   box(side,oak,p,0,2.188,.663,.094,.197,.157).rotation.x=.46
  }
  if(n%2){
   for(let j=0;j<3;j++)box(side,'#E6A96D',s,j===1?.076:0,.575+j*.101,.833-j*.014,.141,.064,.037,.012)
  }
 }
 // A carved grain emblem makes the rear of the windmill recognizable without seeing the sails.
 const emblem=group(a,0,1.723,-.691,PI);emblem.rotation.x=-.14;
 disk(emblem,wood,p,0,0,.064,.27,.119,22);
 disk(emblem,teal,p,0,0,.133,.23,.034,22);
 box(emblem,gilt,p,0,-.052,.163,.022,.265,.018);
 for(let i=0;i<3;i++)for(const side of [-1,1]){
   const ear=ball(emblem,gilt,p,side*.049,-.065+i*.069,.167,.051,8);
   ear.scale.set(.54,1.16,.215);ear.rotation.z=-side*.762
 }
 const tip=ball(emblem,gilt,p,0,.134,.161,.042,8);tip.scale.set(.61,1.31,.29);
 drum(a,wood,p,.766,2.285,.112,36);
 drum(a,biscuit,s,.787,2.342,.062,36);
 shingles(a,[[2.385,.842],[2.526,.706],[2.667,.601],[2.809,.495],[2.942,.349],[3.036,.122]],['#B52F21','#D9412D','#F05B2C','#C63722'],16,.025);
 cone(a,berry,m,.156,.081,3.012,3.086,18);
 ball(a,gold,m,0,3.106,0,.072,16);
 // Sturdy axle ends in twin brass bearings. The blade plane clears the projecting cornice.
 disk(a,wood,p,0,2.05,.716,.134,.359,18);
 disk(a,bronze,m,0,2.05,.761,.169,.12,18);
 disk(a,ink,m,0,2.05,.854,.099,.195,18);
 const wheel=group(a,0,2.05,.903,0,'wind');
 for(let k=0;k<4;k++){
  const blade=group(wheel);blade.rotation.z=k*PI/2;
  box(blade,wood,p,0,.69,0,.078,1.329,.089,.016);
  box(blade,biscuit,p,-.005,.757,.048,.042,1.15,.018);
  // Open slats on the outer half and a short section of tightly laced cream sailcloth.
  box(blade,oak,p,.327,.858,-.002,.047,.998,.054,.008);
  box(blade,'#FFE698',p,.162,.372,.003,.377,.051,.068,.008);
  for(let j=0;j<6;j++){
   box(blade,j===5?berry:'#EAB05D',p,.161,.529+j*.158,.004,.356,j===5?.065:.033,.05)
  }
  box(blade,'#F6BC63',p,.171,.851,-.019,.026,.981,.035);
  box(blade,'#FFE4A2',p,.17,.612,-.028,.287,.449,.024);
  box(blade,'#F8C155',p,.171,.612,.001,.026,.449,.023);
  box(blade,red,p,.15,1.338,.002,.395,.069,.077,.014);
  for(const x of [0,.321])disk(blade,gilt,m,x,1.344,.053,.018,.033,8);
 }
 disk(wheel,berry,p,0,0,0,.176,.109,24);
 disk(wheel,gold,m,0,0,.066,.113,.03,22);
 disk(wheel,ink,m,0,0,.081,.064,.02,8);
 return a
}
function beacon(){
 const a=group();a.name='红岬航标';
 // White lime and vermilion courses share one taper, with stone collars at both ends.
 drum(a,ink,m,.907,.073,.146,40);
 cone(a,biscuit,s,.932,.875,.146,.288,40);
 cone(a,porcelain,s,.872,.806,.291,.38,40);
 const radius=y=>.851-.101*y;
 const ys=[.375,1.104,1.742,2.394,3.046,3.404];
 for(let i=0;i<5;i++){
  const y=ys[i],h=ys[i+1];cone(a,i%2?red:porcelain,s,radius(y),radius(h),y,h,44)
 }
 cone(a,ink,m,.835,.823,.359,.439,44);
 const door=group(a,0,.145,.811);door.rotation.x=-.101;
 const lanternEntry=opening(door,0,.143,-.005,.472,.784,true,night);lanternEntry.scale.z=.718;
 for(let i=0;i<4;i++){
  const side=group(a,0,0,0,i*PI/2);
  for(let j=0;j<2;j++){
   const h=j?2.719:1.435;
   if(i%2!==j)continue;
   const port=group(side,0,h,radius(h));port.rotation.x=-.101;
   disk(port,ink,m,0,0,.006,.158,.083,22);
   disk(port,gold,m,0,0,.051,.138,.052,22);
   disk(port,'#366A86',g,0,0,.084,.097,.024,22);
   box(port,chalk,p,0,0,.101,.189,.025,.02)
  }
  if(i!==0){
   const openingWall=group(side,0,.547,radius(.547));openingWall.rotation.x=-.101;
   opening(openingWall,0,0,-.031,.288,.447)
  }
 }
 for(let j=0;j<4;j++){
  const side=group(a,0,0,0,PI/4+j*PI/2),slit=group(side,0,1.898,radius(1.898));
  slit.rotation.x=-.101;
  arch(slit,ink,p,0,0,.023,.162,.318,.053,8);
  arch(slit,'#5098B3',g,0,.021,.058,.105,.272,.02,8)
 }
 // Overhanging gallery has diagonal corbels, brass double rails, and individual black uprights.
 cone(a,ink,m,.539,.58,3.294,3.441,36);
 cone(a,iron,m,.561,.72,3.414,3.484,36);
 for(let i=0;i<12;i++){
  const side=group(a,0,0,0,TAU*i/12);
  pipe(side,iron,m,[0,3.269,.469],[0,3.583,.843],.046,7);
  drum(side,ink,m,.027,3.82,.44,8,0,.851);
  ball(side,gilt,m,0,4.044,.851,.039,7)
 }
 cone(a,iron,m,.717,.904,3.48,3.576,40);
 drum(a,ink,m,.922,3.614,.091,44);
 drum(a,gold,m,.898,3.675,.043,44);
 ring(a,ink,m,0,3.85,0,.853,.018,36,true);
 ring(a,gold,m,0,4.043,0,.853,.027,36,true);
 drum(a,iron,m,.544,3.792,.205,36);
 drum(a,red,m,.56,3.89,.111,36);
 drum(a,gold,m,.544,3.959,.035,36);
 // Optical centre (0,4.28,0). Open glazing between the posts keeps the actual Fresnel rings visible.
 drum(a,bronze,m,.234,4.007,.076,24);
 drum(a,'#FFE88D',l,.175,4.28,.487,28);
 for(let i=-3;i<=3;i++){
  const h=4.28+i*.069,wide=.343-.012*Math.abs(i);
  cone(a,'#FFCE50',l,wide-.046,wide,h-.031,h+.014,28);
  cone(a,'#FFF4C5',l,wide,wide-.046,h+.014,h+.035,28)
 }
 for(let i=0;i<8;i++){
  const side=group(a,0,0,0,i*PI/4+PI/8);
  drum(side,iron,m,.036,4.293,.681,9,0,.509);
  drum(side,gold,m,.051,4.012,.093,10,0,.509);
  drum(side,gold,m,.051,4.566,.089,10,0,.509);
  const transom=group(a,0,0,0,i*PI/4);
  box(transom,'#5F9FA9',g,0,4.567,.471,.381,.07,.023);
  box(transom,bronze,m,0,4.531,.474,.392,.021,.036);
  box(transom,'#5A9199',g,0,4.012,.471,.375,.059,.023)
 }
 ring(a,ink,m,0,4.287,0,.513,.018,36,true);
 drum(a,bronze,m,.51,4.626,.069,36);
 drum(a,bronze,m,.104,4.549,.149,20);
 drum(a,gold,m,.217,4.531,.033,24);
 drum(a,ink,m,.645,4.671,.086,40);
 cone(a,berry,m,.689,.646,4.698,4.775,40);
 cone(a,red,m,.652,.413,4.774,4.91,40);
 cone(a,vermilion,m,.418,.143,4.899,5.063,40);
 for(let k=0;k<8;k++){
  const side=group(a,0,0,0,k*PI/4);
  pipe(side,'#CF3425',m,[0,4.772,.659],[0,5.067,.139],.014,6)
 }
 drum(a,berry,m,.163,5.062,.068,20);
 drum(a,gold,m,.041,5.165,.181,14);
 ball(a,gilt,m,0,5.279,0,.073,12);
 return a
}
export function animateLandmark(node,t){
 // Pure functions of wall-clock seconds, also safe on newly deserialized mover groups.
 switch(node.userData.mover){
  case 'wind':node.rotation.z=.545-t*.452;break;
  case 'hour':node.rotation.z=-(10+8/60)*Math.PI/6-t*Math.PI/21600;break;
  case 'minute':node.rotation.z=-8*Math.PI/30-t*Math.PI/1800;break;
  case 'vane':node.rotation.y=.32+.57*Math.sin(t*.274)+.12*Math.sin(t*.927);break;
 }
}
export function landmark(id){
 const root=id==='tower'?observatory():id==='mill'?windmill():id==='light'?beacon():null;
 if(!root)throw new RangeError('Unknown landmark '+id);
 root.traverse(n=>{if(n.userData.mover)animateLandmark(n,0)});
 return root
}
