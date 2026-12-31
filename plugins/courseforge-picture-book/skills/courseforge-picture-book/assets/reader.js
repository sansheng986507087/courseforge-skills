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
  const paths={
    "play": "<path stroke=\"none\" fill=\"currentColor\" d=\"M6 4.6Q6 2.2 8.3 3.6l12.2 7q2.5 1.5 0 2.9l-12.2 7Q6 21.8 6 19Z\"/>",
    "pause": "<path d=\"M8 5v14M16 5v14\" stroke-width=\"4.2\"/>",
    "prev": "<path d=\"m15 5-7 7 7 7\"/>",
    "next": "<path d=\"m9 5 7 7-7 7\"/>",
    "back": "<path d=\"m10 5-7 7 7 7M3 12h18\"/>",
    "home": "<path d=\"M5 6V4a2 2 0 0 1 2-2h12v16H7a2 2 0 0 0 0 4h12M5 6v14m13-2v4M9 2v16\"/>",
    "book": "<path d=\"M12 6Q7 3 2 5v14q5-2 10 .8 5-2.8 10-.8V5q-5-2-10 1Zm0 0v13\"/>",
    "stack": "<rect x=\"3\" y=\"3\" width=\"7.3\" height=\"7.3\" rx=\"1.4\"/><rect x=\"13.7\" y=\"3\" width=\"7.3\" height=\"7.3\" rx=\"1.4\"/><rect x=\"3\" y=\"13.7\" width=\"7.3\" height=\"7.3\" rx=\"1.4\"/><rect x=\"13.7\" y=\"13.7\" width=\"7.3\" height=\"7.3\" rx=\"1.4\"/>",
    "transcript": "<path d=\"M5 4h14v3M5 4v3m7-2v8m-3 0h6M4 17h16M4 21h11\"/>",
    "captions": "<path d=\"M4 3h16q2 0 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5q0-2 2-2zm2 8h4m4 0h4M6 15h12\"/>",
    "download": "<path d=\"M12 3v12m-4.6-4.6L12 15l4.6-4.6M4 15v4a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-4\"/>",
    "full": "<path d=\"M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5\"/>",
    "small": "<path d=\"M4 9h5V4m11 5h-5V4M9 20v-5H4m11 5v-5h5\"/>",
    "volume": "<path d=\"M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8M19 5q7 7 0 14\"/>",
    "mute": "<path d=\"M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6\"/>",
    "moon": "<path d=\"M20.8 14A9.2 9.2 0 0 1 10 3.2 9.1 9.1 0 1 0 20.8 14Z\"/>",
    "sun": "<circle cx=\"12\" cy=\"12\" r=\"4.3\"/><path d=\"M12 2v2m7-1-1 2m4 7h-2m-1 7-2-2m-5 5v-2m-7-1 2-2m-5-5h2m1-7 2 2\"/>",
    "repeat": "<path d=\"m15 2 4 4-4 4M3 12V9a3 3 0 0 1 3-3h13M9 22l-4-4 4-4m12-2v3a3 3 0 0 1-3 3H5\"/>",
    "restart": "<path d=\"M5 5v5h5m-5 0a8 8 0 1 1 1 6\"/>",
    "close": "<path d=\"m5.5 5.5 13 13m0-13-13 13\"/>",
    "more": "<circle cx=\"5\" cy=\"12\" r=\"1\" fill=\"currentColor\"/><circle cx=\"12\" cy=\"12\" r=\"1\" fill=\"currentColor\"/><circle cx=\"19\" cy=\"12\" r=\"1\" fill=\"currentColor\"/>",
    "tick": "<path d=\"m4 12 6 6L20 6\"/>"
  };
  const icon=key=>'<svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.85">'+paths[key]+'</svg>';
  const api={normalize,visible,turn,reset,canComplete,waitForIdle,bookSize,createPaintCommitter,icon};
  if(typeof module!=='undefined')module.exports=api;
  if(!root.document)return;
  root.CourseForgeBook=api;
  api.mount=function(host,book,options={}){
    root.CourseForgeBookReader?.destroy?.();
    const controller=new AbortController(),signal=controller.signal,cleanup=[];
    const doc=host.ownerDocument,storageKey='courseforge-book:'+book.id;
    const prefsKey=storageKey+':reader',all=['cover',...ids(book)];
    const english=/^en(?:-|$)/i.test(book.lang||'');
    const say=(zh,en)=>english?en:zh;
    const pageName=i=>say('第 '+i+' 页','Page '+i);
    const hooks={},captions=[],prefs={};
    const shelf=root.parent!==root&&new URLSearchParams(root.location.search).get('shelf')==='1';
    const shelfAction=name=>{if(shelf)root.parent.postMessage('book:'+name,'*')};
    const text=root.CourseForgeText,mode=book.captionMode||'line';
    const blocked=()=>!!binding?.busy();
    let spread=true,ready=false,binding=null,fitFrame=0,geometry=null;
    let initial=options.initialState,storageWarning='';
    if(options.offline){
      try{
        initial=JSON.parse(localStorage.getItem(storageKey)||'null')||initial;
        const prior=JSON.parse(localStorage.getItem(prefsKey)||'null');
        if(all.includes(prior?.last))prefs.last=prior.last;
        if(['dark','light'].includes(prior?.theme))prefs.theme=prior.theme;
        if(Number.isFinite(prior?.rate))prefs.rate=prior.rate;
      }catch{storageWarning=say('进度无法保存，仍可继续阅读。','Reading progress cannot be saved here.')}
    }
    function remember(id){
      if(id&&id!=='cover'&&all.includes(id))prefs.last=id;
      if(options.offline)try{localStorage.setItem(prefsKey,JSON.stringify(prefs))}catch{}
    }
    let state=normalize(book,initial);
    if(options.offline){
      if(!prefs.last&&state.pageId!=='cover')prefs.last=state.pageId;
      state.pageId='cover';
    }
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
      if(options.offline){try{localStorage.setItem(storageKey,JSON.stringify(state));}catch{storageWarning=say('进度暂时无法保存，本次仍可继续阅读。','Reading progress cannot be saved here.');}}
      send('state',state);
    }
    function el(tag,className,text){const n=doc.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n;}
    function button(text,label,action,className=''){const n=el('button',className,text);n.type='button';n.setAttribute('aria-label',label||text);n.addEventListener('click',action);return n;}
    function picture(src,alt){
      const wrap=el('div','picture'), img=el('img');img.alt=alt||'';
      const fail=()=>{wrap.replaceChildren(el('div','image-missing',say('插画暂未显示，正文仍可阅读','Illustration unavailable.')));};
      img.addEventListener('error',fail,{once:true});
      if(/^data:image\/(png|jpeg|webp);base64,/.test(src||'')){img.src=src;wrap.append(img);}else fail();
      return wrap;
    }
    function mark(b,name,symbol,display=false){
      b.title=name;b.setAttribute('aria-label',name);
      b.innerHTML=icon(symbol);
      if(display)b.append(el('span','reader-label',name));
      return b;
    }
    function tool(name,symbol,fn,cls,display=false){
      return mark(button('',name,fn,cls),name,symbol,display);
    }
    host.replaceChildren();host.className='book-reader';
    host.classList.toggle('timed-captions',mode!=='line');
    text.guard(host,signal);
    const header=el('header','reader-header');
    const home=button('',say('返回封面','Cover'),()=>go('cover'),'book-name');
    const mini=el('img');mini.src=book.cover;mini.alt='';
    home.append(mini,el('span','',book.title));
    const right=el('div','reader-tools');
    const themeButton=button('','',()=>setTheme(prefs.theme==='dark'?'light':'dark'),'theme-toggle');
    function setTheme(theme){
      prefs.theme=theme;
      const dark=theme==='dark';
      host.setAttribute('data-theme',theme);
      mark(themeButton,dark?say('切换日间背景','Light mode'):say('切换夜间背景','Night mode'),dark?'sun':'moon');
      if(geometry)geometry.dark=dark;
      if(ready){remember();showPages()}
    }
    setTheme(prefs.theme||(root.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'));
    function fullscreen(){
      const on=doc.fullscreenElement||doc.webkitFullscreenElement||host.classList.contains('focus-view');
      mark(fullButton,on?say('退出全屏','Exit full screen'):say('全屏阅读','Full screen'),on?'small':'full');
    }
    const fullButton=button('','',async()=>{
      try{
        if(doc.fullscreenElement||doc.webkitFullscreenElement)await (doc.exitFullscreen||doc.webkitExitFullscreen).call(doc);
        else if(host.classList.contains('focus-view'))host.classList.remove('focus-view');
        else await (host.requestFullscreen||host.webkitRequestFullscreen).call(host);
      }catch{host.classList.toggle('focus-view')}
      fullscreen();scheduleFit();
    },'reader-full');
    for(const name of ['fullscreenchange','webkitfullscreenchange'])doc.addEventListener(name,fullscreen,{signal});
    fullscreen();
    const stage=el('main','book-stage'),frame=el('div','book-frame');
    frame.setAttribute('aria-busy','false');stage.setAttribute('aria-label',say('绘本阅读区','Reading area'));
    const jacket=el('section','jacket'),blurb=el('div','blurb');
    const board=el('div','front-board');
    board.setAttribute('role','button');board.tabIndex=0;
    board.setAttribute('aria-label',say('翻开封面','Turn the cover'));
    const cover=el('article','sheet cover-sheet'),coverContent=el('div','page-content');
    const coverArt=picture(book.cover,book.title);
    coverArt.classList.add('cover-art');
    coverContent.append(coverArt);cover.append(coverContent);board.append(cover);
    const ratio=book.coverAspectRatio||book.aspectRatio||4/3;
    jacket.style.setProperty('--cover-aspect',ratio);
    jacket.classList.toggle('vertical-cover',ratio<.96);
    const title=el('h1','cover-title',book.title);
    if(book.coverHasTitle)title.classList.add('embedded-title');
    const edition=say('共 '+book.pages.length+' 页',book.pages.length+(book.pages.length===1?' page':' pages'));
    blurb.append(el('div','edition',edition),title);
    if(book.subtitle)blurb.append(el('div','subtitle',book.subtitle));
    if(book.intro)blurb.append(el('p','intro',book.intro));
    const open=el('div','listen-open');
    const openFirst=()=>go(all[1]);
    const start=tool(say('自己翻页','Open book'),'book',openFirst,'listen-start',true);
    start.disabled=!book.pages.length;
    board.addEventListener('click',openFirst);
    board.addEventListener('keydown',e=>{
      if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();openFirst()}
    });
    open.append(start);
    const resume=button('','',()=>{
      const n=all.indexOf(prefs.last);
      if(n>0){if(hooks.resume)hooks.resume(n);else go(all[n])}
    },'resume-book');
    blurb.append(open,resume);
    jacket.append(blurb,board);
    const pages=[cover];
    function addPage(p,n){
      const sheet=el('article','sheet'),content=el('div','page-content');
      sheet.dataset.slot=n;sheet.hidden=true;
      sheet.setAttribute('aria-label',pageName(n)+' · '+p.title);
      const art=picture(p.image,p.alt),caption=el('div','caption');
      const placement=p.textLayout?.placement||'bottom';
      caption.classList.add('caption-'+placement);
      captions[n]=text.paper(caption,p,mode,()=>geometry,ms=>hooks.word?.(n,ms));
      const folio=el('span','folio',String(n).padStart(2,'0'));
      folio.setAttribute('aria-hidden','true');
      content.append(art,caption,folio);sheet.append(content);
      frame.append(sheet);pages.push(sheet);
    }
    book.pages.forEach((p,i)=>addPage(p,i+1));
    const nav=el('nav','turn-controls');nav.setAttribute('aria-label',say('翻页','Turn pages'));
    const prev=tool(say('上一页','Previous page'),'prev',()=>navigate(-1),'turn-button previous');
    const next=tool(say('下一页','Next page'),'next',()=>navigate(1),'turn-button next');
    nav.append(prev,next);
    stage.append(frame,nav,jacket);header.append(home,right);
    if(shelf){
      const exit=tool(say('书架','Library'),'back',()=>shelfAction('exit'),'exit-book',true);
      header.prepend(exit);
    }
    host.append(header,stage);
    const footer=el('footer','reader-footer'),status=el('span','page-status');
    status.setAttribute('aria-live','polite');footer.append(status);
    const warning=el('div','storage-warning');warning.setAttribute('role','status');
    host.append(footer,warning);
    const comparisons=new Set();
    function restorePictures(){
      for(const i of comparisons){
        const p=book.pages[i];
        pages[i+1].querySelector('.picture').replaceWith(picture(p.image,p.alt));
      }
      comparisons.clear();
    }
    let artOnly=false;
    const artButton=button('','',()=>setArtOnly(!artOnly),'art-toggle');
    function setArtOnly(value){
      artOnly=value;host.classList.toggle('art-only',value);
      const label=value?say('开字幕','Show text'):say('关字幕','Hide text');
      mark(artButton,label,'captions',true);
      artButton.setAttribute('aria-pressed',String(!value));
    }
    setArtOnly(false);
    const extras=el('div','reader-extras'),extraPanel=el('section','extras-panel');
    extraPanel.hidden=true;extraPanel.id='reading-extras';
    extraPanel.setAttribute('aria-label',say('陪读与观察','Reading notes'));
    function toggleExtras(show){
      extraPanel.hidden=!show;extrasButton.setAttribute('aria-expanded',String(show));
      if(show)hooks.pause?.();
    }
    const extrasButton=tool(say('陪读与观察','Reading notes'),'more',
      ()=>toggleExtras(extraPanel.hidden),'extras-toggle');
    extrasButton.setAttribute('aria-controls',extraPanel.id);extrasButton.setAttribute('aria-expanded','false');
    extraPanel.append(tool(say('收起陪读与观察','Close notes'),'close',()=>toggleExtras(false),'close-extras'),extras);
    host.append(extraPanel);
    const drawer=el('dialog','reading-menu'),tabs=el('div','reader-tabs');
    const thumbs=el('nav','thumbnails'),transcript=el('section','transcript');
    thumbs.setAttribute('aria-label',say('全本页面缩略图','Pages'));
    drawer.setAttribute('aria-label',say('目录和全文','Contents and transcript'));
    const directory=say('目录','Pages'),whole=say('全文','Story');
    const viewPages=tool(directory,'stack',()=>tab(false),'tab-pages',true);
    const viewText=tool(whole,'transcript',()=>tab(true),'tab-text',true);
    const listButton=tool(directory,'stack',()=>showMenu(false),'open-pages',true);
    const textButton=tool(whole,'transcript',()=>showMenu(true),'open-text',true);
    viewText.hidden=textButton.hidden=mode==='off';
    right.append(listButton,textButton,artButton,themeButton,extrasButton);
    if(shelf)right.append(tool(say('下载离线版','Save offline'),'download',()=>shelfAction('save'),'save-book'));
    right.append(fullButton);
    const thumbButtons=[];
    let resumeMenu=false,menuText=false;
    const closeMenu=(keep=true)=>{
      const play=keep&&resumeMenu;
      resumeMenu=false;
      if(drawer.open)drawer.close();
      clearTranscript();
      if(play)hooks.continue?.();
    };
    for(const [index,p] of [{id:'cover',image:book.cover,title:say('封面','Cover')},...book.pages].entries()){
      const thumb=button('',index?pageName(index):p.title,()=>{
        closeMenu(false);
        if(index)hooks.choose?.(index);
        go(p.id);
      },'thumbnail');
      thumb.append(picture(p.image,p.title),el('span','',index?index+' · '+p.title:p.title));
      thumbs.append(thumb);thumbButtons.push(thumb);
    }
    function clearTranscript(){
      // Release backing stores promptly, especially on tablets with long books.
      transcript.querySelectorAll('canvas').forEach(cv=>{cv.width=cv.height=1});
      transcript.replaceChildren();
    }
    function tab(txt){
      menuText=txt;
      viewPages.setAttribute('aria-pressed',String(!txt));viewText.setAttribute('aria-pressed',String(txt));
      thumbs.hidden=txt;transcript.hidden=!txt;
      clearTranscript();
      const selected=focused();
      if(txt){
        const width=transcript.clientWidth-58;
        book.pages.forEach((page,i)=>{
          const row=button('',pageName(i+1)+' · '+page.title,()=>thumbButtons[i+1].click(),'story-row');
          row.append(el('span','',String(i+1).padStart(2,'0')+'　'+page.title),
            text.transcript(page.text,width,prefs.theme==='dark'));
          row.setAttribute('aria-current',selected===i+1?'page':'false');
          transcript.append(row);
        });
      }
      const chosen=txt?transcript.children[Math.max(0,selected-1)]:thumbButtons[selected];
      chosen?.scrollIntoView({block:'center',inline:'nearest'});
    }
    function showMenu(txt){
      if(blocked()||drawer.open)return;
      toggleExtras(false);
      resumeMenu=!!hooks.pause?.();
      records.hidden=!state.visited.length&&!Object.keys(state.responses).length;
      progress.textContent=say('已读 '+state.visited.length+' / '+book.pages.length+' 页',state.visited.length+' of '+book.pages.length+' pages read');
      drawer.showModal();tab(txt);
      (txt?viewText:viewPages).focus({preventScroll:true});
    }
    const restartButton=tool(say('重新阅读整本','Read again'),'restart',()=>{
      if(blocked())return;
      closeMenu(false);restorePictures();hooks.reset?.();
      if(current())go('cover');
    },'reader-reset',true);
    const records=el('div','reader-records'),progress=el('span');
    const clearLabel=say('清空阅读记录','Clear progress');
    const confirm=el('dialog','confirm-reset');
    confirm.setAttribute('aria-label',clearLabel);
    const keep=button(say('取消','Cancel'),'',()=>confirm.close(),'keep-progress');
    keep.autofocus=true;
    const remove=button(say('确认清空','Clear'),'',()=>{
      confirm.close();closeMenu(false);restorePictures();hooks.reset?.();
      delete prefs.last;remember();state=reset(book);
      extrasKey='';updateChrome();save();
    },'erase-progress');
    confirm.append(el('h2','',clearLabel+'？'),
      el('p','',say('本书的已读页、观察答案和页内练习记录将被删除，无法恢复。','This permanently removes the pages read, notes and activity answers for this book.')),
      keep,remove);
    records.append(progress,button(clearLabel,'',()=>confirm.showModal(),'ask-reset'));
    host.append(confirm);
    tabs.append(viewPages,viewText,restartButton,
      tool(say('关闭','Close'),'close',()=>closeMenu(),'close-drawer'));
    drawer.append(tabs,thumbs,transcript,records);
    drawer.addEventListener('cancel',e=>{e.preventDefault();closeMenu()});
    drawer.addEventListener('click',e=>{if(e.target===drawer)closeMenu()});
    host.append(drawer);
    const done=el('dialog','reading-end');
    const endLabel=say('全书读完了','The end');
    done.setAttribute('aria-label',endLabel);
    const endingArt=el('img');endingArt.alt='';endingArt.src=book.cover;
    const endingTitle=el('h2','',endLabel),actions=el('div','listen-open');
    actions.append(tool(say('再读一次','Read again'),'restart',()=>{done.close();hooks.replay?.()},'read-again',true),
      tool(say('回到封面','Cover'),'home',()=>{done.close();go('cover')},'close-book',true));
    done.append(tool(say('留在最后一页','Stay on this page'),'close',()=>done.close(),'close-ending'),
      endingArt,endingTitle,actions);
    host.append(done);
    function finished(){
      if(!host.querySelector('dialog[open]')&&visible(book,state,spread).includes(book.pages.length-1))done.showModal();
    }
    const literacy=book.literacy&&root.CourseForgeLiteracy?.mount(host,book,options);
    if(literacy)cleanup.push(literacy.destroy);
    function group(n){return n&&spread?n-(n-1)%2:n}
    function focused(){
      const active=hooks.active?.();
      return active&&visible(book,state,spread).includes(active-1)?active:all.indexOf(state.pageId);
    }
    const current=()=>group(all.indexOf(state.pageId));
    function go(id,animate=true,corner='top'){
      const n=all.indexOf(id);
      if(n<0)return;
      const target=group(n);
      if(target===current()){
        if(n)hooks.select?.(n);
        return;
      }
      binding.go(target,animate,corner);
    }
    function navigate(direction,corner){
      if(blocked())return;
      const target=turn(book,state,direction,spread).pageId;
      if(group(all.indexOf(target))!==current())go(target,true,corner);
    }
    function showPages(){
      const v=visible(book,state,spread),atCover=!v.length;
      host.classList.toggle('at-cover',atCover);
      jacket.inert=!atCover;frame.inert=atCover;nav.hidden=atCover;
      for(let i=1;i<pages.length;i++){
        const sheet=pages[i],show=v.includes(i-1);
        sheet.hidden=!show;
        sheet.classList.toggle('left-side',spread&&i%2===1);
        sheet.classList.toggle('right-side',spread&&i%2===0);
        if(show)captions[i].draw();else captions[i].release();
      }
      stage.classList.toggle('unpaired',spread&&v.length===1);
    }
    let extrasKey='';
    function updateChrome(){
      const v=visible(book,state,spread),onCover=v.length===0;
      showPages();
      const last=all.indexOf(prefs.last);
      resume.hidden=last<=0;
      if(last>0){
        const name=say('接着读','Continue')+' · '+pageName(last);
        resume.textContent=name;resume.setAttribute('aria-label',name);
      }
      artButton.hidden=onCover||mode==='off';
      literacy?.markLast(v.includes(book.pages.length-1));
      for(const i of v)if(!state.visited.includes(book.pages[i].id))state.visited.push(book.pages[i].id);
      prev.disabled=onCover;
      next.disabled=!book.pages.length||v.includes(book.pages.length-1);
      mark(prev,v[0]===0?say('返回封面阅读','Close the book'):say('上一页','Previous page'),v[0]===0?'home':'prev');
      const range=v.length===2?(v[0]+1)+'–'+(v[1]+1):v[0]+1;
      status.textContent=onCover?say('封面','Cover'):pageName(range)+' / '+book.pages.length;
      thumbButtons.forEach((thumb,index)=>{
        const active=index===0?onCover:v.includes(index-1);
        if(thumb.classList.contains('active')===active&&thumb.hasAttribute('aria-current'))return;
        thumb.classList.toggle('active',active);thumb.setAttribute('aria-current',active?'page':'false');
      });
      warning.textContent=storageWarning;warning.hidden=!storageWarning;
      const key=v.join(',')+':'+state.completed+':'+state.visited.length;
      if(key===extrasKey)return;
      extrasKey=key;extras.replaceChildren();toggleExtras(false);
      if(!onCover){
        for(const i of v){const p=book.pages[i];
          if(p.alternatives.length>1){
            const controls=el('div','compare-controls');
            for(const alt of p.alternatives)controls.append(button(alt.label||say('查看图片','View picture'),alt.label,()=>{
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
          if(p.observationLabel){const label=el('label','observation',p.observationLabel);const input=el('textarea');input.rows=2;input.maxLength=2000;input.placeholder=say('可以写下来，也可以和身边的人说一说','Write it down, or tell someone about it.');input.value=state.responses[p.id]||'';input.addEventListener('input',()=>{state.responses[p.id]=input.value;save();});label.append(input);extras.append(label);}
          if(p.notes){const details=el('details','reader-notes');details.append(el('summary','',pageName(i+1)+say(' · 陪读说明与来源',' · Notes and sources')),el('p','',p.notes));extras.append(details);}
        }
        if(v.includes(book.pages.length-1)){
          const thanks=say('谢谢你读到这里，也可以从封面再读一次。','Thanks for reading! You can start again from the cover.');
          const finish=el('div','finish'),message=el('span','',thanks);
          const markRead=say('读完这本书','Mark as read'),read=say('已读完整本','Book completed');
          const complete=button(state.completed?read:markRead,markRead,()=>{
            if(!canComplete(book,state))return;
            state.completed=true;complete.textContent=read;message.textContent=thanks;message.hidden=false;save();
          },'primary');
          complete.disabled=!canComplete(book,state);
          if(complete.disabled)message.textContent=say('还有页面没读到，可以点击缩略图补读。','Open Pages to find the pages you missed.');
          message.hidden=!state.completed&&!complete.disabled;message.setAttribute('role','status');
          finish.append(complete,message);
          if(literacy)finish.append(button(say('识字练习','Character practice'),say('打开卷末识字练习','Open character practice'),literacy.open,'literacy-end'));
          extras.append(finish);
        }
      }
      extrasButton.hidden=extras.childElementCount===0;
    }
    function fit(){
      const dw=stage.clientWidth,dh=stage.clientHeight;
      if(dw<1||dh<1)return;
      if(binding?.busy()&&geometry?.dw===dw&&geometry?.dh===dh)return;
      binding?.resize();
      const was=spread;
      spread=!(dw<700&&dh>dw*.73||dw/dh<1.06);
      stage.classList.toggle('single-page',!spread);
      // Keep the authored image aspect constant. Allocate the printed text
      // below the picture so an actor or a visual clue is never covered.
      const overlay=mode!=='line'||book.pages.every(p=>p.textLayout?.placement!=='bottom');
      const ratio=book.aspectRatio||4/3;
      const band=overlay?0:spread ? .266 : .316;
      const margin=spread?(root.innerHeight<530?12:28):90;
      const pad=spread?Math.max(94,Math.min(190,dw*.132)):Math.max(24,dw*.066);
      const width=Math.max(1,Math.floor(Math.min((dw-pad)/(spread?2:1),
        (dh-margin)/(1/ratio+band),spread?790:730)));
      const art=Math.round(width/ratio),height=art+Math.round(band*width);
      const folio=overlay?0:Math.round(Math.min(35,width*.052));
      geometry={dw,dh,width,height,art,folio,dark:prefs.theme==='dark',overlay};
      frame.style.width=width*(spread?2:1)+'px';frame.style.height=height+'px';
      frame.style.setProperty('--page-width',width+'px');
      frame.style.setProperty('--art-height',art+'px');
      frame.style.setProperty('--folio',folio+'px');
      frame.classList.toggle('overprint',overlay);
      const buttonWidth=Math.max(40,Math.min(55,dw*.037));
      const edge=Math.max(1,(dw-width*2)/4-buttonWidth/2);
      stage.style.setProperty('--edge',edge+'px');
      if(!spread&&was&&hooks.active?.()>0)state.pageId=all[hooks.active()];
      if(was!==spread||!ready)updateChrome();else showPages();
      if(ready&&was!==spread)save();
      if(drawer.open&&menuText)tab(true);
    }
    function scheduleFit(){
      if(fitFrame)return;
      fitFrame=root.requestAnimationFrame(()=>{fitFrame=0;fit()});
    }
    // Save after paint. Heavy storage/bridge callbacks cannot interrupt a fold.
    const record=createPaintCommitter(save,{
      requestFrame:fn=>root.requestAnimationFrame(fn),cancelFrame:id=>root.cancelAnimationFrame(id),
      isBusy:blocked
    });
    root.addEventListener('pagehide',record.flush,{signal});
    binding=root.CourseForgeBinding.bind({
      frame,board,stage,pages,current,facing:()=>spread,signal,
      prepare:n=>{captions[n]?.draw();hooks.prepare?.(n)},
      commit:n=>{
        state.pageId=all[n];remember(state.pageId);
        updateChrome();record.request();
      }
    });
    frame.addEventListener('click',e=>{
      if(blocked()||e.defaultPrevented)return;
      const r=frame.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
      if(e.target.closest('.caption')&&!(y>.915&&(x<.07||x>.93)))return;
      const edge=hooks.tap ? .105 : .26;
      if(x<edge||x>1-edge)navigate(x<.5?-1:1,y<.5?'top':'bottom');
      else hooks.tap?.(e);
    });
    const keydown=e=>{
      if(e.defaultPrevented||e.target.closest('input,textarea,select,summary,[contenteditable=true]')||
        e.altKey||e.ctrlKey||e.metaKey||host.querySelector('dialog[open]'))return;
      if(e.key==='Escape'){
        if(blocked())binding.cancel();
        else if(!extraPanel.hidden)toggleExtras(false);
        else if(host.classList.contains('focus-view')){host.classList.remove('focus-view');fullscreen()}
        else if(current())go('cover');
        else if(shelf)shelfAction('exit');else return;
      }else if(e.key==='ArrowRight'||e.key==='ArrowLeft')navigate(e.key==='ArrowRight'?1:-1);
      else if(e.key==='Home')go('cover');
      else if(e.key==='f')fullButton.click();
      else if(e.key==='m')hooks.sound?.();else return;
      e.preventDefault();
    };
    doc.addEventListener('keydown',keydown,{signal});
    root.addEventListener('resize',scheduleFit,{signal});
    if(root.ResizeObserver){
      const observer=new root.ResizeObserver(scheduleFit);
      observer.observe(stage);cleanup.push(()=>observer.disconnect());
    }
    root.CourseForgeBookReader={
      goTo:go,restorePictures,getState:()=>normalize(book,state),getTheme:()=>prefs.theme,
      hooks,captions,remember,prefs,say,finished,
      destroy:()=>{
        binding.destroy();record.flush();controller.abort();cleanup.forEach(fn=>fn());
        if(fitFrame)root.cancelAnimationFrame(fitFrame);
        host.replaceChildren();delete root.CourseForgeBookReader;
      }
    };
    doc.title=book.title+say(' · 绘本',' · Picture book');
    if(!root.St?.PageFlip)storageWarning=say('翻页动画暂不可用，仍可通过按钮阅读。','Use the buttons to turn pages.');
    if(!book.pages.length)blurb.append(el('p','empty',say('故事正在准备中。','This book has no pages yet.')));
    fit();ready=true;send('ready',{});shelfAction('ready');
  };
})(typeof window==='undefined'?{}:window);
