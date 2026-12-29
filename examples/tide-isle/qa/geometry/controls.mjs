// Replay real local controls with painting and notices disabled, including
// the smooth paths omitted by the viewer's instant ?inspect shortcut.
import {T,model,spec,entries,cam,v,shots,at,dir,id,frame,output,rnd,box,app} from './runtime.mjs';
import {nearest,category} from './collision.mjs';
const controls=(a,b)=>{
 const start=app.indexOf('function '+a+'('),end=app.indexOf('function '+b+'(',start);
 if(start<0||end<=start)throw Error('Check app.js control boundaries '+a+','+b);
 return app.slice(start,end)
};
const create=Function('shots','model','b','pose','focus','expanded','t',`
 const {tourShot,preset,detail,ease,between,lerp,wrap,clamp,duration,sunPhase}=shots;
 const ar=b.ar,mobile=()=>b.mobile,area=()=>b;
 const noop=()=>{},refresh=noop,dirty=noop,notice=noop,render=noop,dom={tour:noop},canvas={focus:noop},$=()=>canvas;
 const reduce=false,inspect=false,maybeResize=false;
 const s={view:focus?'':'home',focus,selected:focus,book:false,mode:'explore',t,night:0,paused:false,busy:false,exploded:!!expanded,explode:expanded,touring:false,ride:0};
 let orbit=null,journey=null,twilight=null,anim=null,p={...pose},changed=false;
 function standard(v=s.view||'home',e=+s.exploded){return preset(v,area(),e)}
 ${controls('tickRig','view')}
 ${controls('cancelFlight','zoom')}
 ${controls('startTour','dispatch')}
 ${controls('advance','frame')}
 return {s,turn,startTour,advance,current:()=>p}
`);
const solid=model.pick.filter(o=>o.userData.partId!=='horizon'),center=v();
const summary={samples:0,minimum:{},near:{},invalid:0};
function test(tag,label,rig,b){
 const pose=rig.current(),{t,explode}=rig.s;
 frame(t,explode);
 shots.pointCamera(cam,pose,b.ar);summary.samples++;
 const eye=cam.position;
 if(!Number.isFinite(eye.x+eye.y+eye.z+pose.r+pose.h))summary.invalid++;
 const best=summary.minimum[tag];
 let dist=Math.max(.165,best?.distance||9),target=null;
 for(const o of solid){
  const sphere=o.geometry.boundingSphere;
  center.copy(sphere.center).applyMatrix4(o.matrixWorld);
  const radius=sphere.radius*o.matrixWorld.getMaxScaleOnAxis();
  if(center.distanceTo(eye)-radius>dist)continue;
  const d=nearest(o,eye,dist);
  if(d<dist){dist=d;target=o}
 }
 if(!target)return;
 const rec={label,t:rnd(t),explode:rnd(explode),pose:{...pose},ar:rnd(b.ar),eye:eye.toArray().map(x=>rnd(x)),distance:rnd(dist),target:category(target),index:id(target)};
 if(!best||best.distance>dist)summary.minimum[tag]=rec;
 if(dist<.15){
  const key=tag+'-'+label+'-'+rec.target;
  if(!summary.near[key]||summary.near[key].distance>dist)summary.near[key]=rec
 }
}
for(const ar of [16/9,390/844]){
 const b=box(ar);
 for(const expanded of [0,1])for(const {id} of spec.parts){
  frame(0,expanded);
  const p=shots.detail(id,model,box(ar,true)),title=id+'-'+expanded,dt=1/60;
  for(let dx=-240;dx<=240;dx+=20)for(const dy of [-58,0,26,64]){
   const rig=create(shots,model,b,p,id,expanded,0);
   rig.turn(dx,dy);
   for(let i=0;i<38;i++){
    rig.advance(dt);test('widen',title,rig,b)
   }
  }
  for(let q=0;q<8;q++){
   const rig=create(shots,model,b,p,id,expanded,1.5*q);
   rig.turn(-10,0);rig.advance(.62);
   for(let j=0;j<=180;j++){
    rig.turn(2,(j?0:q*9-10));rig.advance(dt);test('freeTurn',title,rig,b)
   }
  }
  for(const begin of [0,8.5,12,17.5,22,26.5,31,34.5]){
   const rig=create(shots,model,b,p,id,expanded,begin);
   rig.startTour();
   for(let i=0;i<123;i++){
    rig.advance(dt);test('departure',title,rig,b)
   }
   rig.advance(33.28);
   for(let i=0;i<125;i++){
    rig.advance(dt);test('arrival',title,rig,b)
   }
  }
 }
}
console.log('control samples',summary.samples,'invalid',summary.invalid,'alerts',Object.keys(summary.near).length,Object.entries(summary.minimum).map(([k,row])=>[k,row.distance,row.target,row.label]));
output('controls.json',summary);
if(summary.invalid||Object.keys(summary.near).length)process.exitCode=1;
