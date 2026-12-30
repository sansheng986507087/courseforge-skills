// Optional on-page observations. No second clock, page selection, or stored video.
function installTrail({root,frame,bundle,rows,player,signal,busy,readAll,endAll,setAutoTurn,active,visible,canBegin,thumbs}){
  const {labels,stops}=bundle.trail;
  const stage=frame.parentElement,header=root.querySelector('.reader-header');
  const mode=ui('button','trail-toggle');
  mode.innerHTML='<svg viewBox="0 0 28 28" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round"><circle cx="11.5" cy="11.5" r="8"/><path d="M18 18L25 25M8 11Q8 8 11 8"/></svg>';
  const modeText=ui('span','',labels.title);
  mode.append(modeText);header.children[0].after(mode);
  const line=ui('section','trail-line'),step=ui('span','trail-step'),message=ui('div','trail-question');
  message.setAttribute('role','status');
  const hint=ui('button','trail-hint'),go=ui('button','trail-go');
  line.append(step,message,hint,go);stage.before(line);
  const layer=ui('div','trail-catch'),hit=ui('button','trail-hit'),zoom=ui('div','trail-zoom');
  layer.append(hit,zoom);stage.append(layer);
  line.hidden=layer.hidden=true;mode.setAttribute('aria-pressed','false');
  let enabled=false,shown=null,found=false,past=-1,locked=false,cur=0,ticket=0,session=0;
  const sameTime=stop=>{
    const next=stops[stops.indexOf(stop)+1];
    return next&&next.page===stop.page&&next.time===stop.time?next:null;
  };
  const describe=()=>{
    step.textContent=labels.title;hint.hidden=go.hidden=true;
    const next=stops.find(s=>s.page>active()||s.page===active()&&s.time>past);
    message.textContent=!next?labels.done:next.page===active()&&next.nudge||labels.intro;
  };
  const hide=()=>{
    ticket++;shown=null;found=false;layer.hidden=true;zoom.replaceChildren();
    hit.disabled=false;hit.classList.remove('marked');describe();
  };
  const place=()=>{
    if(!shown)return;
    const row=rows[shown.page],canvas=row.canvas;
    if(!canvas?.isConnected||active()!==shown.page||busy()){hide();return}
    const r=canvas.getBoundingClientRect(),bounds=stage.getBoundingClientRect();
    const s=row.scene,[base,width]=s.view||[0,s.size[0]];
    const left=row.single&&row.narrowWorld?StageArt.viewLeft(s,row.narrowWorld):base;
    const t=row.single?StageArt.foregroundFrame(s,left):{x:0,y:0,scale:1};
    const [x,y,w,h]=shown.point,sx=r.width/width,sy=r.height/s.size[1];
    Object.assign(layer.style,{width:r.width+'px',height:r.height+'px',left:(r.left-bounds.left)+'px',top:(r.top-bounds.top)+'px'});
    Object.assign(hit.style,{left:((x*t.scale+t.x-left)*sx)+'px',top:((y*t.scale+t.y)*sy)+'px',
      width:(2*w*t.scale*sx)+'px',height:(2*h*t.scale*sy)+'px'});
    // A wide spread has an empty facing page for the detail. In portrait,
    // first try the gap above the art; use the opposite edge on short screens.
    const right=visible()[0]===shown.page;
    zoom.classList.toggle('right',!row.single&&right);
    zoom.style.cssText='';
    const gap=r.top-bounds.top;
    if(row.single&&gap>=109){
      zoom.style.setProperty('--lens',(gap-43)+'px');
      zoom.style.top='auto';zoom.style.bottom='calc(100% + 14px)';
      zoom.style.left=zoom.style.right='0';
    }else if(row.single){
      zoom.style.setProperty('--lens',Math.max(55,.36*r.height)+'px');
      if(y<s.size[1]/2){zoom.style.top='auto';zoom.style.bottom='4%'}
    }else zoom.style.transform='translateX('+(right?1:-1)*r.width*.92+'px)';
  };
  const observer=new ResizeObserver(place);observer.observe(stage);observer.observe(frame);
  window.addEventListener('resize',place,{signal});
  // Rebuild the exact authored frame on an isolated stage, including previous
  // clips of a spread and any rig/GLB. The original page need not be mounted.
  async function detail(stop){
    const spec=bundle.pages.find(p=>p.id===rows[stop.page].id);
    const scene=JSON.parse(JSON.stringify(spec.scene));
    const source={...spec,scene};
    const tmp=ui('canvas',''),canvas=ui('canvas','trail-lens'),fig=ui('figure','');
    const {box:[x,y,width],label,ring}=stop.lens;
    const [w,h]=scene.size;
    delete scene.view;
    try{
      const draw=await createScene(source,bundle.pool,tmp,new Map());
      const score=compile(source);
      draw(stop.time,[...score.history,...score.clips.filter(c=>c.scheduled<=stop.time)]);
      const c=canvas.getContext('2d'),dim=432;
      canvas.width=canvas.height=dim;
      c.drawImage(tmp,(x-width/2)*tmp.width/w,(y-width/2)*tmp.height/h,
        width*tmp.width/w,width*tmp.height/h,0,0,dim,dim);
      if(ring){
        c.strokeStyle='#fff7da';c.lineWidth=4;c.lineCap='round';
        c.beginPath();c.arc(dim/2,dim/2,ring*dim/width,.27,6.26);c.stroke();
      }
      fig.append(canvas,ui('figcaption','',label));return fig;
    }finally{
      tmp.width=tmp.height=1;
      if(typeof MeshStage!=='undefined')MeshStage.release(scene);
    }
  }
  async function magnify(stop){
    const mine=ticket;
    const targets=stop.compare?[stops.find(s=>s.id===stop.compare),stop]:[stop];
    const details=await Promise.all(targets.map(detail));
    if(ticket===mine)zoom.replaceChildren(...details);
  }
  function open(stop){
    if(!enabled||busy()||!stop||stop.page!==active())return;
    shown=stop;found=false;layer.hidden=false;hit.disabled=false;
    hit.classList.remove('marked');layer.dataset.object=stop.object;
    hit.setAttribute('aria-label',stop.target);
    step.textContent=labels.clue+' '+(stops.indexOf(stop)+1)+' / '+stops.length;
    message.textContent=stop.ask;hint.hidden=go.hidden=false;
    go.textContent=labels.skip;hint.textContent=labels.help;place();
  }
  function clue(){
    if(!shown||found)return;
    message.textContent=shown.hint;hit.classList.add('marked');hint.textContent=labels.show;
  }
  function success(){
    if(!shown||found)return;
    found=true;hit.disabled=true;hit.classList.add('marked');
    message.textContent=shown.win;hint.hidden=true;
    go.textContent=shown.go||(sameTime(shown)?labels.more:labels.resume);
    magnify(shown).catch(err=>console.warn('trail',err));go.focus({preventScroll:true});
  }
  // A miss on the facing leaf must not initiate a drag, flip, or restart.
  for(const type of ['pointerdown','mousedown','touchstart','click']){
    stage.addEventListener(type,e=>{
      if(!shown||!frame.contains(e.target))return;
      e.stopPropagation();
      if(type==='click')clue();
    },{capture:true,signal});
  }
  layer.addEventListener('click',e=>e.target===hit?success():clue(),{signal});
  hint.addEventListener('click',()=>hit.classList.contains('marked')?success():clue(),{signal});
  go.addEventListener('click',()=>{
    if(!shown)return;
    const next=sameTime(shown);hide();
    if(next)open(next);else if(canBegin())player.begin();
  },{signal});
  function toggle(on,resume=true){
    session++;enabled=on;past=-1;locked=false;cur=active();
    line.hidden=!on;mode.setAttribute('aria-pressed',String(on));modeText.textContent=on?labels.exit:labels.title;
    const wasOpen=!!shown;hide();
    if(!on){
      if(active()&&!busy()&&!player.state().playing&&!player.state().ending&&player.state().ms<player.state().duration)
        player.jump(player.state().ms,wasOpen&&resume&&canBegin());
      return;
    }
    if(!active()&&visible().includes(0)){readAll.click();return}
    setAutoTurn(true);
    if(!active()||active()>stops.at(-1).page){
      thumbs[1].click();return;
    }
    if(!player.state().playing)player.toggle();
  }
  endAll.addEventListener('click',()=>{if(enabled)toggle(false,false)},{signal});
  mode.addEventListener('click',()=>{if(!busy())toggle(!enabled)},{signal});
  async function freeze(stop){
    if(locked||!enabled||busy()||shown||active()!==stop.page||past>=stop.time)return;
    const which=session;
    locked=true;past=stop.time;
    await player.jump(stop.time,false);
    if(session!==which)return;
    locked=false;
    if(player.state().ms===stop.time&&active()===stop.page&&!player.state().playing)open(stop);
  }
  return {
    guided:()=>enabled,
    ink(c,id,t){
      for(const stop of stops){
        if(!stop.mark||rows[stop.page].scene.id!==id)continue;
        const elapsed=t-stop.start;
        if(elapsed<0||elapsed>990)continue;
        const [x,y,w,h]=stop.mark;
        const f=Math.min(1,elapsed/425),alpha=Math.min(1,(990-elapsed)/490);
        const stroke=Math.min(w,h);
        c.save();c.globalAlpha*=.88*alpha;c.lineCap='round';c.lineJoin='round';c.beginPath();
        for(let i=0;i<=Math.round(f*54);i++){
          const a=-1.2+i*.126;
          c.lineTo(x+w*Math.cos(a)+.03*stroke*Math.cos(4*a),y+h*Math.sin(a)+.04*stroke*Math.sin(3*a));
        }
        c.strokeStyle='#9d4e25a3';c.lineWidth=stroke*.13;c.stroke();
        c.strokeStyle='#fff7c9';c.lineWidth=stroke*.08;c.stroke();c.restore();
      }
    },
    frame(row,ms){
      if(!enabled||locked||busy())return;
      if(ms<past){past=ms-1;if(shown)hide()}
      if(!player.state().playing)return;
      const stop=stops.find(s=>s.page===row.index&&s.time>past&&s.time<=ms);
      if(stop)queueMicrotask(()=>{if(player.state().playing)freeze(stop)});
    },
    sync(state){
      mode.disabled=busy();
      if(!enabled)return;
      if(active()===rows.length-1&&!state.playing&&!state.resetting&&state.duration>0&&state.ms>=state.duration-1){
        toggle(false);return;
      }
      if(active()!==cur){cur=active();past=-1;hide()}
      if(shown&&(state.playing||state.resetting||busy()||active()!==shown.page))hide();
      if(!active()&&!busy()&&visible().includes(0))toggle(false);
    },
    destroy(){session++;ticket++;observer.disconnect();mode.remove();line.remove();layer.remove()}
  };
}
