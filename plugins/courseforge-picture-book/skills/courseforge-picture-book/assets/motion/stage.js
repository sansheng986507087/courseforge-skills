// Optional progressive enhancement. The stock reader creates every sheet,
// navigation target, storage entry and StPageFlip instance. Preserve its DOM
// ownership and treat the stable visible-page selection as the commit signal.
const audioChecks=new Map();
async function checkSignal(page,source){
  if(page.track.silent)return false;
  if(!source||source.startsWith('data:audio/wav;'))return true;
  // PCM WAV is checked by the builder. For compressed audio decode only the
  // current spread, without a speaker connection. Cache the verdict, not PCM.
  if(!audioChecks.has(source)){
    audioChecks.set(source,(async()=>{
      const binary=atob(source.slice(source.indexOf(',')+1)),bytes=new Uint8Array(binary.length);
      for(let i=0;i<bytes.length;i++)bytes[i]=binary.charCodeAt(i);
      const context=new OfflineAudioContext(1,1,24000);
      const buffer=await context.decodeAudioData(bytes.buffer);
      for(let i=0;i<buffer.numberOfChannels;i++)
        if(buffer.getChannelData(i).some(v=>Math.abs(v)>1e-6))return true;
      return false;
    })().catch(()=>null));
  }
  const signal=await audioChecks.get(source);
  if(signal===false){
    page.track.silent=true;
    for(const action of page.scene.actions)if(action.sounds)action.sounds=[];
  }
  return signal;
}
async function createScene(page,pool,canvas,cache){
  const {scene,version}=page;
  const w=scene.view?scene.view[1]:scene.size[0],h=scene.size[1];
  const limit=scene.quality==='lite'?1280:2048,k=Math.min(1,limit/Math.max(w,h));
  canvas.width=Math.max(1,Math.round(w*k));canvas.height=Math.max(1,Math.round(h*k));
  if(version===1){
    const images=Object.fromEntries(Object.entries(scene.art).map(([name,key])=>[name,pool[key]]));
    return ClassicArt.stage(canvas,scene,await ClassicArt.prepare(scene,images));
  }
  const art=Object.create(null);
  await Promise.all(Array.from(StageArt.assets(scene),async key=>{
    if(!cache.has(key)){
      const image=new Image();image.src=pool[key];
      cache.set(key,image.decode().then(()=>image));
    }
    art[key]=await cache.get(key);
  }));
  if(typeof MeshStage!=='undefined'){
    MeshStage.quality(scene.quality);
    await MeshStage.prepare(scene,pool);
  }
  return StageArt.stage(canvas,scene,art);
}
async function posterFor(page,pool,t=page.poster_ms,mime="image/webp"){
  const cv=document.createElement('canvas');
  // Independent models let a caller request a poster during playback.
  const isolated=page.scene.actors?.some?.(a=>a.model3d)?JSON.parse(JSON.stringify(page)):page;
  const draw=await createScene(isolated,pool,cv,new Map());
  try{
    const score=compile(isolated);
    draw(t,[...score.history,...score.clips.filter(c=>c.scheduled<=t)]);
    return cv.toDataURL(mime,.955);
  }finally{
    if(typeof MeshStage!=='undefined')MeshStage.release(isolated.scene);
  }
}
