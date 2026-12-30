(() => {
  const $=id=>document.getElementById(id), surface=$('scene'), g=surface.getContext('2d',{alpha:false});
  const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)), smooth=x=>clamp(x)**2*(3-2*clamp(x));
  const pad=x=>String(x).padStart(2,'0'), fmt=x=>Math.floor(x/60)+':'+pad(Math.floor(x%60));
  const display=(element,content)=>{if(element.textContent!==content)element.textContent=content};
  const audio=new Audio();
  let lesson,scene,steps,links,levels,cutAt,cut,manual=null,angles=null,scale=1,rate=1;
  let pos=0,current=0,poster=true,running=false,voice=false,muted=false,frame=0,token=0,base=0,stamp=0,lastVoice=0,lastTick=0;
  let width,height,room,dpr,drag=null,paintKey='',lastBoard='',caption='',active,view;
  const dots=()=>['names','aids'].map(id=>$(id).getAttribute('aria-pressed')==='true');
  function toggle(id){
    const button=$(id);
    button.setAttribute('aria-pressed',String(button.getAttribute('aria-pressed')!=='true'));
    paint();
  }
  function mark(button,value){button.classList.toggle('on',value);if(value)button.setAttribute('aria-current','step');else button.removeAttribute('aria-current')}
  function range(bar,value){
    bar.value=value;bar.style.setProperty('--percent',100*(value-Number(bar.min))/(bar.max-bar.min)+'%');
  }
  function setSound(){
    audio.muted=muted;
    $('waves').setAttribute('d',muted?'M16 9l6 6m-6 0 6-6':'M15 8q4 4 0 8m3-11q7 7 0 14');
    $('sound').setAttribute('aria-label',muted?'开启声音':'静音');
  }
  function buttons(){
    const off=pos>=lesson.total-.01;
    $('playIcon').setAttribute('d',running?'M6 5h4v14H6ZM14 5h4v14h-4Z':'M6 4v16l13-8Z');
    display($('play').querySelector('span'),running?'暂停讲解':off?'重新播放':poster?'播放讲解':'继续讲解');
    $('prev').disabled=poster||current===0;
    $('next').disabled=current===steps.length-1&&!poster;
    display($('return'),manual!==null||angles?'回到讲解':'重听本步');
  }
  function setup(n){
    stop();token++;audio.removeAttribute('src');audio.load();
    lesson=work.lessons[n];steps=lesson.play;
    scene=makeScene(lesson);scene.diagram($('diagram'));
    const s=scene.section,m=lesson.solid;
    levels=m.vertices.map(v=>v.reduce((d,a,i)=>d+(a-m.plane[0][i])*s.normal[i],0)).sort((a,b)=>a-b);
    pos=current=0;poster=true;angles=manual=cutAt=null;scale=1;paintKey=lastBoard=caption='';
    document.title=lesson.title;display(document.querySelector('h1'),lesson.title);
    for(const key of ['badge','lead','score'])display($(key),lesson[key]||'');
    $('score').hidden=!lesson.score;
    $('seek').max=lesson.total;
    if(lesson.audio){audio.src=lesson.audio;audio.preload='auto';audio.playbackRate=rate}
    $('sound').hidden=!lesson.audio;setSound();
    links=lesson.questions.map((question,i)=>{
      let k=steps.findIndex(s=>s.cues?.parts?.[i+1]!==undefined);
      if(k===-1)k=Math.max(0,steps.findIndex(s=>s.part===i+1));
      return steps[k].start+(steps[k].cues?.parts?.[i+1]||0)*steps[k].dur;
    });
    $('questions').replaceChildren(...lesson.questions.map((question,i)=>{
      const button=document.createElement('button'),number=document.createElement('span');
      number.textContent='('+(i+1)+')';button.append(number,question);
      button.onclick=()=>jump(links[i],true);return button;
    }));
    $('steps').replaceChildren(...steps.map((s,i)=>{
      const button=document.createElement('button');button.title=s.title;
      button.textContent=s.title;button.onclick=()=>jump(s.start,true);
      return button;
    }));
    resize();paint();
  }
  function resize(){
    const rect=surface.getBoundingClientRect();
    width=$('stage').clientWidth;height=rect.height;
    dpr=Math.min(window.devicePixelRatio||1,2,3000/rect.width);
    const w=Math.round(rect.width*dpr),h=Math.round(rect.height*dpr);
    if(surface.width!==w||surface.height!==h){
      surface.width=w;surface.height=h;g.setTransform(dpr,0,0,dpr,0,0);
    }
    room=height-$('panel').offsetHeight-(width<590?95:Math.max(104,Math.min(150,width*.128)));
    paintKey='';paint();
  }
  function subtitles(step,t){
    const text=step.caption;
    if(manual!==null){
      const n=cut.points.length;
      const shape=n<3?['无交点','一个点','一条线段'][n]:(cut.regular?'正':'')+(['','','','三','四','五','六','七','八','九','十'][n]||n)+'边形';
      display($('cap'),'当前截面为'+shape+'。平移距离 '+solidNumber(Math.abs(manual))+'，面积 '+solidNumber(cut.area)+'。');caption='';return;
    }
    if(poster){display($('cap'),steps[0].note);caption='';return}
    const marks=step.marks;
    const last=marks.findIndex(m=>m.ms>t*step.dur*1000);
    const index=!marks.length?Math.floor(clamp(t/.94)*text.length):last===-1?text.length:last===0?0:marks[last-1].start;
    let a=0,b=0;
    const limit=width<360?24:width<510?29:36;
    while(b<=index&&b<text.length){
      a=b;b=Math.min(a+limit,text.length);
      if(b<text.length){
        const punct=/[，。？！；、]/;
        for(let j=b-1;j>=a+Math.floor(limit*.38);j--)if(punct.test(text[j])){b=j+1;break}
      }
    }
    const key=current+'-'+a+'-'+index+'-'+b;
    if(caption===key)return;caption=key;
    const read=document.createElement('b');
    const end=Math.min(index+1,b);
    read.textContent=text.slice(a,end);
    $('cap').replaceChildren(read,text.slice(end,b));
  }
  function chalk(i,t){
    const s=steps[i], chalk=$('chalk');
    const cues=s.cues?.lines||s.lines.map((_,j)=>j/s.lines.length);
    const n=poster?s.lines.length:cues.filter(v=>t>=v).length;
    const key=[i,n,poster].join('/');
    if(key!==lastBoard){
      lastBoard=key;
      const frag=document.createDocumentFragment();
      for(let j=0;j<=i;j++){
        const entry=document.createElement('div');entry.className='entry';
        const h=document.createElement('h2');h.textContent=pad(j+1)+'   '+steps[j].title;entry.appendChild(h);
        for(const line of steps[j].lines.slice(0,j<i?undefined:n)){
          const p=document.createElement('p');p.textContent=line;entry.appendChild(p);
        }
        frag.appendChild(entry);
      }
      chalk.replaceChildren(frag);chalk.scrollTop=chalk.scrollHeight;
    }
    const line=chalk.querySelector('.entry:last-child p:last-child');
    if(line&&n){
      const start=cues[n-1], end=cues[n]??1;
      const duration=Math.min(end-start,(.08*line.textContent.length+.3)/s.dur,1.5/s.dur);
      const k=poster||t>=end||duration<=0?1:clamp((t-start)/duration);
      line.style.setProperty('--p',100*k+'%');
      line.classList.toggle('reveal',k<1);
      line.style.clipPath=k===1?'':'inset(0 '+(1-k)*100+'% 0 0)';
    }
  }
  function suggested(t){
    const {min,max}=scene.section,tol=(max-min)*1e-7;
    const vertex=levels.find(x=>x>tol&&x<max-tol)??levels.find(x=>x<-tol&&x>min+tol)??max*.55;
    return vertex*smooth((t-.095)/.63);
  }
  function paint(){
    if(!lesson||!width||!room)return;
    let idx=steps.length-1;
    while(idx>0&&pos<steps[idx].start)idx--;
    const s=steps[idx],prev=steps[idx-1],t=clamp((pos-s.start)/s.dur);
    current=idx;
    const free=manual!==null, exploring=s.layers.includes('explore');
    const offset=manual??(!poster&&exploring?suggested(t):0);
    if(cutAt!==offset){cut=scene.section.at(offset);cutAt=offset}
    const {min,max}=scene.section;
    range($('slice'),Math.round(1000*offset/(offset>=0?max:-min)));
    range($('seek'),pos);
    display($('clock'),fmt(pos)+' / '+fmt(lesson.total));
    display($('reading'),solidMeasure('d',offset)+'　'+solidMeasure('S',cut.area));
    $('reading').title='有向平移距离 d，当前截面面积 S';
    if(active!==s||$('number').dataset.poster!==String(poster)+String(free)){
      active=s;$('number').dataset.poster=String(poster)+String(free);
      const sm=document.createElement('span');sm.textContent=free?'切片':poster?'看题':s.title;
      $('number').replaceChildren(poster?'01':pad(idx+1),sm);
      [...$('steps').children].forEach((b,j)=>mark(b,idx===j));
      const rail=$('steps'),button=rail.children[idx];
      rail.scrollLeft=button.offsetLeft-rail.firstElementChild.offsetLeft-(rail.clientWidth-button.offsetWidth)*.5;
    }
    let part=s.part,latest=-1;
    for(const [k,v] of Object.entries(s.cues?.parts||{})){
      if(t+1e-10>=v&&v>latest){part=Number(k);latest=v}
    }
    [...$('questions').children].forEach((b,j)=>mark(b,j+1===part));
    buttons();subtitles(s,t);chalk(idx,t);
    const from=prev?.camera??[s.camera[0]-23,56,.84];
    const ease=smooth(t/.93);
    let camera=s.camera.map((x,i)=>from[i]+(i===0?((x-from[i])%360+540)%360-180:x-from[i])*ease);
    if(poster)camera=[26,25,1.025];
    if(angles)camera=angles.slice();
    camera[2]*=scale;view=camera;
    const [labels,aids]=dots();
    const step=poster?steps.find(x=>x.layers.includes('section'))||s:s;
    const key=[...camera,t,idx,offset,poster,free,labels,aids].join('|');
    if(key===paintKey)return;paintKey=key;
    scene.draw(g,width,height,room,{step,t,camera,prev,poster,first:!idx,free,cut,offset,labels,aids});
  }
  function stop(){
    running=voice=false;token++;audio.pause();cancelAnimationFrame(frame);
    if(lesson)buttons();
  }
  function tick(){
    if(!running)return;
    const now=performance.now();
    if(voice){
      if(audio.currentTime!==lastVoice){lastVoice=audio.currentTime;lastTick=now}
      pos=audio.ended?lesson.total:audio.currentTime;
      if(now-lastTick>1600||audio.error){
        audio.pause();voice=false;base=pos;stamp=now;
      }
    }else pos=base+(now-stamp)*rate/1000;
    if(pos>=lesson.total-.004){pos=lesson.total;stop()}
    paint();
    if(running)frame=requestAnimationFrame(tick);
  }
  function start(){
    if(pos>=lesson.total-.01)pos=0;
    poster=false;manual=angles=null;scale=1;
    running=true;base=pos;stamp=lastTick=performance.now();voice=!!lesson.audio;
    const id=++token;
    if(voice){
      try{
        audio.currentTime=pos;lastVoice=pos;audio.playbackRate=rate;
        audio.play().catch(()=>{if(id===token){voice=false;base=pos;stamp=performance.now()}});
      }catch{voice=false}
    }
    tick();
  }
  function jump(x,resume){
    stop();pos=clamp(x,0,lesson.total);poster=false;manual=angles=null;scale=1;
    if(resume&&pos<lesson.total-.01)start();else paint();
  }
  function togglePlay(){if(running)stop();else start()}
  function home(){angles=null;scale=1;paint()}
  function rotate(x,y){
    if(!angles)angles=[view[0],view[1],view[2]/scale];
    angles[0]-=x;angles[1]=clamp(angles[1]+y,8,83);paint();
  }
  surface.onpointerdown=e=>{
    if(e.button!==0)return;
    surface.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,e.pointerId];
  };
  surface.onpointermove=e=>{
    if(!drag||drag[2]!==e.pointerId)return;
    const dx=e.clientX-drag[0],dy=e.clientY-drag[1];drag=[e.clientX,e.clientY,e.pointerId];
    rotate(dx*.38,dy*.3);
  };
  surface.onlostpointercapture=()=>drag=null;
  surface.ondblclick=home;
  surface.onkeydown=e=>{
    if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();rotate(({ArrowLeft:-4,ArrowRight:4})[e.key]||0,({ArrowUp:4,ArrowDown:-4})[e.key]||0);
  };
  $('home').onclick=home;
  $('play').onclick=togglePlay;
  $('again').onclick=()=>jump(0,true);
  $('return').onclick=()=>jump(manual!==null||angles?pos:steps[current].start,true);
  $('prev').onclick=()=>jump(steps[Math.max(0,current-1)].start,true);
  $('next').onclick=()=>jump(steps[Math.min(steps.length-1,current+1)].start,true);
  $('sound').onclick=()=>{muted=!muted;setSound()};
  $('speed').onclick=()=>{
    const list=[.75,1,1.25,1.5,2];
    rate=list[(list.indexOf(rate)+1)%list.length];base=pos;stamp=performance.now();
    audio.playbackRate=rate;display($('speed'),rate+'×');
  };
  $('names').onclick=()=>toggle('names');$('aids').onclick=()=>toggle('aids');
  function moveSlice(x,snap=true){
    stop();
    if(!angles)angles=[view[0],view[1],view[2]/scale];
    const {min,max}=scene.section;
    manual=x*(x>0?max:-min);
    if(snap&&Math.abs(x)<1){
      const nearby=[0,...levels].reduce((a,b)=>Math.abs(a-manual)<Math.abs(b-manual)?a:b);
      if(Math.abs(nearby-manual)<Math.abs(x>0?max:min)*.009)manual=nearby;
    }
    if(Math.abs(manual)<1e-10)manual=0;
    paint();
  }
  let draggingSlice=false;
  $('slice').onpointerdown=()=>draggingSlice=true;
  $('slice').onpointerup=$('slice').onpointercancel=$('slice').onblur=()=>draggingSlice=false;
  $('slice').oninput=e=>moveSlice(+e.target.value/1000,draggingSlice);
  $('zero').onclick=()=>moveSlice(0);
  let seekPlay=false;
  $('seek').onpointerdown=()=>{seekPlay=running;stop()};
  $('seek').oninput=e=>jump(+e.target.value,false);
  $('seek').onchange=()=>{if(seekPlay&&pos<lesson.total-.01)start();seekPlay=false};
  $('seek').onpointercancel=()=>{seekPlay=false};
  document.addEventListener('keydown',e=>{
    if(e.code==='Space'&&!e.repeat&&!e.target.closest('input,button,select')){e.preventDefault();togglePlay()}
  });
  $('full').hidden=!document.fullscreenEnabled;
  $('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
  $('select').hidden=work.lessons.length===1;
  work.lessons.forEach((lesson,i)=>$('select').add(new Option(lesson.tab,i)));
  $('select').onchange=()=>{const n=+$('select').value;setup(n);history.replaceState(null,'','#'+work.lessons[n].id)};
  const choose=()=>{
    const n=Math.max(0,work.lessons.findIndex(item=>'#'+item.id===location.hash));
    $('select').value=String(n);setup(n);
  };
  window.addEventListener('hashchange',choose);
  choose();
  const observer=new ResizeObserver(resize);
  observer.observe($('stage'));observer.observe($('panel'));
})();
