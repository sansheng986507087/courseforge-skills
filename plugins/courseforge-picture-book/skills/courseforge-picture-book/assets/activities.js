// Small, page-scoped learning activities. No author scripts or network access.
(function(root){
  'use strict';
  const el=(tag,klass,text='')=>{
    const e=document.createElement(tag);e.className=klass;e.textContent=text;return e;
  };
  const button=(klass,txt,fn)=>{
    const b=el('button',klass,txt);
    b.type='button';b.addEventListener('click',fn);return b;
  };
  const image=(src,alt='')=>{const img=el('img','');img.alt=alt;img.draggable=false;img.src=src;return img};
  function card(e,item){
    if(item.image)e.append(image(item.image));
    e.append(el('span','',item.label));
  }
  function box(e,[x,y,w,h]){
    Object.assign(e.style,{left:x+'%',top:y+'%',width:w+'%',height:h+'%'});
  }
  const copy={
    sequence:'依次点选，或把卡片拖到下一个空位。',
    match:'先选一张卡片，再选与它相配的位置。',
    assemble:'选择零件后点选位置，或直接拖到画板上。',
    explore:'点一点画面中标出的位置，看看有什么发现。',
    cause:'选一个原因，再找到它带来的变化。'
  };
  root.CourseForgeActivity=function(activity,record,save){
    const {items,type}=activity, spatial=type==='assemble'||type==='explore';
    const explore=type==='explore', sequence=type==='sequence',ordered=sequence||activity.ordered;
    const panel=el('details','cf-task'), title=el('summary','',activity.title);
    const body=el('section','task-body'),prompt=el('p','task-prompt',activity.prompt||copy[type]);
    const board=el('div',spatial?'task-board':'task-slots'),tray=el('div','task-tray');
    const info=el('div','task-info'),note=el('p','task-feedback'),status=el('span','task-progress');
    const outcome=el('div','task-outcome'), live=el('div','task-live');
    live.setAttribute('aria-live','polite');live.setAttribute('aria-atomic','true');live.append(note,outcome);
    const reset=button('task-reset','再试一次',()=>{done.clear();selected=-1;cancel();paint();feedback();persist()});
    info.append(status,reset);panel.append(title,body);body.append(prompt);
    if(spatial&&activity.board){
      board.append(image(activity.board));board.classList.add('with-art');
    }else if(activity.board)body.append(image(activity.board));
    if(!explore)body.append(tray);
    body.append(board,live,info);
    const saved=record?.revision===activity.revision&&Array.isArray(record.done)?record.done:[];
    const done=new Set();
    items.forEach((v,i)=>{if(saved.includes(v.id)&&(!ordered||i===done.size))done.add(i)});
    let selected=-1,drag=null,ghost=null,hover=null;
    const options=[],slots=[];
    // A touch may synthesize a click on a different element when a drop changes layout.
    // Handle taps only on click, and consume the single compatibility click after a drag.
    let moved=false;
    panel.addEventListener('pointerdown',()=>{moved=false},true);
    panel.addEventListener('click',e=>{
      if(moved&&e.detail){e.preventDefault();e.stopPropagation()}
      moved=false;
    },true);
    function persist(){save({revision:activity.revision,done:[...done].map(i=>items[i].id)})}
    function feedback(item=null,wrong=false){
      outcome.replaceChildren();note.classList.toggle('task-incorrect',wrong);
      let msg='';
      if(wrong)msg=item?.hint||activity.retry||'再想一想，可以换个位置试试。';
      else if(item){
        msg=item.result||'答对了！';
        if(item.after)outcome.append(image(item.after,item.result||item.label));
      }
      if(done.size===items.length&&!wrong)msg=(msg+' '+(activity.success||'完成啦！')).trim();
      note.textContent=msg;
    }
    function paint(){
      status.textContent='已完成 '+done.size+' / '+items.length;
      for(const [i,s] of slots.entries()){
        const used=done.has(i),v=items[i],b=options[i];
        if(b){
          b.disabled=used;b.setAttribute('aria-pressed',String(selected===i));
          b.classList.toggle('task-used',used);
        }
        s.disabled=used&&!explore;s.classList.toggle('task-done',used);
        s.classList.toggle('task-next',ordered&&!used&&i===done.size);
        s.replaceChildren();
        if(used&&!explore){
          if(v.target&&!spatial)s.append(el('b','',v.target+' · '));
          card(s,v);
        }else s.textContent=sequence?String(i+1):v.target||(explore?String(i+1):'＋');
        s.setAttribute('aria-label',used?v.label:(v.target||('位置 '+(i+1))));
        if(explore)s.setAttribute('aria-pressed',String(used));
      }
      reset.hidden=!done.size&&selected<0;
    }
    function pick(i){
      if(done.has(i))return;
      selected=i;paint();
      if(sequence)put(done.size);
      else{feedback();note.textContent='已选「'+items[i].label+'」，请选择位置。'}
    }
    function put(i){
      if(explore){
        done.add(i);paint();feedback(items[i]);persist();return;
      }
      if(selected<0){note.textContent='先选一张卡片。';return}
      if(i!==selected||ordered&&i!==done.size){
        feedback(items[selected],true);selected=-1;paint();return;
      }
      done.add(i);selected=-1;paint();feedback(items[i]);persist();
    }
    function cancel(){
      ghost?.remove();hover?.classList.remove('task-over');hover=null;ghost=null;
      const was=drag;drag=null;
      if(was?.btn.hasPointerCapture(was.id))was.btn.releasePointerCapture(was.id);
    }
    function hit(e){
      const slot=document.elementFromPoint(e.clientX,e.clientY)?.closest('.task-slot');
      return slot&&board.contains(slot)&&!slot.disabled?slot:null;
    }
    function bindPointer(b,i){
      b.addEventListener('pointerdown',e=>{
        if(e.button!==0||!e.isPrimary||drag||b.disabled)return;
        drag={id:e.pointerId,x:e.clientX,y:e.clientY,btn:b};b.setPointerCapture(e.pointerId);
      });
      b.addEventListener('pointermove',e=>{
        if(e.pointerId!==drag?.id)return;
        if(!ghost){
          if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;
          ghost=el('div','task-ghost');card(ghost,items[i]);ghost.setAttribute('aria-hidden','true');
          panel.append(ghost);selected=i;paint();
        }
        ghost.style.left=e.clientX+'px';ghost.style.top=e.clientY+'px';
        hover?.classList.remove('task-over');hover=hit(e);hover?.classList.add('task-over');
      });
      b.addEventListener('pointerup',e=>{
        if(drag?.id!==e.pointerId)return;
        const moving=!!ghost,slot=moving?hit(e):null;
        cancel();
        if(!moving)return;
        moved=true;
        if(slot)put(slots.indexOf(slot));
        else{selected=-1;paint()}
      });
      for(const evt of ['lostpointercapture','pointercancel'])b.addEventListener(evt,()=>{
        if(drag?.btn===b){cancel();selected=-1;paint()}
      });
    }
    items.forEach((v,i)=>{
      const slot=button('task-slot','',()=>put(i));
      if(spatial)box(slot,v.box);
      slots.push(slot);board.append(slot);
      if(explore)return;
      const b=button('task-choice','',()=>pick(i));
      card(b,v);options.push(b);bindPointer(b,i);
    });
    // A repeatable shuffle keeps the layout stable on rotation and reload.
    const order=options.slice();
    let seed=parseInt(activity.revision.slice(0,8),16);
    for(let i=order.length-1;i>0;--i){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const j=seed%(i+1);[order[i],order[j]]=[order[j],order[i]];
    }
    if(order.length>1&&order.every((n,i)=>n===options[i]))order.push(order.shift());
    tray.append(...order);
    panel.addEventListener('toggle',()=>{
      cancel();
      if(panel.open)panel.dispatchEvent(new CustomEvent('courseforge-activity',{bubbles:true}));
    });
    paint();feedback();
    return panel;
  };
})(window);
