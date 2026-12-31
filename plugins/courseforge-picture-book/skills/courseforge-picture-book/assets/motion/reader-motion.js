const all=(el,selector)=>[...el.querySelectorAll(selector)];
const icon=window.CourseForgeBook.icon;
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

function attach(bundle){
  const root=document.getElementById('book-root'),reader=window.CourseForgeBookReader;
  const {say,hooks}=reader;
  const frame=root.querySelector('.book-frame'),footer=root.querySelector('.reader-footer');
  const leaves=[root.querySelector('.cover-sheet'),...all(frame,'.sheet')],thumbs=all(root,'.thumbnail');
  const ids=['cover',...bundle.ids],rows=[null],errors=[];
  const busy=()=>frame.getAttribute('aria-busy')==='true';
  const canBegin=()=>!document.hidden&&!root.classList.contains('literacy-open')&&!root.querySelector('dialog[open]');
  const visible=()=>thumbs.flatMap((thumb,i)=>thumb.getAttribute('aria-current')==='page'?[i]:[]);
  const options=bundle.playback||{},captionMode=options.captions||'line';
  const strict=captionMode!=='line';
  const fallbackCaptions=captionMode==='spoken'&&options.fallbackCaptions===true;
  root.classList.toggle('timed-captions',strict);
  let autoTurn=false,trail=null;
  const panel=ui('section','listen');
  panel.setAttribute('aria-label',say('绘本播放','Playback'));
  const open=root.querySelector('.listen-open'),strip=ui('div','listen-strip');
  const selectPages=ui('div','listen-tabs');
  const play=btn('listen-main',say('播放','Play'),'play',()=>{if(!busy())player.toggle()});
  const repeat=btn('listen-repeat',say('重播本页','Replay page'),'restart',()=>{if(!busy())player.jump(0,true)});
  const sound=btn('listen-sound',say('静音','Mute'),'volume',()=>player.toggleSound());
  const tempo=ui('dialog','listen-tempo'),rateTitle=say('朗读速度','Reading speed');
  tempo.setAttribute('aria-label',rateTitle);tempo.append(ui('h2','',rateTitle));
  let resumeSpeed=false;
  tempo.addEventListener('close',()=>{
    if(resumeSpeed&&canBegin()&&!busy())player.begin();
    resumeSpeed=false;
  });
  const speed=btn('listen-speed',rateTitle,'',()=>{
    if(!busy()&&!tempo.open){
      resumeSpeed=player.state().playing;player.pause();tempo.showModal();
    }
  });
  for(const rate of [.5,.75,1,1.15,1.25,1.5]){
    const option=btn('tempo-choice',rate+'×','',()=>{
      player.changeRate(rate);reader.prefs.rate=rate;reader.remember();tempo.close();
    });
    option.textContent=rate+'×';option.dataset.rate=rate;tempo.append(option);
  }
  tempo.addEventListener('click',e=>{if(e.target===tempo)tempo.close()});
  root.append(tempo);
  const clock=ui('span','listen-time','0:00'),total=ui('span','listen-time listen-total','0:00');
  const time=ui('span','listen-clock');time.append(clock,' / ',total);
  const tape=ui('div','listen-tape'),head=ui('div','listen-head');
  const count=ui('span','listen-count');
  head.append(count,selectPages,time);
  const rail=ui('input','listen-range');rail.type='range';rail.min='0';rail.step='1';rail.value='0';
  mark(rail,say('本页朗读进度','Page progress'));tape.append(head,rail);
  strip.append(play,repeat,tape,speed,sound);
  const warning=ui('div','listen-note');warning.setAttribute('role','status');warning.hidden=true;
  const review=ui('div','listen-review');
  review.hidden=true;
  panel.append(strip,review,warning);
  let previousReview='';
  let wanted=null,active=0,old=[],folding=false,resume=false,drag=null,ready=false;
  let epoch=0,disposed=false;
  const cancel=new AbortController(),signal=cancel.signal;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const cache=new Map();
  const available=i=>!!rows[i]&&!rows[i].failed&&!rows[i].variant&&(!rows[i].idle||autoTurn);
  const presented=row=>!!row.paint&&(!row.canvas||row.canvas.isConnected);
  function launch(n){
    if(busy()||!ready||!visible().includes(0))return;
    reader.restorePictures();
    setAutoTurn(!!options.continuous);wanted=n;reader.goTo(ids[n]);
  }
  const readAll=btn('start-series',say('整本连播','Read aloud'),'play',()=>launch(1));
  const endAll=btn('stop-series',say('退出连播','Stop continuous reading'),'repeat',()=>{
    if(busy())return;
    if(!autoTurn){
      setAutoTurn(true);
      const i=active||visible()[0];
      if(active){if(!player.state().playing)player.begin()}
      else if(i){wanted=i;settle()}
      return;
    }
    setAutoTurn(false);wanted=null;resume=false;player.pause();
    if(rows[active]?.idle){const leaf=rows[active];run(0,false);detach(leaf)}
  });
  function setAutoTurn(on){
    autoTurn=!!on;
    endAll.setAttribute('aria-pressed',String(autoTurn));
    mark(endAll,autoTurn?say('退出连播','Stop continuous reading'):say('继续连播','Continue reading'));
  }
  if(options.continuous){
    readAll.append(ui('span','reader-label',say('整本连播','Read aloud')));open.prepend(readAll);
    endAll.append(ui('span','reader-label',say('连播','Auto')));strip.append(endAll);
    setAutoTurn(false);
  }
  const player=transport(draw,update,err=>report(active,err),completed=>{
    if(disposed||busy()||drag||folding||!canBegin()||completed!==rows[active])return;
    const next=active+1;
    if(visible().includes(next)&&available(next)&&rows[next].paint)run(next,true);
    if(autoTurn&&completed===rows[active]){
      if(!available(next)){
        setAutoTurn(false);
        if(next===ids.length)reader.finished();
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
      row.sheet.querySelector('.picture')?.removeAttribute('data-reverse-art');
    }
    if(active===i){active=0;player.select(null,false)}
    warning.hidden=false;warning.textContent=say('第 '+i+' 页使用静态插画','Showing the still illustration on page '+i);
    update(player.state());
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
    strip.hidden=cover||!focused;
    footer.classList.toggle('with-player',!!focused&&!cover);
    count.textContent=say('第 '+active+' 页','Page '+active)+' / '+(ids.length-1);
    panel.hidden=cover||(!focused&&!warning.textContent&&!options.continuous);
    review.hidden=cover||!!focused;
    if(!review.hidden){
      const key=pair.join(',')+':'+errors.length;
      if(key!==previousReview){
        previousReview=key;
        review.replaceChildren();
        if(options.continuous&&pair.some(n=>rows[n]&&!rows[n].failed&&!rows[n].variant)){
          const label=say('从这里连播','Read from here');
          const fromHere=btn('listen-resume',label,'play',()=>{if(!busy())endAll.click()});
          fromHere.append(label);review.append(fromHere);
        }
        const previous=rows.filter(r=>r&&available(r.index)&&r.index<pair[0]).slice(-2);
        for(const row of previous){
          const i=row.index;
          const label=say('重看第 '+i+' 页','Revisit page '+i);
          const back=btn('listen-resume',label,'restart',()=>{if(!busy())thumbs[i].click()});
          back.append(ui('span','review-name',label),ui('span','review-number',say('第 '+i+' 页','Page '+i)));
          review.append(back);
        }
      }
    }
    footer.classList.toggle('with-review',!panel.hidden&&!review.hidden);
    for(const row of rows.slice(1)){
      if(!row)continue;
      const here=row.index===active;
      if(strict)row.at(here&&reading(state)?state.ms:-1);
      else if(!here)row.at(-1);
      row.pick.hidden=!pair.includes(row.index)||!available(row.index);
      row.pick.setAttribute('aria-pressed',String(here));row.sheet.classList.toggle('focus-leaf',here);
      if(row.pick.disabled!==folding)row.pick.disabled=folding;
    }
    selectPages.hidden=pair.filter(available).length<2;
    count.hidden=!selectPages.hidden;
    const symbol=state.playing?'pause':end?'restart':'play';
    play.innerHTML=icon(symbol);mark(play,state.playing?say('暂停','Pause'):end?say('再看一遍','Play again'):say('播放','Play'));
    sound.hidden=!focused?.audio||fallbackCaptions&&!!focused.track.silent;
    review.querySelectorAll('button').forEach(b=>b.disabled=folding);
    const canHear=state.volume&&!state.wall;
    const retry=fallbackCaptions&&!sound.hidden&&state.wall;
    sound.classList.toggle('listen-retry',retry);
    sound.innerHTML=retry?'<span>'+say('重试<br>声音','Retry')+'</span>':icon(canHear?'volume':'mute');
    mark(sound,retry?say('重试声音','Retry sound'):canHear?say('静音','Mute'):say('打开声音','Unmute'));
    speed.textContent=state.rate+'×';mark(speed,rateTitle+' · '+speed.textContent);
    for(const b of tempo.querySelectorAll('button'))b.setAttribute('aria-pressed',String(+b.dataset.rate===state.rate));
    for(const b of [play,repeat,sound,speed,rail])b.disabled=folding||!active;
    endAll.disabled=folding;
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
    if(row?.version!==2||row.failed||row.variant)return;
    const s=row.scene,src=bundle.pool[s.background];
    if(!row.spread){
      if(!s.stillOnly&&src?.startsWith('data:image/')){
        pic.style.setProperty('--reverse-art','url("'+src+'")');
        pic.setAttribute('data-reverse-art','');
      }
      return;
    }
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
    row.at(-1);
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
      reader.remember(row.id);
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
    if(v.includes(0)&&wanted===null)setAutoTurn(false);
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
    if(v.includes(wanted)&&available(wanted)){
      const target=wanted;wanted=null;
      if(target!==active)run(target,true);
      else if(wasFolding&&resume&&canBegin())player.begin();
    }else if(!active||!v.includes(active)||!available(active)){
      const i=v.find(available)||0;
      if(i!==active)run(i,!!i&&!comparing&&!reduced.matches&&(!wasFolding||resume||old.includes(0)));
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
          if(!row.variant)preparePaper(row,copy);
          if(row.variant&&active===i)player.pause();
          dirty=true;continue;
        }
      }
    }
    if(dirty)settle();
  });
  watch.observe(frame,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-busy']});
  for(const thumb of thumbs)watch.observe(thumb,{attributes:true,attributeFilter:['aria-current']});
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
    if(!canBegin()||e.code!=='Space'||e.repeat||e.target.closest('input,button,select,textarea,summary')||busy())return;
    e.preventDefault();if(visible().includes(0))reader.goTo(ids[1]);else if(active)player.toggle();
  },{signal});
  root.addEventListener('courseforge-activity',()=>{resume=false;player.pause()},{signal});
  Object.assign(hooks,{
    active:()=>active,
    pause:()=>{const was=player.state().playing;player.pause();return was},
    continue:()=>{if(active&&canBegin()&&!busy())player.begin()},
    reset:()=>{setAutoTurn(false);resume=false;wanted=null;run(0,false)},
    resume:launch,
    choose:i=>{
      wanted=null;
      if(!ready||!available(i))return;
      if(!busy()&&visible().includes(i)&&presented(rows[i])){
        if(active===i)player.jump(0,true);
        else run(i,true);
      }else wanted=i;
    },
    select:i=>{if(i!==active&&available(i))openPage(i)},
    replay:()=>{
      reader.restorePictures();setAutoTurn(true);wanted=1;
      if(visible().includes(1)){
        if(active===1){wanted=null;player.jump(0,true)}
        else settle();
      }else reader.goTo(ids[1]);
    },
    sound:()=>player.toggleSound(),
    tap:e=>{
      const i=Number(e.target.closest('.sheet')?.dataset.slot);
      if(i)openPage(i);
    },
    word:(i,ms)=>{
      if(busy()||!available(i)||!visible().includes(i)||!presented(rows[i]))return;
      if(active!==i)run(i,false);
      player.jump(ms,true);
    },
    prepare:i=>{
      const row=rows[i];
      if(row?.single&&row.narrowWorld)alignPaper(row.sheet.querySelector('.picture'),row.scene,row.narrowWorld);
    }
  });
  const byId=new Map(bundle.pages.map(s=>[s.id,s]));
  for(let i=1;i<ids.length;i++){
    let spec=byId.get(ids[i]);
    if(!spec&&options.continuous){
      // Static leaves only receive a clock during explicit continuous reading.
      spec={id:ids[i],version:2,idle:true,scene:{id:ids[i],actors:[],props:[],actions:[],stillOnly:true},
        track:{text:'',words:[],duration:options.staticPageMs}};
    }
    if(!spec){rows.push(null);continue}
    const sheet=leaves[i],pic=sheet.querySelector('.picture');
    sheet.dataset.slot=i;
    const pick=btn('listen-page',say('播放第 '+i+' 页','Play page '+i),'',()=>openPage(i));
    pick.dataset.slot=i;
    pick.textContent=say('第 '+i+' 页','Page '+i);selectPages.append(pick);
    const row={...spec,audio:bundle.pool[spec.audio],index:i,sheet,pick,pos:0,ticket:0,
      poster:pic.querySelector('img')?.getAttribute('src'),at:()=>{}};
    rows.push(row);
    try{row.at=reader.captions[i].update(row.track);row.at(-1);preparePaper(row,pic)}
    catch(e){report(i,e)}
  }
  for(const row of rows)if(row?.spread)row.partner=ids.indexOf(row.spread.partner);
  strip.hidden=true;footer.append(panel);
  if(reader.prefs.rate)player.changeRate(reader.prefs.rate);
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
    cache.clear();audioChecks.clear();tempo.remove();endAll.remove();panel.remove();delete window.CourseForgeBookMotion;
    destroy();
  };
  window.CourseForgeBookMotion=Object.freeze({
    read:()=>({active,visible:visible(),folding,full:!!root.querySelector(".reading-menu[open] .transcript:not([hidden])"),ready,autoTurn,errors:[...errors],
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
