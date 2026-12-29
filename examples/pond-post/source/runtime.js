const $=id=>document.getElementById(id);
const media=matchMedia('(max-width:700px) and (orientation:portrait),(max-width:579px),(min-width:701px) and (max-aspect-ratio:4/5)');
const reduced=matchMedia('(prefers-reduced-motion:reduce)');
const main=document.querySelector('main'),lake=$('lake');
let levelIndex=0,route=[],layout,phase='ready',archive=[],locked=false,frame=0,token=0,press=null,hints=0;
const level=()=>WORK.levels[levelIndex];
const selected=(path=route)=>path.map((r,c)=>level().cols[c][r]);
const total=(path=route)=>selected(path).reduce((x,y)=>x+y,0);
const remaining=(path=route)=>level().target-total(path);
function choices(path){
 if(path.length===level().cols.length)return [];
 return path.length?level().edges[path.length-1][path.at(-1)]:level().cols[0].map((_,i)=>i);
}
function completions(path){
 if(path.length===level().cols.length)return [path];
 return choices(path).flatMap(r=>completions([...path,r]))
}
function solve(path){
 return completions(path).filter(path=>remaining(path)===0);
}
function inspect(){
 if(route.length===level().cols.length&&remaining()===0)return 'won';
 if(!solve(route).length)return 'dead';
 return 'ready';
}
function advice(){
 const n=level().cols.length-route.length,d=remaining();
 if(phase==='won')return levelIndex===2?'三封信都送到了！回看每封信的邮票是怎么凑齐的。':'邮票正好，信送到啦！可以换条路再试，也可以去下一关。';
 if(phase==='dead'){
   if(d<0)return `多了 ${-d} 枚，退一步换片荷叶吧。`;
   if(!n)return `已经到最后一排，还少 ${d} 枚。退一步再试。`;
   if(!d)return `现在就凑够了，可还得跳 ${n} 排。退一步，给后面留几枚。`;
   const amounts=[...new Set(completions(route).map(r=>total(r)-total()))].sort((a,b)=>a-b);
   if(amounts[0]>d)return `只差 ${d} 枚，后面最少还要加 ${amounts[0]} 枚。退一步换条路。`;
   if(amounts.at(-1)<d)return `还差 ${d} 枚，后面最多只能加 ${amounts.at(-1)} 枚。退一步换条路。`;
   return `还差 ${d} 枚，沿线只能再凑 ${amounts.join('、')} 枚。退一步再试。`;
 }
 if(!route.length){
   const dir=layout.m?'向下':'向右';
   return levelIndex===0?`点白圈里的荷叶，沿线${dir}跳。每排选一片，凑齐邮票就能送信。`:levelIndex===1?`这次有些荷叶之间没有连线。沿线${dir}跳，每排选一片。`:`最后一封信要经过四排荷叶。先看清连线，再决定从哪里出发。`;
 }
 return n===1?`还差 ${d} 枚。最后一排，哪个数字正合适？`:`还差 ${d} 枚，要分 ${n} 跳凑齐。看看下一片能连到哪里。`;
}
function setMessage(s){$('message').textContent=s}
function ui(msg){
 const lv=level(),left=remaining(),won=phase==='won';
 main.dataset.phase=phase;
 $('chapter').textContent=`第 ${levelIndex+1} 关 · ${lv.name}`;
 $('aim').innerHTML=`凑齐 <strong>${lv.target}</strong> 枚邮票`;
 $('math').textContent=`已收 ${total()} 枚 · ${left>0?'还差 '+left+' 枚':left<0?'多了 '+(-left)+' 枚':'刚刚好'}`;
 $('count').textContent=`已跳 ${route.length} / ${lv.cols.length} 排`;
 $('equation').textContent=route.length===1?'首跳收集 '+total()+' 枚':route.length?selected().join(' + ')+' = '+total():Array(lv.cols.length).fill('□').join(' + ')+' = '+level().target;
 $('undo').disabled=!route.length||won||locked;
 $('undo').hidden=won;$('hint').hidden=won;$('hint').disabled=locked;
 $('next').hidden=!won;$('next').disabled=locked;
 $('next').textContent=levelIndex===2?'看送信记录':'下一关 →';
 $('again').textContent='';$('again').append(iconAgain.cloneNode(true),won?'换条路':'重试本关');
 setMessage(msg||advice())
}
const iconAgain=$('again').querySelector('svg').cloneNode(true);
const here=(r=route)=>r.length?layout.columns[r.length-1][r.at(-1)]:layout.start;
function decorate(){
 const {w,h,m,box,start}=layout;
 document.body.dataset.chapter=levelIndex;
 lake.setAttribute('viewBox',`0 0 ${w} ${h}`);
 lake.innerHTML=definitions(pondPalettes[levelIndex])+scenery(w,h,levelIndex,m)+
 `<g id="links" aria-hidden="true"></g>
 <g transform="translate(${start.x} ${start.y}) scale(${m?1.04:1.21})" aria-hidden="true">
 <use href="#ripple"/><use href="#leaf"/>
 </g>
 <g id="destination"></g><g id="tiles"></g><g id="splashes" pointer-events="none"></g>${frog()}<g id="letter" pointer-events="none"></g>`;
}
function ridingScale(){return layout.m?(levelIndex===2?.67:.73):levelIndex===0?.82:.735}
function render(focusId){
 const {columns,start,box,landing,m}=layout;
 const won=phase==='won',available=phase==='ready'?choices(route):[];
 const lines=[];
 for(let c=0;c<columns.length;c++){
   const prev=c===0?[start]:columns[c-1];
   for(let i=0;i<prev.length;i++){
     const targets=c===0?columns[0].map((_,i)=>i):level().edges[c-1][i];
     for(const r of targets){
       const onBranch=c===0||route[c-1]===i;
       lines.push({a:prev[i],b:columns[c][r],state:onBranch&&route[c]===r?'used':onBranch&&c===route.length&&available.includes(r)?'active':'rest'})
     }
   }
 }
 columns.at(-1).forEach(p=>lines.push({a:p,b:landing,state:won&&route.at(-1)===p.r?'used':'rest'}));
 const order={rest:0,active:1,used:2};
 $('links').innerHTML=lines.sort((a,b)=>order[a.state]-order[b.state]).map(e=>trace(e.a,e.b,e.state)).join('');
 $('destination').innerHTML=mailbox(box.x,box.y,m,won)+`<g transform="translate(${landing.x} ${landing.y}) scale(.83)"><use href="#ripple"/><use href="#leaf"/></g>`;
 $('tiles').innerHTML=columns.flat().map(p=>pad(p,!won&&p.c===route.length-1&&p.r===route[p.c],route[p.c]===p.r,route.length===p.c&&available.includes(p.r),m)).join('');
 $('letter').innerHTML='';$('splashes').innerHTML='';
 $('heldMail').style.display=won?'none':'';
 pose(won?landing:here(),won?.78:route.length?ridingScale():(m?.87:1.15));
 if(focusId&&$(focusId))$(focusId).focus({preventScroll:true});
 ui();
}
function pose({x,y},s,angle=0,bend=0,leap=0){
 $('frog').setAttribute('transform',`translate(${x} ${y+5}) rotate(${angle}) scale(${s})`);
 $('body').setAttribute('transform',`scale(${1+bend*.1} ${1-bend*.16})`);
 $('legs').setAttribute('transform',`translate(0 ${leap*6}) scale(1 ${1+leap*.16})`);
 $('head').setAttribute('transform',`translate(0 ${-leap*3}) rotate(${leap*-3} 0 -60)`);
}
function abort(){
 token++;cancelAnimationFrame(frame);frame=0;locked=false;cancelPress();
}
function flight(from,to,fromScale,toScale,done,delivery=false){
 const serial=++token;
 const start=performance.now(),duration=delivery?475:420;
 locked=true;ui(delivery?'邮票凑齐了，去投信！':'小蛙起跳啦！');
 if(reduced.matches){locked=false;done();return}
 function animate(tm){
   if(serial!==token)return;
   const t=Math.min(1,Math.max(0,(tm-start)/duration)),p=Math.max(0,Math.min(1,(t-.12)/.76)),z=4*p*(1-p);
   const bend=t<.12?Math.sin(Math.PI*t/.12):t>.88?Math.sin(Math.PI*(t-.88)/.12):0;
   const angle=z*((to.x-from.x)>0?10:-10)*(1-p*1.8);
   const arc=layout.m?48:80,scale=fromScale+(toScale-fromScale)*p;
   const minY=scale*153+9;
   const y=from.y+(to.y-from.y)*p-Math.min(z*arc,Math.max(0,from.y+(to.y-from.y)*p-minY));
   pose({x:from.x+(to.x-from.x)*p,y},scale,angle,bend,z);
   if(t<1)frame=requestAnimationFrame(animate);
   else{locked=false;done()}
 }
 frame=requestAnimationFrame(animate)
}
function postLetter(done){
 if(reduced.matches){done();return}
 const serial=++token,start=performance.now(),a=layout.landing,b=layout.box;
 locked=true;
 $('heldMail').style.display='none';$('letter').innerHTML='<g id="flying"><use href="#envelope"/></g>';
 function animate(tm){
   if(serial!==token)return;
   const p=Math.max(0,Math.min(1,(tm-start)/460)),z=Math.sin(p*Math.PI);
   const x=a.x+13+(b.x-24-a.x-13)*p,y=a.y-17+(b.y-111-a.y+17)*p-38*z;
   $('flying').setAttribute('transform',`translate(${x} ${y}) scale(${.56+z*.42-p*.25}) rotate(${z*-12})`);
   if(p<1)frame=requestAnimationFrame(animate);else{locked=false;done()}
 }
 frame=requestAnimationFrame(animate);
}
function finish(){
 archive[levelIndex]={name:level().name,values:selected(),route:[...route],target:level().target};
 phase='won';render();$('next').focus({preventScroll:true})
}
function reject(target,text){
 target.classList.remove('wrong');void target.getBoundingClientRect();target.classList.add('wrong');
 setMessage(text)
}
function choose(target,keyboard=false){
 if(!target||locked||phase==='won')return;
 if(phase==='dead'){setMessage(advice());return}
 const c=+target.dataset.col,r=+target.dataset.row;
 if(c<route.length){reject(target,route[c]===r?'这片荷叶的邮票已经收过了。想改路线，可以退一步。':'这一排已经选过了。想换荷叶，先退一步。');return}
 if(c>route.length){reject(target,'不能跳过一整排。先选白圈里的一片荷叶。');return}
 if(!choices(route).includes(r)){reject(target,'这里没有连线。看看从脚下通往哪些白圈。');return}
 const from=here(),to=layout.columns[c][r],s=ridingScale();
 hints=0;
 flight(from,to,route.length?s:layout.m?.87:1.15,s,()=>{
   route.push(r);const result=inspect();
   if(result==='won'){
     phase='posting';render();flight(to,layout.landing,s,.78,()=>postLetter(finish),true);return
   }
   phase=result;
   const nextFocus=keyboard&&phase==='ready'?`leaf-${route.length}-${choices(route)[0]}`:null;
   render(nextFocus);$('splashes').innerHTML=`<g transform="translate(${to.x} ${to.y})">${splash()}</g>`;
   if(phase==='dead'&&keyboard)$('undo').focus({preventScroll:true});
 });
}
function start(index=0){
 abort();levelIndex=index;archive.length=index;route=[];phase='ready';hints=0;
 layout=pointLayout(level(),media.matches);decorate();render()
}
function resize(){
 abort();layout=pointLayout(level(),media.matches);decorate();
 if(phase==='posting')finish();else render();
}
function cancelPress(){
 if(press){press.el.classList.remove('down');press=null}
}
lake.addEventListener('pointerdown',e=>{
 lake.classList.remove('keyboard');
 const el=e.target.closest('[data-col]');
 if(!el||locked||!e.isPrimary||e.button!==0||phase==='won')return;
 cancelPress();press={id:e.pointerId,x:e.clientX,y:e.clientY,el};el.classList.add('down');
 el.focus({preventScroll:true});
});
window.addEventListener('pointermove',e=>{
 if(press&&press.id===e.pointerId&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>12)cancelPress()
});
window.addEventListener('pointerup',e=>{
 if(!press||press.id!==e.pointerId)return;
 const entry=press;cancelPress();
 if(document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-col]')===entry.el&&Math.hypot(e.clientX-entry.x,e.clientY-entry.y)<=12)choose(entry.el)
});
window.addEventListener('pointercancel',cancelPress);
window.addEventListener('blur',cancelPress);
lake.addEventListener('click',e=>{if(e.detail===0)choose(e.target.closest('[data-col]'),true)});
document.addEventListener('keydown',e=>{
 lake.classList.add('keyboard');
 if(e.key==='Escape')cancelPress();
 if(![' ','Enter','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;
 if(e.repeat){e.preventDefault();return}
 const el=e.target.closest('[data-col]');if(!el||locked)return;
 e.preventDefault();
 if(e.key===' '||e.key==='Enter'){choose(el,true);return}
 let c=+el.dataset.col,r=+el.dataset.row;
 const a=(e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0),b=(e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0);
 c=Math.max(0,Math.min(layout.columns.length-1,c+(layout.m?b:a)));
 r=Math.max(0,Math.min(layout.columns[c].length-1,r+(layout.m?a:b)));
 $(`leaf-${c}-${r}`).focus({preventScroll:true})
});
$('undo').onclick=()=>{
 if(locked||!route.length||phase==='won')return;
 const from=here(),prev=route.slice(0,-1),to=here(prev),s=ridingScale();
 flight(from,to,s,prev.length?s:(layout.m?.87:1.15),()=>{
   route=prev;phase=inspect();hints=0;render();
   setMessage(route.length?'已退一步。'+advice():advice())
 })
};
$('again').onclick=()=>start(levelIndex);
$('hint').onclick=()=>{
 if(locked||phase==='won')return;
 if(phase==='dead'){setMessage(advice());return}
 const len=level().cols.length-route.length,next=solve(route)[0][route.length],n=level().cols[route.length][next];
 if(len===1){setMessage(`最后一跳只差 ${remaining()} 枚。沿着连线找数字 ${remaining()} 的荷叶。`);return}
 if(hints++===0)setMessage(`还差 ${remaining()} 枚，要跳 ${len} 次。先用 ${remaining()} 减去一个候选数，看看剩下的能不能凑出。`);
 else setMessage(`可以试试下一排的 ${n}。再看看还差 ${remaining()-n} 枚，后面怎么走？`);
};
$('help').onclick=()=>{cancelPress();$('rules').showModal()};
$('restart').onclick=()=>{$('rules').close();start()};
$('next').onclick=()=>{
 if(phase!=='won'||locked)return;
 if(levelIndex<WORK.levels.length-1){start(levelIndex+1);return}
 $('record').replaceChildren();
 for(const item of archive){
   const row=document.createElement('div'),text=document.createElement('section'),name=document.createElement('strong'),eq=document.createElement('span');
   row.innerHTML=stamp();name.textContent=item.name;eq.textContent=item.values.join(' + ')+' = '+item.target;
   text.append(name,eq);row.append(text);$('record').append(row)
 }
 $('album').showModal();
};
$('back').onclick=()=>$('album').close();
$('replay').onclick=()=>{$('album').close();start()};
$('stamp').innerHTML=stamp();
media.addEventListener('change',resize);start();
