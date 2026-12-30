const shapes={
  play:'<path fill="currentColor" stroke="none" d="M6 5Q6 3 8 4L20 11Q22 12 20 13L8 20Q6 21 6 19Z"/>',
  pause:'<path d="M8 5v14M16 5v14" stroke-width="4"/>',
  back:'<path d="M3 4v6h6M3 10A9 9 0 1 1 5 18"/>',
  sound:'<path d="M3 9h4l5-4v14l-5-4H3zm13-.5a5 5 0 0 1 0 7m3-10a9 9 0 0 1 0 13"/>',
  quiet:'<path d="M3 9h4l5-4v14l-5-4H3zm13 1 5 5m-5 0 5-5"/>',
  book:'<path d="M12 6Q7 3 2 5v13q5-2 10 1 5-3 10-1V5q-5-2-10 1v13"/>',
  next:'<path d="M3 12h17m-6-6 6 6-6 6"/>'
};
const all=(el,selector)=>[...el.querySelectorAll(selector)];
const icon=key=>'<svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9">'+shapes[key]+'</svg>';
const ui=(tag,cls,txt='')=>{const el=document.createElement(tag);el.className=cls;el.textContent=txt;return el};
const mark=(b,desc)=>{b.title=desc;b.setAttribute('aria-label',desc)};
const btn=(cls,desc,symbol,fn)=>{
  const b=ui('button',cls);b.type='button';mark(b,desc);
  if(symbol)b.innerHTML=icon(symbol);
  b.addEventListener('click',fn);
  for(const k of ['mousedown','touchstart'])b.addEventListener(k,e=>e.stopPropagation());
  return b;
};
const durationText=ms=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');

// "spoken" follows the current word interval and clears gaps between phrases.
// Keep the original paragraph only in the legacy full-text mode.
function spokenCursor(row,caption,seek){
  const {text,words}=row.track;
  const phrase=ui('p','story-text phrase'),line=ui('span','phrase-line');
  phrase.append(line);caption.append(phrase);
  let last=-1,first=0;
  const pieces=words.map((w,i)=>{
    const prev=words[i-1];
    if(!prev||w.ms-prev.stop>155||/[，。！？、；：…\n]/u.test(text.slice(prev.end,w.start))||
       w.end-words[first].start>16)first=i;
    const node=ui('span','',text.slice(w.start,w.end));
    node.addEventListener('click',e=>{e.stopPropagation();seek(w.ms)});
    return {...w,node,first};
  });
  return t=>{
    let lo=0,hi=pieces.length;
    while(lo<hi){const mid=(lo+hi)>>1;if(pieces[mid].ms<=t)lo=mid+1;else hi=mid}
    const n=lo>0&&t<pieces[lo-1].stop?lo-1:-1;
    if(n===last)return;
    if(last!==-1)pieces[last].node.classList.remove('live-word');
    last=n;line.replaceChildren();
    caption.classList.toggle('speaking',n!==-1);
    if(n!==-1){
      for(let i=pieces[n].first;i<=n;i++)line.append(pieces[i].node);
      pieces[n].node.classList.add('live-word');
    }
  };
}
function attach(bundle){
  const root=document.getElementById('book-root'),reader=window.CourseForgeBookReader;
  const frame=root.querySelector('.book-frame'),footer=root.querySelector('.reader-footer');
  const leaves=all(frame,'.sheet'),thumbs=all(footer,'.thumbnail');
  const ids=['cover',...bundle.ids],rows=[null],errors=[];
  const busy=()=>frame.getAttribute('aria-busy')==='true';
  const canBegin=()=>!document.hidden&&!root.classList.contains('literacy-open');
  const visible=()=>thumbs.flatMap((thumb,i)=>thumb.getAttribute('aria-current')==='page'?[i]:[]);
  const options=bundle.playback||{},captionMode=options.captions||'line';
  const strict=captionMode!=='line';
  const fallbackCaptions=captionMode==='spoken'&&options.fallbackCaptions===true;
  root.classList.toggle('timed-captions',strict);
  let autoTurn=false,trail=null;
  const panel=ui('section','listen');
  panel.setAttribute('aria-label','绘本动画');
  const start=btn('listen-start','翻开绘本','book',()=>reader.goTo(ids[1]));
  start.append('翻开绘本');start.insertAdjacentHTML('beforeend',icon('next'));
  const strip=ui('div','listen-strip');
  const open=ui('div','listen-open');open.append(start);
  const selectPages=ui('div','listen-tabs');
  const play=btn('listen-main','播放','play',()=>{if(!busy())player.toggle()});
  const repeat=btn('listen-repeat','重播本页','back',()=>{if(!busy())player.jump(0,true)});
  const sound=btn('listen-sound','静音','sound',()=>player.toggleSound());
  const speed=btn('listen-speed','切换倍速','',()=>{
    const rates=[1,1.25,1.5,.5,.75];player.changeRate(rates[(rates.indexOf(player.state().rate)+1)%rates.length]);
  });
  const word=btn('listen-all','显示全文','',()=>{
    full=!full;
    root.classList.toggle('show-whole-text',full);
    if(full)player.pause();
    update(player.state());
  });
  const clock=ui('span','listen-time','0:00'),total=ui('span','listen-time listen-total','0:00');
  const rail=ui('input','listen-range');rail.type='range';rail.min='0';rail.step='1';rail.value='0';mark(rail,'浏览动作');
  strip.append(selectPages,play,repeat,clock,rail,total,speed,sound,word);
  const warning=ui('div','listen-note');warning.setAttribute('role','status');warning.hidden=true;
  const review=ui('div','listen-review');
  review.hidden=true;
  panel.append(open,strip,review,warning);
  let previousReview='';
  let wanted=null,active=0,old=[],folding=false,resume=false,drag=null,ready=false,full=false;
  let epoch=0,disposed=false;
  const cancel=new AbortController(),signal=cancel.signal;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const cache=new Map();
  const available=i=>!!rows[i]&&!rows[i].failed&&!rows[i].variant&&(!rows[i].idle||autoTurn);
  const presented=row=>!!row.paint&&(!row.canvas||row.canvas.isConnected);
  const readAll=btn('start-series','整本连播','play',()=>{
    if(!busy()&&ready&&visible().includes(0)){
      reader.restorePictures();
      setAutoTurn(true);wanted=1;reader.goTo(ids[1]);
    }
  });
  const endAll=btn('stop-series','退出连播','',()=>{
    setAutoTurn(false);wanted=null;resume=false;player.pause();
    if(rows[active]?.idle){const leaf=rows[active];run(0,false);detach(leaf)}
  });
  const restart=root.querySelector('[aria-label="重新阅读整本"]');
  function setAutoTurn(on){
    autoTurn=on;
    if(options.continuous){restart.hidden=on;endAll.hidden=!on}
  }
  if(options.continuous){
    readAll.append('整本连播');open.append(readAll);
    endAll.textContent='退出连播';endAll.hidden=true;restart.after(endAll);
  }
  const player=transport(draw,update,err=>report(active,err),completed=>{
    if(disposed||busy()||drag||folding||full||!canBegin()||completed!==rows[active])return;
    const next=active+1;
    if(visible().includes(next)&&available(next)&&rows[next].paint)run(next,true);
    if(autoTurn&&completed===rows[active]){
      if(!available(next)){
        setAutoTurn(false);
        if(completed.idle){run(0,false);detach(completed)}
        return;
      }
      wanted=next;reader.goTo(ids[next]);
    }
  });
  function report(i,err){
    const row=rows[i];
    setAutoTurn(false);
    errors.push({page:i,message:String(err?.message||err).slice(0,180)});
    if(row){
      row.failed=true;detach(row);
      row.sheet.querySelector('.picture')?.removeAttribute('data-fold-art');
    }
    if(active===i){active=0;player.select(null,false)}
    warning.hidden=false;warning.textContent='第 '+i+' 页使用静态插画';
    update(player.state());
  }
  function textCursor(page,row,caption){
    const marks=row.track.words;
    if(!marks.length||captionMode==='off'||captionMode==='spoken'&&row.track.silent)return ()=>{};
    if(captionMode==='spoken')return spokenCursor(row,caption,t=>{
      if(!busy()&&available(page)&&page===active&&visible().includes(page))player.jump(t,true);
    });
    const text=row.track.text;
    const lines=row.scene.lines||text.split(/\r?\n/).filter(Boolean);
    const spoken=ui('p','story-text phrase');
    spoken.setAttribute('aria-hidden','true');caption.append(spoken);
    let at=0,ptr=-1;
    const words=[];
    for(const line of lines){
      while(text[at]==='\n'||text[at]==='\r')at++;
      if(text.slice(at,at+line.length)!==line)fail('字幕分句与正文不符');
      const end=at+line.length;
      let cur=at;
      const ln=ui('span','phrase-line');ln.hidden=true;spoken.append(ln);
      for(const w of marks){
        if(w.start<at||w.start>=end)continue;
        if(w.start>cur)ln.append(text.slice(cur,w.start));
        const span=ui('span','',text.slice(w.start,Math.min(end,w.end)));
        span.addEventListener('click',e=>{
          e.stopPropagation();
          if(busy()||!available(page)||!visible().includes(page))return;
          if(active!==page)run(page,false);
          player.jump(w.ms,true);
        });
        ln.append(span);words.push({line:ln,span,ms:w.ms});cur=w.end;
      }
      ln.append(text.slice(cur,end));at=end;
    }
    if(!words.length)fail('缺少朗读标记');
    return t=>{
      let n=words.length-1;
      while(n>0&&words[n].ms>t+24)n--;
      if(n!==ptr){
        if(ptr>=0){words[ptr].line.hidden=true;words[ptr].span.removeAttribute('class')}
        words[n].line.hidden=false;ptr=n;
      }
      words[n].span.classList.toggle('live-word',t+24>=words[n].ms&&t<row.track.duration-100);
    };
  }
  function draw(row,ms,clips){
    if(disposed||row!==rows[active]||!row.paint||row.failed)return;
    try{
      const all=row.paint(ms,clips);mirror(row,ms,all);
      row.at(!strict||reading(player.state())?ms:-1);row.pos=ms;
      trail?.frame(row,ms);
    }
    catch(e){report(row.index,e);return}
    if(drag===null)rail.value=String(Math.round(ms));
    rail.style.setProperty('--ratio',(100*ms/row.track.duration).toFixed(2)+'%');
    const tc=durationText(ms);
    if(tc!==clock.textContent)clock.textContent=tc;
  }
  function reading(state){
    const row=rows[active];
    // A timed, intentionally soundless presentation keeps its own clock.
    // Failed media may use that clock only with a verified non-silent track.
    const blocked=row?.audio&&state.wall;
    return state.playing&&!state.resetting&&!state.waiting&&!folding&&!drag&&!document.hidden&&
      !row?.track.silent&&(!blocked||fallbackCaptions&&row.verifiedSignal);
  }
  function update(state){
    trail?.sync(state);
    const focused=rows[active],pair=visible();
    const cover=pair.includes(0),end=focused&&state.ms>=state.duration-1;
    open.hidden=!cover;strip.hidden=cover||!focused;
    review.hidden=cover||!!focused;
    if(!review.hidden){
      const key=pair.join(',')+':'+errors.length;
      if(key!==previousReview){
        previousReview=key;
        review.replaceChildren();
        const previous=rows.filter(r=>r&&available(r.index)&&r.index<pair[0]).slice(-2);
        for(const row of previous){
          const i=row.index;
          const label='重看第 '+i+' 页';
          const back=btn('listen-resume',label,'back',()=>{if(!busy())thumbs[i].click()});
          back.append(label);review.append(back);
        }
      }
    }
    for(const row of rows.slice(1)){
      if(!row)continue;
      const here=row.index===active;
      if(strict)row.at(here&&reading(state)?state.ms:-1);
      row.pick.hidden=!pair.includes(row.index)||!available(row.index);
      row.pick.setAttribute('aria-pressed',String(here));row.sheet.classList.toggle('focus-leaf',here);
      if(row.pick.disabled!==folding)row.pick.disabled=folding;
    }
    selectPages.hidden=pair.filter(available).length<2;
    const symbol=state.playing?'pause':end?'back':'play';
    play.innerHTML=icon(symbol);mark(play,state.playing?'暂停':end?'再看一遍':'播放');
    sound.hidden=!focused?.audio||fallbackCaptions&&!!focused.track.silent;
    word.hidden=!pair.some(i=>available(i)&&rows[i].track.words.length);
    review.querySelectorAll('button').forEach(b=>b.disabled=folding);
    const canHear=state.volume&&!state.wall;
    const retry=fallbackCaptions&&!sound.hidden&&state.wall;
    sound.classList.toggle('listen-retry',retry);
    sound.innerHTML=retry?'<span>重试<br>声音</span>':icon(canHear?'sound':'quiet');
    mark(sound,retry?'重试声音':canHear?'静音':'打开声音');
    speed.textContent=state.rate+'×';mark(speed,'当前 '+state.rate+' 倍，点击切换');
    if(strict)word.hidden=true;
    word.textContent=full?'跟读':'全文';mark(word,full?'显示跟读字幕':'显示全文');
    for(const b of [play,repeat,sound,speed,rail,word])b.disabled=folding||!active;
    if(state.playing&&full){full=false;root.classList.remove('show-whole-text');word.textContent='全文';mark(word,'显示全文')}
  }
  // Both halves of a spread show one world. The playing page drives its
  // partner's canvas, so a character walking off the left page appears on the right.
  function mirror(row,ms,all){
    const p=rows[row.partner];
    if(!p||p===row||!p.raw||p.failed||!visible().includes(p.index))return;
    try{p.raw(ms,all,row.scene,false,trail)}catch(e){report(p.index,e)}
  }
  // A poster may contain a later pose of the same actor. Keep it for the
  // thumbnail and fallback, but print only the panorama on the reverse.
  function preparePaper(row,pic){
    if(!row?.spread||row.version!==2||row.failed||row.variant)return;
    const s=row.scene,src=bundle.pool[s.background];
    if(!s.view||s.stillOnly||!src?.startsWith('data:image/'))return;
    const [left,width]=s.view,world=s.size[0];
    if(!(world>width&&width>0))return;
    pic.style.setProperty('--fold-image','url("'+src+'")');
    pic.style.setProperty('--fold-size',100*world/width+'%');
    pic.style.setProperty('--fold-x',100*left/(world-width)+'%');
    pic.style.backgroundColor=s.paper;
    pic.setAttribute('data-fold-art','');
    // Mesh sockets require a prepared model. Leave GLB loading to ensure().
    if((s.narrowFocus||s.canvasArt)&&!s.actors.some(a=>a.model3d)){
      try{
        const score=compile(row),due=score.clips.filter(a=>a.scheduled<=0);
        alignPaper(pic,s,Rig.sample(s,[...score.history,...due],0,false));
      }catch{ /* The normal playback path reports an invalid scene. */ }
    }
  }
  function alignPaper(pic,scene,world){
    const left=StageArt.viewLeft(scene,world);
    pic.style.setProperty('--fold-mobile-x',100*left/(scene.size[0]-scene.view[1])+'%');
  }
  function detach(row){
    ++row.ticket;row.loading=null;
    if(row.canvas){row.canvas.remove();row.canvas.width=row.canvas.height=1}
    if(typeof MeshStage!=='undefined'&&row.raw)MeshStage.release(row.scene);
    row.canvas=null;row.paint=null;row.raw=null;row.score=null;row.pos=0;row.narrowWorld=null;
    row.sheet.classList.remove('can-move','timed-leaf','focus-leaf');
    row.at(strict?-1:0);
  }
  async function ensure(i){
    if(!available(i))return;
    const row=rows[i];
    if(row.paint)return;
    if(row.loading)return row.loading;
    const cv=ui('canvas','leaf-canvas');cv.setAttribute('aria-hidden','true');
    const ticket=++row.ticket;
    row.loading=(async()=>{
      try{
        if(row.audio&&(captionMode==='spoken'||row.scene.actions.some(c=>c.sounds))){
          const nonSilent=await checkSignal(row,row.audio);
          if(disposed||row.ticket!==ticket||!available(i))return;
          row.verifiedSignal=nonSilent===true;
        }
        const raw=row.scene.stillOnly?()=>{}:await createScene(row,bundle.pool,cv,cache);
        const score=compile(row);
        if(disposed||row.ticket!==ticket||!available(i))return;
        const paint=(ms,clips)=>{
          const all=score.history.length?[...score.history,...clips]:clips;
          const world=raw(ms,all,row.scene,row.single,trail);
          if(row.single&&row.spread&&(row.scene.narrowFocus||row.scene.canvasArt))row.narrowWorld=world;
          return all;
        };
        paint(0,score.clips.filter(a=>a.scheduled===0));
        row.score=score;row.paint=paint;row.raw=raw;
        if(!row.scene.stillOnly){
          row.canvas=cv;
          const pic=row.sheet.querySelector('.picture');
          if(!pic.hasAttribute('data-fold-art'))pic.append(cv);
        }
        row.sheet.classList.add('can-move');
        row.sheet.classList.toggle('timed-leaf',row.track.words.length>0||strict&&!!row.audio);
      }catch(e){if(!disposed&&ticket===row.ticket)report(i,e)}
    })();
    return row.loading;
  }
  function run(i,auto){
    if(i&&(!available(i)||!rows[i].paint))i=0;
    active=i;drag=null;
    const row=rows[i];
    if(row){
      rail.max=row.track.duration;total.textContent=durationText(row.track.duration);
      rail.value=0;clock.textContent='0:00';
    }
    player.select(row,auto&&canBegin());update(player.state());
  }
  function openPage(i){
    if(!ready||disposed||busy()||!visible().includes(i)||!available(i))return;
    if(!presented(rows[i])){wanted=i;settle();return}
    if(i===active)player.toggle();
    else run(i,true);
  }
  async function settle(){
    if(!ready||disposed)return;
    const own=++epoch;
    if(busy()){
      if(!folding){
        resume=player.state().playing||!!drag?.resume;
        drag=null;folding=true;player.pause();update(player.state());
      }
      return;
    }
    const v=visible(),selected=ids.indexOf(reader.getState().pageId);
    // The native reader defers completion until the terminal leaf has painted.
    if(!v.includes(selected))return;
    if(!folding&&v.length===1&&old.length===2&&active===old[1]&&v[0]===old[0]){
      old=[active];reader.goTo(ids[active],false);return;
    }
    if(v.includes(0)&&wanted!==1)setAutoTurn(false);
    const comparing=v.some(i=>rows[i]?.variant);
    for(const i of v)if(rows[i])rows[i].single=v.length===1;
    if(comparing)setAutoTurn(false);
    if(active&&(!v.includes(active)||!available(active)))run(0,false);
    const kept=new Set();
    for(const row of rows){
      if(!row)continue;
      if(!v.includes(row.index)||!available(row.index)){
        if(row.paint||row.loading)detach(row);
      }else if(row.version===2){
        for(const key of StageArt.assets(row.scene))kept.add(key);
      }
    }
    for(const key of cache.keys())if(!kept.has(key))cache.delete(key);
    await Promise.all(v.map(ensure));
    if(disposed||own!==epoch||busy())return;
    const wasFolding=folding;folding=false;
    for(const i of v){
      // Sync a spread's right half to the left half's pose right after load so it
      // never briefly flashes the end-of-left-page pose before left playback starts.
      const row=rows[i];
      if(!row?.spread||!available(i)||!row.paint||row.partner===active)continue;
      if(row.spread.side!=='left'&&i!==active)continue;
      const due=row.score.clips.filter(a=>a.scheduled<=row.pos);
      try{mirror(row,row.pos,row.paint(row.pos,due))}catch(e){report(i,e)}
    }
    // The two audio/image decodes can finish on different frames. Attach
    // both painted canvases together, after mirror() has fixed their time.
    for(const i of v){
      const row=rows[i];
      if(!row?.canvas||row.canvas.isConnected)continue;
      const pic=row.sheet.querySelector('.picture');
      if(row.single&&row.narrowWorld)alignPaper(pic,row.scene,row.narrowWorld);
      pic.append(row.canvas);
    }
    if(v.includes(0)&&full){full=false;root.classList.remove('show-whole-text')}
    if(v.includes(wanted)&&available(wanted)){
      const target=wanted;wanted=null;
      if(target!==active)run(target,!full);
      else if(wasFolding&&resume&&canBegin())player.begin();
    }else if(!active||!v.includes(active)||!available(active)){
      const i=v.find(available)||0;
      if(i!==active)run(i,!!i&&!full&&!comparing&&!reduced.matches);
    }else if(wasFolding&&resume&&canBegin())player.begin();
    old=v;resume=false;update(player.state());
  }
  const watch=new MutationObserver(changes=>{
    let dirty=false;
    for(const e of changes){
      if(e.type==='attributes'){dirty=true;continue}
      for(const copy of e.addedNodes){
        if(copy.matches?.('.picture')){
          const sheet=copy.closest('.sheet');
          const i=leaves.indexOf(sheet),row=rows[i];
          if(!row)continue;
          row.variant=copy.querySelector('img')?.getAttribute('src')!==row.poster;
          if(!row.variant)bindTap(copy,i);
          if(row.variant&&active===i)player.pause();
          dirty=true;continue;
        }
        if(!copy.matches?.('.sheet')||leaves.includes(copy))continue;
        // StPageFlip clones a leaf in portrait mode. cloneNode cannot copy pixels.
        const row=rows[Number(copy.dataset.slot)];
        const cv=copy.querySelector('.leaf-canvas');
        const paper=copy.querySelector('[data-fold-art]');
        if(paper&&cv){
          cv.remove();
          if(row?.single&&row.narrowWorld)alignPaper(paper,row.scene,row.narrowWorld);
        }else if(row?.canvas&&cv&&!row.failed)cv.getContext('2d').drawImage(row.canvas,0,0);
        copy.inert=true;copy.setAttribute('aria-hidden','true');
      }
    }
    if(dirty)settle();
  });
  watch.observe(frame,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-busy']});
  for(const thumb of thumbs)watch.observe(thumb,{attributes:true,attributeFilter:['aria-current']});
  thumbs.forEach((thumb,i)=>thumb.addEventListener('click',()=>{
    wanted=null;
    if(!ready||!available(i))return;
    if(!busy()&&visible().includes(i)&&presented(rows[i])){
      if(active!==i)run(i,true);
    }else wanted=i;
  },{capture:true,signal}));
  function pauseForSeek(){
    if(!active||folding||drag!==null)return;
    drag={resume:player.state().playing};player.pause();
  }
  function finishSeek(){
    if(drag===null)return;
    const on=drag.resume;drag=null;
    if(!folding&&active)player.jump(rail.valueAsNumber,on);
  }
  rail.addEventListener('pointerdown',pauseForSeek);
  rail.addEventListener('input',()=>{
    if(!active||folding)return;
    pauseForSeek();player.jump(rail.valueAsNumber,false);
  });
  for(const name of ['pointerup','pointercancel','blur','change'])rail.addEventListener(name,finishSeek);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){resume=false;player.pause()}},{signal});
  window.addEventListener('pagehide',()=>{resume=false;player.pause()},{signal});
  document.addEventListener('keydown',e=>{
    if(e.code!=='Space'||e.repeat||e.target.closest('input,button,select,textarea,summary')||busy())return;
    e.preventDefault();if(visible().includes(0))reader.goTo(ids[1]);else if(active)player.toggle();
  },{signal});
  function bindTap(target,i){
    preparePaper(rows[i],target);
    let start=null;
    target.addEventListener('pointerdown',e=>{
      if(e.button===0)start={x:e.clientX,y:e.clientY,id:e.pointerId};
    });
    target.addEventListener('pointermove',e=>{
      if(start&&Math.hypot(e.clientX-start.x,e.clientY-start.y)>6)start=null;
    });
    target.addEventListener('pointercancel',()=>{start=null});
    target.addEventListener('pointerup',e=>{
      const s=start;start=null;
      if(!s||s.id!==e.pointerId||busy()||!visible().includes(i))return;
      requestAnimationFrame(()=>!disposed&&(i===0?reader.goTo(ids[1]):openPage(i)));
    });
  }
  root.addEventListener('courseforge-activity',()=>{resume=false;player.pause()},{signal});
  bindTap(leaves[0].querySelector('.cover-art'),0);
  const byId=new Map(bundle.pages.map(s=>[s.id,s]));
  for(let i=1;i<ids.length;i++){
    let spec=byId.get(ids[i]);
    if(!spec&&options.continuous){
      // Static leaves only receive a clock during explicit continuous reading.
      spec={id:ids[i],version:2,idle:true,scene:{id:ids[i],actors:[],props:[],actions:[],stillOnly:true},
        track:{text:'',words:[],duration:options.staticPageMs}};
    }
    if(!spec){rows.push(null);continue}
    const sheet=leaves[i],pic=sheet.querySelector('.picture'),body=sheet.querySelector('.caption');
    sheet.dataset.slot=i;
    const pick=btn('listen-page','播放第 '+i+' 页','',()=>openPage(i));
    pick.textContent='第 '+i+' 页';selectPages.append(pick);
    const row={...spec,audio:bundle.pool[spec.audio],index:i,sheet,pick,pos:0,ticket:0,
      poster:pic.querySelector('img')?.getAttribute('src'),at:()=>{}};
    rows.push(row);
    try{row.at=textCursor(i,row,body);row.at(strict?-1:0);bindTap(pic,i)}
    catch(e){report(i,e)}
  }
  for(const row of rows)if(row?.spread)row.partner=ids.indexOf(row.spread.partner);
  strip.hidden=true;root.insertBefore(panel,footer);
  ready=true;
  if(bundle.trail)trail=installTrail({
    root,frame,bundle,rows,player,signal,busy,readAll,endAll,setAutoTurn,active:()=>active,
    visible,canBegin,thumbs
  });
  const destroy=reader.destroy;
  reader.destroy=()=>{
    if(disposed)return;
    disposed=true;epoch++;ready=false;
    trail?.destroy();watch.disconnect();cancel.abort();player.select(null,false);
    for(const row of rows)if(row)detach(row);
    cache.clear();audioChecks.clear();endAll.remove();panel.remove();delete window.CourseForgeBookMotion;
    destroy();
  };
  window.CourseForgeBookMotion=Object.freeze({
    read:()=>({active,visible:visible(),folding,full,ready,autoTurn,errors:[...errors],
      decoded:cache.size,pages:rows.slice(1).map(r=>r?{ms:r.pos,loaded:presented(r),failed:!!r.failed}:null),
      ...player.inspect()}),
    seek:(ms,play=false)=>active&&!busy()?player.jump(ms,play):false,
    poster:async id=>{
      const row=rows[ids.indexOf(id)];
      if(!row||row.scene.stillOnly)return row?.poster;
      return posterFor(byId.get(id),bundle.pool);
    },
    pause:()=>player.pause()
  });
  settle();
}
const dataNode=document.getElementById('motion-data');
const motionBook=JSON.parse(dataNode.textContent);dataNode.remove();
attach(motionBook);
