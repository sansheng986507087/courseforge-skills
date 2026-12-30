(function(root){
  'use strict';
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const ids=book=>(book.pages||[]).map(p=>p.id);
  const canComplete=(book,state)=>ids(book).length>0&&Array.isArray(state.visited)&&ids(book).every(id=>state.visited.includes(id));
  function normalize(book,input={}){
    const allowed=ids(book); input=input&&typeof input==='object'?input:{};
    const responses=Object.create(null);
    for(const id of allowed) if(input.responses&&own(input.responses,id)&&typeof input.responses[id]==='string') responses[id]=input.responses[id].slice(0,2000);
    const tasks=Object.create(null);
    const pagesWithTasks=(book.pages||[]).filter(p=>p.activity);
    for(const p of pagesWithTasks){
      const previous=input.tasks&&own(input.tasks,p.id)&&input.tasks[p.id];
      if(previous?.revision===p.activity.revision&&Array.isArray(previous.done)){
        const done=p.activity.items.filter(i=>previous.done.includes(i.id)).map(i=>i.id);
        tasks[p.id]={revision:p.activity.revision,done};
      }
    }
    return {...(pagesWithTasks.length?{tasks}:{}),pageId:allowed.includes(input.pageId)?input.pageId:'cover',visited:[...new Set(Array.isArray(input.visited)?input.visited.filter(id=>allowed.includes(id)):[])],responses,completed:input.completed===true&&canComplete(book,input)};
  }
  function visible(book,state,spread){
    let i=ids(book).indexOf(state.pageId); if(i<0)return [];
    if(spread)i-=i%2;
    return spread&&i+1<book.pages.length?[i,i+1]:[i];
  }
  function turn(book,state,direction,spread){
    const v=visible(book,state,spread), all=ids(book);
    let i=v.length?(direction>0?v[v.length-1]+1:v[0]-(spread?2:1)):direction>0?0:-1;
    if(i>=all.length)return normalize(book,state);
    return normalize(book,{...state,pageId:i<0?'cover':all[i]});
  }
  const reset=book=>normalize(book,{});
  function createPaintCommitter(commit,{requestFrame,cancelFrame,isBusy=()=>false}){
    let frame=null,pending=false;
    function schedule(){
      if(frame!==null)return;
      // A requestAnimationFrame callback runs before paint. The second callback
      // gives the renderer's terminal sheet a paint before bridge/SQLite work.
      frame=requestFrame(()=>{frame=requestFrame(()=>{
        frame=null;if(!pending)return;
        if(isBusy()){schedule();return;}
        pending=false;commit();
      });});
    }
    function cancel(){if(frame!==null)cancelFrame(frame);frame=null;pending=false;}
    return {request(){pending=true;schedule();},flush(){const needed=pending;cancel();if(needed)commit();},cancel};
  }
  async function waitForIdle(frame,nextFrame,maxFrames=240){
    let stable=0;
    for(let n=0;n<maxFrames;n++){
      await nextFrame();
      const moving=(frame.getAnimations?.()||[]).some(a=>a.pending||a.playState==='running');
      if(frame.getAttribute('aria-busy')!=='true'&&!moving)stable++;else stable=0;
      if(stable>=2)return;
    }
    throw Error('翻页动画未完成');
  }
  function bookSize(availableWidth,availableHeight,aspectRatio,spread){
    const ratio=Number.isFinite(aspectRatio)&&aspectRatio>=.5&&aspectRatio<=2?aspectRatio:4/3;
    // The renderer compares integer offsetWidth with 2 * page width. Keeping
    // page width integral prevents rounded-down spreads turning into portrait.
    const width=Math.max(1,Math.floor(Math.min(availableWidth/(spread?2:1),availableHeight*ratio)));
    return {width,height:width/ratio};
  }
  const appliedLayouts=new WeakMap();
  function applyBookSize(frame,engine,{width,height},spread){
    const old=appliedLayouts.get(frame);
    if(old&&old.engine===engine&&old.width===width&&old.height===height&&old.spread===spread)return false;
    appliedLayouts.set(frame,{engine,width,height,spread});
    frame.style.width=width*(spread?2:1)+'px';frame.style.height=height+'px';
    frame.style.minWidth=width+'px';frame.style.minHeight=height+'px';
    frame.style.setProperty('--page-width',width+'px');frame.style.setProperty('--page-height',height+'px');
    if(engine){Object.assign(engine.getSettings(),{width,height});engine.update();}
    return true;
  }
  function createPageTurner(book,engine,{initialPageId='cover',onChange=()=>{},onIdle=()=>{},reducedMotion=()=>false}={}){
    let pending=null,lastPageId=initialPageId;
    const all=['cover',...ids(book)];
    const group=index=>engine.getOrientation()==='portrait'||index===0?index:1+Math.floor((index-1)/2)*2;
    function go(id,animate=true){
      const index=all.indexOf(id);if(index<0)return;
      if(engine.getState()!=='read'){pending={id,animate};return;}
      if(group(index)===group(engine.getCurrentPageIndex()))return;
      if(!animate||reducedMotion())engine.turnToPage(index);else engine.flip(index,'top');
    }
    engine.on('flip',e=>{
      const id=all[e.data];
      // update()/orientation notifications repeat the current page. They must
      // not trigger host persistence or rebuilds while the window is resized.
      if(id&&id!==lastPageId){lastPageId=id;onChange(id);}
    });
    engine.on('changeState',e=>{
      // StPageFlip emits before committing its state. Resize first after the
      // event completes, so queued page requests use the new orientation.
      if(e.data==='read')queueMicrotask(()=>{onIdle();const next=pending;pending=null;if(next)go(next.id,next.animate);});
    });
    return {go,clearPending(){pending=null;}};
  }
  function installDragRelease(engine){
    let origin=null;
    const begin=engine.startUserTouch.bind(engine),end=engine.userStop.bind(engine);
    engine.startUserTouch=point=>{
      origin=engine.getState()==='read'?{...point}:null;
      begin(point);
    };
    engine.userStop=(point,swipe=false)=>{
      const start=origin;origin=null;
      const controller=engine.getFlipController(),calc=controller.getCalculation();
      if(swipe||!start||!calc||engine.getState()!=='user_fold'){end(point,swipe);return;}
      const delta=point.x-start.x,rect=engine.getBoundsRect();
      const toward=calc.getDirection()===0?delta<0:delta>0;
      const commit=toward&&Math.abs(delta)>=Math.max(8,rect.pageWidth*.05);
      // Release the input first, then finish or return the existing folded paper.
      // A narrow reader must not require dragging beyond its off-screen spine.
      const position=calc.getPosition(),y=calc.getCorner()==='bottom'?rect.height:0;
      end(point,true);
      // animateFlippingTo does not enter this state itself. Keep both completion
      // and snap-back protected from another pointer-down until they reach read.
      controller.setState('flipping');
      controller.animateFlippingTo(position,{x:commit?-rect.pageWidth:rect.pageWidth,y},commit);
    };
  }
  const api={normalize,visible,turn,reset,canComplete,waitForIdle,createPageTurner,bookSize,applyBookSize,installDragRelease,createPaintCommitter};
  if(typeof module!=='undefined')module.exports=api;
  if(!root.document)return;
  root.CourseForgeBook=api;
  api.mount=function(host,book,options={}){
    root.CourseForgeBookReader?.destroy?.();
    const cleanup=[];
    const doc=host.ownerDocument, storageKey='courseforge-book:'+book.id;
    let initial=options.initialState, storageWarning='';
    if(options.offline){try{initial=JSON.parse(localStorage.getItem(storageKey)||'null')||initial;}catch{storageWarning='此浏览器无法保存进度，本次仍可正常阅读。';}}
    let state=normalize(book,initial);
    // Keep learning records and written answers, but never resume an offline book mid-story.
    if(options.offline)state.pageId='cover';
    let spread=root.innerWidth>=840, ready=false;
    let engine=null, turner=null, fitPending=false, fitFrame=0;
    const motion=root.matchMedia('(prefers-reduced-motion: reduce)');
    const queue=[];
    function send(type,data){
      const m={type,data,token:options.token};
      if(root.flutter_inappwebview?.callHandler)root.flutter_inappwebview.callHandler('pictureBookEvent',m);
      else if(!options.offline){queue.push(m);if(queue.length>10)queue.shift();}
    }
    function flush(){while(queue.length)root.flutter_inappwebview.callHandler('pictureBookEvent',queue.shift());}
    root.addEventListener('flutterInAppWebViewPlatformReady',flush);
    cleanup.push(()=>root.removeEventListener('flutterInAppWebViewPlatformReady',flush));
    function save(){
      if(options.offline){try{localStorage.setItem(storageKey,JSON.stringify(state));}catch{storageWarning='进度暂时无法保存，本次仍可继续阅读。';}}
      send('state',state);
    }
    function el(tag,className,text){const n=doc.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n;}
    function button(text,label,action,className=''){const n=el('button',className,text);n.type='button';n.setAttribute('aria-label',label||text);n.addEventListener('click',action);return n;}
    function picture(src,alt){
      const wrap=el('div','picture'), img=el('img');img.alt=alt||'';
      const fail=()=>{wrap.replaceChildren(el('div','image-missing','插画暂未显示，正文仍可阅读'));};
      img.addEventListener('error',fail,{once:true});
      if(/^data:image\/(png|jpeg|webp);base64,/.test(src||'')){img.src=src;wrap.append(img);}else fail();
      return wrap;
    }
    function go(pageId,animate=true){
      if(pageId!=='cover'&&!ids(book).includes(pageId))return;
      if(turner){turner.go(pageId,animate);return;}
      state=normalize(book,{...state,pageId});showFallback();updateChrome();save();
    }
    function navigate(direction){go(turn(book,state,direction,spread).pageId);}
    function page(p,i){
      const sheet=el('article','sheet'), content=el('div','page-content');
      sheet.setAttribute('aria-label',i<0?'封面':`第 ${i+1} 页：${p.title}`);
      if(i<0){
        sheet.classList.add('cover-sheet');sheet.setAttribute('data-density','hard');
        const art=picture(book.cover,book.title+'封面');art.classList.add('cover-art');
        const coverRatio=book.coverAspectRatio||book.aspectRatio, pageRatio=book.aspectRatio||4/3;
        if(Math.abs(coverRatio-pageRatio)>.02){
          // Legacy thumbnail covers can have a different shape. Preserve the
          // whole illustration; extend its colors behind the title instead
          // of cropping characters or changing every story page's ratio.
          sheet.classList.add('cover-adapted');
          const backdrop=picture(book.cover,'');backdrop.classList.add('cover-backdrop');backdrop.setAttribute('aria-hidden','true');
          content.append(backdrop);
          if(coverRatio>pageRatio)art.style.height=(pageRatio/coverRatio*100)+'%';
        }
        const title=el('h1','cover-title',book.title);
        if(book.coverHasTitle===true)title.classList.add('embedded-title');
        content.append(art,title);
      }else{
        content.append(picture(p.image,p.alt));
        const caption=el('div','caption');
        if(!book.captionMode)caption.append(el('p','story-text',p.text||'本页正文待生成'));
        const placement=p.textLayout?.placement;
        caption.classList.add(['top','left','right'].includes(placement)?'caption-'+placement:'caption-bottom');
        // Text stays selectable and vertically scrollable; folding is initiated
        // on illustrations/edges, not while selecting a sentence.
        for(const event of ['mousedown','touchstart'])caption.addEventListener(event,e=>e.stopPropagation());
        content.append(caption);
      }
      sheet.append(content);return sheet;
    }
    host.replaceChildren();host.className='book-reader';
    host.classList.toggle('timed-captions',!!book.captionMode);
    const header=el('header','reader-header');header.append(el('div','book-name',book.title));
    const coverButton=button('封面','返回封面',()=>go('cover'));
    const restartButton=button('重新阅读','重新阅读整本',()=>{
      if(engine&&engine.getState()!=='read')return;
      turner?.clearPending();restorePictures();state=reset(book);go('cover',false);updateChrome();save();
    });
    let theme=root.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
    const themeButton=button('','切换阅读背景',()=>setTheme(theme==='dark'?'light':'dark'),'theme-toggle');
    function setTheme(value){theme=value;host.setAttribute('data-theme',theme);themeButton.textContent=theme==='dark'?'日间':'夜间';themeButton.setAttribute('aria-label',theme==='dark'?'切换日间背景':'切换夜间背景');}
    setTheme(theme);
    header.append(coverButton,restartButton,themeButton);host.append(header);
    const stage=el('main','book-stage');stage.setAttribute('aria-label','绘本阅读区');
    const frame=el('div','book-frame'), extras=el('div','reader-extras');
    const extraPanel=el('section','extras-panel');extraPanel.hidden=true;
    extraPanel.id='reading-extras';extraPanel.setAttribute('aria-label','陪读与观察');
    function toggleExtras(open){extraPanel.hidden=!open;extrasButton.setAttribute('aria-expanded',String(open));}
    const extrasButton=button('陪读与观察','陪读与观察',()=>toggleExtras(extraPanel.hidden),'extras-toggle');
    extrasButton.setAttribute('aria-controls',extraPanel.id);extrasButton.setAttribute('aria-expanded','false');
    extraPanel.append(button('收起','收起陪读与观察',()=>toggleExtras(false),'close-extras'),extras);
    const pages=[page(null,-1),...book.pages.map(page)],comparisons=new Set();
    function restorePictures(){
      for(const i of comparisons){
        const p=book.pages[i];
        pages[i+1].querySelector('.picture').replaceWith(picture(p.image,p.alt));
      }
      comparisons.clear();
    }
    frame.append(...pages);stage.append(frame);host.append(stage,extraPanel);
    const footer=el('footer','reader-footer'), nav=el('nav','turn-controls');nav.setAttribute('aria-label','绘本翻页');
    const prev=button('‹','上一页',()=>navigate(-1),'turn-button previous');
    const next=button('›','下一页',()=>navigate(1),'turn-button next');
    const status=el('span','page-status');status.setAttribute('aria-live','polite');
    let artOnly=false,lastArtPage=state.pageId;
    const artButton=button('看插画','隐藏正文，查看完整插画',()=>setArtOnly(!artOnly),'art-toggle');
    function setArtOnly(value){
      artOnly=value;host.classList.toggle('art-only',value);
      artButton.textContent=value?'看文字':'看插画';
      artButton.setAttribute('aria-pressed',String(value));
      artButton.setAttribute('aria-label',value?'显示故事正文':'隐藏正文，查看完整插画');
      if(book.captionMode){
        artButton.textContent=value?'开字幕':'关字幕';
        artButton.setAttribute('aria-label',artButton.textContent);
      }
    }
    setArtOnly(false);
    nav.append(prev,next);stage.append(nav);footer.append(status,artButton,extrasButton);
    const thumbs=el('nav','thumbnails');thumbs.setAttribute('aria-label','全本页面缩略图');
    const thumbButtons=[];
    for(const [index,p] of [{id:'cover',image:book.cover,title:'封面'},...book.pages].entries()){
      const thumb=button('',index===0?'封面':`第 ${index} 页`,()=>go(p.id),'thumbnail');
      thumb.append(picture(p.image,p.title),el('span','',index===0?'封面':String(index)));thumbs.append(thumb);thumbButtons.push(thumb);
    }
    const warning=el('div','storage-warning');warning.setAttribute('role','status');
    footer.append(thumbs,warning);host.append(footer);
    const literacy=book.literacy&&root.CourseForgeLiteracy?.mount(host,book,options);
    if(literacy)cleanup.push(literacy.destroy);
    let extrasKey='';
    function markVisibleRead(){for(const i of visible(book,state,spread))if(!state.visited.includes(book.pages[i].id))state.visited.push(book.pages[i].id);}
    function updateChrome(){
      const v=visible(book,state,spread), onCover=v.length===0;
      // Only the legacy illustration-only view is scoped to a single page.
      if(!book.captionMode&&state.pageId!==lastArtPage){setArtOnly(false);lastArtPage=state.pageId;}
      artButton.hidden=onCover||book.captionMode==='off';
      literacy?.markLast(v.includes(book.pages.length-1));
      markVisibleRead();
      stage.classList.toggle('single-page',!spread);
      prev.disabled=onCover;next.disabled=!book.pages.length||v.includes(book.pages.length-1);
      next.setAttribute('aria-label',onCover?'开始阅读':'下一页');
      status.textContent=onCover?'封面':v.length===2?`第 ${v[0]+1}–${v[1]+1} 页 / ${book.pages.length}`:`第 ${v[0]+1} 页 / ${book.pages.length}`;
      status.textContent+=` · 已读 ${state.visited.length}/${book.pages.length}`;
      thumbButtons.forEach((thumb,index)=>{
        const active=index===0?onCover:v.includes(index-1);
        thumb.classList.toggle('active',active);thumb.setAttribute('aria-current',active?'page':'false');
      });
      warning.textContent=storageWarning;warning.hidden=!storageWarning;
      if(ready)thumbs.querySelector('.active')?.scrollIntoView({block:'nearest',inline:'nearest'});
      const key=v.join(',')+':'+state.completed+':'+state.visited.length;
      if(key===extrasKey)return;
      extrasKey=key;extras.replaceChildren();toggleExtras(false);
      if(!onCover){
        for(const i of v){const p=book.pages[i];
          if(p.alternatives.length>1){
            const controls=el('div','compare-controls');
            for(const alt of p.alternatives)controls.append(button(alt.label||'查看图片',alt.label,()=>{
              if(alt.image===p.image)comparisons.delete(i);else comparisons.add(i);
              pages[i+1].querySelector('.picture').replaceWith(picture(alt.image,alt.alt));
            }));
            extras.append(controls);
          }
          if(p.activity&&root.CourseForgeActivity){
            extras.append(root.CourseForgeActivity(p.activity,state.tasks[p.id],record=>{
              state.tasks[p.id]=record;save();
            }));
          }
          if(p.observationLabel){const label=el('label','observation',p.observationLabel);const input=el('textarea');input.rows=2;input.maxLength=2000;input.placeholder='可以写下来，也可以和身边的人说一说';input.value=state.responses[p.id]||'';input.addEventListener('input',()=>{state.responses[p.id]=input.value;save();});label.append(input);extras.append(label);}
          if(p.notes){const details=el('details','reader-notes');details.append(el('summary','',`第 ${i+1} 页 · 陪读说明与来源`),el('p','',p.notes));extras.append(details);}
        }
        if(v.includes(book.pages.length-1)){
          const finish=el('div','finish'), message=el('span','','谢谢你读到这里，也可以从封面再读一次。');
          const complete=button(state.completed?'已读完整本':'读完这本书','读完这本书',()=>{
            if(!canComplete(book,state))return;
            state.completed=true;complete.textContent='已读完整本';message.textContent='谢谢你读到这里，也可以从封面再读一次。';message.hidden=false;save();
          },'primary');
          complete.disabled=!canComplete(book,state);
          if(complete.disabled)message.textContent='还有页面没读到，可以点击缩略图补读。';
          message.hidden=!state.completed&&!complete.disabled;message.setAttribute('role','status');
          finish.append(complete,message);
          if(literacy)finish.append(button('识字练习','打开卷末识字练习',literacy.open,'literacy-end'));
          extras.append(finish);
        }
      }
      extrasButton.hidden=extras.childElementCount===0;
    }
    const pageCommit=createPaintCommitter(()=>{updateChrome();if(ready)save();},{
      requestFrame:fn=>root.requestAnimationFrame(fn),cancelFrame:id=>root.cancelAnimationFrame(id),
      isBusy:()=>engine&&engine.getState()!=='read'
    });
    const flushPageCommit=()=>pageCommit.flush();
    root.addEventListener('pagehide',flushPageCommit);
    cleanup.push(()=>{pageCommit.flush();root.removeEventListener('pagehide',flushPageCommit);});
    function showFallback(){
      frame.className='book-frame fallback';
      const v=visible(book,state,spread);pages.forEach((p,i)=>p.hidden=i===0?v.length!==0:!v.includes(i-1));
    }
    function fit(){
      if(engine&&engine.getState()!=='read'){fitPending=true;return;}
      fitPending=false;const wasSpread=spread;spread=root.innerWidth>=840;
      const {width,height}=bookSize(stage.clientWidth-(spread?100:56),Math.max(1,stage.clientHeight-20),book.aspectRatio,spread);
      applyBookSize(frame,engine,{width,height},spread);
      if(engine){
        spread=engine.getOrientation()==='landscape';if(spread!==wasSpread)updateChrome();
      }
      return {width,height};
    }
    updateChrome();
    if(book.pages.length&&root.St?.PageFlip){
      const size=fit();
      engine=new root.St.PageFlip(frame,{...size,size:'fixed',autoSize:false,usePortrait:true,showCover:true,drawShadow:true,maxShadowOpacity:.48,flippingTime:motion.matches?1:850,showPageCorners:false,mobileScrollSupport:false,clickEventForward:true,disableFlipByClick:true,startPage:ids(book).indexOf(state.pageId)+1});
      installDragRelease(engine);
      turner=createPageTurner(book,engine,{initialPageId:state.pageId,reducedMotion:()=>motion.matches,onIdle:()=>{if(fitPending)fit();},onChange:pageId=>{
        state=normalize(book,{...state,pageId});spread=engine.getOrientation()==='landscape';markVisibleRead();
        if(ready)pageCommit.request();else updateChrome();
      }});
      engine.on('changeState',e=>{
        const busy=e.data!=='read';restartButton.disabled=busy;frame.setAttribute('aria-busy',String(busy));
      });
      engine.on('changeOrientation',()=>{
        const visitedBefore=state.visited.length;
        spread=engine.getOrientation()==='landscape';updateChrome();
        // Widening can reveal a facing page without changing the current ID.
        // Persist that newly read page once, not every geometry notification.
        if(ready&&state.visited.length!==visitedBefore)save();
      });
      engine.loadFromHTML(pages);
      // This reader owns fitting and waits for an active turn. The upstream
      // immediate window listener would race our measured, coalesced layout.
      root.removeEventListener('resize',engine.getUI().onResize);
      fit();
      const motionChanged=()=>{engine.getSettings().flippingTime=motion.matches?1:850;};
      motion.addEventListener('change',motionChanged);
      cleanup.push(()=>motion.removeEventListener('change',motionChanged));
    }else{
      if(book.pages.length)storageWarning='翻页动画暂不可用，仍可通过两侧按钮阅读。';
      else frame.replaceChildren(el('p','empty','故事正在准备中，正文和插画完成后会显示在这里。'));
      fit();showFallback();updateChrome();
    }
    root.CourseForgeBookReader={goTo:go,restorePictures,getState:()=>normalize(book,state),getTheme:()=>theme,destroy:()=>{
      cleanup.forEach(fn=>fn());if(fitFrame)root.cancelAnimationFrame(fitFrame);turner?.clearPending();engine?.destroy();
    }};
    doc.title=book.title+' · 绘本';
    function scheduleFit(){
      if(fitFrame)return;
      fitFrame=root.requestAnimationFrame(()=>{
        fitFrame=0;
        if(engine)fit();else{fit();showFallback();updateChrome();}
      });
    }
    root.addEventListener('resize',scheduleFit);
    cleanup.push(()=>root.removeEventListener('resize',scheduleFit));
    // Footer wrapping and the optional extras control can change the available
    // height without a window resize, especially in the embedded phone preview.
    if(root.ResizeObserver){const observer=new root.ResizeObserver(scheduleFit);observer.observe(stage);cleanup.push(()=>observer.disconnect());}
    const keydown=e=>{if(e.target.closest('input,textarea,select')||e.altKey||e.ctrlKey||e.metaKey)return;if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();navigate(e.key==='ArrowRight'?1:-1);}};
    doc.addEventListener('keydown',keydown);cleanup.push(()=>doc.removeEventListener('keydown',keydown));
    ready=true;send('ready',{});
  };
})(typeof window==='undefined'?{}:window);
