const $=id=>document.getElementById(id),keys=['cat','screen'];
const media=matchMedia('(max-width:700px) and (orientation:portrait), (max-width:579px), (max-width:700px) and (min-height:501px)'),reduce=matchMedia('(prefers-reduced-motion:reduce)');
const origin=Object.fromEntries(keys.map(k=>[k,WORK.ranges[k][1]]));
const heightOf=s=>WORK.height*s.screen/s.cat;
const fmt=n=>String(Math.round((n+Number.EPSILON)*100)/100);
const fixedNames={cat:'纸猫',screen:'光屏',height:'影子'};
let state={...origin},saved={...origin},q=0,first=true,drag=null,timer=0;
const clamp=(n,k)=>Math.max(WORK.ranges[k][0],Math.min(WORK.ranges[k][2],Math.round(n)));
const same=(a,b)=>a&&b&&keys.every(k=>a[k]===b[k]);
function reading(k,v,initial){
 $(k+'Value').textContent=fmt(v);
 const diff=$(k+'Diff');diff.replaceChildren();
 if(!saved){diff.textContent='还没有对照';return}
 const d=v-initial,em=document.createElement('em');
 em.textContent=Math.abs(d)<1e-9?'不变':(d>0?'+':'−')+fmt(Math.abs(d))+' cm';
 diff.append('原 '+fmt(initial)+' cm',em);
}
function note(){
 const plan=WORK.investigations[q];
 if(!saved)return '把这一刻记作对照，再移动纸猫或光屏。';
 const changes=keys.filter(k=>state[k]!==saved[k]);
 if(changes.length===2)return '两段距离都变了，不能单独判断哪一项的影响。回到对照，只改一项试试。';
 if(!changes.length)return plan.change==='cat'?'保持光屏不动，左右拖动纸猫，留意猫耳和脚尖。':'保持纸猫不动，拖动光屏，看看影高会不会变。';
 const key=changes[0],d=heightOf(state)-heightOf(saved);
 if(same(saved,origin)&&key===plan.change&&state[key]===plan.to)return plan.reflect;
 const delta='影子比对照'+(d>0?'高了':'矮了')+fmt(Math.abs(d))+' cm。';
 return (key==='cat'?'灯到光屏的距离没变，':'灯到纸猫的距离没变，')+delta+(key===plan.change?'看虚线，换个方向再试试。':'要验证猜想，请回到对照再移动'+fixedNames[plan.change]+'。');
}
function render(){
 const plan=WORK.investigations[q];
 $('lead').textContent=plan.lead;$('question').firstChild.nodeValue=q?'上个问题':'换个问题';
 drawScene(state,saved,first?plan.change:null,media.matches);
 for(const key of keys){
   const [min,,max]=WORK.ranges[key],n=state[key],handle=$(key+'Handle');
   for(const [k,v] of [['min',min],['max',max],['now',n]])handle.setAttribute('aria-value'+k,v);
   reading(key,n,saved?.[key]);$(key+'Minus').disabled=n===min;$(key+'Plus').disabled=n===max;
 }
 const h=heightOf(state);reading('height',h,saved?heightOf(saved):0);
 $('demo').textContent=timer?'停止演示':'看演示';$('save').textContent=saved?'更新对照':'记作对照';
 $('restore').disabled=!saved||same(saved,state);$('clear').disabled=!saved;
 $('note').textContent=note();
 $('formula').textContent=`${WORK.height} × ${state.screen} ÷ ${state.cat} ${Math.abs(h-Number(fmt(h)))<1e-9?'＝':'≈'} ${fmt(h)} cm`;
}
function stop(){if(timer)clearInterval(timer);timer=0}
function change(key,n){
 stop();state[key]=clamp(n,key);first=false;render()
}
function release(cancel=false){
 if(!drag)return;
 const {id,key,previous,wasFirst}=drag;drag=null;
 if($('diagram').hasPointerCapture(id))$('diagram').releasePointerCapture(id);
 if(cancel){state[key]=previous;first=wasFirst;render()}
}
function reset(index){stop();release();q=index;state={...origin};saved={...origin};first=true;render()}
function create(){
 release();createScene(media.matches);
 $('diagram').querySelectorAll('[role=slider]').forEach(handle=>{
   const key=handle.dataset.handle;
   handle.addEventListener('keydown',e=>{
      const d=({ArrowLeft:-1,ArrowRight:1,ArrowUp:1,ArrowDown:-1,Home:-100,End:100})[e.key];
      if(!d||drag)return;e.preventDefault();change(key,state[key]+d);
   });
 });
 render();
}
$('diagram').addEventListener('pointerdown',e=>{
 const key=e.target.closest('[data-handle]')?.dataset.handle;
 if(!key||!e.isPrimary||e.button!==0||drag)return;
 e.preventDefault();stop();
 drag={id:e.pointerId,key,previous:state[key],wasFirst:first,x:e.clientX,units:$('diagram').getScreenCTM().a*K};
 $('diagram').setPointerCapture(e.pointerId);$(key+'Handle').focus({preventScroll:true});render();
});
$('diagram').addEventListener('pointermove',e=>{
 if(drag&&e.pointerId===drag.id)change(drag.key,drag.previous+(e.clientX-drag.x)/drag.units);
});
for(const type of ['pointerup','pointercancel','lostpointercapture'])$('diagram').addEventListener(type,e=>{if(drag&&e.pointerId===drag.id)release(type!=='pointerup')});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&drag)release(true)});
window.addEventListener('blur',()=>{if(drag)release(true)});
for(const k of keys)for(const [id,d]of [['Minus',-1],['Plus',1]])$(k+id).onclick=()=>{release();change(k,state[k]+d)};
$('reset').onclick=()=>reset(0);
$('question').onclick=()=>reset(1-q);
$('save').onclick=()=>{stop();release();saved={...state};render();$('note').textContent='已固定这一刻。再移动一项，虚线会留下原来的位置和影高。'};
$('restore').onclick=()=>{stop();release();if(saved)state={...saved};first=true;render()};
$('clear').onclick=()=>{stop();release();saved=null;render()};
$('why').onclick=()=>{stop();release();render();$('info').showModal()};
$('demo').onclick=()=>{
 if(timer){stop();render();return}
 reset(q);first=false;const {change:key,to}=WORK.investigations[q];
 if(reduce.matches){change(key,to);return}
 timer=setInterval(()=>{
   state[key]+=Math.sign(to-state[key]);
   if(state[key]===to)stop();
   render();
 },235);render();
};
media.addEventListener('change',create);create();
