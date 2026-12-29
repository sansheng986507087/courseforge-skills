import * as T from 'three';
import {unpack,spec} from './load.js';
import {webgl} from './render.js';
import {software} from './software.js';
import {pointCamera,preset,tourShot,detail,sunPhase,duration,clamp,between,ease,lerp,wrap} from './camera.js';
import {names,views,goal,result,observation,part} from './tasks.js';
import {ui} from './ui.js';
import {overlay} from './overlay.js';
import faces from './portraits.json';

const $=id=>document.getElementById(id);
const inspect=location.search.includes('inspect'),reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile=()=>matchMedia('(max-width:700px) and (min-height:541px), (max-width:850px) and (min-aspect-ratio:1/4) and (max-aspect-ratio:4/5)').matches;
async function run(){
 const canvas=$('stage');
 const gl=canvas.getContext('webgl2',{antialias:true,alpha:false,powerPreference:'high-performance'});
 const fx=gl?webgl(canvas,gl):software(canvas),model=await unpack(fx.material),cam=new T.Camera();
 fx.use(model);
 const timer=new T.Timer();timer.connect(document);
 const s={
  t:0,night:0,dark:false,mode:'explore',paused:reduce,exploded:false,explode:0,selected:'',book:false,focus:'',touring:false,ride:0,busy:false,view:'home',
  problem:0,verdict:'',attempt:'',clue:false,lab:0,prediction:'',checked:false,hint:true,precise:inspect
 };
 let w=innerWidth,h=innerHeight,ar=w/h,p=null,anim=null,twilight=null,journey=null,orbit=null;
 let changed=true,forcePins=true,maybeResize=false,quality=1,slow=0,frames=0,seconds=0,hintClock=0;
 const dom=ui(s,dispatch,faces),look=overlay(s,model,cam);
 function area(blank=false){
  const phone=mobile(),panel=!blank&&s.mode!=='explore';
  // Match the usable stage, keeping the geometry untouched under the overlay.
  const width=panel&&!phone?(h<=540?263:Math.min(344,Math.max(260,w*.23))+26):0;
  const padding=panel&&!phone&&w<=1024?55:0;
  const small=phone&&h<=760,withCard=panel||s.selected&&!blank;
  const padY=phone?(withCard?(panel?(small?.348:.257):(small?.305:.205)):.045):0;
  const safeH=phone?clamp((h-(withCard?small?356:444:243))/h,.34,.78):1;
  return {ar:(w-width-padding)/h,sx:(width-padding)/w,sy:padY,mobile:phone,safeH}
 }
 function standard(v=s.view||'home',expanded=+s.exploded){return preset(v,area(),expanded)}
 function notice(){s.hint=false;$('hint').hidden=true}
 function dirty(force=true){changed=true;forcePins=forcePins||force}
 function refresh(){dom.update();dirty()}
 function size(){
  w=innerWidth;h=innerHeight;ar=w/h;
  const pixelBudget=inspect?1:Math.min(devicePixelRatio||1,2.5,Math.sqrt(3600000/(w*h)));
  fx.size(w,h,pixelBudget*quality);
 }
 function resize(){
  const last=p,oldAR=area().ar;
  size();
  if(journey){
   journey.initial=standard('home',0);journey.saved.pose=journey.initial;journey.saved.view='home';journey.saved.focus='';
   p=tourShot(journey.begin,Math.max(0,s.ride),journey.initial,ar)
  }else{
   anim=null;s.busy=false;s.explode=+s.exploded;
   model.move(s.t,s.explode);
   if(s.focus)p=detail(s.focus,model,area());
   else if(s.view)p=standard();
   else p={...last,h:last.h*Math.min(1,oldAR)/Math.min(1,area().ar),shiftX:area().sx,shiftY:area().sy};
  }
  maybeResize=false;refresh()
 }
 function go(dest,secs=.86,loft=0){
  orbit=null;
  const from={...p},ex0=s.explode;
  anim={from,dest,at:0,secs:reduce?.001:secs,loft,ex0,ex1:+s.exploded};
  s.busy=true;s.checked=false;
  if(reduce||inspect){anim.at=anim.secs;tickRig(0)}
  refresh()
 }
 function tickRig(delta){
  if(!anim)return false;
  anim.at+=delta;const u=ease(anim.at/anim.secs);
  p=between(anim.from,anim.dest,u,anim.loft);s.explode=lerp(anim.ex0,anim.ex1,u);
  if(u>=1){p=anim.dest;s.explode=anim.ex1;anim=null;s.busy=false;refresh()}
  return true
 }
 function view(key){
  s.focus='';s.view=key;
  const dest=standard(key);
  go(dest,key==='top'||p.pitch>80?.98:.81,Math.min(8,Math.abs(wrap(p.yaw,dest.yaw)-p.yaw)*.071)*(1-p.map))
 }
 function cancelFlight(){
  orbit=null;
  if(anim){s.explode=+s.exploded;s.busy=false;anim=null}
 }
 function widenFocus(){
  // Lift the orbit before turning into a neighbouring roof.
  if(!orbit){
   const dest={...p,r:18.2,h:Math.max(p.h,5.88),pitch:Math.max(p.pitch,36)};
   orbit={start:{...p},dest,elapsed:0};
  }
 }
 function tickOrbit(dt){
  if(!orbit)return;
  orbit.elapsed+=dt;const k=ease(orbit.elapsed/.58);
  p=between(orbit.start,orbit.dest,k,6);p.yaw=lerp(orbit.start.yaw,orbit.dest.yaw,ease((k-.42)/.58));
  if(k===1){p=orbit.dest;orbit=null}
  dirty(false)
 }
 function manual(){
  s.checked=false;s.view='';s.focus='';s.book=false;
  cancelFlight();
  p.map=0;p.r=Math.min(p.r,22);p.pitch=clamp(p.pitch,2.3,89.9);
  refresh()
 }
 function turn(dx,dy){
  if(s.touring)exitTour(true);
  if(s.focus&&!s.busy){
   if(p.r<16||orbit){
    widenFocus();orbit.dest.yaw+=dx;orbit.dest.pitch=clamp(orbit.dest.pitch+dy,32,85);tickOrbit(reduce||inspect?.6:0);
   }else{
    p.yaw=wrap(0,p.yaw+dx);p.pitch=clamp(p.pitch+dy,27,86)
   }
   notice();dirty(false);return
  }
  if(p.r<15){
   const oldYaw=p.yaw;p=standard('home');p.yaw=oldYaw
  }
  if(s.view||s.focus||s.busy||s.book||s.checked)manual();
  p.yaw=wrap(0,p.yaw+dx);p.pitch=clamp(p.pitch+dy,2.3,89.9);
  p.shiftY=area().sy;
  notice();dirty(false)
 }
 function zoom(factor){
  if(s.touring||s.busy)return;
  const min=Math.max(1.25,2.49/area().ar),max=Math.max(29,34/area().ar);
  p.h=clamp(p.h*factor,min,max);if(orbit)orbit.dest.h=p.h;notice();dirty()
 }
 function choose(id){
  if(!id||!part(id)){
   if(s.selected){s.selected='';s.book=false;if(s.focus||mobile())view(s.view||'home');else refresh()}
   return
  }
  const oldFocus=s.focus;
  s.book=false;s.selected=id;s.focus=oldFocus===id?id:'';
  if(s.mode==='find'&&s.verdict!=='correct'){
   const q=spec.questions[s.problem];
   s.attempt=id;s.clue=false;s.verdict=id===q.answer?'correct':'wrong';
   dom.announce(s.verdict==='correct'?'找到了！'+q.explanation:q.hint)
  }else dom.announce(part(id).name+'。'+part(id).description);
  if(s.mode==='explore'&&oldFocus&&oldFocus!==id){s.focus=id;s.view='';go(detail(id,model,area()),1,12)}
  else if(s.mode==='explore'&&mobile()&&s.view)p.shiftY=area().sy;
  refresh()
 }
 function setMode(id){
  if(s.mode===id){s.book=false;refresh();return}
  s.mode=id;s.book=false;s.selected='';s.focus='';s.checked=false;
  if(id==='find')view(s.problem===0?'front':s.problem===1?'top':'right');
  else view('home');
 }
 function reset(){
  s.book=false;s.selected='';s.exploded=false;s.checked=false;s.focus='';
  view('home');dom.announce('已复位，保留答题进度')
 }
 function setTime(){
  s.dark=!s.dark;
  twilight={start:s.night,end:+s.dark,dt:0,d:reduce||inspect?.001:1.62};
  if(inspect||reduce){s.night=twilight.end;twilight=null}
  refresh()
 }
 function startTour(){
  if(s.touring||s.mode!=='explore')return;
  const saved={pose:p,view:s.view,focus:s.focus,selected:s.selected,paused:s.paused,exploded:s.exploded};
  if(anim)saved.pose=anim.dest;
  cancelFlight();twilight=null;
  s.book=false;s.touring=true;s.ride=0;s.grip=false;s.paused=false;
  const initial=preset('home',area(true),0);
  const pre=saved.exploded||saved.focus||s.view!=='home'||Math.abs(saved.pose.h-initial.h)>.1?1.68:0;
  journey={initial,departure:p,pre,begin:s.t+pre,night:s.night,saved};
  s.selected='';s.exploded=false;s.focus='';s.checked=false;
  refresh();$('hold').focus({preventScroll:true})
 }
 function exitTour(keep=false){
  if(!journey)return;
  const {saved}=journey;
  s.touring=false;s.grip=false;s.paused=saved.paused;
  if(keep){
   s.exploded=false;s.explode=0;s.view='';s.focus='';s.selected='';s.dark=s.night>.49;
   twilight={start:s.night,end:+s.dark,d:.72,dt:0}
  }else{
   s.night=+s.dark;s.view=saved.view;s.exploded=saved.exploded;s.selected=saved.selected;s.focus=saved.focus;
   p=saved.pose;s.explode=+s.exploded
  }
  journey=null;refresh();canvas.focus({preventScroll:true})
 }
 function dispatch(id,arg){
  notice();
  if(s.touring&&!['hold','pause','end','full','seek','grip','release'].includes(id))return;
  if(views.includes(id)){s.book=false;view(id);return}
  switch(id){
   case 'explore':case 'find':case 'measure':setMode(id);return;
   case 'night':setTime();return;
   case 'pause':case 'hold':s.paused=!s.paused;dom.announce(s.paused?'动画已暂停':'动画继续');break;
   case 'full':{
    const request=document.fullscreenElement?document.exitFullscreen():$('app').requestFullscreen?.();
    request?.catch(()=>dom.note('浏览器没有开启全屏，请用窗口全屏键。'));break
   }
   case 'plus':zoom(.807);break;
   case 'minus':zoom(1/.807);break;
   case 'reset':reset();return;
   case 'split':{
    s.exploded=!s.exploded;s.checked=false;s.focus='';s.book=false;
    const dest=standard(s.view||'home');
    if(!s.view){dest.yaw=p.yaw;dest.pitch=clamp(p.pitch,12,86)}
    go(dest,1.08);return
   }
   case 'catalog':s.book=!s.book;break;
   case 'dismiss':s.book=false;$('catalog').focus({preventScroll:true});break;
   case 'clear':s.selected='';if(s.focus||mobile()){view(s.view||'home');return}break;
   case 'closeup':if(s.selected){s.focus=s.selected;s.view='';s.book=false;go(detail(s.selected,model,area()),1.16,7)}return;
   case 'wide':view('home');return;
   case 'journey':startTour();return;
   case 'grip':s.grip=true;return;
   case 'release':s.grip=false;return;
   case 'seek':
    if(!journey)return;
    s.ride=clamp(arg,0,duration);
    s.t=journey.begin+s.ride;
    s.explode=0;p=tourShot(journey.begin,s.ride,journey.initial,ar);
    s.night=sunPhase(journey.night,s.ride);dom.tour();dirty();return;
   case 'end':exitTour();return;
   case 'select':choose(arg);return;
   case 'clue':s.clue=!s.clue;break;
   case 'retry':s.verdict='';s.attempt='';s.selected='';s.clue=true;break;
   case 'next':case 'redoFind':case 'replay':
    s.problem=id==='next'?(s.problem+1)%spec.questions.length:0;
    s.verdict='';s.attempt='';s.selected='';s.clue=false;s.book=false;
    view(['front','top','right'][s.problem]);return;
   case 'predict':s.prediction=arg;s.checked=false;s.selected='';s.book=false;break;
   case 'align':
    s.exploded=false;s.book=false;s.selected='';view(observation(s.lab).view);return;
   case 'verify':
    if(goal(s)&&s.prediction){s.checked=true;s.selected=''}
    break;
   case 'again':s.checked=false;s.prediction='';break;
   case 'more':case 'redoMeasure':case 'redoLab':
    s.lab=id==='more'?(s.lab+1)%spec.observations.length:0;
    s.checked=false;s.prediction='';s.selected='';s.book=false;
    if(id!=='more'||s.lab===2)view('home');
    break;
  }
  refresh()
 }
 const pointers=new Map();let drag=0,pinch=0,hadPinch=false,started=false;
 const pinchLength=()=>{const [u,v]=Array.from(pointers.values());return Math.hypot(u.x-v.x,u.y-v.y)};
 canvas.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  notice();canvas.setPointerCapture(e.pointerId);
  if(!pointers.size){drag=0;hadPinch=false;started=s.book}
  if(s.book){s.book=false;refresh()}
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===2){pinch=pinchLength();hadPinch=true}
 });
 canvas.addEventListener('pointermove',e=>{
  const prev=pointers.get(e.pointerId);if(!prev)return;
  const dx=e.clientX-prev.x,dy=e.clientY-prev.y;
  prev.x=e.clientX;prev.y=e.clientY;
  if(pointers.size>=2){
   const len=pinchLength();if(pinch>4&&len>5)zoom(pinch/len);pinch=len;return
  }
  drag+=Math.hypot(dx,dy);
  if(drag>4){const speed=clamp(244/Math.min(w,h),.15,.46);turn(-dx*speed,dy*speed*.82)}
 });
 function drop(e){
  if(!pointers.has(e.pointerId))return;
  pointers.delete(e.pointerId);
  if(e.type!=='pointerup'||drag>4||hadPinch||started||s.touring||s.busy)return;
  const hit=look.pickAt(e.clientX,e.clientY);
  if(hit==='train'&&s.mode==='explore'){startTour();return}
  const id=part(hit)?hit:'';
  choose(id);
 }
 for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,drop);
 canvas.addEventListener('wheel',e=>{
  e.preventDefault();zoom(Math.exp(clamp(e.deltaY*(e.deltaMode===1?.032:.00117),-.4,.4)))
 },{passive:false});
 document.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey)return;
  const k=e.key.toLowerCase();
  if(k==='escape'){
   if(s.touring)exitTour();
   else if(s.book)dispatch('dismiss');
   else if(s.selected)dispatch('clear');
   return
  }
  if(k===' '&&e.target.closest('button'))return;
  const dirs={arrowleft:[-10,0],arrowright:[10,0],arrowup:[0,7],arrowdown:[0,-7]};
  if(dirs[k]){e.preventDefault();turn(...dirs[k]);return}
  const code=({'+':'plus','=':'plus','-':'minus','_':'minus',' ':'pause',n:'night',t:'journey',r:'reset',e:'split',g:'catalog',f:'full',q:'find',m:'measure',a:'explore',1:'home',2:'front',3:'right',4:'top',5:'back'})[k];
  if(code){e.preventDefault();dispatch(code)}
 });
 function render(){
  pointCamera(cam,p,ar);s.map=p.map;
  model.move(s.t,s.explode);
  const narrow=clamp((1.35-ar)/.52);
  for(const o of model.movers){
   const data=o.userData;
   if(data.mover==='air'){
    if(data.a===.21){
     o.position.x+=.96+1.29*narrow;o.position.y+=-.42+2.96*narrow;
     o.position.z-=.37+2.26*narrow;
    }else if(data.a===1.74){
     o.position.x-=.42+3.68*narrow;o.position.y+=.22+3.71*narrow;
     o.position.z-=.92*narrow
    }
   }
  }
  model.world.updateMatrixWorld(true);
  model.layers.get('horizon').visible=p.map<.72;
  fx.render(cam,s);look.update(forcePins);
  changed=false;forcePins=false
 }
 function advance(dt){
  if(maybeResize)resize();
  if(s.hint&&(hintClock+=dt)>6.75)notice();
  if(tickRig(dt))dirty(false);
  tickOrbit(dt);
  if(twilight){
   twilight.dt+=dt;const u=ease(twilight.dt/twilight.d);
   s.night=lerp(twilight.start,twilight.end,u);
   if(u>=1)twilight=null;dirty(false)
  }
  if(!s.paused&&!s.grip){
   s.t+=dt;
   if(journey){
    const z=s.t-journey.begin;
    s.ride=clamp(z,0,duration);
    const {begin,initial,departure,pre,night,saved}=journey;
    s.night=sunPhase(night,s.ride);
    if(z<0||z>duration&&pre){
     const u=ease(z<0?1+z/pre:1-(z-duration)/pre);
     p=between(z<0?departure:saved.pose,initial,u,13);
     s.explode=saved.exploded?1-u:0
    }else{
     p=tourShot(begin,s.ride,initial,ar);s.explode=0
    }
    dom.tour();if(z>=duration+pre)exitTour()
   }
   dirty(false)
  }
  if(changed)render()
 }
 function frame(){
  timer.update();const raw=timer.getDelta();
  if(document.hidden||inspect)return;
  const dt=Math.min(.1,raw);
  if(fx.kind==='webgl2'&&!s.paused&&raw>.001&&raw<.35){
   seconds+=raw;frames++;
   if(seconds>=2.65){
    const hz=frames/seconds;frames=0;seconds=0;
    if(hz<29&&quality>.64){quality=Math.max(.63,quality*.84);size()}
    else if(hz>54&&quality<1&&++slow>=4){quality=Math.min(1,quality/.84);size();slow=0}
   }
  }
  advance(dt)
 }
 addEventListener('resize',()=>{maybeResize=true;if(inspect)advance(0)});
 document.addEventListener('fullscreenchange',()=>{maybeResize=true;refresh()});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){timer.reset();dirty()}});
 size();p=standard();refresh();render();
 $('loading').remove();document.body.dataset.ready=fx.kind;
 const probe={
  render(params={}){
   if('t' in params)s.t=params.t;
   if('night' in params){s.night=params.night;s.dark=s.night>.5}
   if('explode' in params){s.explode=params.explode;s.exploded=!!s.explode}
   if(params.tour!=null){
    s.t=(params.begin||0)+params.tour;s.night=sunPhase(params.dark||0,params.tour);
    p=tourShot(params.begin||0,params.tour,preset('home',area(true)),ar);
    s.ride=params.tour;s.touring=!!params.hudTour
   }else{
    if(!params.keep){
     s.touring=false;s.view=params.view||'home';p=standard(s.view)
    }
    if(params.detail)p=detail(params.detail,model,area());
    if(params.pose)Object.assign(p,params.pose);
   }
   if(params.hud!==undefined)$('hud').style.display=params.hud?'':'none';
   refresh();render();return {t:s.t,...p};
  },
  dispatch(id,arg){dispatch(id,arg);advance(0)},step(dt){advance(dt)},
  state:()=>({...s,pose:p,ready:goal(s),readout:result(s),kind:fx.kind}),
  model,cam,fx,...look
 };
 if(inspect||location.search.includes('audit'))window.__isle=probe;
 if(!inspect){
  if(fx.renderer)fx.renderer.setAnimationLoop(frame);
  else requestAnimationFrame(function loop(){frame();requestAnimationFrame(loop)})
 }
}
run().catch(e=>{if($('loading'))$('loading').textContent='打开失败 · '+e.message;console.error(e.stack)})
