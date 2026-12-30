// 固定语法只接受有界十进制数、至多一次四则运算和单个 x 项。
// 用整数交叉相乘来判等，分数和有限小数不经过浮点近似。
function parseStep(source,expected){
  const invalid=reason=>({invalid:reason});
  if(typeof source!=='string'||source.length>42)return invalid('请把这一步写成一个短等式。');
  // 只转换全角输入。整行做兼容规范化会把 2² 误读成 22。
  const raw=source.replace(/[０-９Ｘｘ＝＋－＊／．（）]/g,c=>c.normalize('NFKC'))
    .trim().toLowerCase().replace(/[−–—]/g,'-')
    .replace(/[×·]/g,'*').replace(/÷/g,'/');
  if(/\d\s+\d/.test(raw))return invalid('两个数之间需要运算符。');
  const s=raw.replace(/\s/g,'');
  if(!s)return invalid('先写下一步，再检查。');
  const halves=s.split('=');
  if(halves.length>2)return invalid('一次只检查一个等号。');
  let coefficient=expected,value=s;
  if(halves.length===2){
    if(halves[1].includes('x'))halves.reverse();
    const m=/^([+-]?)(?:(\d{1,6})\*?)?x$/.exec(halves[0]);
    if(!m)return invalid('先把含 x 的一边写成一个 x 项，另一边只写数或算式。');
    coefficient=(m[1]==='-'?-1:1)*Number(m[2]||1);
    if(!coefficient)return invalid('x 的系数不能是零。');
    value=halves[1];
  }
  // 可用括号包住负数，不能嵌套表达式。
  value=value.replace(/(^|[*/+-])\(([+-]?\d+(?:\.\d+)?)\)(?=$|[*/+-])/g,'$1$2');
  const literal='([+-]?(?:[0-9]{1,6}(?:[.][0-9]{1,6})?|[.][0-9]{1,6}))';
  const pair=new RegExp('^'+literal+'(?:([+*/-])'+literal+')?$').exec(value);
  if(!pair)return invalid('数字最多六位，支持整数、小数、分数或一次加减乘除。');
  const fraction=str=>[BigInt(str.replace('.','')),10n**BigInt((str.split('.')[1]||'').length)];
  let [n,d]=fraction(pair[1]);
  if(pair[2]){
    const [p,q]=fraction(pair[3]);
    switch(pair[2]){
      case '+':n=n*q+p*d;d*=q;break;
      case '-':n=n*q-p*d;d*=q;break;
      case '*':n*=p;d*=q;break;
      case '/':
        if(p===0n)return invalid('除数不能为零。重新看一下分母。');
        n*=q;d*=p;break;
    }
  }
  if(d<0n){n=-n;d=-d}
  return {coefficient,value,compare:(top,bottom=1)=>{
    const den=BigInt(bottom),diff=n*den-d*BigInt(top);
    return diff===0n?0:(diff>0n)===(den>0n)?1:-1;
  }};
}

const drill=(()=>{
  const $=id=>document.getElementById(id);
  const workspace=document.querySelector('.workspace');
  workspace.before($('returnPractice'));
  const sessions=[],attempts=new Map(),order=lessons.flatMap((it,i)=>it.practice?[i]:[]);
  const ids=i=>'courseforge:practice:v1:'+work.id+':'+lessons[i].id+':'+lessons[i].practice.join(',');
  let persistence=true;
  for(const i of order){
    try{
      const row=JSON.parse(localStorage.getItem(ids(i))||'null');
      if(row&&Number.isInteger(row.step)&&row.step>=0&&row.step<=1&&
         typeof row.reason==='string'&&row.reason.length<=36&&
         typeof row.input==='string'&&row.input.length<=42)attempts.set(i,row);
    }catch(_){persistence=false}
  }
  function record(i,entry){
    if(entry)attempts.set(i,entry);else attempts.delete(i);
    try{if(entry)localStorage.setItem(ids(i),JSON.stringify(entry));else localStorage.removeItem(ids(i))}
    catch(_){persistence=false}
    updateCount();
  }
  function updateCount(){$('mistakes').textContent='错题本 · '+attempts.size}
  function el(type,content,cls=''){
    const node=document.createElement(type);node.textContent=content;node.className=cls;return node;
  }
  function action(id,label,onClick,cls=''){
    const node=el('button',label,cls);
    node.id=id;node.type='button';node.onclick=onClick;$('actions').append(node);
    return node;
  }
  const minus=n=>String(n).replace(/-/g,'−');
  const term=n=>n===1?'x':n===-1?'−x':minus(n)+'x';
  const symbol=b=>b>0?' + ':' − ';
  const expression=i=>{
    const [a,b,c]=lessons[i].practice;
    return term(a)+(b?symbol(b)+Math.abs(b):'')+' = '+minus(c);
  };
  function plan(item){
    const [a,b,c]=item.practice,diff=c-b;
    const tasks=[];
    if(b)tasks.push({
      stage:'去常数',title:'先消去常数项',expected:a,
      prompt:'左边只留下 '+term(a)+'，右边应该是多少？',
      hint:'等号两边都要'+(b>0?'减去':'加上')+Math.abs(b)+'。先算 '+minus(c)+symbol(-b)+Math.abs(b)+'。',
      result:term(a)+' = '+minus(diff),clip:1,
      demo:term(a)+' = '+minus(c+b),
      explain:'两边一起'+(b>0?'减去':'加上')+Math.abs(b)+'，等式仍然成立。'
    });
    if(a!==1)tasks.push({
      stage:'求出 x',title:'让 x 的系数变成 1',expected:1,
      prompt:'把 '+term(a)+' 化成 x，求出 x 的值。写出等式或只填数值都可以。',
      hint:'两边同时除以 '+minus(a)+'。右边是 '+minus(diff)+' ÷ '+(a<0?'('+minus(a)+')':a)+'，可用 / 写分数。',
      result:'x = '+item.doc.answer,clip:b?3:1,
      demo:'x = '+minus(diff||a),
      explain:'等号两边同除以 '+minus(a)+'，得到 x = '+item.doc.answer+'。'
    });
    return tasks;
  }
  const blank=()=>({index:0,raw:'',feedback:null,failed:false,check:false});
  let tasks,state;
  function load(i){
    $('returnPractice').hidden=true;
    const enabled=!!lessons[i].practice;
    $('drill').hidden=!enabled;workspace.hidden=enabled;
    document.body.classList.toggle('practising',enabled);
    if(!enabled)return;
    state=sessions[i]||(sessions[i]=blank());
    tasks=plan(lessons[i]);
    render();
  }
  function watch(step){
    halt();
    document.body.classList.remove('practising');
    $('drill').hidden=true;workspace.hidden=false;$('returnPractice').hidden=false;
    $('lead').textContent=lesson.lead;
    const clip=lesson.play[step==null?0:tasks[step].clip];
    if(step!=null)reviewClip={start:clip.start,end:clip.start+clip.dur};
    go(clip.start,true);
    $('returnPractice').scrollIntoView({block:'nearest'});
  }
  function back(){
    halt();load(current);
    if(window.innerWidth<801)$('visual').scrollIntoView({block:'start'});
  }
  $('returnPractice').onclick=back;
  $('watchLesson').onclick=()=>watch(null);
  function redo(i){
    sessions[i]=blank();
    if(i===current)load(i);else loadLesson(i);
    if(window.innerWidth<801)$('visual').scrollIntoView({block:'start'});
  }
  $('resetAttempt').onclick=()=>redo(current);
  $('closeReview').onclick=()=>$('reviewList').close();
  $('mistakes').onclick=()=>{
    const list=$('retries');
    list.replaceChildren();
    for(const [i,row] of attempts){
      const btn=el('button','');
      btn.append(el('strong',expression(i)+'　↻ 重新挑战'),
        el('span','首次出错 · 第 '+(row.step+1)+' 步 · '+row.reason),
        el('span','当时写的是 '+row.input));
      btn.onclick=()=>{$('reviewList').close();redo(i)};list.append(btn);
    }
    if(!attempts.size)list.append(el('p','这里还没有待复练的题。'));
    $('storageNotice').textContent='完整重做一次，全部正确就能移出错题本。'+
      (persistence?'记录仅保存在当前浏览器。':'浏览器不允许本地保存，本次打开期间仍可复练。');
    $('reviewList').showModal();
  };

  // 每只秤盘始终水平。相等时秤杆水平，失衡只提示大小方向，不用倾角表示数量。
  function paintPan(node,cx,terms){
    node.replaceChildren();
    const add=(tag,attrs,txt)=>{
      const child=document.createElementNS('http://www.w3.org/2000/svg',tag);
      for(const [k,v] of Object.entries(attrs))child.setAttribute(k,v);
      if(txt!==undefined)child.textContent=txt;
      node.append(child);return child;
    };
    add('path',{d:'M'+(cx-6)+' 246h12v-27h-12z',fill:'url(#stand)'});
    add('rect',{x:cx-126,y:212,width:252,height:15,rx:7,fill:'#7aa5a1'});
    add('rect',{x:cx-128,y:207,width:256,height:14,rx:7,fill:'url(#stand)'});
    function cube(x,w,text,unknown){
      const front=unknown?'#79dcc0':'#ffb653',side=unknown?'#339c8e':'#d97933',top=unknown?'#baf7de':'#ffe197';
      const h=terms.length>3?Math.min(w+15,61):65;
      const y=207-h;
      add('path',{d:'M'+x+' '+y+'l9 -10h'+w+'l-9 10Z',fill:top});
      add('path',{d:'M'+(x+w)+' '+y+'l9 -10v'+h+'l-9 10Z',fill:side});
      add('rect',{x,y,width:w,height:h,rx:2,fill:front});
      add('path',{d:'M'+(x+2)+' '+(y+3)+'h'+(w-4),stroke:'#ffffff',opacity:.35,'stroke-width':2});
      add('text',{x:x+w/2,y:y+h/2+1,fill:unknown?'#064e46':'#703815','text-anchor':'middle','dominant-baseline':'central',
        'font-family':'"Times New Roman",serif','font-weight':'bold','font-style':unknown?'italic':'normal',
        'font-size':Math.min(39,w*1.4/Math.max(text.length,1),h*.75)},text);
    }
    const widths=terms.map(t=>t.op?22:terms.length>3?40:terms.length>2?Math.min(94,Math.max(60,t.label.length*17)):Math.min(197,Math.max(78,t.label.length*23)));
    let x=cx-(widths.reduce((a,b)=>a+b,0)+(terms.length-1)*11+8)/2;
    terms.forEach((t,k)=>{
      const w=widths[k];
      if(t.op)add('text',{x:x+w/2,y:184,'font-size':30,fill:'#ffffff','text-anchor':'middle'},t.op);
      else cube(x,w,t.label,t.unknown);
      x+=w+11;
    });
  }
  function diagram(){
    const [a,b,c]=lesson.practice,done=state.index===tasks.length;
    const wrong=state.feedback?.wrong;
    // Show the last confirmed equation before asking for the next transformation.
    let factor=a;
    let constant=state.index===0?b:0;
    let rhs=state.index===0?minus(c):minus(c-b);
    let eq=expression(current),tip='青色方块代表未知量，金色方块标出已知数。';
    if(state.index>0){
      eq=tasks[state.index-1].result;
      tip=done?'把结果代回去，看看两边是否相等。':'常数已经消去，现在只剩下含 x 的一项。';
      if(done){rhs=lesson.doc.answer;factor=1}
    }
    if(!state.index&&(a<0||b<0||c<0||c-b<0))tip='带符号的量表示加减关系，天平只比较等式两边的值。';
    if(wrong){
      factor=wrong.factor;constant=0;rhs=wrong.rhs;
      eq=term(factor)+(wrong.sign>0?' < ':' > ')+rhs;
      tip='代入原方程的解，'+(wrong.sign>0?'右边更大':'左边更大')+'。这一步改变了等式。';
    }else if(done&&state.check){
      factor=a;constant=b;rhs=minus(c);
      eq=lesson.doc.trial+(b?symbol(b)+Math.abs(b):'')+' = '+rhs;
      tip='左右两边都是 '+rhs+'，验算通过！';
    }
    const split=factor>1&&factor<=(constant?3:4)&&(!state.check||lesson.doc.answer.length<=2);
    const left=Array.from({length:split?factor:1},()=>({
      label:state.check?(split?lesson.doc.answer:minus(c-b)):split?'x':term(factor),
      unknown:true
    }));
    if(constant)left.push({op:symbol(constant).trim()},{label:String(Math.abs(constant))});
    paintPan($('panLeft'),146,left);
    paintPan($('panRight'),544,[{label:rhs}]);
    $('visual').classList.toggle('tilt',!!wrong);
    $('expression').textContent=eq;
    $('expression').setAttribute('font-size',Math.min(65,870/eq.length));
    $('expression').setAttribute('fill',wrong?'#ffd18d':'#fffae9');
    $('scale').setAttribute('aria-label',wrong?'这一步失衡，'+eq:'左右相等，'+eq);
    $('diagramNote').textContent=tip;
    $('balanceState').textContent=wrong?'等式失衡':state.check?'验算成立':'等式平衡';
    const angle=(wrong?.sign||0)*6.5;
    $('beam').style.transform='rotate('+angle+'deg)';
    for(const id of ['panLeft','panRight'])$(id).style.transform='rotate('+(-angle)+'deg)';
  }
  function proceed(){
    state.check=true;
    if(!state.failed)record(current,null);
    state.feedback=null;render();
  }
  function next(){
    const i=order[order.indexOf(current)+1];
    if(i!==undefined)redo(i);
    else if(attempts.size)$('mistakes').click();
    else redo(order[0]);
  }
  function render(){
    updateCount();diagram();
    const done=state.index===tasks.length;
    const task=tasks[state.index];
    $('lead').textContent='原式　'+expression(current)+'　　求 x 的值';
    $('guideTitle').textContent=done?(state.check?'验算通过！':'把结果代回原式'):task.title;
    $('instruction').textContent=done?
      (state.check?'x = '+lesson.doc.answer+'，等式两边都等于 '+lesson.doc.rhs+'。':
       '求出 x = '+lesson.doc.answer+'。现在检查它能不能让原式成立。'):task.prompt;
    const progress=$('progress'),history=$('history');
    progress.replaceChildren();history.replaceChildren();
    const stepIndex=Math.min(state.index,tasks.length);
    for(let i=0;i<=tasks.length;i++)progress.append(el('i','',i<=stepIndex?'now':''));
    progress.append(el('span',state.check?'已完成':'第 '+(stepIndex+1)+' / '+(tasks.length+1)+' 步'));
    [...tasks.map(t=>t.stage),'代回验算'].forEach((title,i)=>{
      if(i)history.append(el('i',''));
      const passed=i<stepIndex||state.check;
      history.append(el('span',(passed?'✓ ':String(i+1)+' ')+title,passed?'pass':i===stepIndex?'active':''));
    });
    $('stepForm').hidden=done;
    $('entry').value=state.raw;
    const reply=$('reply'),fb=state.feedback;
    reply.replaceChildren();reply.className='';
    if(fb){
      reply.className=fb.style;
      reply.append(el('b',fb.title),el('span',fb.note));
    }
    $('actions').replaceChildren();
    if(state.check){
      reply.className='ok';
      reply.append(el('b',state.failed?'错题已保留，可稍后再练':'这道题已掌握'),
        el('span',state.failed?'独立做对整道题后，这条记录会自动移出错题本。':'你保持了等式两边相等，还用原式检查了结果。'));
      const nextLesson=lessons[order[order.indexOf(current)+1]];
      action('nextTask',nextLesson?'换个条件 · '+nextLesson.tab+' →':attempts.size?'打开错题本':'从第一题再练一次',next,'major');
      if(state.failed)action('retryNow','马上重做这道题',()=>redo(current));
    }else if(done)action('verify','代回验算 →',proceed,'major');
    else{
      action('hint','给我提示',()=>{
        state.feedback={style:'hint',title:'想一想逆运算',note:task.hint};
        render();
      });
      if(!state.index&&!fb&&!attempts.has(current)){
        const demo=action('tryError','',()=>check(task.demo,true),'demo');
        demo.append(el('span','同桌写了 '+task.demo),el('strong','帮他找错 →'));
      }
      action('watchStep','▶ 回看这一步',()=>watch(state.index));
    }
  }
  function check(raw,demo=false){
    const task=tasks[state.index];
    if(!task)return;
    state.raw=raw.trim();
    const [a,b,c]=lesson.practice;
    const parsed=parseStep(state.raw,task.expected);
    const nudge=(title,note)=>{
      state.feedback={title,note,style:'hint'};
      render();
    };
    if(parsed.invalid)return nudge('再看一下写法',parsed.invalid);
    const k=parsed.coefficient,diff=c-b;
    const sign=parsed.compare(diff*k,a);
    if(!sign&&k!==task.expected){
      return nudge('等式成立，继续练这一步',k===1?'你已经算出了 x。请补写中间这行，先保留 '+term(task.expected)+'。':
        '这是一个等价写法。这一步需要让含 x 的一边只留下 '+term(task.expected)+'。');
    }
    if(sign){
      const remove=task.stage==='去常数';
      let reason,note;
      if(k!==task.expected){
        reason='系数也变了';note='这一步需要保留 '+term(task.expected)+'，再检查右边的数。';
      }else if(remove){
        if(!parsed.compare(c+b)){
          reason='移项时符号没变';
          note=minus(c)+symbol(b)+Math.abs(b)+' 保留了原来的符号。要抵消左边的 '+symbol(b).trim()+Math.abs(b)+'，两边都得'+(b>0?'减去':'加上')+Math.abs(b)+'。';
        }else if(!parsed.compare(c)){
          reason='只改了一边';note='左边消去了常数，右边也要做同样的操作。'+task.hint;
        }else{reason='常数计算有误';note=task.hint}
      }else{
        if(!parsed.compare(diff)){
          reason='忘记除以系数';note='你写的是 '+term(a)+' 的值。'+task.hint;
        }else if(!parsed.compare(diff*a)){
          reason='乘除方向反了';note='消去系数应该用乘法的逆运算。'+task.hint;
        }else if(!parsed.compare(-diff,a)){
          reason='商的符号有误';note='检查两个数的符号。同号相除得正，异号相除得负。';
        }else{reason='除法结果有误';note=task.hint}
      }
      if(!demo){
        state.failed=true;
        if(!attempts.has(current))record(current,{step:state.index,reason,input:state.raw});
      }
      if(!demo&&parsed.value.length>12)note='你写的右边是 '+minus(parsed.value)+'。'+note;
      state.feedback={style:'warning',title:(demo?'同桌这步错了 · ':'第 '+(state.index+1)+' 步 · ')+reason,
        note,wrong:{factor:k,rhs:parsed.value.length>12?'右边':minus(parsed.value),sign}};
      render();
      $('entry').select();
    }else{
      state.index++;state.raw='';
      state.feedback={style:'ok',title:'✓ '+task.result,note:task.explain};
      render();
      if(state.index<tasks.length)$('entry').focus({preventScroll:true});
    }
    if(window.innerWidth<801){
      $('entry').blur();
      $('solve').scrollIntoView({block:'nearest'});
    }
  }
  $('entry').oninput=()=>{state.raw=$('entry').value};
  $('stepForm').onsubmit=e=>{e.preventDefault();check($('entry').value)};
  for(const [label,value] of [['x','x'],['=','='],['−','-'],['+','+'],['/','/'],['⌫','']]){
    const key=el('button',label);key.type='button';
    if(!value)key.setAttribute('aria-label','退格');
    key.onmousedown=e=>e.preventDefault();
    key.onclick=()=>{
      const input=$('entry'),end=input.selectionEnd;
      let start=input.selectionStart;
      if(!value&&start===end)start=Math.max(0,start-1);
      if(input.value.length-(end-start)+value.length>42)return;
      input.focus({preventScroll:true});input.setRangeText(value,start,end,'end');
      state.raw=input.value;
    };
    $('keys').append(key);
  }
  return {load};
})();
