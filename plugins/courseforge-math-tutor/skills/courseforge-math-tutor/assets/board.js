const $=id=>document.getElementById(id);
const audio=$('narration'), svg=$('canvas'), slider=$('seek');
const arrow='<svg><use href="#nextIcon"/></svg>';
const format=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
let reviewClip=null;
let current=0,lesson,step=0,rate=1,probe=null,drag=null,frame=0,at=0,ready=false;
let selected=lessons.map(()=>-1), resumeOnSeek=false;
let playing=false, wall=false, lastTime=0, lastSound=0, epoch=0;
document.title=work.title+' · 数学讲解';
$('brand').textContent=work.title;
function icon(btn,name){btn.querySelector('use').setAttribute('href','#'+name)}
function buttonState(){
  if(!lesson)return;
  const ended=at>=lesson.total-.015, paused=!playing;
  icon($('play'),paused?'playIcon':'pauseIcon');
  $('play').lastElementChild.textContent=paused?(ended?'重播':at<.04?(wall?'看讲解':'听讲解'):'继续'):'暂停';
  const back=$('returnPractice');
  if(back&&!back.hidden)back.textContent=reviewClip?'← 返回分步练习　·　本步讲完会暂停':'← 返回分步练习';
}
function words(action,elapsed) {
  // 以逐字标记找当前句。把结尾标点留给本句，换句时画面不重排。
  if(!action.marks.length)return action.caption;
  let mark=action.marks.filter(w=>w.ms<=elapsed*1000+35).pop();
  let i=mark?mark.start:0, tail=action.caption.slice(i).search(/[。？！]/);
  let start=Math.max(...['。','？','！'].map(c=>action.caption.lastIndexOf(c,i-1)))+1;
  return action.caption.slice(start,tail<0?undefined:i+tail+1);
}
function paint(t){
  at=clamp(t,0,lesson.total);
  step=lesson.play.reduce((a,b,j)=>b.start<=at+.00005?j:a,0);
  const action=lesson.play[step], p=clamp((at-action.start)/action.dur,0,1);
  if(lesson.kind==='bisector')drawBisector(svg,step,p,probe,lesson);
  else drawSteps(svg,lesson,step,p);
  const explore=lesson.kind==='bisector'&&step===lesson.play.length-1;
  svg.classList.toggle('draggable',explore);
  if(explore)svg.setAttribute('tabindex','0');else svg.removeAttribute('tabindex');
  document.querySelector('.probe').hidden=!probe;
  let subtitle=words(action,at-action.start);
  if(!ready||at===0||at>lesson.total-.3)subtitle=action.note;
  if(probe){
    const equal=svg.querySelector('#moving-point').dataset.equal==='true';
    subtitle=lesson.doc.P+(equal?' 在垂直平分线上，到两端的距离相等。':' 在垂直平分线外，到两端的距离不等。');
  }
  if($('cue').textContent!==subtitle)$('cue').textContent=subtitle;
  svg.setAttribute('aria-label',action.note+(explore?' 可用方向键移动点。':''));
  slider.value=at;
  slider.style.setProperty('--done',(100*at/lesson.total)+'%');
  $('clock').textContent=format(at);
  if($('chapters').children[step].getAttribute('aria-current')!=='step')
    [...$('chapters').children].forEach((b,i)=>b.setAttribute('aria-current',i===step?'step':'false'));
}
function halt(keepReview=false){
  if(!keepReview)reviewClip=null;
  playing=false;epoch++;cancelAnimationFrame(frame);
  if(!audio.paused)audio.pause();
  buttonState();
}
function fallback(){
  wall=true;lastTime=performance.now();
  audio.pause();$('sound').hidden=true;buttonState();
}
function tick(){
  if(!playing||scrub!==null)return;
  const now=performance.now();
  if(wall)paint(at+(now-lastTime)*rate/1000);
  else if(audio.ended)paint(lesson.total);
  else if(!audio.seeking&&audio.readyState>=2&&audio.currentTime>at+.0001){
    paint(audio.currentTime);lastSound=now;
  }else if(now-lastSound>2200)fallback();
  lastTime=now;
  if(reviewClip&&at>=reviewClip.end){
    paint(reviewClip.end);halt();return;
  }
  if(at>=lesson.total-.001){paint(lesson.total);halt();return}
  frame=requestAnimationFrame(tick);
}
function go(t,running){
  // 回看时可在本步内回拖，主动跳到别处才退出单步播放。
  halt(reviewClip&&t>=reviewClip.start&&t<reviewClip.end);
  probe=null;ready=t!==0||running;
  paint(t);
  if(!wall){try{audio.currentTime=at}catch(_){fallback()}}
  if(running)start();
  buttonState();
}
function start(){
  if(playing)return;
  probe=null;
  if(at>=lesson.total-.015)paint(0);
  ready=true;playing=true;
  paint(at);
  const token=++epoch;
  lastTime=lastSound=performance.now();
  if(!wall){
    try {
      audio.currentTime=at;audio.playbackRate=rate;
      audio.play().catch(()=>{if(playing&&epoch===token)fallback()});
    } catch (_) {fallback()}
  }
  buttonState();tick();
}
function question(index){
  let chosen=index!==-1, correct=index===lesson.correct;
  selected[current]=index;
  $('question').textContent=lesson.question;
  [...$('answers').children].forEach((b,i)=>{
    b.className=index===i?(correct?'yes':'no'):'';
    b.setAttribute('aria-pressed',index===i?'true':'false');
    b.firstChild.textContent=index===i?(correct?'✓':'×'):String.fromCharCode(65+i);
  });
  $('feedback').className=chosen?(correct?'yes':'no'):'';
  $('feedback').textContent=chosen?lesson.choices[index][1]:'可以先猜一猜，再看讲解验证。';
  const a=$('action');
  a.replaceChildren();
  const btn=document.createElement('button');
  const next=(current+1)%lessons.length;
  const explore=lesson.kind==='bisector';
  const playNext=correct&&lessons.length>1;
  const actionLabel=playNext?('下一题 · '+lessons[next].tab):explore?'拖动验证':'回看关键一步';
  btn.innerHTML=arrow;
  btn.prepend(document.createTextNode(actionLabel));
  btn.onclick=()=>{
    if(playNext)loadLesson(next);
    else if(explore){go(lesson.total,false)}
    else go(lesson.play[lesson.review].start,true);
    if(window.innerWidth<801)document.querySelector(playNext?'.headline':'article').scrollIntoView({block:'start'});
  };
  a.append(btn);
}
function loadLesson(n){
  halt();probe=null;drag=null;scrub=null;current=n;lesson=lessons[n];ready=false;
  svg.math=null;svg.replaceChildren();svg.classList.remove('dragging');
  wall=!lesson.audio;
  $('sound').hidden=wall;
  if(wall)audio.removeAttribute('src');else audio.src=lesson.audio;
  audio.load();audio.playbackRate=rate;
  slider.max=lesson.total;
  $('total').textContent=format(lesson.total);
  document.querySelector('h1').textContent=lesson.title;
  $('lead').textContent=lesson.lead;
  $('switch').hidden=lessons.length<2;
  $('switch').replaceChildren(...lessons.map((other,i)=>{
    const b=document.createElement('button');
    b.dataset.index=i;b.textContent=other.tab;b.setAttribute('aria-pressed',i===n?'true':'false');
    b.onclick=()=>{if(current!==i)loadLesson(i)};
    return b;
  }));
  $('chapters').replaceChildren(...lesson.play.map((clip,j)=>{
    const b=document.createElement('button');b.title='看这一步 · '+clip.title;
    const num=document.createElement('span');num.textContent=String(j+1).padStart(2,'0');
    b.append(num,clip.title);b.onclick=()=>go(clip.start,true);return b;
  }));
  $('answers').replaceChildren(...lesson.choices.map((c,i)=>{
    const b=document.createElement('button');
    b.append(document.createElement('span'),c[0]);b.onclick=()=>question(i);return b;
  }));
  // 上一题可能停在练习页。先显示板书，否则 SVG 首行会缓存零字宽。
  document.querySelector('.workspace').hidden=false;
  question(selected[n]);paint(0);buttonState();
  if(typeof drill==="object")drill.load(n);
}
$('play').onclick=()=>{if(playing)halt(true);else start()};
$('reset').onclick=()=>go(0,true);
$('sound').onclick=()=>{
  audio.muted=!audio.muted;const name=audio.muted?'打开讲解声音':'关闭讲解声音';
  $('sound').title=name;$('sound').setAttribute('aria-label',name);
  icon($('sound'),audio.muted?'silent':'speaker');
};
$('speed').onclick=()=>{
  const options=[.75,1,1.25,1.5];
  rate=options[(options.indexOf(rate)+1)%options.length];audio.playbackRate=rate;
  $('speed').textContent=rate+'×';
};
let scrub=null;
function trace(e){
  const box=slider.getBoundingClientRect();
  const f=clamp((e.clientX-box.left-8.5)/(box.width-17),0,1);
  probe=null;ready=true;paint(f*lesson.total);buttonState();
}
slider.onpointerdown=e=>{
  if(scrub!==null||e.button!==0)return;
  e.preventDefault();slider.focus({preventScroll:true});
  resumeOnSeek=playing;halt(true);scrub=e.pointerId;
  slider.setPointerCapture(scrub);trace(e);
};
slider.onpointermove=e=>{if(scrub===e.pointerId)trace(e)};
slider.oninput=()=>{if(scrub===null){let t=Number(slider.value);go(t,playing&&t<lesson.total)}};
slider.onpointerup=slider.onpointercancel=slider.onlostpointercapture=e=>{
  if(scrub!==e.pointerId)return;
  if(e.type==='pointerup')trace(e);
  scrub=null;const playOn=resumeOnSeek&&at<lesson.total-.03;resumeOnSeek=false;go(at,playOn);
};
if(lessons.some(l=>l.kind==='bisector')){
  bindGeometry(svg,pt=>{halt();probe=pt;paint(at);buttonState()});
}
document.addEventListener('keydown',e=>{
  if(e.code==='Space'&&e.target===document.body&&!document.querySelector('.workspace').hidden){e.preventDefault();$('play').click()}
});
loadLesson(Math.max(0,lessons.findIndex(item=>item.id===location.hash.slice(1))));
