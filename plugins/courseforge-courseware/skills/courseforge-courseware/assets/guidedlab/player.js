function fmt(value, digits=2) {
  return String(Number(value.toFixed(digits)));
}

// Preserve actual grid values, including non-decimal steps such as 1/8.
// During interpolation use enough significant digits to distinguish adjacent ticks.
function inputReading(n, control) {
  const tick=(n-control.min)/control.step;
  const exact=n===control.value || Math.abs(tick-Math.round(tick))<1e-8;
  const precision=exact?15:Math.min(15,Math.max(6,2+Math.ceil(Math.log10(Math.abs(n)/control.step))));
  return String(Number(n.toPrecision(precision)));
}

function angleReading(n, critical) {
  // Use the same angle on the dial, in notes, and beside the slider.
  const distance=Math.abs(n-critical);
  const digits=distance<.0001?6:distance<.02?4:2;
  return fmt(n,digits)+'°';
}

// Derive every frame from the lesson clock. Seeking does not replay incremental changes.
function project(lesson, time) {
  const {steps} = lesson;
  let index = steps.length - 1;
  while (index && time < steps[index].start) index--;
  const c = steps[index];
  const elapsed = Math.max(0, Math.min(c.duration, time - c.start));
  const delta = elapsed - c.duration * c.at;
  const span = c.duration * Math.min(1-c.at, c.span);
  const t = delta < 0 ? 0 : !span ? 1 : Math.min(1, delta / span);
  const mix = t*t*(3-2*t);
  const params = {...c.before};
  for (const k of Object.keys(params)) {
    if (!lesson.controls.some(v => v.key === k)) {
      if (delta >= 0) params[k] = c.after[k];
    } else {
      params[k] = t === 1 ? c.after[k] : params[k] + (c.after[k] - params[k]) * mix;
    }
  }
  return {index, elapsed, params, reveal:c.prior + (c.reveal - c.prior)*mix,
          release:c.release && delta >= 0 ? delta/4 : null};
}

function subtitle(clip, seconds, limit) {
  const chars = Array.from(clip.text);
  const ms = Math.floor(seconds*1000);
  let pos = -1;
  for (const [start,offset] of clip.marks) {
    if (start > ms + 40) break;
    pos = offset;
  }
  let a = 0, b = 0;
  do {
    a = b;
    let cut = a;
    while (b < chars.length && b-a < limit) {
      const ch = chars[b++];
      if ('。？！!?'.includes(ch)) break;
      if ('，；、,'.includes(ch)) cut = b;
    }
    if (b-a >= limit && cut > a+5 && b < chars.length) b = cut;
  } while (b <= pos && b < chars.length);
  const edge = Math.min(b, pos+1);
  return [chars.slice(a,edge).join(''),chars.slice(edge,b).join('')];
}

(()=>{
  const $ = id => document.getElementById(id);
  const el = (tag, text='') => {
    const item = document.createElement(tag);
    item.textContent = text;
    return item;
  };
  const set = (item, text) => { if (item.textContent !== text) item.textContent = text };
  const clamp = (v,a,b) => Math.max(a, Math.min(b, v));
  const timeText = s => Math.floor(s/60) + ':' + String(Math.floor(s)%60).padStart(2,'0');
  const work = JSON.parse($('data').textContent);
  const canvas = $('scene'), context = canvas.getContext('2d',{alpha:false});
  const audio = new Audio(), timeline = $('timeline');
  const notebooks = work.experiments.map(()=>[]);
  let lesson, model, notes, state, params, geometry, pointer, width, height, checkpoints;
  let position=0, playing=false, ticket=0, raf=0, speed=1, fallback=false;
  let clock=0, offset=0, lastAdvance=0, resume=false, muted=false;
  let trial=null, guides=true, poster=true, release=null, releaseID=0;
  let drawingKey='', boardKey='', captionKey='', section=-1;

  function range(input, value) {
    input.value = value;
    input.style.setProperty('--pct', 100*(value-Number(input.min))/(input.max-input.min)+'%');
  }
  function setupControls() {
    $('knobs').replaceChildren();
    $('knobs').classList.toggle('wide',lesson.kind==='formula');
    for (const c of lesson.controls) {
      const label=el('label',c.label), input=el('input'), output=el('output');
      input.type='range';
      input.id='var-'+c.key;
      input.min=c.min; input.max=c.max; input.step=c.step;
      label.htmlFor=input.id;
      output.htmlFor.add(input.id);
      input.oninput=()=>explore({[c.key]:Number(input.value)});
      $('knobs').append(label,input,output);
    }
    const actions=$('actions');
    actions.replaceChildren();
    function button(id, name, fn) {
      const btn=el('button',name);
      btn.className='soft'; btn.id=id; btn.onclick=fn;
      actions.append(btn);
    }
    (model.actions||[]).forEach((a,j)=>button('action'+j,a.label,()=>explore(a.apply(params))));
    if (model.releaseDuration) button('release','释放木块',letGo);
    button('overlay',model.guideLabel || '显示标注',()=>{guides=!guides;paint()});
    button('reset','复位',()=>{guides=true;explore(lesson.initial)});
    $('chapters').replaceChildren(...lesson.steps.map((s,i)=>{
      const button=el('button'), text=el('div');
      button.title='回看 · '+s.title;
      text.append(el('strong',s.title),el('span'));
      button.append(el('em',String(i+1).padStart(2,'0')), text);
      button.onclick=()=>{
        jump(s.start,true);
        if (innerWidth <= 970) $('bench').scrollIntoView({block:'start'});
      };
      return button;
    }));
    $('chapters').scrollTop=0;
  }
  function select(index) {
    pause(); stopRelease();
    pointer=null; resume=false;
    lesson=work.experiments[index]; notes=notebooks[index];
    model=models[lesson.kind](lesson.config,lesson.controls);
    checkpoints=lesson.steps.map(c=>model.compute(c.after).lines[c.line]);
    position=0; trial=null; poster=guides=true; section=-1;
    drawingKey=boardKey=captionKey='';
    document.body.dataset.theme=lesson.theme;
    [...$('tabs').children].forEach((b,j)=>b.setAttribute('aria-pressed',j===index));
    set($('unit'),lesson.tab+'　·　'+(index+1)+' / '+work.experiments.length);
    set(document.querySelector('h1'),lesson.title);
    set($('given'),lesson.lead);
    set($('foot'),lesson.foot); $('foot').hidden=!lesson.foot;
    // Round the last slider tick outwards so End always reaches the challenge.
    timeline.max=Math.ceil(lesson.total*100)/100;
    audio.removeAttribute('src');
    if (lesson.audio) audio.src=lesson.audio;
    audio.load();
    audio.muted=muted;
    fallback=!lesson.audio;
    setupControls();
    updateNotes();
    document.querySelector('aside').scrollTop=0;
    resize();
  }
  function resize() {
    const box=$('zone').getBoundingClientRect(), scale=Math.min(devicePixelRatio||1,2);
    width=box.width; height=box.height;
    canvas.width=Math.round(width*scale); canvas.height=Math.round(height*scale);
    context.setTransform(scale,0,0,scale,0,0);
    drawingKey='';
    paint();
  }
  function readings() {
    const list=$('facts');
    list.replaceChildren(...state.facts.map(([label,text,unit])=>{
      const div=el('div'), value=el('b',text);
      if ((text+unit).length>8) value.className='long';
      value.append(el('small',unit));
      div.append(el('span',label), value);
      return div;
    }));
  }
  function board(frame) {
    const key=JSON.stringify([params,frame.index,!!trial,poster]);
    if (boardKey===key) return;
    boardKey=key;
    set($('stepNo'),trial?'试':String(frame.index+1).padStart(2,'0'));
    readings();
    const list=$('chapters');
    [...list.children].forEach((button,i)=>{
      const c=lesson.steps[i], later=!trial && i>frame.index;
      // Avoid overwriting a previous measurement when a later step uses the same quantity.
      const usedAgain=lesson.steps.slice(i+1,frame.index+1).some(next=>next.line===c.line);
      const upcomingRepeat=trial && i>frame.index && lesson.steps.slice(0,i).some(prev=>prev.line===c.line);
      button.classList.toggle('later',later);
      button.classList.toggle('active',i===frame.index);
      button.setAttribute('aria-current',i===frame.index?'step':'false');
      let line=state.error?'—':state.lines[c.line];
      if (usedAgain) line='该步结束时　'+checkpoints[i];
      if (later || upcomingRepeat) line=c.question;
      set(button.querySelector('span'),line);
    });
    if (section!==frame.index && list.scrollHeight>list.clientHeight+1) {
      const active=list.children[frame.index];
      const y=active.getBoundingClientRect().top-list.getBoundingClientRect().top;
      if (y<0 || y+active.offsetHeight>list.clientHeight) list.scrollTop+=y-list.clientHeight/3;
    }
    section=frame.index;
    for (const c of lesson.controls) {
      const input=$('var-'+c.key);
      const v=params[c.key], label=displayInput(c,v);
      range(input,v);
      set(input.nextElementSibling,label);
      input.setAttribute('aria-valuetext',label);
    }
    $('save').disabled=!!state.error;
  }
  function caption(frame) {
    const clip=lesson.steps[frame.index];
    let pair;
    if (state.error) pair=['',state.error];
    else if (trial) pair=[state.status+'　',release!=null && model.releaseDuration ?
      (!state.motion ? '静摩擦力足以平衡沿斜面分力，木块保持静止。' :
       releaseID ? '正在以四分之一速度演示下滑。':'已下滑一米，画面定格在测量终点。') :state.hint];
    else if (poster) pair=['',lesson.prompt || '先作预测，再播放讲解或拖动装置。'];
    else if (position>=lesson.total) pair=['轮到你了　',lesson.challenge || '只改变一个条件，比较前后两组记录。'];
    else pair=subtitle(clip,frame.elapsed,width<400?22:width<580?29:36);
    const key=JSON.stringify(pair);
    if (key!==captionKey) {
      captionKey=key;
      $('speech').replaceChildren(el('span',pair[0]),pair[1]);
    }
  }
  function playback() {
    const ended=position>=lesson.total;
    set($('mode'),trial?'自由实验':poster?'准备实验':playing?'讲解中':ended?'讲解结束':'已暂停');
    $('symbol').setAttribute('d',playing?'M6 4h4v16H6ZM14 4h4v16h-4Z':'M6 4v16l13-8Z');
    set($('play').querySelector('span'),playing?'暂停讲解':ended?'重播讲解':trial?'回到讲解':position?'继续讲解':'播放讲解');
    set($('time'),timeText(position)+' / '+timeText(lesson.total));
    set($('rate'),speed+'×');
    range(timeline,ended?Number(timeline.max):position);
    $('overlay').setAttribute('aria-pressed',guides);
    if ($('release')) set($('release'),release!=null?'放回原位':'释放木块');
    $('sound').hidden=!lesson.audio;
    $('sound').querySelector('use').setAttribute('href',muted||fallback?'#mute':'#volume');
    $('sound').title=fallback?'声音不可用，点击重试':muted?'打开声音':'静音';
    $('sound').setAttribute('aria-label',$('sound').title);
  }
  function paint() {
    if (!width || !height) return;
    const frame=project(lesson,position);
    if (trial) Object.assign(frame,{params:trial,release,reveal:1,elapsed:0});
    if (poster) Object.assign(frame,{params:lesson.initial,release:null,reveal:1});
    frame.guides=guides; frame.manual=!!trial;
    params=frame.params;
    const key=JSON.stringify([params,frame.reveal,frame.release,guides]);
    if (drawingKey!==key) {
      drawingKey=key;
      state=model.compute(params);
      context.save();
      if (state.error) {
        geometry=null;
        context.fillStyle='#122e3b'; context.fillRect(0,0,width,height);
        context.fillStyle='#fff'; context.font='17px sans-serif'; context.textAlign='center';
        context.fillText(state.error,width*.5,height*.5,width-24);
      } else geometry=model.draw(context,width,height,state,frame);
      context.restore();
    }
    board(frame);
    caption(frame);
    playback();
  }

  function pause() {
    playing=false; ticket++;
    cancelAnimationFrame(raf);
    audio.pause();
  }
  function stopRelease() {
    cancelAnimationFrame(releaseID);
    releaseID=0; release=null;
  }
  function setClock() {
    clock=lastAdvance=performance.now();
    offset=position;
  }
  function useCaptions(id) {
    if (id!==ticket) return;
    audio.pause();
    fallback=true;
    setClock();
  }
  function tick(now) {
    if (!playing) return;
    if (fallback) position=offset+Math.max(0,now-clock)*speed/1000;
    else if (audio.ended) position=lesson.total;
    else if (!audio.seeking && audio.readyState>=2 && audio.currentTime>position) {
      position=audio.currentTime;
      lastAdvance=now;
    } else if (now-lastAdvance>2400) useCaptions(ticket);
    if (position>=lesson.total-.001) {
      position=lesson.total;
      pause();
    }
    paint();
    if (playing) raf=requestAnimationFrame(tick);
  }
  function jump(seconds, run) {
    pause(); stopRelease();
    trial=null; poster=false;
    position=clamp(seconds,0,lesson.total);
    if (run && position<lesson.total) {
      playing=true;
      setClock();
      const id=ticket;
      if (!fallback) {
        try {
          audio.currentTime=position;
          audio.playbackRate=speed;
          audio.play().catch(()=>useCaptions(id));
        } catch { useCaptions(id) }
      }
      raf=requestAnimationFrame(tick);
    }
    paint();
  }
  function explore(changes, snap=false) {
    if (!changes) return;
    if (playing) pause();
    stopRelease();
    trial={...params,...changes};
    if (snap) {
      for (const c of lesson.controls) {
        if (!Object.hasOwn(changes,c.key)) continue;
        const value=c.min+Math.round((changes[c.key]-c.min)/c.step)*c.step;
        trial[c.key]=clamp(Number(value.toFixed(10)),c.min,c.max);
      }
    }
    poster=false;
    paint();
  }
  function letGo() {
    const reset=release!=null;
    explore({});
    if (reset) return;
    const start=performance.now(), end=model.releaseDuration(state);
    const animate=now=>{
      release=clamp((now-start)/4000,0,end);
      releaseID=release<end?requestAnimationFrame(animate):0;
      paint();
    };
    animate(start);
  }
  function displayInput(c, value) {
    return model.angleLabel ? model.angleLabel(value) : inputReading(value,c)+c.unit;
  }
  function columns() {
    const cols=lesson.controls.map(c=>({...c,display:v=>displayInput(c,v)}));
    if (lesson.kind==='refraction') {
      const {lowName,highName}=lesson.config;
      cols.push({key:'reverse', label:'入射方向',unit:'',display:v=>v?highName+'→'+lowName:lowName+'→'+highName});
    } else if (lesson.kind==='circuit') {
      cols.push({key:'parallel',label:'连接方式',unit:'',display:v=>v?'并联':'串联'});
    }
    return cols;
  }
  function updateNotes() {
    const list=$('rows'), cols=columns();
    const empty=!notes.length;
    $('clear').hidden=empty; $('export').disabled=empty;
    let verdict='记录保留在当前页面，关闭前可导出。';
    list.replaceChildren();
    if (empty) {
      const message=el('p','记下第一组条件，改变一个量再记录。点记录可恢复当时的条件。');
      message.className='empty';
      list.append(message);
    } else {
      notes.forEach(({p,facts,status},index)=>{
        const row=el('button'), desc=el('span',cols.map(c=>c.label+' '+c.display(p[c.key])).join('　'));
        desc.append(el('small',facts.map(([name,v,u])=>name+' '+v+u).join('　')));
        row.className='line';
        row.append(el('span',String(index+1).padStart(2,'0')), desc, el('span',status));
        row.title='恢复第 '+(index+1)+' 组实验条件';
        row.onclick=()=>{
          explore(p);
          if (innerWidth<=970) $('bench').scrollIntoView({block:'start'});
        };
        list.append(row);
      });
      verdict='再记一组，对比读数。';
      if (notes.length>=2) {
        const [a,b]=notes.slice(-2);
        const changes=cols.filter(c=>a.p[c.key]!==b.p[c.key]);
        verdict=!changes.length?'最近两组条件相同。':
          changes.length>1?'最近两组改变了多个条件，无法单独判断一个量的影响。':
          '最近两组只改变了'+changes[0].label+'。'+(a.status!==b.status?a.status+' → '+b.status:'对比两组读数。');
      }
    }
    set($('verdict'),verdict);
    list.scrollTop=list.scrollHeight;
  }
  $('save').onclick=()=>{
    if (state.error) return;
    const facts=state.facts.filter(([name,,unit])=>
      !lesson.controls.some(c=>c.label===name && c.unit===unit)
      && !(lesson.kind==='refraction' && name==='入射角 i'));
    notes.push({p:{...params},facts:facts.map(row=>row.slice()),status:state.status});
    updateNotes();
  };
  $('clear').onclick=()=>{notes.length=0; updateNotes()};
  $('export').onclick=()=>{
    const title=(name,unit)=>unit?name+' ('+unit+')':name;
    const cols=columns();
    // Preserve changing labels (e.g. static versus kinetic friction) in distinct fields.
    const names=[...new Set(notes.flatMap(n=>n.facts.map(([label,v,u])=>title(label,u))))];
    const rows=[['序号',...cols.map(c=>title(c.label,c.unit)),...names,'状态']];
    notes.forEach(({p,facts,status},i)=>{
      const values=new Map(facts.map(([k,v,u,raw])=>[title(k,u),raw??v]));
      rows.push([i+1,...cols.map(c=>lesson.controls.some(k=>k.key===c.key) ? p[c.key] : c.display(p[c.key])),
        ...names.map(k=>values.get(k)??''),status]);
    });
    const quote=value=>{
      let s=String(value);
      if (/^\s*[=+@-]/.test(s) && !Number.isFinite(Number(s))) s="'"+s;
      return '"'+s.replaceAll('"','""')+'"';
    };
    const text=rows.map(row=>row.map(quote).join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob(['\uFEFF'+text],{type:'text/csv;charset=utf-8'}));
    const a=el('a'); a.href=url; a.download=lesson.tab+'-实验记录.csv'; a.click();
    setTimeout(()=>URL.revokeObjectURL(url),4000);
  };
  $('play').onclick=()=>{
    if (playing) { pause(); paint() }
    else jump(position>=lesson.total?0:position,true);
  };
  $('replay').onclick=()=>jump(0,true);
  $('rate').onclick=()=>{
    const rates=[.75,1,1.25,1.5,2];
    speed=rates[(rates.indexOf(speed)+1)%rates.length];
    audio.playbackRate=speed;
    setClock();
    playback();
  };
  $('sound').onclick=()=>{
    if (fallback) {
      fallback=false;
      audio.muted=muted=false;
      jump(position>=lesson.total?0:position,true);
    } else {
      audio.muted=muted=!muted;
      playback();
    }
  };
  $('full').hidden=!document.fullscreenEnabled;
  $('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
  timeline.onpointerdown=()=>{resume=playing; pause(); playback()};
  timeline.oninput=()=>{
    const value=timeline.valueAsNumber;
    jump(value>=Number(timeline.max)?lesson.total:value,false);
  };
  function finishSeek() {
    if (resume && position<lesson.total) jump(position,true);
    resume=false;
  }
  timeline.onchange=finishSeek;
  timeline.onpointerup=finishSeek;
  timeline.onpointercancel=()=>{resume=false};
  canvas.onpointerdown=e=>{
    if (!geometry || pointer || e.button!==0) return;
    const box=canvas.getBoundingClientRect();
    const drag=model.drag(geometry,e.clientX-box.left,e.clientY-box.top,params);
    if (!drag) return;
    pointer={id:e.pointerId,drag};
    canvas.setPointerCapture(e.pointerId);
    canvas.onpointermove(e);
  };
  canvas.onpointermove=e=>{
    if (!pointer || e.pointerId!==pointer.id) return;
    const box=canvas.getBoundingClientRect();
    explore(pointer.drag(e.clientX-box.left,e.clientY-box.top),true);
  };
  canvas.onlostpointercapture=()=>{pointer=null};
  canvas.onkeydown=e=>{
    if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const c=lesson.controls.find(v=>v.key===lesson.config.x)||lesson.controls[0];
    explore({[c.key]:params[c.key]+(e.shiftKey?10:1)*c.step*(['ArrowLeft','ArrowDown'].includes(e.key)?-1:1)},true);
  };
  window.addEventListener('keydown',e=>{
    if (e.code==='Space' && !e.repeat && !e.target.closest('button,input')) {
      e.preventDefault(); $('play').click();
    }
  });
  $('tabs').hidden=work.experiments.length===1;
  work.experiments.forEach((exp,i)=>{
    const btn=el('button',exp.tab);
    btn.onclick=()=>{if (lesson!==exp) select(i)};
    $('tabs').append(btn);
  });
  select(0);
  new ResizeObserver(resize).observe($('zone'));
})();
