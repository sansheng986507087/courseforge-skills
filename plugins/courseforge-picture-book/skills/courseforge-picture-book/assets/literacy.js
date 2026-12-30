// Standalone book appendix. Only the compiler can supply the offline writer and glyphs.
(function(root){
  'use strict';
  function mount(host,book,options){
    const data=book.literacy,items=data.items;
    if(!items?.length||!root.HanziWriter)return;
    const doc=host.ownerDocument,id=data.id||book.id,key='courseforge-literacy:'+id;
    const el=(tag,cls,value)=>{
      const n=doc.createElement(tag);
      if(cls)n.className=cls;
      if(value!==undefined)n.textContent=value;
      return n;
    };
    const btn=(name,title,fn)=>{
      const b=el('button','lit-'+name,title);b.type='button';b.addEventListener('click',fn);
      return b;
    };
    const press=(button,on)=>button.setAttribute('aria-pressed',String(on));
    const openButton=btn('open','识字',open);
    openButton.append(el('span','lit-suffix','练习'));
    openButton.setAttribute('aria-label','识字练习');
    openButton.setAttribute('aria-haspopup','dialog');
    host.querySelector('.book-name').after(openButton);
    const panel=el('dialog','literacy');
    panel.setAttribute('aria-labelledby','lit-title');
    host.append(panel);
    // Only trusted, fixed markup lives here. All manuscript strings go through textContent.
    panel.innerHTML=`
      <div class="lit-head">
        <div class="lit-title"><svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
          <rect width="32" height="32" rx="9" fill="#126c62"/>
          <path d="M6 9Q12 8 15 12V25Q11 21 6 22Z" fill="#fff6da"/>
          <path d="M26 9Q20 8 17 12V25Q21 21 26 22Z" fill="#ffd383"/></svg>
          <h2 id="lit-title">识字练习</h2><span class="lit-name"></span></div>
      </div>
      <div class="lit-grid">
        <div class="lit-lesson">
          <div class="lit-row"><strong class="lit-section">故事里的字</strong><span class="lit-total"></span></div>
          <div class="lit-choices" role="group" aria-label="选择练习的字"></div>
          <div class="lit-line lit-row"><strong class="lit-origin"></strong></div>
          <div class="lit-example"></div>
        </div>
        <div class="lit-board">
          <div class="lit-row lit-top"><strong class="lit-word"></strong><span class="lit-pens"></span></div>
          <div class="lit-paper">
            <svg viewBox="0 0 200 200" aria-hidden="true">
              <path d="M0 0L200 200M200 0L0 200M100 0V200M0 100H200" stroke="#dbab94" stroke-width=".85" stroke-dasharray="4 4" fill="none"/>
            </svg>
            <div class="lit-pad"></div>
          </div>
          <div class="lit-feedback" role="status"></div>
          <div class="lit-actions"></div>
        </div>
        <div class="lit-review">
          <div class="lit-row"><strong class="lit-counter"></strong></div>
          <div class="lit-deck"></div>
          <p class="lit-note"></p>
          <p class="lit-warning" hidden>当前浏览器无法保存错字，仍可在本次阅读中导出。</p>
        </div>
      </div>
      <details class="lit-license"><summary>笔画字形与许可</summary><pre></pre></details>`;
    const at=name=>panel.querySelector('.lit-'+name);
    at('license').querySelector('pre').textContent=doc.getElementById('literacy-licenses').textContent;
    const close=btn('close','返回绘本',()=>panel.close());
    at('head').append(close);
    at('name').textContent=data.title||book.title;
    const pad=at('pad'),feedback=at('feedback'),reviewBox=at('review');
    const record={version:1,id,review:[],mastered:[],mistakes:{}};
    const storage=options.offline;
    if(storage)try{
      const saved=JSON.parse(root.localStorage.getItem(key));
      if(saved?.id===id&&saved.version===1)for(const {char} of items){
        if(Array.isArray(saved.review)&&saved.review.includes(char))record.review.push(char);
        else if(Array.isArray(saved.mastered)&&saved.mastered.includes(char))record.mastered.push(char);
        const n=saved.mistakes?.[char];
        if(Number.isSafeInteger(n)&&n>0)record.mistakes[char]=n;
      }
    }catch{at('warning').hidden=false}
    const download=btn('export','导出错字',()=>{
      const a=el('a');
      a.href=URL.createObjectURL(new Blob([JSON.stringify(record)],{type:'application/json'}));
      a.download=(data.title||book.title)+'-错字复习.json';
      panel.append(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    });
    download.title='保存本书的复习记录，可导入配套记忆卡';
    reviewBox.querySelector('.lit-row').append(download);
    let selected=0,writer,token=0,mode='model',pinyin=true,recall=false;
    const current=()=>items[selected];
    const ruby=btn('ruby','拼音',()=>{
      pinyin=!pinyin;readSentence();
    });
    at('line').append(ruby);
    const choices=items.map((item,i)=>{
      const b=btn('char','',()=>select(i));
      b.append(el('span','lit-sound',item.pinyin),el('b','',item.char),el('span','lit-state'));
      at('choices').append(b);
      return b;
    });
    const demo=btn('demo','看笔顺',()=>perform('demo'));
    const trace=btn('trace','描一描',()=>perform('trace'));
    const test=btn('write','自己写',()=>perform('write'));
    const answer=btn('answer','看答案',()=>perform('model'));
    const retry=btn('retry','重新写',()=>perform(mode==='trace'?'trace':'write'));
    const next=btn('next','下一个字',()=>{
      const i=recall?items.findIndex(({char})=>record.review.includes(char)):-1;
      select(i<0?(selected+1)%items.length:i,i>=0);
    });
    function setActions(...buttons){
      const group=at('actions'),focused=group.contains(doc.activeElement);
      group.replaceChildren(...buttons);
      if(focused)buttons[0].focus({preventScroll:true});
    }
    function readSentence(){
      const {char,example,ruby:sounds,page,word,pinyin:pron,index}=current();
      const hide=mode==='write'||mode==='card';
      press(ruby,pinyin);ruby.setAttribute('aria-label',pinyin?'隐藏拼音':'显示拼音');
      at('origin').textContent='第 '+page+' 页 · 读一读';
      const visible=hide?'□':char;
      at('word').textContent=visible+' '+pron+(word===char?'':'  ·  '+(hide?word.split(char).join('□'):word));
      at('pens').textContent=data.glyphs[char].strokes.length+' 画';
      const line=at('example');
      line.replaceChildren();line.classList.toggle('lit-annotated',pinyin);
      Array.from(example).forEach((c,i)=>{
        const note=pinyin&&sounds[i];
        const unit=el(note?'ruby':'span',i===index?'lit-highlight':'',hide&&c===char?'□':c);
        if(note)unit.append(el('rt','',note));
        line.append(unit);
      });
      choices.forEach((b,i)=>{
        const active=selected===i;
        press(b,active);
        b.children[1].textContent=active&&hide?'？':items[i].char;
      });
    }
    function renderRecord(){
      const count=record.review.length;
      at('total').textContent='已掌握 '+record.mastered.length+' / '+items.length;
      at('counter').textContent='错字复习卡 · '+count;
      download.disabled=!count;
      const deck=at('deck');deck.replaceChildren();
      for(const ch of record.review){
        const i=items.findIndex(item=>item.char===ch);
        const card=btn('card',items[i].pinyin,()=>select(i,true));
        card.setAttribute('aria-label','复习 '+items[i].pinyin+'，第 '+(i+1)+' 个字');
        deck.append(card);
      }
      deck.hidden=!count;
      at('note').textContent=count?'点拼音卡，想一想是哪个字。独立写对一次，这张卡就会收起。':
        record.mastered.length===items.length?'所有字都写对了！回到绘本，找找它们藏在哪里。':'写错的字会自动放进这里，留着再练一次。';
      choices.forEach((b,i)=>{
        const ch=items[i].char;
        b.lastElementChild.textContent=record.mastered.includes(ch)?'已掌握':record.review.includes(ch)?'待复习':'';
      });
    }
    function mark(char,ok){
      const r=record;
      r.mastered=r.mastered.filter(c=>c!==char);r.review=r.review.filter(c=>c!==char);
      if(ok)r.mastered.push(char);
      else{r.review.push(char);r.mistakes[char]=(r.mistakes[char]||0)+1}
      if(storage)try{root.localStorage.setItem(key,JSON.stringify(r))}catch{at('warning').hidden=false}
      renderRecord();
    }
    function select(i,review=false){
      selected=i;recall=review;
      choices[i].scrollIntoView({block:'nearest',inline:'nearest'});
      perform(review?'card':'model');
    }
    async function perform(action){
      mode=action;
      const own=++token,{char}=current();
      const valid=()=>token===own&&panel.open;
      const total=data.glyphs[char].strokes.length;
      writer.cancelQuiz();
      feedback.dataset.kind='';
      readSentence();
      pad.setAttribute('aria-label',action==='write'?'独立书写区':'米字格');
      pad.classList.toggle('lit-covered',action==='card');
      pad.parentElement.classList.toggle('lit-question',action==='card');
      // Reset the character before every mode change, including interrupted demos.
      await writer.setCharacter(char);
      if(!valid())return;
      await writer.hideOutline({duration:0});
      if(!valid())return;
      if(action==='card'){
        feedback.textContent='看拼音，猜一猜这个字。';
        setActions(answer,test);
        return;
      }
      if(action==='model'){
        writer.showCharacter({duration:0});
        feedback.textContent='先看笔顺，再试着自己写。';
        setActions(demo,trace,test);
        return;
      }
      if(action==='demo'){
        feedback.textContent='跟着笔尖，看清每一笔的方向。';
        setActions(demo,trace,test);
        writer.showOutline({duration:0});
        writer.animateCharacter({onComplete:()=>{if(valid())feedback.textContent='一共 '+total+' 画。轮到你啦！'}});
        return;
      }
      const tracing=action==='trace';
      if(tracing)writer.showOutline({duration:0});
      setActions(demo,retry,tracing?test:trace);
      feedback.textContent=tracing?'沿着浅色笔画描一遍。':'在米字格里写下第一笔。';
      writer.quiz({
        showOutline:tracing,showHintAfterMisses:1,highlightOnComplete:true,
        onMistake:d=>{
          if(!valid())return;
          mark(char,false);
          feedback.dataset.kind='hint';
          feedback.textContent='第 '+(d.strokeNum+1)+' 笔，跟着提示再写一次。已加入复习卡。';
        },
        onCorrectStroke:d=>{
          if(!valid())return;
          feedback.dataset.kind='';
          feedback.textContent='第 '+(d.strokeNum+1)+' 笔写对了！还剩 '+d.strokesRemaining+' 笔。';
        },
        onComplete:d=>{
          if(!valid())return;
          mode='done';readSentence();
          feedback.dataset.kind='good';
          if(d.totalMistakes){
            feedback.textContent='写完啦！再独立写对一次，就能收起这张复习卡。';
            setActions(demo,test);
          }else if(tracing){
            feedback.textContent='描得真好！试试不看字形，自己写一遍。';
            setActions(demo,test);
          }else{
            mark(char,true);
            feedback.textContent=record.mastered.length===items.length?'每个字都掌握了！回绘本里读一读吧。':'“'+char+'”每一笔都写对了！';
            next.textContent=recall&&record.review.length?'下一张卡':'下一个字';
            if(items.length>1)setActions(retry,next);
            else setActions(demo,retry);
          }
        }
      });
    }
    function dimensions(){
      const size=pad.clientWidth;
      return {width:size,height:size,padding:Math.round(size*.075)};
    }
    const resize=new ResizeObserver(()=>{
      if(writer&&panel.open&&pad.clientWidth)writer.updateDimensions(dimensions());
    });
    resize.observe(pad);
    function open(){
      if(panel.open||host.querySelector('.book-frame[aria-busy="true"]'))return;
      host.classList.add('literacy-open');
      host.dispatchEvent(new CustomEvent('courseforge-activity'));
      panel.showModal();
      if(!writer)writer=HanziWriter.create(pad,items[0].char,{
        renderer:'canvas',...dimensions(),showOutline:false,strokeColor:'#115c57',
        radicalColor:'#c45233',outlineColor:'#ded6c6',drawingColor:'#164f4c',
        highlightColor:'#d6812f',strokeAnimationSpeed:1.36,delayBetweenStrokes:230,
        strokeFadeDuration:100,charDataLoader:(ch,load)=>load(data.glyphs[ch])
      });
      else writer.updateDimensions(dimensions());
      renderRecord();select(selected);
      panel.scrollTop=0;
      close.focus({preventScroll:true});
    }
    function stop(){
      token++;writer?.cancelQuiz();writer?.pauseAnimation();
      host.classList.remove('literacy-open');
    }
    panel.addEventListener('keydown',e=>e.stopPropagation());
    panel.addEventListener('close',()=>{if(!panel.open)stop()});
    return {open,
      markLast:last=>openButton.classList.toggle('lit-final',last),
      destroy(){stop();resize.disconnect();if(panel.open)panel.close();panel.remove();openButton.remove()}
    };
  }
  root.CourseForgeLiteracy={mount};
})(window);
