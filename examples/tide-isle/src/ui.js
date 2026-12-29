import {identity,icon as I} from './icons.js';
import {spec} from './load.js';
import {part,namesOf,names,views,observation,goal,result,scenes,act} from './tasks.js';
import {duration} from './camera.js';
const $=id=>document.getElementById(id),text=(id,s)=>{if($(id).textContent!==s)$(id).textContent=s};
const B=(id,label,pic='',cl='',short='',title='')=>'<button id="'+id+'" type="button" class="'+cl+'" aria-label="'+(title||label)+'" title="'+(title||label)+'">'+(pic?I(pic):'')+(short==='icon'?'':'<span>'+label+'</span>')+'</button>';
const iconButton=(id,label,pic,cl='')=>B(id,label,pic,'square '+cl,'icon');
function label(id,pic,txt,only=false){
 const e=$(id);
 const value=pic+'|'+txt;if(e.dataset.key===value)return;
 e.dataset.key=value;e.innerHTML=I(pic)+(only?'':'<span>'+txt+'</span>');e.title=e.ariaLabel=txt
}
const press=(id,on)=>$(id).setAttribute('aria-pressed',String(!!on));
function mount(){
 $('hud').innerHTML=`<header id="titlebar">
 <h1>${identity}<span>潮汐岛</span></h1>
 <nav id="modes" aria-label="探索方式" class="bar">
  ${B('explore','自由探索','wander')}${B('find','找一找','search')}${B('measure','量一量','ruler')}
 </nav>
 <div id="toolbox" class="bar">
  ${B('night','夜景','moon')}${iconButton('pause','暂停动画','pause')}${iconButton('full','全屏','full')}
 </div>
 </header>
 <div id="side" class="bar">
  ${iconButton('plus','放大','plus')}${iconButton('minus','缩小','minus')}<i></i>${iconButton('reset','复位','reset')}
 </div>
 <div id="foot">
  ${B('journey','环岛巡游','train','gold')}
  <nav id="views" class="bar" aria-label="观察视角">${views.map(k=>B(k,names[k],k)).join('')}<i></i>${B('split','拆开看','parts')}</nav>
  ${B('catalog','建筑图鉴','list','bar')}
 </div>
 <aside id="hint">${I('hand')}<span></span></aside>
 <aside id="card" class="paper" aria-live="polite" hidden></aside>
 <aside id="book" class="paper" hidden>
  <div class="row"><h2>建筑图鉴</h2>${iconButton('dismiss','关闭图鉴','close')}</div>
  <p id="bookHint"></p>
  <div class="album">${spec.parts.map((q,i)=>'<button data-mark="'+q.id+'"><img alt="" draggable="false" src="'+portraits[q.id]+'"><span>'+q.name+'</span></button>').join('')}</div>
 </aside>
 <aside id="tour" hidden>
  <div class="travel"><span id="shot"></span><div class="track"><i id="ride"></i><input id="seek" aria-label="巡游进度" type="range" min="0" max="34" step="0.01" value="0"></div>
   ${iconButton('hold','暂停巡游','pause')}${B('end','结束巡游','close')}</div>
 </aside>
 <div id="pins" aria-hidden="true"><div id="pin" hidden></div><svg id="rays"></svg></div>
 <aside id="note" role="status" hidden></aside>
 <div class="sr" id="live" aria-live="polite"></div>`;
}
function meter(label,k,n){
 return '<div class="meter"><span>'+label+' · '+(k+1)+' / '+n+'</span><div>'+Array.from({length:n},(_,i)=>'<b class="'+(i<k?'done':i===k?'now':'')+'"></b>').join('')+'</div></div>'
}
function findCard(s){
 const total=spec.questions.length,q=spec.questions[s.problem],yes=s.verdict==='correct',touched=!!s.verdict;
 const info=touched?'<div class="result '+(yes?'yes':'try')+'"><strong>'+I(yes?'check':'search')+(yes?'找到了，':'再看看 · ')+namesOf(s.attempt)+'</strong><p>'+(yes?q.explanation:q.hint)+'</p></div>':'<p>点建筑作答，也可以从图鉴里选。</p>';
 const act=yes?(s.problem===total-1?B('replay','再找一次','reset','action'):B('next','下一题','next','action')):touched?B('retry','再试一次','reset','action'):B('clue',s.clue?'收起提示':'看提示','search','soft');
 return meter('找一找',s.problem,total)+'<h2>'+q.prompt+'</h2>'+info+(s.clue&&!touched?'<p class="clue">'+q.hint+'</p>':'')+'<div class="row buttons">'+act+(s.problem!==0||touched?B('redoFind','重来','','link'):'')+'</div>'
}
function measureCard(s){
 const o=observation(s.lab),ok=result(s),correct=o.answer===s.prediction;
 const rows=o.options.map(([key,txt])=>'<button data-answer="'+key+'" aria-pressed="'+(s.prediction===key)+'">'+txt+'</button>').join('');
 let html=meter('量一量',s.lab,spec.observations.length)+(ok?'<h2 class="sr">'+o.prompt+'</h2>':'<h2>'+o.prompt+'</h2><div class="choices">'+rows+'</div>');
 let go;
 if(ok){
  const explanation=(correct?o.explanation:'沿着标出来的点和格线，再选一次。')+(o.kind==='distance'?' A 是面包铺，B 是邮局。':o.kind==='depth'?' A 是书屋，B 是邮局。':'');
  html+='<div class="result '+(correct?'yes':'try')+'"><strong>'+I(correct?'check':'ruler')+(correct?'猜对了':'再观察')+' · '+o.value+'</strong><p>'+explanation+'</p></div>';
  if(correct){
   html+='<p class="metric">图上 '+o.flat+' 格 <em></em> 空间直线 '+o.real+' 格</p>';
   go=s.lab===spec.observations.length-1?B('redoLab','再量一次','reset','action'):B('more','下一题','next','action')
  }else go=B('again','重新预测','reset','action')
 }else{
  const hint=!s.prediction?'先猜一猜。我们用房屋主体的中心来量。':s.busy?'镜头正在对齐…':goal(s)?'已经对齐，看看你猜得对不对。':'先合拢小岛，再用'+names[o.view]+'图核对。';
  html+='<p>'+hint+'</p>';
  go=s.prediction&&!s.busy&&!goal(s)?B('align',(s.exploded?'合拢并':'')+'转到'+names[o.view],o.view,'action'):B('verify','核对','ruler','action').replace('<button ','<button '+(s.prediction&&goal(s)?'':'disabled '));
 }
 return html+'<div class="row buttons">'+go+(s.lab||s.prediction?B('redoMeasure','重来','','link'):'')+'</div>'
}
function infoCard(s){
 const p=part(s.selected);
 return '<div class="row"><h2>'+p.name+'</h2>'+iconButton('clear','取消选中','close')+'</div><p>'+p.description+'</p><p id="blocked" class="clue" hidden>中心被挡住了，转动小岛或拆开看。</p><div class="row buttons">'+(s.focus===p.id?B('wide','看全岛','home','action'):B('closeup','凑近看','near','action'))+'</div>'
}
export function ui(s,dispatch,portraitsMap){
 portraits=portraitsMap;
 mount();
 const app=$('app'),panel=$('card');
 const seek=$('seek');
 seek.addEventListener('input',()=>dispatch('seek',+seek.value));
 seek.addEventListener('pointerdown',e=>{seek.setPointerCapture(e.pointerId);dispatch('grip')});
 seek.addEventListener('lostpointercapture',()=>dispatch('release'));
 seek.addEventListener('keydown',e=>{
  const d={ArrowRight:1,ArrowLeft:-1,ArrowUp:3,ArrowDown:-3,PageUp:5,PageDown:-5,Home:-duration,End:duration}[e.key];
  if(d!==undefined){e.preventDefault();e.stopPropagation();dispatch('seek',Math.min(duration,Math.max(0,+seek.value+d)))}
 });
 let lastHTML='',alertID=0;
 function activate(el){
  if(!el||el.disabled)return;
  if(el.dataset.answer)dispatch('predict',el.dataset.answer);
  else if(el.dataset.mark)dispatch('select',el.dataset.mark);
  else dispatch(el.id)
 }
 // After a fling Chromium can suppress the next synthetic click. Complete
 // deliberate taps on pointer-up and discard just their matching compatibility
 // clicks. Keyboard activation still goes through the native click event.
 let finger=null,consumed=null;
 $('hud').addEventListener('pointerdown',e=>{
  consumed=null;
  if(e.pointerType!=='touch'||!e.isPrimary)return;
  const el=e.target.closest('button');
  if(el&&!el.disabled)finger={el,x:e.clientX,y:e.clientY,id:e.pointerId}
 });
 $('hud').addEventListener('pointercancel',()=>{finger=null});
 $('hud').addEventListener('pointerup',e=>{
  const tap=finger;
  if(!tap||tap.id!==e.pointerId||e.pointerType!=='touch')return;
  finger=null;
  const {x,y,el}=tap;
  if(Math.hypot(x-e.clientX,y-e.clientY)>9||!el.contains(document.elementFromPoint(e.clientX,e.clientY)))return;
  consumed={x:e.clientX,y:e.clientY,t:performance.now()};
  activate(el)
 });
 $('hud').addEventListener('click',e=>{
  if(consumed&&e.detail>0&&performance.now()-consumed.t<550&&Math.hypot(e.clientX-consumed.x,e.clientY-consumed.y)<15){
   consumed=null;e.preventDefault();return
  }
  activate(e.target.closest('button'))
 });
 function update(){
  app.dataset.mode=s.mode;app.classList.toggle('picked',!!s.selected);app.classList.toggle('answer',result(s));app.classList.toggle('night',s.dark);
  app.classList.toggle('touring',s.touring);
  app.classList.toggle('opened',s.book);
  for(const id of ['explore','find','measure'])press(id,s.mode===id);
  for(const v of views)press(v,s.view===v);
  label('night',s.dark?'sun':'moon',s.dark?'白天':'夜景');press('night',s.dark);
  label('pause',s.paused?'play':'pause',s.paused?'继续动画':'暂停动画',true);
  label('hold',s.paused?'play':'pause',s.paused?'继续巡游':'暂停巡游',true);
  label('full',document.fullscreenElement?'shrink':'full',document.fullscreenElement?'退出全屏':'全屏',true);
  if(!document.fullscreenEnabled)$('full').hidden=true;
  label('split',s.exploded?'join':'parts',s.exploded?'合起来':'拆开看');press('split',s.exploded);
  press('catalog',s.book);$('catalog').setAttribute('aria-expanded',String(s.book));
  $('journey').hidden=s.mode!=='explore';$('tour').hidden=!s.touring;
  $('hint').hidden=!s.hint||s.mode!=='explore'||s.selected||s.book||s.touring;
  $('hint').querySelector('span').textContent=matchMedia('(pointer:coarse)').matches?'拖动旋转 · 双指缩放 · 点建筑看细节':'拖动旋转 · 滚轮缩放 · 点建筑看细节';
  $('book').hidden=!s.book||s.touring;
  text('bookHint',s.mode==='find'&&s.verdict!=='correct'?'点选一座建筑作答':'选一座建筑，看看它在哪里。');
  for(const btn of $('book').querySelectorAll('[data-mark]'))btn.setAttribute('aria-pressed',String(btn.dataset.mark===s.selected));
  const body=s.mode==='find'?findCard(s):s.mode==='measure'?measureCard(s):s.selected?infoCard(s):'';
  panel.hidden=!body||s.touring;
  if(lastHTML!==body){
   const old=document.activeElement,inCard=panel.contains(old);
   lastHTML=body;panel.innerHTML=body;panel.scrollTop=0;
   if(inCard){
    const pick=old.id?$(old.id):panel.querySelector('[data-answer="'+old.dataset.answer+'"]');
    (pick||panel.querySelector('button:not([disabled])')||$('stage')).focus({preventScroll:true})
   }
  }
  if(s.selected)text('pin',namesOf(s.selected));
  if(s.touring)tour()
 }
 function tour(){
  text('shot',scenes[act(s.ride)]);
  if(!s.grip&&Math.abs(+seek.value-s.ride)>.009)seek.value=s.ride;
  seek.setAttribute('aria-valuetext',scenes[act(s.ride)]+'，第 '+Math.floor(s.ride)+' 秒');
  $('ride').style.transform='scaleX('+Math.min(1,s.ride/duration)+')'
 }
 function note(msg,ms=2050){
  clearTimeout(alertID);text('note',msg);$('note').hidden=false;
  alertID=setTimeout(()=>{$('note').hidden=true},ms)
 }
 function announce(msg){text('live',msg)}
 return {update,tour,note,announce}
}
let portraits={};
