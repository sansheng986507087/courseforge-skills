/* StPageFlip owns the paper geometry, creases and shadows. The reader owns
   pointer capture, the page index and the single animation/narration clock. */
(function(root){
  'use strict';
  function bind({stage,frame,board,pages,current,facing,prepare,commit,signal}){
    const layer=document.createElement('div');
    layer.className='page-stack';layer.inert=true;layer.setAttribute('aria-hidden','true');
    frame.append(layer);
    const reduce=root.matchMedia('(prefers-reduced-motion: reduce)');
    // The press only ever needs a hard cover and two facing spreads. Real
    // page numbers stay with the reader, even for a jump across many pages.
    const faces=Array.from({length:5},(_,i)=>{
      const face=document.createElement('div');
      face.className='paper-face';
      if(!i){face.dataset.density='hard';face.classList.add('cover-sheet')}
      return face;
    });
    let press=null,job=null,hand=null,queued=null,disposed=false,blockClick=false;
    function mount(){
      const width=frame.clientWidth/(facing()?2:1),height=frame.clientHeight;
      if(!press){
        press=new root.St.PageFlip(layer,{width,height,size:'fixed',autoSize:false,
          usePortrait:true,showCover:true,drawShadow:true,maxShadowOpacity:.48,
          flippingTime:850,showPageCorners:false,mobileScrollSupport:false,
          clickEventForward:true,disableFlipByClick:true,useMouseEvents:false});
        press.loadFromHTML(faces);
        root.removeEventListener('resize',press.getUI().onResize);
        press.on('changeState',event=>{
          // changeState fires before the library has reset its calculation.
          const txn=job;
          if(event.data!=='read'||!txn?.released)return;
          queueMicrotask(()=>{if(txn===job)finish(txn.commit)});
        });
      }
      layer.style.minWidth=width+'px';layer.style.minHeight=height+'px';
      Object.assign(press.getSettings(),{width,height,minWidth:width,maxWidth:width,
        minHeight:height,maxHeight:height});
      press.update();
      for(const page of press.getPageCollection().getPages())page.setDrawingDensity(page.getDensity());
    }
    function print(slot,index){
      const page=pages[index],face=faces[slot];
      face.dataset.print=String(index);
      if(!page){
        // An unpaired last leaf has an unprinted facing side.
        face.classList.add('end-paper');return;
      }
      prepare(index);
      const content=page.querySelector('.page-content'),copy=content.cloneNode(true);
      copy.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
      // cloneNode copies canvas dimensions but leaves every pixel transparent.
      const live=content.querySelectorAll('canvas');
      copy.querySelectorAll('canvas').forEach((cv,n)=>{
        const source=live[n];
        if(source.width&&source.height)cv.getContext('2d').drawImage(source,0,0);
      });
      face.replaceChildren(copy);
      const text=content.querySelector('.caption');
      if(text?.scrollTop)copy.querySelector('.caption').scrollTop=text.scrollTop;
    }
    function spread(slot,index){
      print(slot,index);
      if(index&&facing())print(slot+1,index+1);
    }
    function cleanBack(){
      if(facing()||job.hard||job.dir<0)return;
      const back=press.getPage(job.start).getTemporaryCopy()?.getElement();
      if(!back)return;
      back.inert=true;back.setAttribute('aria-hidden','true');
      back.classList.add('paper-back');
      // Keep the current painted crop, never a second actor, word or poster.
      back.querySelectorAll('canvas,.caption,.folio').forEach(n=>n.remove());
      const picture=back.querySelector('.picture');
      if(!picture?.matches('[data-fold-art],[data-reverse-art]'))picture?.remove();
    }
    function prepareFold(to,corner){
      const from=current(),dir=to>from?1:-1,hard=!from||!to;
      const start=hard?(from?1:0):dir>0?1:facing()?3:2;
      const stop=hard?(to?1:0):dir<0?1:facing()?3:2;
      const cover=hard?board.getBoundingClientRect():null;
      job={from,to,dir,corner,hard,start,stop};
      frame.setAttribute('aria-busy','true');
      stage.classList.add('folding');stage.classList.toggle('hardcover',hard);
      mount();
      spread(start,from);spread(stop,to);
      press.turnToPage(start);
      const renderer=press.getRender();
      renderer.clearShadow();renderer.drawFrame();
      if(!from&&cover?.width&&frame.animate){
        const r=frame.getBoundingClientRect(),w=r.width/(facing()?2:1);
        const x=cover.left+cover.width/2-(r.right-w/2),y=cover.top+cover.height/2-(r.top+r.height/2);
        const transform='translate('+x+'px,'+y+'px) rotate(-2.5deg) scale('+cover.width/w+','+cover.height/r.height+')';
        const origin=(facing()?'75%':'50%')+' 50%';
        job.opening=layer.animate([{transformOrigin:origin,transform},{transformOrigin:origin,transform:'none'}],
          {duration:420,easing:'cubic-bezier(.18,.66,.27,1)'});
      }
    }
    function clear(){
      const render=press.getRender(),ctl=press.getFlipController();
      render.animation=null;render.setBottomPage(null);render.setFlippingPage(null);
      render.clearShadow();ctl.reset();ctl.setState('read');
      for(const pg of press.getPageCollection().getPages()){
        pg.hideTemporaryCopy();
        const face=pg.getElement();
        face.querySelectorAll('canvas').forEach(c=>{c.width=c.height=1});
        face.replaceChildren();face.classList.remove('end-paper');delete face.dataset.print;
      }
      stage.classList.remove('folding','hardcover');
    }
    function finish(accepted){
      const txn=job;if(!txn)return;
      job=null;
      txn.opening?.cancel();
      if(press)clear();
      if(accepted&&!disposed)commit(txn.to);
      frame.setAttribute('aria-busy','false');
      const next=queued;queued=null;
      if(next&&!disposed)queueMicrotask(()=>go(...next));
    }
    function animate(accepted){
      const txn=job;if(!txn||txn.released)return;
      txn.released=true;txn.commit=accepted;
      const renderer=press.getRender(),ctl=press.getFlipController();
      const rect=press.getBoundsRect(),calc=ctl.getCalculation();
      if(!calc){
        if(!accepted)return finish(false);
        press.flip(txn.stop,txn.corner);
        cleanBack();
      }else{
        const pos=calc.getPosition();
        if(!pos)return finish(accepted);
        ctl.setState('flipping');
        ctl.animateFlippingTo(pos,{x:accepted?-rect.pageWidth:rect.pageWidth,
          y:calc.getCorner()==='bottom'?rect.height:0},accepted);
      }
      // A first tap can arrive before the renderer's first animation frame.
      const run=renderer.animation;
      if(!run?.frames.length)return finish(accepted);
      run.startedAt=renderer.timer||document.timeline.currentTime||0;
      run.frames[0]();renderer.drawFrame();
    }
    function go(to,animateTurn=true,corner='top'){
      if(disposed||to<0||to>=pages.length)return;
      if(job){queued=[to,animateTurn,corner];return}
      if(to===current())return;
      if(!animateTurn||reduce.matches||!root.St?.PageFlip){commit(to);return}
      prepareFold(to,corner);animate(true);
    }
    function target(dir){
      const index=current();
      return index?Math.max(0,index+dir*(facing()?2:1)):dir>0?1:0;
    }
    function start(e){
      blockClick=false;
      if(job||hand||e.button!==0||!e.isPrimary||e.target.closest('button,textarea,input,select,dialog'))return;
      const front=current()===0;
      if(!(front?board:frame).contains(e.target))return;
      const r=(front?board:frame).getBoundingClientRect();
      hand={id:e.pointerId,x:e.clientX,y:e.clientY,rect:r,front,
        width:r.width/(front||!facing()?1:2),corner:e.clientY<r.top+r.height/2?'top':'bottom'};
    }
    function drag(e){
      const d=hand;if(!d||d.id!==e.pointerId)return;
      const dx=d.x-e.clientX,dy=d.y-e.clientY;
      if(!d.moving){
        if(Math.abs(dx)<7)return;
        if(job||Math.abs(dy)>Math.abs(dx)*1.7){hand=null;return}
        d.dir=dx>0?1:-1;d.to=target(d.dir);d.moving=true;
        blockClick=true;
        stage.setPointerCapture(d.id);
        if(d.to===current()||d.to>=pages.length||reduce.matches||!root.St?.PageFlip)return;
        prepareFold(d.to,d.corner);
      }
      if(!job||job.released)return;
      const ctl=press.getFlipController(),{height:h,pageWidth:w}=press.getBoundsRect();
      const full=facing()?2*w:w;
      if(!ctl.getCalculation()){
        if(!ctl.start({x:d.dir>0?full-2:2,y:d.corner==='bottom'?h-2:2}))return;
        cleanBack();
      }
      const x=d.front?full-Math.max(.002,Math.min(1.994,dx/d.width))*w:(e.clientX-d.rect.left)*full/d.rect.width;
      const y=d.front ? .042 : (e.clientY-d.rect.top)/d.rect.height;
      ctl.fold({x,y:Math.max(-.35,Math.min(1.35,y))*h});
      press.getRender().drawFrame();
    }
    function drop(e,cancelled=false){
      const d=hand;if(!d||d.id!==e.pointerId)return;
      hand=null;
      if(stage.hasPointerCapture(d.id))stage.releasePointerCapture(d.id);
      if(!d.moving)return;
      const accepted=!cancelled&&(d.x-e.clientX)*d.dir>=Math.max(8,d.width*.05);
      if(job)animate(accepted);
      else if(accepted)go(d.to,false);
    }
    function cancel(){
      const d=hand;hand=null;queued=null;
      if(d&&stage.hasPointerCapture(d.id))stage.releasePointerCapture(d.id);
      if(job)finish(false);
    }
    function resize(){
      const accepted=!!job?.commit;
      if(accepted){queued=null;finish(true)}
      else cancel();
    }
    stage.addEventListener('pointerdown',start,{signal});
    stage.addEventListener('pointermove',drag,{signal});
    root.addEventListener('pointerup',e=>drop(e),{capture:true,signal});
    root.addEventListener('pointercancel',e=>drop(e,true),{capture:true,signal});
    stage.addEventListener('lostpointercapture',e=>{if(e.target===stage)drop(e,true)},{signal});
    stage.addEventListener('click',e=>{
      if(!blockClick||!e.detail)return;
      blockClick=false;e.preventDefault();e.stopImmediatePropagation();
    },{capture:true,signal});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)resize()},{signal});
    reduce.addEventListener('change',resize,{signal});
    return {go,cancel,resize,busy:()=>!!job,destroy(){
      disposed=true;cancel();press?.destroy();layer.remove();
    }};
  }
  root.CourseForgeBinding={bind};
})(window);
