import * as T from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {mat} from './palette.js';

const RX=7.62, RZ=6.36, LEVEL=1.24, GAUGE=.308;
const PI=Math.PI, TAU=2*PI, start=.77, rate=.18, N=4096;
const speed=a=>Math.hypot(RX*Math.cos(a),RZ*Math.sin(a));
const arc=new Float64Array(N+1);
for(let i=1;i<=N;i++) arc[i]=arc[i-1]+speed((i-.5)*TAU/N)*TAU/N;
const loop=arc[N], mod=(a,d)=>a-d*Math.floor(a/d);
function atAngle(a){
  const cycles=Math.floor(a/TAU), f=(a-cycles*TAU)*N/TAU, i=Math.min(N-1,Math.floor(f));
  return cycles*loop+arc[i]+(arc[i+1]-arc[i])*(f-i);
}
function angleAt(distance){
  const d=mod(distance,loop);let lo=0,hi=N;
  while(hi-lo>1){const m=(hi+lo)>>1;if(arc[m]<=d)lo=m;else hi=m}
  return (lo+(d-arc[lo])/(arc[hi]-arc[lo]))*TAU/N;
}
function pose(a){
  const sn=Math.sin(a), cs=Math.cos(a);
  return {x:RX*sn,y:LEVEL,z:RZ*cs,yaw:Math.atan2(RX*cs,-RZ*sn)};
}
export function trainPose(t){return pose(start+rate*t)}
const sample=s=>pose(angleAt(s));
const travel=t=>atAngle(start+rate*t);
const S0=travel(0);
function point(s,y,outer){
  const p=sample(s);
  return [p.x-Math.cos(p.yaw)*outer,y,p.z+Math.sin(p.yaw)*outer];
}
function local(p,q){
  const dx=q.x-p.x,dz=q.z-p.z,cs=Math.cos(p.yaw),sn=Math.sin(p.yaw);
  return [cs*dx-sn*dz,sn*dx+cs*dz];
}

// All poses can be evaluated independently, including after offline batching.
export function animateRail(node,t){
  const d=node.userData;
  if(d.mover==='steam'){
    const age=mod(t+d.phase,1.51), u=age/1.51;
    const p=trainPose(t-age);
    node.position.set(p.x+.43*Math.sin(p.yaw)+.09*age,LEVEL+1.337+.82*age-.146*age*age,p.z+.43*Math.cos(p.yaw)+.035*Math.sin(4*age+d.phase));
    const r=(.169+.061*u)*Math.pow(Math.max(.000001,Math.sin(u*PI)),.58);
    node.scale.set(r*1.12,r,r);node.rotation.set(0,p.yaw+u*.65,0,'YXZ');return;
  }
  const s=travel(t)-d.lag, p=sample(s);
  if(d.mover==='train'){
    node.position.set(p.x,p.y,p.z);node.rotation.set(0,p.yaw,0,'YXZ');
  }else if(d.mover==='axle'){
    const q=sample(s+d.dz), [x,z]=local(p,q);
    node.position.set(x,d.r,z);
    node.rotation.set((s-S0+d.lag)/d.r,q.yaw-p.yaw,0,'YXZ');
  }else if(d.mover==='rod'){
    const turn=(s-S0+d.lag)/.187, y=.187+.074*Math.cos(turn), dz=.074*Math.sin(turn);
    const crank=off=>{
      const q=sample(s+off),[x,z]=local(p,q),a=q.yaw-p.yaw;
      return [x+d.side*.409*Math.cos(a)+dz*Math.sin(a),z-d.side*.409*Math.sin(a)+dz*Math.cos(a)];
    };
    const a=crank(-.544),b=crank(-.134);
    node.position.set((a[0]+b[0])*.5,y,(a[1]+b[1])*.5);
    node.rotation.set(0,Math.atan2(b[0]-a[0],b[1]-a[1]),0,'YXZ');node.scale.z=Math.hypot(b[0]-a[0],b[1]-a[1])/.41;
  }
}
const red='#D93725', ruby='#91271D', gold='#F8B84D', cream='#FFF0C6', coal='#263544', iron='#344353',teal='#177F7A',sky='#65B7CC';
function group(parent,name,data){
  const g=new T.Group();g.name=name;if(data)g.userData=data;parent.add(g);return g;
}
function mesh(parent,geo,c,kind='paint',x=0,y=0,z=0){
  const obj=new T.Mesh(geo,mat(c,kind));obj.position.set(x,y,z);parent.add(obj);return obj;
}
function box(g,x,y,z,w,h,l,c,k='paint',radius=0){
  return mesh(g,radius?new RoundedBoxGeometry(w,h,l,1,Math.min(radius,.475*w,.475*h,.475*l)):new T.BoxGeometry(w,h,l),c,k,x,y,z);
}
function drum(g,x,y,z,top,bottom,height,c,k='metal',axis='y',n=12){
  const obj=mesh(g,new T.CylinderGeometry(top,bottom,height,n),c,k,x,y,z);
  if(axis==='x')obj.rotation.z=-PI/2;if(axis==='z')obj.rotation.x=PI/2;return obj;
}
function ball(g,x,y,z,rx,ry,rz,c,k='paint',n=10){
  const obj=mesh(g,new T.SphereGeometry(1,n,7),c,k,x,y,z);obj.scale.set(rx,ry,rz);return obj;
}
function beam(g,a,b,r,c,k='metal'){
  const v=new T.Vector3(...b).sub(new T.Vector3(...a)),m=v.clone().multiplyScalar(.5).add(new T.Vector3(...a));
  const obj=drum(g,m.x,m.y,m.z,r,r,v.length(),c,k,'y',7);
  obj.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());return obj;
}
function raw(verts){
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));geo.computeVertexNormals();return geo;
}
function quad(v,a,b,c,d){v.push(...a,...b,...c,...a,...c,...d)}
// The local coordinate frame (distance along track, height, outward) is right-handed.
function wedge(g,p,r0,r1,c,kind='stone'){
  const v=[],back=p.map(([s,y])=>point(s,y,r0)),front=p.map(([s,y])=>point(s,y,r1));
  quad(v,...front);quad(v,...back.reverse());back.reverse();
  for(let i=0;i<4;i++){let j=(i+1)%4;quad(v,back[i],back[j],front[j],front[i])}
  return mesh(g,raw(v),c,kind);
}
function tier(g,s,length,bottom,top,width,c){
  return wedge(g,[[s-length/2,bottom],[s+length/2,bottom],[s+length/2,top],[s-length/2,top]],-width/2,width/2,c);
}
function ring(g,r0,r1,y0,y1,c,k='stone',steps=200){
  const v=[];
  function section(d){return [point(d,y0,r0),point(d,y0,r1),point(d,y1,r1),point(d,y1,r0)]}
  let a=section(0);
  for(let n=1;n<=steps;n++){
    let b=section(n*loop/steps);
    for(let i=0;i<4;i++){const j=(i+1)%4;quad(v,a[i],b[i],b[j],a[j])}
    a=b;
  }
  return mesh(g,raw(v),c,k);
}
function bridge(parent){
  const g=group(parent,'海风拱桥'),step=loop/20;
  const stone='#E6BB87',cap='#FFDEAD',sand='#DC9F6C',dark='#A66F52';
  for(let i=0;i<20;i++){
    const s=i*step,mid=s+step/2;
    tier(g,s,step-1.59,-.19,.984,1.07,stone);
    tier(g,s,.708,-.12,.072,1.24,dark);
    tier(g,s,.688,.065,.128,1.19,cap);
    tier(g,s,.653,.151,.228,1.145,sand);
    const curve=(u,r=.796,h=.603)=>[mid+r*Math.sin(u),.21+h*Math.cos(u)];
    for(let j=0;j<13;j++){
      const a=PI*(j/13-.5),b=PI*((j+1)/13-.5);
      const p0=curve(a),p1=curve(b);
      wedge(g,[p0,p1,[p1[0],.984],[p0[0],.984]],-.534,.534,'#BA825A');
      const key=j===6,rad=key?.583:.566;
      const color=key?'#FFE3A6':[cap,'#EFC493','#F9D5A1','#F0B980'][(j+i*3)%4];
      wedge(g,[curve(a+.008,.795,.598),curve(b-.008,.795,.598),curve(b-.008,.964,key?.779:.742),curve(a+.008,.964,key?.779:.742)],-rad,rad,color);
    }
    const loc=sample(s);
    for(const side of [-1,1]){
      const x=loc.x-side*.547*Math.cos(loc.yaw),z=loc.z+side*.547*Math.sin(loc.yaw);
      box(g,x,.588,z,.088,.726,.272,'#E9B783','stone').rotation.y=loc.yaw;
      box(g,x,.865,z,.105,.093,.34,cap,'stone').rotation.y=loc.yaw;
      box(g,x,.763,z,.101,.045,.31,sand,'stone').rotation.y=loc.yaw;
    }
    for(let j=0;j<10;j++){
      const p=sample(s+j*step/10);
      box(g,p.x,1.131,p.z,.937,.066,.115,j%2?'#925134':'#A66440').rotation.y=p.yaw;
    }
    for(let j=0;j<2;j++){
      const d=s+step*j/2,[x,,z]=point(d,0,.563);
      drum(g,x,1.222,z,.024,.027,.26,iron,'metal','y',7);
      drum(g,x,1.131,z,.049,.053,.076,coal,'metal','y',7);
      if(j===0){
        drum(g,x,1.364,z,.062,.051,.036,gold,'metal','y',8);
        drum(g,x,1.426,z,.055,.049,.097,'#FFE7A3','lamp','y',8);
        drum(g,x,1.497,z,.015,.073,.055,teal,'metal','y',8);
      }else drum(g,x,1.354,z,.034,.036,.03,gold,'metal','y',7);
    }
  }
  ring(g,-.571,.571,.95,.998,'#C3895B');
  ring(g,-.615,.615,.993,1.064,cap);
  ring(g,-.595,.595,1.064,1.098,'#AD8065');
  for(const dir of [-1,1])ring(g,dir*GAUGE-.035,dir*GAUGE+.035,1.162,LEVEL,'#566171','metal',320);
  ring(g,.553,.573,1.308,1.327,'#695341','metal',160);
}
function axle(g,dz,r,power=false){
  const lag=g.userData.lag;
  const a=group(g,'轮轴',{mover:'axle',r,dz,lag});
  drum(a,0,0,0,.039,.039,.684,coal,'metal','x',8);
  for(const side of [-1,1]){
    drum(a,side*GAUGE,0,0,r,r,.104,coal,'metal','x',32);
    drum(a,side*.363,0,0,r*.84,r*.84,.019,power?red:iron,'paint','x',16);
    drum(a,side*.379,0,0,r*.32,r*.32,.027,gold,'metal','x',10);
    for(let j=0;j<3;j++)box(a,side*.375,0,0,.011,r*.135,r*1.49,power?'#FFBE58':'#D48642','metal').rotation.x=j*PI/3;
    if(power)drum(a,side*.391,.074,0,.029,.029,.065,gold,'metal','x',9);
  }
}
function roof(g,x,y,z,w,h,l,c){
  const shape=new T.Shape();
  shape.moveTo(-w/2,0);shape.lineTo(w/2,0);shape.lineTo(w/2,h*.27);
  shape.bezierCurveTo(w*.39,h*1.25,-w*.39,h*1.25,-w/2,h*.27);
  shape.closePath();
  return mesh(g,new T.ExtrudeGeometry(shape,{depth:l,curveSegments:10,bevelEnabled:false}),c,'paint',x,y,z-l/2);
}
function windowPane(g,side,x,y,z,w,h){
  // Projecting frames, inset coloured glass and two painted highlights.
  function pane(off,bottom,width,height,color,kind){
    const sh=new T.Shape();
    sh.moveTo(-width/2,0);sh.lineTo(width/2,0);sh.lineTo(width/2,height*.73);
    sh.bezierCurveTo(width/2,height*1.09,-width/2,height*1.09,-width/2,height*.73);sh.closePath();
    mesh(g,new T.ExtrudeGeometry(sh,{depth:.01,curveSegments:7,bevelEnabled:false}),color,kind,side*(x+off),y+bottom,z).rotation.y=side*PI/2;
  }
  pane(-.005,-.006,w+.016,h+.013,'#C08947','metal');
  pane(.004,.005,w-.007,h-.009,sky,'glass');
  for(const [q,l] of [[-.34,.14],[-.13,.049]]){
    const shine=new T.Shape();shine.moveTo(w*q,.035);shine.lineTo(w*(q+l),.035);
    shine.lineTo(w*(q+l+.36),h*.83);shine.lineTo(w*(q+.36),h*.83);shine.closePath();
    mesh(g,new T.ShapeGeometry(shine),'#B3EBEB','glass',side*(x+.016),y,z).rotation.y=side*PI/2;
  }
}
function medallion(g,sign,x,y,z,r,base){
  drum(g,x*sign,y,z,r,r,.02,gold,'metal','x',16);
  drum(g,(x+.012)*sign,y,z,r*.77,r*.77,.008,base,'paint','x',12);
  const sh=new T.Shape();
  for(let i=0;i<10;i++){
    const a=i*PI/5,rad=r*(i%2===0?.631:.278);
    sh[i?'lineTo':'moveTo'](Math.sin(a)*rad,Math.cos(a)*rad);
  }
  sh.closePath();mesh(g,new T.ShapeGeometry(sh),cream,'paint',sign*(x+.018),y,z).rotation.y=sign*PI/2;
}
function coach(g,color,roofColor,tail){
  axle(g,-.351,.127);axle(g,.351,.127);
  box(g,0,.238,0,.451,.166,1.112,coal,'metal',.029);
  box(g,0,.435,0,.811,.268,1.096,color,'paint',.043);
  for(const side of [-1,1]){
    box(g,side*.266,.286,0,.077,.057,1.073,iron,'metal',.016);
    box(g,side*.269,.212,0,.026,.112,.266,coal,'metal');
    for(const y of [.191,.225])box(g,side*.299,y,0,.04,.017,.23,gold,'metal');
  }
  box(g,0,.713,0,.786,.371,1.082,cream,'paint',.028);
  box(g,0,.889,0,.836,.061,1.121,color,'paint',.017);
  for(const side of [-1,1]){
    box(g,side*.406,.539,0,.03,.037,1.089,gold,'metal');
    box(g,side*.406,.362,0,.027,.028,1.046,cream);
    box(g,side*.409,.888,0,.026,.015,1.109,cream);
    for(const z of [-.345,0,.345]){
      windowPane(g,side,.394,.571,z,.264,.275);
      box(g,side*.415,.752,z,.012,.014,.262,cream);
    }
    for(const z of [-.5,.5])box(g,side*.404,.715,z,.032,.317,.036,color);
    box(g,0,.582,side*.551,.292,.592,.023,roofColor,'paint',.012);
    box(g,0,.703,side*.567,.205,.238,.018,sky,'glass',.009);
    box(g,0,.29,side*.613,.137,.068,.188,coal,'metal');
    if(tail){
      drum(g,side*.278,.433,-.556,.046,.046,.035,gold,'metal','z',10);
      drum(g,side*.278,.433,-.577,.032,.032,.016,'#FF462B','lamp','z',10);
    }
    medallion(g,side,.419,.451,0,.065,roofColor);
    for(const sign of [-1,1]){
      box(g,side*.411,.455,sign*.215,.018,.018,.297,cream);
      box(g,side*.411,.425,sign*.165,.018,.011,.187,cream);
    }
  }
  roof(g,0,.912,0,.905,.136,1.191,roofColor);
  roof(g,0,.913,-.478,.921,.144,.042,gold);
  roof(g,0,.913,.478,.921,.144,.042,gold);
  box(g,0,1.043,0,.337,.052,.783,cream,'paint',.023);
  for(const z of [-.25,0,.25]){
    box(g,0,1.111,z,.205,.023,.084,iron,'metal',.011);
    box(g,0,1.125,z,.215,.013,.087,gold,'metal');
  }
  roof(g,0,1.065,0,.397,.051,.819,roofColor);
  for(const s of [-1,1])for(const z of [-.235,0,.235])box(g,s*.173,1.046,z,.014,.031,.167,sky,'glass');
}
function engine(g){
  axle(g,-.544,.187,true);axle(g,-.134,.187,true);axle(g,.433,.132);
  for(const side of [-1,1]){
    const rod=group(g,'铜连杆',{mover:'rod',side,lag:0});
    box(rod,0,0,0,.033,.045,.432,'#FCE59E','metal',.012);
    for(const z of [-.205,.205])drum(rod,side*.015,0,z,.033,.033,.037,ruby,'metal','x',9);
  }
  box(g,0,.314,-.005,.436,.139,1.493,coal,'metal',.03);
  box(g,0,.421,-.018,.854,.093,1.537,red,'paint',.037);
  for(const side of [-1,1])for(const z of [-.544,-.134,.433]){
    box(g,side*.168,.253,z,.047,.181,.107,coal,'metal',.016);
  }
  box(g,0,.465,-.018,.836,.024,1.516,gold,'metal');
  box(g,0,.655,-.495,.791,.392,.551,red,'paint',.044);
  box(g,0,.922,-.496,.779,.351,.524,cream,'paint',.035);
  for(const side of [-1,1]){
    windowPane(g,side,.391,.795,-.498,.352,.284);
    box(g,side*.411,.936,-.499,.021,.285,.028,red);
    box(g,side*.411,.777,-.497,.042,.035,.535,gold,'metal');
    box(g,side*.406,.616,-.497,.028,.194,.367,ruby,'paint',.01);
    box(g,side*.423,.616,-.497,.019,.133,.292,red);
    medallion(g,side,.439,.617,-.497,.072,ruby);
    for(const z of [-.731,-.259])box(g,side*.397,.935,z,.041,.354,.054,red);
    for(const z of [-.77,-.224]){
      box(g,side*.2,.93,z,.241,.263,.026,gold,'metal',.012);
      box(g,side*.2,.93,z,.207,.23,.035,sky,'glass',.012);
    }
    box(g,side*.31,.323,.366,.105,.096,.293,ruby,'paint',.04);
    drum(g,side*.302,.534,.16,.023,.023,.737,gold,'metal','z',9);
  }
  box(g,0,1.111,-.498,.877,.077,.664,red,'paint',.03);
  roof(g,0,1.15,-.505,.922,.139,.665,coal);
  roof(g,0,1.143,-.828,.931,.155,.04,gold);
  roof(g,0,1.143,-.181,.931,.155,.04,gold);
  box(g,0,1.29,-.505,.35,.058,.334,iron,'metal',.026);
  for(const z of [-.084,0,.084])box(g,0,1.319,z-.505,.284,.018,.033,coal,'metal');
  for(const sign of [-1,1]){
    for(const z of [-.176,.102,.476])beam(g,[sign*.299,.46,z],[sign*.299,.535,z],.014,gold);
    drum(g,sign*.316,.536,.53,.031,.031,.039,gold,'metal','z',9);
    box(g,sign*.348,.523,.273,.043,.062,.088,ruby,'paint',.018);
    for(const z of [-.082,-.022,.038,.193,.253,.313,.373]){
      drum(g,sign*.286,.704,z,.013,.013,.022,'#FFE3A2','metal','x',7);
    }
  }
  box(g,0,.289,-.826,.168,.075,.202,coal,'metal');
  drum(g,0,.699,.173,.287,.287,.855,red,'paint','z',24);
  for(const z of [-.16,.103,.456])drum(g,0,.699,z,.297,.297,.047,gold,'metal','z',24);
  drum(g,0,.699,.621,.286,.286,.194,coal,'metal','z',24);
  drum(g,0,.699,.717,.276,.276,.046,gold,'metal','z',24);
  drum(g,0,.699,.747,.229,.229,.039,ruby,'metal','z',24);
  drum(g,0,.699,.774,.187,.187,.055,gold,'metal','z',22);
  ball(g,0,.699,.799,.141,.141,.06,'#FFF0B8','lamp',16);
  for(let i=0;i<8;i++)drum(g,.206*Math.cos(i*PI/4),.699+.206*Math.sin(i*PI/4),.77,.016,.016,.026,cream,'metal','z',7);
  drum(g,0,.978,.43,.103,.121,.112,gold,'metal');
  drum(g,0,1.089,.43,.094,.075,.17,coal,'metal');
  drum(g,0,1.211,.43,.179,.091,.14,coal,'metal','y',18);
  drum(g,0,1.291,.43,.185,.183,.046,gold,'metal','y',18);
  drum(g,0,1.316,.43,.151,.151,.008,coal,'metal','y',18);
  drum(g,0,1.023,-.016,.066,.097,.125,gold,'metal');
  ball(g,0,1.077,-.016,.067,.06,.067,gold,'metal');
  drum(g,0,.976,-.016,.099,.111,.027,'#FFE398','metal');
  for(const side of [-1,1]){
    beam(g,[side*.109,.96,-.016],[side*.082,1.139,-.016],.012,coal);
    drum(g,side*.385,.366,.757,.063,.063,.058,coal,'metal','z',10);
  }
  beam(g,[-.087,1.14,-.016],[.087,1.14,-.016],.014,coal);
  box(g,0,.282,.707,.791,.077,.112,red,'paint',.024);
  for(let i=-3;i<=3;i++)beam(g,[i*.102,.27,.742],[i*.089,.108,.943-.031*Math.abs(i)],.021,red,'paint');
  for(const side of [-1,1])beam(g,[0,.108,.943],[side*.274,.108,.849],.025,gold);
}
export function railway(){
  const world=new T.Group();world.name='潮汐岛环线';
  bridge(world);
  const loco=group(world,'朱红蒸汽机车',{mover:'train',lag:0});engine(loco);
  const liveries=[['#FAB43F','#933A29'],['#28B6A4','#176868'],['#E65838','#953331']];
  for(let i=0;i<3;i++){
    const car=group(world,'旅客车厢 '+(i+1),{mover:'train',lag:1.61+1.385*i});
    coach(car,...liveries[i],i===2);
  }
  for(let i=0;i<5;i++){
    const p=group(world,'蒸汽 '+i,{mover:'steam',phase:i*.302+.116});
    ball(p,0,0,0,.91,.83,.86,'#FFF7ED','steam');
    ball(p,.66,.22,.24,.605,.638,.63,'#FFF7ED','steam');
    ball(p,-.64,-.13,-.27,.612,.685,.71,'#FFF7ED','steam');
  }
  world.traverse(n=>{if(n.userData.mover)animateRail(n,0)});
  return world;
}
