function viewer(work){
  const $=id=>document.getElementById(id);
  const {stage,parts,observations=[],questions=[]}=work;
  const model=buildModel(work),lights=lighting(stage);
  const cam=new T.Camera(),framing=createFraming(work,model);
  const tour=director(stage.tour||[],framing);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const animated=model.joints.length>0||stage.surface==='water'||stage.backdrop==='clouds';
  const split=!!parts[0].explode;
  const features=['home','front','right','top','back'];
  const viewport=$('viewport'),canvas=$('gl'),flat=$('flat'),card=$('card');
  const state={mode:'free',key:'home',id:'',zoom:1,time:0,playing:animated&&stage.play!==false&&!reduced.matches,
               amount:0,light:0,custom:null};
  let transition=null,flight=null,pose=null,cpu=null,gpu=null,engine,surfacePick=null;
  let quizIndex=0,solved=false,feedback='',trial=0,prediction='',verified=false;
  let dirty=true,scheduled=false,needsLayout=true,area=null,lastDraw=0,notice;
  const clock=new T.Timer();
  clock.connect(document);
  occlusion(model);
  function say(text){
    $('message').textContent=text;$('message').hidden=!text;
    clearTimeout(notice);
    if(text)notice=setTimeout(()=>{$('message').hidden=true},3200);
  }
  function content(id,key,label='',aria=''){
    const element=$(id);
    element.innerHTML=icon(key);
    if(label)element.append(document.createTextNode(label));
    if(aria){element.title=aria;element.setAttribute('aria-label',aria)}
  }
  function pressed(id,value){$(id).setAttribute('aria-pressed',String(value))}
  function changed(layout=false){
    dirty=true;
    if(layout)needsLayout=true;
    if(!scheduled&&!document.hidden){
      scheduled=true;requestAnimationFrame(tick);
    }
  }
  function switchRenderer(prefer=true){
    if(prefer&&!gpu){
      try{
        const ctx=canvas.getContext('webgl2',{alpha:false,antialias:true,powerPreference:'high-performance'});
        if(ctx)gpu=webgl(canvas,ctx,model,lights);
      }catch(error){console.warn('图形加速不可用',error)}
    }
    engine=prefer&&gpu?gpu:(cpu??=software(flat,model));
    flat.hidden=engine!==cpu;canvas.hidden=engine!==gpu;
    viewport.dataset.renderer=engine.kind;
    $('mode').disabled=!gpu;
    $('mode').textContent=!gpu?'当前使用兼容绘制':engine===gpu?'切换到兼容绘制':'切换到精细绘制';
    changed(true);
  }
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();gpu=null;
    switchRenderer(false);say('加速暂不可用，已保留当前进度并切换到兼容绘制。');
  });
  canvas.addEventListener('webglcontextrestored',()=>switchRenderer());
  $('mode').onclick=()=>{switchRenderer(engine!==gpu);$('help').close()};
  document.querySelectorAll('[data-icon]').forEach(el=>el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon)));
  $('about').title=work.title+' · 操作和说明';
  $('task').textContent=work.task;
  $('note').textContent=[work.grade,work.note,'单位为'+work.unit].filter(Boolean).join(' · ');
  $('datumHint').hidden=!observations.length;
  $('tour').hidden=!tour.duration;
  $('explode').hidden=!split;
  $('find').hidden=!questions.length;
  $('measure').hidden=!observations.length;
  $('modes').hidden=!questions.length&&!observations.length;
  $('alternate').hidden=!stage.alternate;
  $('motion').hidden=!animated;
  const fullscreen=window.self===window.top&&document.fullscreenEnabled;
  $('full').hidden=!fullscreen;
  $('settings').hidden=!stage.alternate&&!animated&&!fullscreen;
  if(stage.alternate)content('alternate','sun',stage.alternate.name);
  if(stage.palette?.accent){
    const c=rgb(stage.palette.accent);
    const tint=(amount,toward)=>'rgb('+c.map(n=>Math.round(lerp(n,toward,amount))).join(',')+')';
    const css=document.documentElement.style;
    css.setProperty('--accent',tint(.22,255));
    css.setProperty('--pale',tint(.8,255));
    css.setProperty('--active',tint(.58,0));
  }
  const header=document.querySelector('header'),footer=document.querySelector('footer');
  function layout(){
    const w=viewport.clientWidth||1,h=viewport.clientHeight||1;
    const top=flight?$('caption').getBoundingClientRect().bottom+6:header.getBoundingClientRect().bottom+9;
    const bottom=h-(flight?$('transport').getBoundingClientRect().top:footer.getBoundingClientRect().top)+9;
    $('screen').style.setProperty('--top',top+'px');
    $('screen').style.setProperty('--bottom',bottom+'px');
    const pad=flight?0:Math.min(44,w*.056);
    let left=pad,right=w-pad,y0=top,y1=h-bottom;
    if(!flight&&w<830){
      right=Math.min(right,$('tools').getBoundingClientRect().left-2);
      left=Math.min(9,w*.025);
    }
    if(!card.hidden&&!flight){
      const r=card.getBoundingClientRect();
      if(r.width>w*.65)y1=r.top-3;
      else left=r.right+6;
    }
    $('tools').style.top=((y0+y1)*.5)+'px';
    const width=Math.max(1,right-left),height=Math.max(1,y1-y0);
    area={w,h,ar:width/height,width,height,left,right,y0,y1};
    const ratio=Math.min(devicePixelRatio||1,2,Math.sqrt(3400000/(w*h)));
    engine.size(w,h,ratio);
    needsLayout=false;
  }
  function compose(p){
    const {w,h,width,height,left,y0}=area;
    return {...p,h:p.h*h/height,
      sx:(2*left+width-w+p.sx*width)/w,sy:(h-2*y0-height+p.sy*height)/h};
  }
  function current(){
    const ar=area.ar;
    let p;
    if(state.key==='detail'){
      const point=surfacePick&&surfacePick.point.clone().applyMatrix4(surfacePick.node.matrixWorld);
      p=framing.detail(state.id,ar,point);
    }
    else if(state.key==='custom'){
      const scale=Math.min(1,state.custom.ar)/Math.min(1,ar);
      p={...state.custom,h:state.custom.h*scale};
    }
    else p=framing.preset(state.key,ar,state.amount);
    return {...p,h:p.h/state.zoom};
  }
  function orthogonal(){return Object.hasOwn(views,state.key)}
  function atRest(){return state.amount||orthogonal()}
  function tween(seconds=.65,prior=state.amount,level=state.light){
    transition=pose&&!reduced.matches?{seconds,secondsIn:0,prior,level,pose}:null;
    updateCheck();
    changed(true);
  }
  function align(key){
    state.key=key;state.zoom=1;
    tween();renderCard();updateControls();
  }
  function turn(dx,dy){
    if(flight)return;
    const p=current();
    state.custom={...p,ar:area.ar,h:p.h*state.zoom,map:0,yaw:p.yaw+dx,pitch:clamp(p.pitch+dy,-90,90)};
    state.key='custom';transition=null;
    updateControls();changed();
  }
  function magnify(factor){
    if(flight)return;
    state.zoom=clamp(state.zoom*factor,.5,4);
    transition=null;updateCheck();changed();
  }
  function splitOrJoin(){
    if(!split||flight)return;
    const old=state.amount;
    state.amount=1-state.amount;
    tween(.8,old);updateControls();
  }
  function reset(){
    if(flight)return;
    const old=state.amount;
    Object.assign(state,{amount:0,key:'home',zoom:1,id:'',time:0,custom:null});
    renderCard();updateControls();tween(.7,old);
  }
  function toggleLight(){
    if(!stage.alternate||flight)return;
    const before=state.light;
    state.light=before<.5?1:0;
    updateControls();tween(1.2,state.amount,before);
  }
  function toggleMotion(){
    if(flight)return playOrPause();
    if(!animated)return;
    if(atRest()){say('正交观察或拆开时保持静止，合拢并回到原视角可继续播放。');return}
    state.playing=!state.playing;updateControls();changed();
  }
  function updateControls(){
    for(const key of features)pressed(key,state.key===key);
    for(const mode of ['free','find','measure'])pressed(mode,state.mode===mode);
    if(split)content('explode',state.amount?'join':'parts',state.amount?'合起来':'拆开看');
    if(stage.alternate)pressed('alternate',state.light>=.5);
    if(animated){
      const running=state.playing&&!atRest();
      content('motion',running?'pause':'play','',atRest()?'当前观察保持静止':running?'暂停运动':'继续运动');
      $('motion').disabled=!!atRest();
    }
    updateCheck();
  }
  function select(id,hit){
    if(!id||flight)return;
    // Free picks mark the touched surface of the actual copy. A catalogue
    // selection and every assembly measurement still use the defined datum.
    surfacePick=hit?{node:hit.object,point:hit.object.worldToLocal(hit.point.clone())}:null;
    if(state.key==='detail'&&id!==state.id){state.key='home';state.zoom=1}
    state.id=id;
    if(state.mode==='find'&&!solved){
      const q=questions[quizIndex];solved=id===q.answer;
      feedback=solved?'答对了。'+q.explanation:'再找找。'+q.hint;
    }
    renderCard();updateControls();tween(.42);
  }

  // Selections and observation checks are different events. The assembly
  // datum is intentionally independent of camera, motion and exploded offsets.
  const names={front:'正面',right:'右面',top:'俯视'};
  const part=id=>model.layers.get(id).part;
  function comparison(row){
    const a=part(row.from),b=part(row.to);
    const datum=p=>vector(p.center).add(vector(p.pieces[0].center));
    const delta=datum(b).sub(datum(a));
    const axis={front:'z',right:'x',top:'y'}[row.view];
    const depth=delta[axis],distance=delta.length();
    delta[axis]=0;
    const gap=delta.length(),near=Math.abs(depth)<=1e-9;
    const rounded=v=>v<=1e-9?0:Number(v.toPrecision(5));
    if(row.kind==='alignment')return {
      prompt:'两个定位点看起来重合吗？',options:['重合','分开'],correct:gap<=1e-9?0:1,
      result:gap<=1e-9?'两个定位点投影重合，不能据此判定接触。':'两个定位点投影分开。'
    };
    if(row.kind==='depth')return {
      prompt:'哪个定位点更靠近你？',options:[a.name,b.name,'一样近'],correct:near?2:depth>0?1:0,
      result:near?'两点一样近。':(depth>0?b:a).name+'的定位点更近。'
    };
    return {
      prompt:'投影距离和空间直线距离相比怎样？',options:['投影更短','一样长'],correct:near?1:0,
      result:'投影距离约 '+rounded(gap)+' '+work.unit+'，空间直线距离约 '+rounded(distance)+' '+work.unit+'。'+
        (!near&&rounded(gap)===rounded(distance)?'舍入后读数相同，空间直线仍更长。':'')
    };
  }
  function ready(){
    return !flight&&!transition&&state.mode==='measure'&&!state.amount&&state.key===observations[trial].view;
  }
  function updateCheck(){
    if(state.mode!=='measure'||flight)return;
    const row=observations[trial],ok=ready();
    $('verify').disabled=!ok||prediction==='';
    $('align').textContent=(state.amount?'合拢并':'')+'对准'+names[row.view];
    $('advance').hidden=observations.length<2;
    const reveal=ok&&verified;
    $('answer').hidden=false;
    if(reveal){
      const value=comparison(row),correct=prediction===value.correct;
      $('answer').dataset.ok=String(correct);
      $('answer').textContent=(correct?'猜对了。':'再看一眼。')+value.result+row.explanation;
    }else{
      delete $('answer').dataset.ok;
      $('answer').textContent=!ok?'合拢并对准'+names[row.view]+'，再核对。':
        prediction===''?'先选一个预测。':'可以核对了。';
    }
    changed(true);
  }
  function renderCard(){
    const quiz=state.mode==='find',obs=state.mode==='measure';
    card.hidden=!!flight||(!quiz&&!obs&&!state.id);
    $('hiddenPoint').hidden=true;
    if(card.hidden)return;
    $('choices').replaceChildren();
    $('body').hidden=quiz&&solved;
    $('focus').hidden=quiz||obs;
    $('align').hidden=$('verify').hidden=!obs;
    $('advance').hidden=obs?observations.length<2:!quiz||!solved;
    $('answer').hidden=!quiz||!feedback;
    if(quiz){
      $('count').textContent='找一找 · '+(quizIndex+1)+' / '+questions.length;
      $('headline').textContent=questions[quizIndex].prompt;
      $('body').textContent='点模型或部件图鉴中的图片作答。';
      $('answer').textContent=feedback;
      $('answer').dataset.ok=String(solved);
      $('advance').textContent=quizIndex+1===questions.length?'再来一次':'下一题';
    }else if(obs){
      const row=observations[trial],value=comparison(row);
      $('count').textContent=names[row.view]+' · '+(trial+1)+' / '+observations.length;
      $('headline').textContent=part(row.from).name+' 和 '+part(row.to).name;
      $('body').textContent=value.prompt;
      $('advance').textContent=trial+1===observations.length?'重来':'下一组';
      value.options.forEach((word,i)=>{
        const btn=document.createElement('button');
        btn.textContent=word;
        btn.setAttribute('aria-pressed',String(prediction===i));
        btn.onclick=()=>{
          prediction=i;verified=false;
          for(const b of $('choices').children)b.setAttribute('aria-pressed',String(b===btn));
          updateCheck();
        };
        $('choices').append(btn);
      });
    }else{
      const p=part(state.id);
      $('count').textContent='部件 · '+(parts.indexOf(p)+1)+' / '+parts.length;
      $('headline').textContent=p.name;
      $('body').textContent=p.description;
      $('focus').hidden=state.key==='detail';
    }
    card.scrollTop=0;
  }
  function mode(name){
    if(flight||$(name).hidden)return;
    if(state.key==='detail'){state.key='home';state.zoom=1}
    state.mode=name;state.id='';
    renderCard();updateControls();tween(.45);
  }
  $('dismiss').onclick=()=>mode('free');
  $('focus').onclick=()=>{if(state.id){align('detail');renderCard()}};
  $('advance').onclick=()=>{
    if(state.mode==='find'){
      if(!solved)return;
      quizIndex=(quizIndex+1)%questions.length;
      solved=false;feedback='';state.id='';
    }else{
      trial=(trial+1)%observations.length;
      prediction='';verified=false;
    }
    renderCard();updateControls();changed(true);
  };
  $('verify').onclick=()=>{
    if(!ready()||prediction==='')return;
    verified=true;updateCheck();
  };
  $('align').onclick=()=>{
    const prior=state.amount;
    state.amount=0;state.key=observations[trial].view;state.zoom=1;
    tween(.7,prior);updateControls();
  };
  function showOverlay(){
    const {w,h,left,right,y0,y1}=area;
    $('tag').hidden=true;
    const projected=(id,surface=null)=>{
      const world=surface?surface.point.clone().applyMatrix4(surface.node.matrixWorld):model.anchor(id);
      const point=world.clone().project(cam);
      return {x:(point.x+1)*w/2,y:(1-point.y)*h/2,point,world};
    };
    function mark(id,p){
      $(id).setAttribute('cx',p.x);$(id).setAttribute('cy',p.y);
    }
    const line=(id,a,b)=>$(id).setAttribute('d','M'+a.x+' '+a.y+'L'+b.x+' '+b.y);
    const obs=ready()&&verified;
    for(const id of ['link','pointA','pointB'])$(id).style.display=obs?'':'none';
    $('leader').style.display=$('pin').style.display='none';
    if(obs){
      const row=observations[trial],a=projected(row.from),b=projected(row.to);
      mark('pointA',a);mark('pointB',b);line('link',a,b);return;
    }
    if(!state.id||flight||state.mode==='measure'||transition)return;
    const a=projected(state.id,surfacePick);
    const inside=a.x>=left&&a.x<=right&&a.y>=y0&&a.y<=y1&&Math.abs(a.point.z)<=1;
    const hit=inside&&pickAt(model,cam,a.point.x,a.point.y);
    const visible=hit&&hit.object.userData.id===state.id&&(!surfacePick||
      hit.object===surfacePick.node&&hit.point.distanceTo(a.world)<model.unit*.00025);
    $('hiddenPoint').hidden=!!visible||state.mode!=='free';
    if(!visible)return;
    const tag=$('tag');
    tag.textContent=part(state.id).name;
    tag.hidden=false;
    const margin=Math.min(area.width/2,tag.offsetWidth/2+6);
    const x=clamp(a.x+(a.x>w*.5?-48:48),left+margin,right-margin);
    const below=a.y-y0<tag.offsetHeight+38,y=below?a.y+29:a.y-29;
    if(below&&y+tag.offsetHeight>y1){tag.hidden=true;return}
    tag.style.left=x+'px';tag.style.top=(below?y+tag.offsetHeight:y)+'px';
    $('leader').style.display=$('pin').style.display='';
    mark('pin',a);line('leader',a,{x,y});
  }

  function transport(){
    $('inspect').hidden=flight.playing;
    const done=flight.time>=tour.duration;
    const key=flight.playing?'pause':done?'reset':'play';
    content('play',key,'',flight.playing?'暂停导览':done?'重新播放':'继续导览');
  }
  function begin(){
    if(!tour.duration||flight||!pose)return;
    flight={time:0,playing:!reduced.matches,start:stage.tourStart??(atRest()?0:state.time),
            initial:current(),light:state.light};
    transition=null;
    $('cinema').hidden=false;
    header.hidden=footer.hidden=card.hidden=$('tools').hidden=true;
    $('caption').textContent=tour.marks[0].label;
    $('seek').max=String(tour.duration);
    transport();changed(true);
    $('play').focus({preventScroll:true});
  }
  function leave(){
    if(!flight)return;
    flight=null;
    $('cinema').hidden=true;
    header.hidden=footer.hidden=$('tools').hidden=false;
    $('caption').textContent='';
    renderCard();updateControls();changed(true);
    $('tour').focus({preventScroll:true});
  }
  function playOrPause(){
    if(!flight)return;
    if(flight.time>=tour.duration)flight.time=0;
    flight.playing=!flight.playing;
    transport();changed();
  }
  $('seek').oninput=()=>{
    if(!flight)return;
    flight.time=Number($('seek').value);flight.playing=false;
    transport();changed();
  };
  $('inspect').onclick=()=>{
    if(!flight||flight.playing)return;
    const time=flight.start+flight.time;
    model.move(time,0);
    const shot=tour.sample(flight.time,area.ar,flight.initial,flight.light);
    Object.assign(state,{playing:false,time,key:'custom',custom:{...shot.pose,ar:area.ar},zoom:1,
                         mode:'free',amount:0,id:'',light:shot.light});
    leave();viewport.focus({preventScroll:true});
  };
  $('tour').onclick=begin;
  $('play').onclick=playOrPause;
  $('leave').onclick=leave;
  const clockLabel=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
  function draw(dt,precise){
    if(needsLayout)layout();
    let time=atRest()?0:state.time,explode=state.amount,level=state.light;
    if(flight){
      if(flight.playing){
        flight.time=Math.min(tour.duration,flight.time+dt);
        if(flight.time>=tour.duration){flight.playing=false;transport()}
      }
      const t=flight.time;
      time=flight.start+t;
      explode*=1-smooth(t/tour.marks[0].move);
      model.move(time,explode);
      const shot=tour.sample(t,area.ar,flight.initial,flight.light);
      pose=compose(shot.pose);level=shot.light;
      if($('caption').textContent!==shot.label)$('caption').textContent=shot.label;
      $('seek').value=String(t);
      $('clock').textContent=clockLabel(t)+' / '+clockLabel(tour.duration);
    }else{
      const a=transition;
      const u=a?smooth((a.secondsIn+=dt)/a.seconds):1;
      if(a){
        explode=lerp(a.prior,state.amount,u);
        level=lerp(a.level,state.light,u);
      }
      if(state.playing&&!atRest()&&!modalOpen()&&(!a||a.prior===state.amount)){
        state.time+=dt;time=state.time;
      }
      model.move(time,explode);
      pose=compose(current());
      if(a){
        pose=blendPose(a.pose,pose,u);
        if(u>=1){transition=null;updateCheck()}
      }
    }
    pointCamera(cam,pose,area.w/area.h,model.radius);
    const frame={time,explode,map:pose.map,selected:flight?'':state.id,palette:lights.sample(level),
                 precise:precise||!!flight&&!flight.playing};
    try{engine.render(cam,frame)}
    catch(error){
      if(engine===cpu)throw error;
      console.warn('切换到兼容绘制',error);gpu=null;switchRenderer(false);return;
    }
    showOverlay();
  }
  function modalOpen(){return $('gallery').open||$('help').open}
  const running=()=>!modalOpen()&&(flight?flight.playing:!!transition||state.playing&&!atRest());
  function tick(now){
    scheduled=false;
    clock.update(now);
    const delta=lastDraw?Math.min(.1,clock.getDelta()):0;
    if(document.hidden){lastDraw=0;return}
    const active=running();
    if(dirty||active){
      dirty=false;lastDraw=now;
      draw(delta,!active);
    }
    if(running()){
      if(!scheduled){scheduled=true;requestAnimationFrame(tick)}
    }else{
      lastDraw=0;
      if(active)changed();
    }
  }
  document.addEventListener('visibilitychange',()=>{lastDraw=0;changed(true)});
  const resize=new ResizeObserver(()=>changed(true));
  for(const el of [viewport,header,footer,card,$('caption'),$('transport')])resize.observe(el);

  // Render thumbnails from each actual mesh. No screenshots or external files.
  function portraits(){
    if($('parts').childElementCount)return;
    const preview=new T.Camera();
    for(const p of parts){
      const box=new T.Box3().setFromObject(model.layers.get(p.id).base,true);
      const center=box.getCenter(new V()),radius=Math.max(.001,box.getSize(new V()).length()*.5);
      const btn=document.createElement('button'),pic=document.createElement('canvas');
      btn.type='button';pic.setAttribute('aria-hidden','true');
      const only={pick:model.pick.filter(o=>o.userData.id===p.id),center,radius,stage};
      const sw=software(pic,only),focus=p.focus||{};
      pointCamera(preview,{yaw:focus.yaw??-28,pitch:focus.pitch??19,at:center,h:radius*2.16,
        r:radius*3.4,map:0,sx:0,sy:0},1,radius);
      sw.size(174,174,1);
      sw.render(preview,{palette:lights.sample(0),precise:true,explode:1,selected:''});
      btn.append(pic,p.name);
      btn.onclick=()=>{$('gallery').close();select(p.id)};
      $('parts').append(btn);
    }
  }
  function catalog(){
    if(flight||modalOpen())return;
    portraits();
    [...$('parts').children].forEach((b,i)=>b.setAttribute('aria-pressed',String(parts[i].id===state.id)));
    $('gallery').showModal();
  }
  for(const [name,close] of [['help','closeHelp'],['gallery','closeGallery']]){
    $(close).onclick=()=>$(name).close();
    $(name).addEventListener('close',()=>{lastDraw=0;changed(true)});
  }
  $('catalog').onclick=catalog;
  $('about').onclick=()=>$('help').showModal();
  for(const key of features)$(key).onclick=()=>align(key);
  for(const key of ['free','measure','find'])$(key).onclick=()=>mode(key);
  $('explode').onclick=splitOrJoin;
  $('reset').onclick=reset;
  $('alternate').onclick=toggleLight;
  $('motion').onclick=toggleMotion;
  $('plus').onclick=()=>magnify(1.22);
  $('minus').onclick=()=>magnify(1/1.22);
  $('full').onclick=async()=>{
    try{
      if(document.fullscreenElement)await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    }catch{say('当前浏览器不支持全屏。')}
  };
  document.addEventListener('fullscreenchange',()=>{
    const full=!!document.fullscreenElement;
    content('full',full?'shrink':'full','',full?'退出全屏':'全屏');changed(true);
  });

  const pointers=new Map();
  let dragged=false,startX=0,startY=0;
  function pinch(){
    const [a,b]=pointers.values();
    return Math.max(1,Math.hypot(a.x-b.x,a.y-b.y));
  }
  viewport.onpointerdown=e=>{
    if(flight||e.button!==0||!area)return;
    viewport.focus({preventScroll:true});
    viewport.setPointerCapture(e.pointerId);
    if(!pointers.size){startX=e.clientX;startY=e.clientY;dragged=false}
    else dragged=true;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  };
  viewport.onpointermove=e=>{
    const point=pointers.get(e.pointerId);
    if(!point||flight)return;
    const was=pointers.size===2?pinch():0;
    const dx=e.clientX-point.x,dy=e.clientY-point.y;
    if(Math.hypot(e.clientX-startX,e.clientY-startY)>5)dragged=true;
    if(!dragged)return;
    point.x=e.clientX;point.y=e.clientY;
    if(was)magnify(pinch()/was);
    else if(pointers.size===1)turn(dx*.32,dy*.27);
  };
  function release(e){
    if(!pointers.delete(e.pointerId))return;
    if(e.type!=='pointerup')dragged=true;
    if(dragged||flight||pointers.size||Math.hypot(e.clientX-startX,e.clientY-startY)>5)return;
    const rect=viewport.getBoundingClientRect();
    const hit=pickAt(model,cam,2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height);
    if(hit?.object.userData.id)select(hit.object.userData.id,hit);
  }
  for(const name of ['pointerup','pointercancel','lostpointercapture'])viewport.addEventListener(name,release);
  viewport.addEventListener('wheel',e=>{
    e.preventDefault();magnify(Math.exp(-clamp(e.deltaY,-150,150)*.0018));
  },{passive:false});
  window.addEventListener('keydown',e=>{
    if(modalOpen()||e.altKey||e.ctrlKey||e.metaKey)return;
    const k=e.key.toLowerCase();
    if(k==='escape'){
      if(flight)leave();else mode('free');
      return;
    }
    if(e.target.tagName==='INPUT'||(e.target.tagName==='BUTTON'&&[' ','enter'].includes(k)))return;
    if(flight){
      if(k===' '){e.preventDefault();playOrPause()}
      return;
    }
    const actions={
      arrowleft:()=>turn(-12,0),arrowright:()=>turn(12,0),arrowup:()=>turn(0,10),arrowdown:()=>turn(0,-10),
      '+':()=>magnify(1.16),'=':()=>magnify(1.16),'-':()=>magnify(1/1.16),
      home:()=>align('home'),r:reset,e:splitOrJoin,t:begin,' ':toggleMotion,n:toggleLight,g:catalog,
      a:()=>mode('free'),q:()=>mode('find'),m:()=>mode('measure')
    };
    if(/^[1-5]$/.test(k))align(features[Number(k)-1]);
    else if(Object.hasOwn(actions,k)){e.preventDefault();actions[k]()}
  });
  viewport.dataset.triangles=String(model.stats.triangles);
  viewport.dataset.batches=String(model.stats.batches);
  switchRenderer();updateControls();changed(true);
}
viewer(JSON.parse(document.getElementById('data').textContent));
