const seek=$('seek'), reviewClip=question.replay;
let t=0,origin=0,start=0,frame=null,chapter=0,half=false,replay=null,choice=-1,expanded=false;
const parts=steps.map((step,i)=>{
 const b=document.createElement('button'),num=document.createElement('span');
 num.textContent=String(i+1).padStart(2,'0');
 b.append(num,step.label);b.setAttribute('aria-label','第'+(i+1)+'步，'+step.label+'，定格在'+step.observeAt+'秒');
 b.title=step.label+' · '+step.observeAt+' 秒'; b.onclick=()=>go(i);$('chapters').append(b);return b
});
seek.max=duration;
const phrases=[
 [0,steps[0].caption],[4,steps[1].caption],[10,steps[2].caption],
 [15,'盯住左边的放大框。现在能看见水蒸气吗？'],
 [16.85,steps[3].caption],[20,'小水滴在云里飘来飘去，碰在一起会怎样？'],
 [21.65,'有些小水滴碰在一起，合成了更大的水滴。'],
 [23.2,'水滴长得够大，空气托不住了，雨滴就往下落。'],
 [27,steps[5].caption],[34,steps[6].caption]
];
function describe(u){let k=phrases.length-1;while(k&&u<phrases[k][0])k--;return phrases[k][1]}
function label(el,s){if(el.textContent!==s)el.textContent=s}
function draw(at){
 t=Math.max(0,Math.min(duration,at));paint(t);
 let i=0;while(i+1<steps.length&&t>=steps[i+1].at)i++;chapter=i;
 const phrase=describe(t);
 label($('caption'),portraitFrames.matches?phrase.replace(/。(?=.)/,'。\n'):phrase);label($('chapter'),steps[i].label);
 parts.forEach((b,n)=>b.setAttribute('aria-current',i===n?'step':'false'));
 $('prev').disabled=i===0;$('next').disabled=i===steps.length-1;
 seek.value=t;seek.style.setProperty('--p',t/duration*100+'%');seek.setAttribute('aria-valuetext',t.toFixed(2)+' 秒，共 '+duration+' 秒');
 label($('clock'),shortTime(Math.round(t*10)/10).slice(0,-1)+' / '+shortTime(duration).split('.')[0]);
 const playing=frame!==null,txt=playing?'暂停':t>=duration?'重播':'播放';
 $('play').setAttribute('aria-label',txt);$('play').title=txt;
 $('path').setAttribute('d',playing?'M6 4H10V20H6ZM14 4H18V20H14Z':'M6 3L21 12L6 21Z');
 $('speed').setAttribute('aria-pressed',String(!!replay||half));label($('speed'),replay||half?'0.5×':'1×');
 $('replaying').hidden=!replay;label($('replaying'),replay?'半速观察 · '+reviewClip.hint:'')
}
function halt(){if(frame!==null)cancelAnimationFrame(frame);frame=null}
function pause(){if(frame!==null){halt();draw(t)}}
function jump(u){halt();replay=null;draw(u)}
function go(i){if(i>=0&&i<steps.length)jump(observation(steps,duration,i))}
function tick(now){
 if(frame===null)return;
 const elapsed=(now-start)*.001*(half&&!replay?0.5:1);
 const v=playback(origin,elapsed,duration,replay);
 if(v.done){frame=null;replay=null}else frame=requestAnimationFrame(tick);
 draw(v.t)
}
function play(){
 if(t>=duration)t=0;
 origin=t;start=performance.now();frame=requestAnimationFrame(tick);draw(t)
}
function toggle(){if(frame!==null)pause();else play()}
$('home').onclick=()=>jump(0);$('prev').onclick=()=>go(chapter-1);$('next').onclick=()=>go(chapter+1);$('play').onclick=toggle;
$('speed').onclick=()=>{const running=frame!==null;halt();half=replay?false:!half;replay=null;if(running)play();else draw(t)};
seek.addEventListener('pointerdown',pause);
seek.addEventListener('input',()=>jump(+seek.value));
seek.addEventListener('keydown',e=>{
 const actions={ArrowLeft:t-.2,ArrowRight:t+.2,ArrowUp:t+.2,ArrowDown:t-.2,Home:0,End:duration,PageDown:t-1,PageUp:t+1};
 if(Object.hasOwn(actions,e.key)){e.preventDefault();jump(actions[e.key])}
});
document.addEventListener('keydown',e=>{
 if(e.code==='Escape'&&expanded){showQuiz(false);$('quizToggle').focus();return}
 if(e.target.closest('button,input')||e.metaKey||e.altKey||e.ctrlKey)return;
 let act={Space:toggle,ArrowLeft:()=>go(chapter-1),ArrowRight:()=>go(chapter+1),Home:()=>jump(0),End:()=>jump(duration)}[e.code];
 if(act){e.preventDefault();if(!e.repeat||e.code!=='Space')act()}
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});window.addEventListener('pagehide',pause);document.addEventListener('freeze',pause);
function showQuiz(visible){
 pause();expanded=visible;$('quiz').hidden=!expanded;$('chapters').hidden=expanded;$('quizToggle').setAttribute('aria-expanded',String(expanded));
 $('quizToggle').querySelector('span').textContent=expanded?'看步骤':'猜一猜';
 if(expanded)$('quiz').scrollIntoView({block:'nearest'})
}
$('quizToggle').onclick=()=>showQuiz(!expanded);
$('prompt').textContent=question.prompt;
const options=question.choices.map((opt,n)=>{
 const b=document.createElement('button'),mark=document.createElement('span');
 mark.textContent=String.fromCharCode(65+n);b.append(mark,opt);b.setAttribute('aria-pressed','false');
 b.onclick=()=>{
   pause();choice=n;
   const ok=choice===question.correct;
   options.forEach((btn,i)=>{btn.setAttribute('aria-pressed',String(i===n));btn.classList.toggle('wrong',i===n&&!ok)});
   $('feedback').classList.toggle('missed',!ok);
   label($('feedback'),ok?'答对了！'+question.explanation:choice===0?'想想海面上的虚线。它标的是水蒸气的去向。再看看放大框里发生了什么。':'雨落下之前，云里已经发生了变化。半速看一看放大框。');
   $('feedback').scrollIntoView({block:'nearest'})
 };
 $('answers').append(b);return b;
});
$('review').title='从 '+reviewClip.from+' 秒半速看到 '+reviewClip.to+' 秒';
$('review').onclick=()=>{jump(reviewClip.from);replay=reviewClip;play();$('board').scrollIntoView({block:'nearest'})};
const portraitFrames=matchMedia('(max-width:645px) and (orientation:portrait)');
let previewsDrawn=false;
function makePreviews(){
 if(previewsDrawn||!portraitFrames.matches)return;
 previewsDrawn=true;
 // Copy the same observation frame used by the corresponding chapter button.
 // This happens together in one task. fit() restores the live instant before painting.
 parts.forEach((button,i)=>{
   const shot=document.createElement('canvas');
   shot.width=260;shot.height=135;shot.className='observation';shot.setAttribute('aria-hidden','true');
   paint(observation(steps,duration,i));
   const small=shot.getContext('2d');small.imageSmoothingQuality='high';
   small.drawImage(screen,0,0,shot.width,shot.height);
   const row=document.createElement('b');
   while(button.firstChild)row.append(button.firstChild);
   button.append(shot,row);
 });
}
function fit(){
 const w=Math.max(850,Math.min(2200,Math.round(screen.clientWidth*Math.max(1.25,devicePixelRatio||1)))),h=Math.round(w*H/W);
 if(screen.width!==w||screen.height!==h){screen.width=w;screen.height=h}
 makePreviews();
 draw(t);
}
portraitFrames.addEventListener('change',fit);
new ResizeObserver(fit).observe(screen);fit();
