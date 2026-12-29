// courseforge-animation 0.2.0 · assets/runtime.js · timing, view interpolation and observations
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
