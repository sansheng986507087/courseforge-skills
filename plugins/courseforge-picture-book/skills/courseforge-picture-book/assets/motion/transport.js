// The authoring compiler emits actions in cue order. Preview, poster export,
// frame inspection and the reader all use the same times and the same rig.
function fail(message){throw new Error(message)}
function compile(page){
  const {scene,track,version}=page;
  let previous=0,group=-1;
  const clips=scene.actions.map(action=>{
    const {ms,span}=action;
    if(ms<group||!Number.isFinite(ms)||ms<0||!(span>0))fail('无效的动作时间 '+action.id);
    if(ms!==group){
      previous=Math.max(0,group);
      group=ms;
    }
    // v1 authors placed cues at the accent, a little after motion starts.
    // A cue may not anticipate the previous distinct beat. Simultaneous
    // gestures share that boundary. v2 gives the actual start time.
    const lead=action.action==='glint'?150:120;
    const start=version===1?Math.max(previous,ms-lead):ms;
    return {...action,scheduled:start,start,end:start+span};
  });
  const history=(page.history||[]).map(a=>({...a,scheduled:a.ms,start:a.ms,end:a.ms+a.span}));
  if(version===2)Rig.prepare(scene,[...history,...clips]);
  return {clips,history,duration:track.duration,scene};
}

// Each frame is an evaluation of absolute story time. No asynchronous
// callbacks per gesture, accumulated frame deltas, or timers after pause.
function director(score,onFrame){
  const {clips,duration,scene}=score;
  let last=0,active=[],index=0,disposed=false,complete=false;
  const timeline=clips.slice().sort((a,b)=>a.scheduled-b.scheduled);
  function sample(t,playing=false){
    if(disposed)return last;
    if(!Number.isFinite(t))fail('动画时间必须是有限数值');
    const now=Math.max(0,Math.min(t,duration));
    if(playing&&now===last)return last;
    // A media element can move backwards while looking for a decode point.
    // Rebuild the visible set only on cue boundaries or reverse scrub.
    if(now<last||index<timeline.length&&timeline[index].scheduled<=now){
      let lo=0,hi=timeline.length;
      while(lo<hi){
        const mid=(lo+hi)>>>1;
        if(timeline[mid].scheduled<=now)lo=mid+1;else hi=mid;
      }
      index=lo;
      active=clips.filter(c=>c.scheduled<=now);
    }
    last=now;
    onFrame(now,active);
    return now;
  }
  return {
    async position(t=0){
      if(disposed)return false;
      complete=false;
      sample(t);
      return !disposed;
    },
    sample,
    async finish(){
      if(disposed||complete)return;
      sample(duration);
      complete=true;
    },
    snapshot:()=>({
      id:scene.id,source:'courseforge/transport.js',position:last,time:last,
      trace:active.map(a=>({id:a.id,kind:a.action==='glint'?'highlight':'figure_animation',
        mark:'cue.'+a.id,at:a.scheduled,dispatch:a.scheduled,expected:a.scheduled,cue:a.start})),
      pending:clips.length-active.length,failed:0,complete
    }),
    destroy(){disposed=true;active=[]}
  };
}

function transport(onFrame,onState,onError,onEnd){
  const media=document.createElement('audio');
  media.preload='auto';
  let sheet=null,driver=null,playing=false,volume=true,rate=1,ms=0;
  let generation=0,prepared=false,resetting=false,ending=false;
  let token=0,id=0,wall=false,anchor=null,pending=false,waitingForPlay=false;
  let cancelStart=null;
  // Some engines leave play() pending forever when they cannot decode a data
  // URL. Bound that wait as well as the wait for the first decoded frame.
  async function startAudio(){
    const playingMedia=media.play();
    let timer,abort;
    const stalled=new Promise((_,reject)=>{
      abort=()=>reject(Error('音频未能启动'));
      timer=setTimeout(abort,1800);
    });
    cancelStart=abort;
    try{await Promise.race([playingMedia,stalled])}
    finally{
      clearTimeout(timer);
      if(cancelStart===abort)cancelStart=null;
    }
  }
  function state(){
    return {page:sheet?.id??'cover',ms,playing,rate,volume,wall,
      duration:sheet?.score.duration||0,ready:prepared,ending,resetting,waiting:waitingForPlay};
  }
  function notify(){onState(state())}
  function position(){
    if(!sheet||!playing||resetting||waitingForPlay)return ms;
    if(wall&&anchor)return Math.min(sheet.score.duration,anchor.ms+(performance.now()-anchor.at)*rate);
    return Math.min(sheet.score.duration,media.currentTime*1000);
  }
  function stopClock(){
    cancelAnimationFrame(id);id=0;++token;waitingForPlay=false;
    cancelStart?.();cancelStart=null;
    media.pause();anchor=null;
  }
  function push(){
    if(!sheet||!driver||!playing||ending||waitingForPlay||resetting)return;
    const t=position();
    if(t>=sheet.score.duration||(!wall&&media.ended)){finish();return}
    try{driver.sample(t,true,rate)}catch(e){pause();onError(e)}
  }
  function pause(){
    if(!sheet)return;
    const t=position();
    pending=false;playing=false;stopClock();
    if(prepared&&!ending&&!resetting&&ms<sheet.score.duration)driver.sample(t,false,0);
    notify();
  }
  async function finish(natural=true){
    if(ending||!sheet||!prepared)return;
    const own=generation;
    ending=true;playing=false;pending=false;stopClock();
    try{await driver.finish()}
    catch(e){if(own===generation)onError(e)}
    if(own===generation){ending=false;notify();if(natural)onEnd(sheet)}
  }
  media.addEventListener('ended',()=>{if(playing&&!wall&&media.ended)finish()});
  async function begin(){
    if(!sheet||!prepared||resetting||ending||playing)return;
    if(ms>=sheet.score.duration-2){return jump(0,true)}
    stopClock();playing=true;pending=true;
    const own=token;
    waitingForPlay=true;notify();
    if(!wall){
      try{
        media.muted=!volume;
        if(Math.abs(media.currentTime-ms*.001)>.014)media.currentTime=ms*.001;
        media.playbackRate=rate;
        // Browser play() can resolve before the audio clock has advanced.
        // Keep the reader at the prepared pose through that gap.
        const from=media.seeking?ms*.001:media.currentTime;
        await startAudio();
        const until=performance.now()+1800;
        while(own===token&&!media.ended&&(media.seeking||media.currentTime<=from+.0002)){
          if(media.error||performance.now()>until)throw Error('等待音频启动超时');
          await new Promise(resolve=>requestAnimationFrame(resolve));
        }
      }catch(e){
        if(own!==token)return;
        // Browser autoplay policies can require another explicit gesture.
        // Continue on the local clock until sound is explicitly enabled.
        wall=true;media.pause();
      }
    }
    if(own!==token)return;
    waitingForPlay=false;
    if(wall)anchor={at:performance.now(),ms};
    function tick(){
      if(own!==token||!playing)return;
      push();
      if(own===token&&playing)id=requestAnimationFrame(tick);
    }
    tick();
    notify();
  }
  async function jump(at,resume=playing){
    if(!sheet||!Number.isFinite(at))return;
    const own=++generation;
    stopClock();playing=false;ending=false;resetting=true;prepared=false;
    pending=!!resume;
    ms=Math.max(0,Math.min(sheet.score.duration,at));
    if(!wall){try{media.currentTime=ms*.001}catch{wall=true}}
    notify();
    // Dispose the previous controller while it may still be resolving a seek.
    // Only the new generation may paint.
    driver?.destroy();
    driver=director(sheet.score,(t,clips)=>{
      if(own!==generation)return;
      ms=t;onFrame(sheet,t,clips);
    });
    try{
      const ok=await driver.position(ms);
      if(!ok||own!==generation)return;
      prepared=true;resetting=false;
      if(ms>=sheet.score.duration){await finish(false);return}
      if(pending)await begin();else notify();
    }catch(e){if(own===generation){resetting=false;playing=false;onError(e)}}
  }
  function select(item,auto=true){
    ++generation;stopClock();driver?.destroy();driver=null;
    sheet=item;ms=0;playing=pending=ending=prepared=resetting=wall=false;
    if(!item){
      media.removeAttribute('src');media.load();notify();return;
    }
    wall=!item.audio;
    if(wall){media.removeAttribute('src');media.load()}
    else media.src=item.audio;
    media.muted=!volume;
    return jump(0,auto);
  }
  function toggle(){
    if(!sheet)return;
    if(playing||pending&&resetting)pause();
    else if(resetting){pending=true}
    else if(ending||ms>=sheet.score.duration-2)jump(0,true);
    else begin();
  }
  function toggleSound(){
    if(!sheet?.audio)return;
    if(wall){
      const resume=playing,t=position();pause();
      wall=false;volume=true;media.muted=false;return jump(t,resume);
    }
    volume=!volume;media.muted=!volume;notify();
  }
  function changeRate(value){
    if(![.5,.75,1,1.15,1.25,1.5].includes(value))return;
    if(playing&&wall)anchor={ms:position(),at:performance.now()};
    rate=value;media.playbackRate=rate;
    push();notify();
  }
  function inspect(){
    return {...state(),sourceMs:position(),audioMs:media.currentTime*1000,mediaPaused:media.paused,native:driver?.snapshot()};
  }
  return {toggle,pause,begin,select,jump,toggleSound,changeRate,state,inspect};
}
