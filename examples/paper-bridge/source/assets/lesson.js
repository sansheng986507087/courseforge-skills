(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const fields=Array.from(document.querySelectorAll('textarea[data-field]'));
  const key='lesson:'+document.body.dataset.work;
  let state={read:false,values:[]},saved=true;
  try {
    const data=JSON.parse(localStorage.getItem(key)||'{}');
    if(typeof data.read==='boolean')state.read=data.read;
    if(Array.isArray(data.values))state.values=data.values;
  }catch{saved=false}
  function status(){
    $('read').textContent=state.read?'重新阅读':'标记已读';
    $('read').setAttribute('aria-pressed',String(state.read));
    $('progress').textContent=state.read?'已读':'阅读中';
    $('saved').textContent=saved?'阅读进度和填写内容保存在本机浏览器。':'浏览器无法保存，离开前请下载 Word。';
    $('saved').classList.toggle('warning',!saved);
  }
  function save(){
    state.values=fields.map(f=>f.value);
    try{localStorage.setItem(key,JSON.stringify(state));saved=true}catch{saved=false}
    status();
  }
  $('read').addEventListener('click',()=>{
    state.read=!state.read;save();
    if(!state.read){
      if($('answers'))$('answers').open=false;
      document.querySelector('article').focus({preventScroll:true});window.scrollTo(0,0)
    }
  });
  $('print').addEventListener('click',()=>window.print());
  if($('toAnswers'))$('toAnswers').addEventListener('click',()=>{
    const answers=$('answers');
    answers.open=true;
    answers.querySelector('summary').focus({preventScroll:true});
    answers.scrollIntoView({block:'start'});
  });
  const original=','+$('package').textContent.trim();
  /*WORD_WRITER*/
  function mirror(field){
    field.nextElementSibling.textContent=field.value;
    field.style.height='auto';
    if(field.value)field.style.height=(field.scrollHeight+2)+'px';
  }
  fields.forEach((field,i)=>{
    if(String(i)!==field.dataset.field)throw Error('请核对填写格顺序。');
    const v=state.values[i];if(typeof v==='string')field.value=v.slice(0,field.maxLength);
    mirror(field);
    field.addEventListener('input',()=>{mirror(field);save()});
  });
  window.addEventListener('resize',()=>fields.forEach(mirror));
  window.addEventListener('beforeprint',()=>fields.forEach(mirror));
  for(const [id,withKey] of [['download',false],['teacher',true]]){
    const link=$(id);if(!link)continue;
    refresh(link,withKey);
    link.addEventListener('click',()=>refresh(link,withKey));
    link.addEventListener('contextmenu',()=>refresh(link,withKey));
  }
  save();
  const timer=$('timer'),elapsed=$('elapsed');
  let started=0,running=0;
  timer.addEventListener('click',()=>{
    if(running){cancelAnimationFrame(running);running=0;elapsed.textContent='已取消计时。';timer.querySelector('span').textContent='计时 3 秒';return}
    started=performance.now();timer.querySelector('span').textContent='取消计时';
    let prev=0;
    function tick(now){
      const n=Math.ceil((3000-(now-started))/1000);
      if(n<=0){
        elapsed.textContent='3 秒到了。看看纸桥和杯子稳不稳。';
        timer.querySelector('span').textContent='计时 3 秒';running=0;return
      }
      if(n!==prev){elapsed.textContent='还剩 '+n+' 秒';prev=n}
      running=requestAnimationFrame(tick);
    }
    running=requestAnimationFrame(tick)
  });
})();
