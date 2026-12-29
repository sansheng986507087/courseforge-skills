(() => {
  'use strict';
  const $ = id=>document.getElementById(id);
  const model=JSON.parse($('model').textContent);
  const faces=[1,2,3,4,5,6], all=faces.flatMap(r=>faces.map(b=>({r,b,sum:r+b,key:r+'-'+b})));
  const sums=model.rows.map(r=>Number(r.label));
  const rules={
    all:{allow:()=>true,reason:'红、蓝各有 6 种点数'},
    even:{allow:p=>p.b%2===0,reason:'只看蓝骰为 2、4、6 的三列'},
    same:{allow:p=>p.r===p.b,reason:'只看从左上到右下的同点组合'}
  };
  const palette={red:['#ff8871','#4f201e'],blue:['#84ccff','#133457']};
  function die(n,color){
    const pts=[[4],[0,8],[0,4,8],[0,2,6,8],[0,2,4,6,8],[0,2,3,5,6,8]][n-1];
    const [bg,fg]=palette[color];
    return '<svg class="die" viewBox="0 0 40 40" role="img" aria-label="'+(color==='red'?'红':'蓝')+'骰 '+n+' 点"><rect width="40" height="40" rx="9" fill="'+bg+'"/>'+
      pts.map(p=>'<circle cx="'+(10+p%3*10)+'" cy="'+(10+Math.floor(p/3)*10)+'" r="3.05" fill="'+fg+'"/>').join('')+'</svg>';
  }
  function button(text,attr,val,parent){
    const el=document.createElement('button');el.type='button';el.dataset[attr]=val;
    el.textContent=text;parent.append(el);return el;
  }
  let sum=6,filter='all',selectedPair='',rows,math,valid,max,winners;
  const cols=new Map(),cells=new Map();
  $('gridlines').innerHTML='<b>种</b>'+[0,...faces].map(n=>'<span style="bottom:'+n*100/6+'%"><i>'+n+'</i></span>').join('');
  sums.forEach(k=>{
    const col=button('', 'sum',k,$('columns'));cols.set(k,col);
    col.addEventListener('click',()=>choose(k));
    col.addEventListener('keydown',e=>{
      const offset=['ArrowLeft','ArrowDown'].includes(e.key)?-1:['ArrowRight','ArrowUp'].includes(e.key)?1:0;
      if(!offset)return;
      e.preventDefault();const next=sums[(sums.indexOf(k)+offset+sums.length)%sums.length];cols.get(next).focus();choose(next);
    });
  });
  $('matrix').innerHTML='<span class="corner" aria-hidden="true">+</span>'+faces.map(n=>die(n,'blue')).join('');
  all.forEach(p=>{
    if (p.b===1) $('matrix').insertAdjacentHTML('beforeend',die(p.r,'red'));
    const el=button(String(p.sum),'pair',p.key,$('matrix'));cells.set(p.key,el);
    el.addEventListener('click',()=>{
      if(rules[filter].allow(p))choose(p.sum,p.key);
      else {
        $('feedback').dataset.result='';
        $('feedback').textContent='这格不符合当前条件。'+rules[filter].reason+'。';
      }
    });
    el.addEventListener('keydown',e=>{
      const steps={ArrowLeft:[0,-1],ArrowRight:[0,1],ArrowUp:[-1,0],ArrowDown:[1,0]}[e.key];
      if(!steps)return;
      e.preventDefault();let r=p.r,b=p.b;
      if(filter==='same'){
        const n=(r-1+steps[0]+steps[1]+6)%6+1;
        cells.get(n+'-'+n).focus();return;
      }
      for(let k=0;k<6;k++){
        r=(r-1+steps[0]+6)%6+1;b=(b-1+steps[1]+6)%6+1;
        if(rules[filter].allow({r,b})){cells.get(r+'-'+b).focus();break}
      }
    });
  });
  $('source').textContent=model.source+' 两颗骰子各掷一次，列出所有可能的结果。';
  $('method').textContent=model.method+' 即使某个和的机会最大，实际投几次也不一定最常出现。';
  const probs=r=>math.label(r.ticks);
  const formula=p=>p.r+'+'+p.b;
  function refresh(newFilter){
    filter=newFilter;
    document.querySelectorAll('[data-filter]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.filter===filter)));
    valid=all.filter(rules[filter].allow);
    rows=model.rows.map(src=>{
      const pairs=valid.filter(p=>p.sum===Number(src.label));
      if(filter==='all'&&pairs.length!==src.ticks)throw Error('组合与原稿不符。');
      return {...src,pairs,ticks:pairs.length,k:Number(src.label)};
    });
    math=chartMath.share(model.rows,rows,model.denominator);
    max=Math.max(...rows.map(row=>row.ticks));winners=rows.filter(row=>row.ticks===max).map(row=>row.k);
    $('scope').innerHTML=rules[filter].reason+'，共 <b>'+math.denominator+'</b> 种等可能的结果';
    $('caption').textContent=document.querySelector('[data-filter="'+filter+'"]').textContent+'，分母为 '+math.denominator+'。百分数取一位小数。';
    $('rows').replaceChildren();
    for(const row of rows){
      const col=cols.get(row.k);
      col.innerHTML='<span class="count">'+row.ticks+'</span><span class="bar">'+row.pairs.map(p=>'<i>'+formula(p)+'</i>').join('')+'</span><span class="label">'+row.k+'</span>';
      col.setAttribute('aria-label','和为 '+row.k+'，'+row.ticks+' 种组合，共 '+math.denominator+' 种，占 '+probs(row));
      const tr=document.createElement('tr');tr.dataset.k=row.k;
      tr.innerHTML='<th scope="row"></th><td>'+row.ticks+' 种</td><td>'+probs(row)+'</td><td>'+(row.pairs.map(p=>'<span>'+formula(p)+'</span>').join('')||'无')+'</td>';
      const pick=button(String(row.k),'detail',row.k,tr.firstChild);pick.setAttribute('aria-label','查看和为 '+row.k+' 的组合');
      pick.addEventListener('click',()=>{choose(row.k);cols.get(row.k).focus()});
      $('rows').append(tr);
    }
    all.forEach(p=>{
      const cell=cells.get(p.key),ok=rules[filter].allow(p);
      cell.tabIndex=ok?0:-1;
      cell.setAttribute('aria-disabled',String(!ok));
      cell.setAttribute('aria-label','红骰 '+p.r+' 点，蓝骰 '+p.b+' 点，和为 '+p.sum+(ok?'':'，不计入当前条件'));
    });
    choose(sum);
  }
  function choose(k,key=''){
    sum=k;selectedPair=key;
    const row=rows.find(r=>r.k===k),n=row.ticks;
    for(const [candidate,btn] of cols){
      btn.setAttribute('aria-pressed',String(candidate===k));
      btn.tabIndex=candidate===k?0:-1;
    }
    const tabPair=selectedPair||row.pairs[0]?.key||valid[0].key;
    for(const p of all){
      const cell=cells.get(p.key);
      cell.setAttribute('aria-pressed',String(p.sum===sum&&rules[filter].allow(p)));
      cell.classList.toggle('trace',key===p.key);
      cell.tabIndex=p.key===tabPair?0:-1;
    }
    document.querySelectorAll('tr[data-k]').forEach(el=>el.classList.toggle('active',Number(el.dataset.k)===sum));
    $('selected').textContent='和为 '+sum;
    $('ratio').textContent=n+' / '+math.denominator;
    $('percent').textContent=probs(row);
    $('pairs').innerHTML=row.pairs.map(p=>'<span class="'+(key===p.key?'picked':'')+'"><i class="red">'+p.r+'</i> + <i class="blue">'+p.b+'</i></span>').join('')||'当前条件下，没有组合能凑成 '+sum+'。';
    $('feedback').dataset.result='';
    $('feedback').textContent=key?'红骰 '+key[0]+' 点，蓝骰 '+key[2]+' 点。'+
      (n===1?'当前条件下，只有这一种组合能凑成 '+sum+'。':'还有哪些组合也能凑成 '+sum+'？'):
      !n?'分子是 0。换个和，看看哪些点数能凑成它。':'点一根柱子或一个格子，选出你认为最常见的和。';
  }
  $('check').addEventListener('click',()=>{
    const count=rows.find(r=>r.k===sum).ticks,win=count===max;
    $('feedback').dataset.result=win?'right':'retry';
    $('feedback').textContent=win?(winners.length>1?(filter==='same'?'两个点数相同，和一定是偶数。'+winners.join('、')+' 各有一种组合，机会都相同。':'选对了！'+winners.join('、')+' 各有 '+max+' 种组合，并列最多。'):
      '选对了！'+sum+' 有 '+max+' 种组合，最多。每个红骰点数都能找到一个蓝骰点数与它配对。'):
      (count?'和为 '+sum+' 有 '+count+' 种组合。':'当前条件下凑不出 '+sum+'。')+'分母都是 '+math.denominator+'，找一找有 '+max+' 格的柱子再试。';
  });
  $('reset').addEventListener('click',()=>{sum=6;$('data').open=false;refresh('all')});
  document.querySelectorAll('[data-filter]').forEach(el=>el.addEventListener('click',()=>refresh(el.dataset.filter)));
  refresh('all');
})();
