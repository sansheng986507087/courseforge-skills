(function(){
  'use strict';
  const clamp = t => Math.max(0, Math.min(1, t));
  const smooth = t => t*t*(3-2*t);
  const between = (start, end, t) => clamp((t-start)/(end-start));
  const mix = (a,b,t) => a+(b-a)*t;
  function sample(keys,time){
    const next=keys.findIndex(k=>k.at>time);
    const a=keys[next<0?keys.length-1:Math.max(0,next-1)], b=keys[next]||a;
    let u=a===b?0:between(a.at,b.at,time);
    if(a.ease==='hold') u=0;
    else if(a.ease!=='linear') u=smooth(u);
    return key=>mix(a[key],b[key],u);
  }
  function viewport(keys,time){
    const value=sample(keys,time);
    // Interpolate the viewport itself so both edges stay inside the stage.
    const w=value('w'),h=value('h');
    return [value('x')-w/2,value('y')-h/2,w,h];
  }
  function lens(keys){
    return keys.map(k=>({...k,w:800/k.zoom,h:520/k.zoom}));
  }
  function observation(steps,duration,index){
    const start=steps[index].at, end=steps[index+1]?.at??duration;
    return steps[index].observeAt??(index===0?0:index===steps.length-1?duration:mix(start,end,.985));
  }
  function playback(origin,elapsed,duration,replay){
    const end=replay?replay.to:duration;
    const t=Math.min(end,origin+Math.max(0,elapsed)*(replay ? .5 : 1));
    return {t,done:t>=end};
  }

  function shortTime(seconds){
    const ticks=Math.round(seconds*100);
    return Math.floor(ticks/6000)+':'+((ticks%6000)/100).toFixed(2).padStart(5,'0');
  }
  if(typeof document==='undefined'){
    if(typeof module!=='undefined') module.exports={sample,lens,viewport,observation,playback,shortTime};
    return;
  }
  const $ = id => document.getElementById(id);
  const {duration, steps, scene, grade, question, camera} = JSON.parse($('data').textContent);
  const art = $('art'), seek = $('seek'), views=camera?lens(camera):null;
  const attr = (node, props) => {
    for (const [key,value] of Object.entries(props)) node.setAttribute(key, value);
    return node;
  };
  const svg = (type, props, parent = art) => {
    const node = document.createElementNS(art.namespaceURI, type);
    parent.appendChild(node);
    return attr(node, props);
  };

  // Evaluate every layer from absolute time, including before and after its keys.
  function timeline(){
    art.parentElement.style.background = scene.background;
    const layers = scene.layers.map(layer => {
      const {shape, fill, stroke, strokeWidth=2, keys} = layer;
      const node = svg(shape, {fill});
      if(stroke) attr(node, {stroke, 'stroke-width':strokeWidth,'stroke-linejoin':'round'});
      if(shape==='rect') attr(node, {width:layer.width,height:layer.height,
        x:-layer.width/2,y:-layer.height/2,rx:layer.radius||0});
      if(shape==='circle') attr(node,{r:layer.radius});
      if(shape==='ellipse') attr(node,{rx:layer.rx,ry:layer.ry});
      if(shape==='path') attr(node,{d:layer.d});
      if(shape==='text'){
        attr(node, {'font-size':layer.size,'font-weight':700,'text-anchor':'middle',
          'dominant-baseline':'central'});
        node.textContent=layer.text;
      }
      return {node,keys:keys.map(k=>({angle:0,sx:1,sy:1,opacity:1,ease:'smooth',...k}))};
    });
    return time => {
      for(const {node, keys} of layers){
        const value=sample(keys,time);
        attr(node,{
          transform:`translate(${value('x')} ${value('y')}) rotate(${value('angle')}) scale(${value('sx')} ${value('sy')})`,
          opacity:value('opacity')
        });
      }
    };
  }

  function paper(){
    // Authored coordinates are local to the right half, with the crease at x=0.
    const half = 'M0 '+scene.startY + scene.curve.map(line=>' C'+line.join(' ')).join('');
    const sheet = 'M0 0H200V400H0Z';
    // The static artwork below contains no author-provided markup.
    art.innerHTML=`
      <defs>
        <linearGradient id="desk" x2="0.85" y2="1">
          <stop stop-color="#b8f1de"/><stop offset="1" stop-color="#69c9c7"/>
        </linearGradient>
        <linearGradient id="shade">
          <stop stop-color="#72152a" stop-opacity=".24"/>
          <stop offset=".11" stop-color="#72152a" stop-opacity=".07"/>
          <stop offset=".9" stop-color="#fff4bf" stop-opacity=".02"/>
          <stop offset="1" stop-color="#fff4bf" stop-opacity=".2"/>
        </linearGradient>
        <linearGradient id="steel" x2="0.1" y2="1">
          <stop stop-color="#f4fcf9"/><stop offset=".62" stop-color="#d0d7d2"/><stop offset="1" stop-color="#8296a1"/>
        </linearGradient>
        <linearGradient id="gold" x2="0.6" y2="1">
          <stop stop-color="#ffdf5e"/><stop offset=".7" stop-color="#fab724"/><stop offset="1" stop-color="#ea8f18"/>
        </linearGradient>
        <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M0 40V0H40" stroke="#fff" stroke-width="1.5" fill="none" opacity=".31"/>
          <path d="M0 20H40M20 0V40" stroke="#148582" stroke-width=".7" fill="none" opacity=".12"/>
        </pattern>
        <pattern id="speckle" width="36" height="38" patternUnits="userSpaceOnUse">
          <path d="m1 1 1 2m17 8 4-2m-19 4h3m7 2 2 1m-5 14 4 1m16-5h3M29 5v1M23 34v2M7 22h2" stroke="#fff" stroke-linecap="round" opacity=".15"/>
          <path d="M5 9h1m9-2h1m14 11h3m-13 3 4-2m-12 8h2m8 3h4M4 34v2" stroke="#333" opacity=".1"/>
        </pattern>
        <filter id="drop" x="-60%" y="-60%" width="220%" height="230%">
          <feDropShadow dy="7" dx="3" stdDeviation="5" flood-color="#225253" flood-opacity=".3"/>
        </filter>
        <g id="blades">
          <path d="M-86-6-66-4-4-3Q1-3 0 1L-74 8Z" fill="url(#steel)" stroke="#596976" stroke-width="1.7"/>
          <path d="M-68 1Q-84-1-99-17" stroke="#d18b19" stroke-width="11" fill="none"/>
          <ellipse cx="-116" cy="-18" rx="25" ry="14" fill="none" stroke="#a87c25" stroke-width="14"/>
          <ellipse cx="-116" cy="-19" rx="25" ry="14" fill="none" stroke="url(#gold)" stroke-width="12"/>
        </g>
      </defs>
      <rect width="800" height="520" fill="url(#desk)"/>
      <rect width="800" height="520" fill="url(#grid)"/>
      <g filter="url(#drop)">
        <g transform="rotate(-16 65 70)">
          <rect x="-93" y="-80" width="209" height="176" rx="2" fill="#4794bd"/>
          <rect x="-106" y="-99" width="209" height="176" rx="2" fill="#ffca4e"/>
        </g>
        <path d="M-32 412 114 544H-32Z" fill="#f4989c"/>
        <path d="M117 419 163 414 140 455Z" fill="#ffcb53"/>
        <path d="M688 65 722 28 742 79Z" fill="#f799a7"/>
        <path d="M747 103 786 87 775 132Z" fill="#4897bc"/>
        <path d="M68 298 99 290 91 323Z" fill="#4897bc"/>
        <path d="M675 536 715 482 792 536Z" fill="#fac355"/>
      </g>
      <rect width="800" height="520" fill="url(#speckle)" opacity=".42"/>
      <g id="stage">
        <g id="paperShadow" transform="translate(4 9)" fill="#13595b" opacity=".25">
          <path id="shadowRight"/><path id="shadowLeft"/>
        </g>
        <g id="sheetRight"/><g id="sheetLeft"/>
        <g id="scrap"/>
        <path id="crease" stroke="#ffffe9" stroke-width="4.5" stroke-linecap="round" stroke-dasharray="10 10"/>
        <g id="arrow" transform="translate(-149 201)" fill="#fff8d7" stroke="#a7333d" stroke-width="2">
          <path d="M0 9Q87-97 202-5L211-28 229 35 166 23 185 11Q91-59 0 9Z"/>
        </g>
        <g id="trace" fill="none" stroke-linecap="round" stroke-linejoin="round">
          <path id="template" stroke="#fff6d4" stroke-width="4.5" stroke-dasharray="8 10"/>
          <path id="seam" stroke="#702d3f" stroke-width="5"/>
          <path id="edge" stroke="#ffefc7" stroke-width="1.8" transform="translate(1.7 0)"/>
        </g>
        <g id="points">
          <path id="join" stroke="#fff5c6" stroke-width="3.4" stroke-dasharray="5 6" fill="none"/>
          <circle id="pointA" r="9" stroke="#234848" stroke-width="3" fill="#ffdd60"/>
          <circle id="pointB" r="9" stroke="#234848" stroke-width="3" fill="#ffdd60"/>
        </g>
      </g>
      <g filter="url(#drop)" id="scissors">
        <use href="#blades" id="bladeA"/><use href="#blades" id="bladeB"/>
        <circle cx="-69" cy="0" r="7" fill="url(#steel)" stroke="#526369" stroke-width="1.5"/>
        <path d="M-73 2l8-4" stroke="#526369" stroke-width="1.5"/>
      </g>`;
    const right = $('sheetRight'), left = $('sheetLeft'), stage = $('stage');
    const shadowRight=$('shadowRight'), shadowLeft=$('shadowLeft');
    const paint = (group,d,cut=false)=>{
      for (const fill of [scene.paper,'url(#shade)','url(#speckle)']){
        svg('path', {d,fill,'fill-rule':cut?'evenodd':'nonzero'},group);
      }
      svg('path',{d,stroke:'#fff1cf','stroke-width':1.7,fill:'none',opacity:.37},group);
    };
    paint(right,sheet); paint(left,sheet); paint($('scrap'),sheet+' '+half+'Z',true);
    const trace=$('template'), seam=$('seam'), edge=$('edge');
    for(const node of [trace,seam,edge]) attr(node,{d:half});
    const length=trace.getTotalLength();
    const p=trace.getPointAtLength(length*.53);
    attr($('pointA'),{cx:-p.x,cy:p.y}); attr($('pointB'),{cx:p.x,cy:p.y});
    attr($('join'),{d:`M${-p.x} ${p.y}H${p.x}`});
    const endY=scene.curve[scene.curve.length-1][5];
    function state(t){
      const phase=i=>between(steps[i].at,steps[i+1].at,t);
      const fold=smooth(between(.06,.94,phase(1)));
      const cut=phase(2);
      const progress=smooth(between(.17,.86,cut));
      const open=smooth(between(.09,.95,phase(3)));
      const detached=cut>=.86;
      const amount=fold-open;
      // A hinged sheet rotates through pi. A small oblique projection shows its depth.
      const transform=`matrix(${-Math.cos(amount*Math.PI)} ${-.23*Math.sin(amount*Math.PI)} 0 1 0 0)`;
      const x=400-93*amount;
      attr(stage,{transform:`translate(${x} 60)`});
      attr(left,{transform});
      attr(shadowLeft,{transform:`translate(${-35*Math.sin(amount*Math.PI)} 0) ${transform}`});
      const path=detached ? half+'Z':sheet;
      for(const group of [right,left]){
        for(const node of group.children) attr(node,{d:path});
      }
      attr(shadowRight,{d:path}); attr(shadowLeft,{d:path});
      attr($('crease'),{d:detached?`M0 ${scene.startY}V${endY}`:'M0 1V398'});
      attr($('arrow'),{opacity:1-between(.02,.3,fold)});
      attr($('trace'),{opacity:detached?0:between(.79,1,fold)});
      for(const node of [seam,edge]) attr(node,{'stroke-dasharray':`${length*progress} ${length+1}`,opacity:progress>0?1:0});
      const away=smooth(between(.86,1,cut));
      attr($('scrap'),{opacity:detached?1-away:0,transform:`translate(${away*164} ${away*83}) rotate(${away*12} 120 200)`});
      attr($('points'),{opacity:between(.91,1,open)});
      // Use the same geometric curve for guide, cut edge and scissors.
      const d=progress*length, tip=trace.getPointAtLength(d);
      const a=trace.getPointAtLength(Math.max(0,d-.8));
      const b=trace.getPointAtLength(Math.min(length,d+.8));
      const angle=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;
      const approach=smooth(between(0,.17,cut)), retreat=smooth(between(.86,1,cut));
      const onEdge=approach-retreat;
      const cx=mix(720,tip.x+x,onEdge), cy=mix(284,tip.y+60,onEdge);
      const direction=mix(-60,angle,onEdge);
      attr($('scissors'),{transform:`translate(${cx} ${cy}) rotate(${direction}) scale(.94)`});
      const aperture=mix(9,1+4*(.5+.5*Math.cos(progress*34*Math.PI)),onEdge);
      attr($('bladeA'),{transform:`rotate(${aperture} -69 0)`});
      attr($('bladeB'),{transform:`rotate(${-aperture} -69 0) scale(1 -1)`});
    }
    return state;
  }
  const render = scene.type==='paper'?paper():timeline();
  let t=0, frame=null, startedAt=0, origin=0, active=-1, replay=null;
  $('meta').textContent = ['动画演示',grade].filter(Boolean).join(' · ');
  seek.max=duration;
  const buttons = steps.map(({label},index)=>{
    const button=document.createElement('button');
    button.textContent=index+1;
    button.title=label;
    button.setAttribute('aria-label',`第 ${index+1} 步，${label}`);
    button.addEventListener('click',()=>go(index));
    $('steps').appendChild(button);
    return button;
  });
  function draw(at){
    t=Math.max(0, Math.min(duration,at));
    if(views) art.setAttribute('viewBox',viewport(views,t).join(' '));
    render(t);
    $('replayNote').hidden=!replay;
    seek.value=t;
    seek.style.setProperty('--t',(100*t/duration)+'%');
    seek.setAttribute('aria-valuetext',`${t.toFixed(2)} 秒，共 ${duration} 秒`);
    $('clock').textContent=shortTime(t)+' / '+shortTime(duration);
    let index=0;
    while(index+1<steps.length && t>=steps[index+1].at) index++;
    if(index!==active){
      active=index;
      $('num').textContent=`${index+1} / ${steps.length}`;
      $('current').textContent=steps[index].label;
      $('caption').textContent=steps[index].caption;
      buttons.forEach((button,i)=>button.setAttribute('aria-current',i===index?'step':'false'));
      $('prev').disabled=index===0;
      $('next').disabled=index===steps.length-1;
    }
    const playing=frame!==null;
    $('state').textContent = playing?'暂停':(t===duration?'重播':'播放');
    attr($('stateIcon'),{d:playing?'M6 4h3v16H6z M15 4h3v16h-3z':'M5 4l14 8-14 8z'});
  }
  function pause(){
    if(frame===null) return;
    cancelAnimationFrame(frame);
    frame=null;
    draw(t);
  }
  function tick(now){
    if(frame===null)return;
    const next=playback(origin,(now-startedAt)/1000,duration,replay);
    frame=next.done?null:requestAnimationFrame(tick);
    if(next.done) replay=null;
    draw(next.t);
  }
  function toggle(){
    if(frame!==null) return pause();
    if(t===duration) t=0;
    startedAt=performance.now();
    origin=t;
    frame=requestAnimationFrame(tick);
    draw(t);
  }
  function jump(at){
    pause();
    replay=null;
    draw(at);
  }
  function go(index){
    if(index<0 || index>=steps.length) return;
    // Step through a settled pose without having to start continuous playback.
    jump(observation(steps,duration,index));
  }
  $('play').onclick=toggle;
  $('home').onclick=()=>jump(0);
  $('prev').onclick=()=>go(active-1);
  $('next').onclick=()=>go(active+1);
  seek.addEventListener('pointerdown',pause);
  seek.addEventListener('input',()=>jump(Number(seek.value)));
  seek.addEventListener('keydown',e=>{
    const actions={ArrowLeft:t-.2,ArrowRight:t+.2,ArrowDown:t-.2,ArrowUp:t+.2,
      Home:0,End:duration,PageDown:t-1,PageUp:t+1};
    if(Object.hasOwn(actions,e.key)){
      e.preventDefault();
      jump(actions[e.key]);
    }
  });
  document.addEventListener('keydown',e=>{
    if(e.target.closest('input,button')||e.altKey||e.metaKey||e.ctrlKey) return;
    if(e.code==='Space'){e.preventDefault();if(!e.repeat)toggle();}
    if(e.key==='ArrowLeft') go(active-1);
    if(e.key==='ArrowRight') go(active+1);
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  window.addEventListener('pagehide',pause);
  if(question){
    $('quiz').hidden=false;
    $('prompt').textContent=question.prompt;
    if(question.replay){
      const clip=question.replay;
      $('review').hidden=false;
      $('review').textContent='半速回看 '+clip.from+'–'+clip.to+' 秒';
      $('replayNote').textContent='半速观察 · '+clip.hint;
      $('review').onclick=()=>{
        jump(clip.from);
        replay=clip;
        toggle();
        art.scrollIntoView({block:'nearest'});
      };
    }
    const options=question.choices.map((choice,index)=>{
      const button=document.createElement('button'),mark=document.createElement('span');
      button.append(mark,choice);
      mark.textContent=String.fromCharCode(65+index);
      button.setAttribute('aria-pressed','false');
      button.onclick=()=>{
        pause();
        options.forEach((other,i)=>other.setAttribute('aria-pressed',i===index?'true':'false'));
        const ok=index===question.correct;
        button.classList.toggle('wrong',!ok);
        $('feedback').hidden=false;
        const hint=question.replay?.hint||'可以回到前面的步骤仔细看，再选一次。';
        $('feedback').textContent=ok?'答对了！'+question.explanation:'再想一想。'+hint;
      };
      $('answers').appendChild(button);
      return button;
    });
  }
  draw(0);
})();
