(function(){
"use strict";
const by=id=>document.getElementById(id), spec=JSON.parse(by("work").textContent);
const hz=120, end=hz*3, perCell=50, levels=[.00010,.00019,.00032,.00056,.00100];
const fixed=spec.controlFriction, fmt=n=>n.toFixed(2);
const colors={A:"#076b59",B:"#b14d20"};
const wording={A:"A 更远",B:"B 更远",same:"一样远"};
const {Engine,Bodies,Body,Composite}=Matter;
function simulate(mu){
  const engine=Engine.create();
  const surface=Bodies.rectangle(325,99,700,30,{isStatic:true,frictionStatic:0});
  // Matter sets friction to 1 while initializing a static body.
  surface.friction=mu;
  const block=Bodies.rectangle(44,67,42,34,{friction:1,frictionStatic:0,frictionAir:0,inertia:Infinity});
  Composite.add(engine.world,[surface,block]);
  // setVelocity accepts displacement per nominal 60 Hz tick.
  Body.setVelocity(block,{x:spec.initialSpeed*perCell/60,y:0});
  const data=[0];
  for(let j=1;j<=end;j++){
    Engine.update(engine,1000/hz);
    data.push((block.position.x-44)/perCell);
  }
  Engine.clear(engine);
  if(data.some((x,i)=>!Number.isFinite(x)||x<0||x>10||(i&&x<data[i-1]-1e-8))||Math.abs(block.velocity.x)>1e-7)
    throw new Error("模拟超出刻度或尚未停止，请核对实验条件。");
  return data;
}
const samples=levels.map(simulate), rows=[];
let level=spec.startFriction, tick=0, playing=false, predicted="", submitted=false, seen=false;
let request=0, start=0, offset=0, width, x0, dx, narrow;
const distance=(key,i=tick)=>samples[(key==="A"?level:fixed)-1][i];
const xy=(key,i)=>(32+350*i/end).toFixed(2)+","+(171-15.2*distance(key,i)).toFixed(3);
const outcome=(a,b)=>Math.abs(a-b)<1e-8?"same":a>b?"A":"B";
by("grade").textContent=spec.grade;
by("lead").textContent=spec.lead;
by("condition").textContent="相同木块　·　同初速 "+spec.initialSpeed+" 格/秒";
by("controlLevel").textContent="B 固定在 "+fixed+" 档";
by("fb").textContent="摩擦 "+fixed+" 档";
by("levels").innerHTML=levels.map((v,i)=>'<button aria-label="摩擦 '+(i+1)+' 档" data-level="'+(i+1)+'">'+(i+1)+'</button>').join("");

function woodBlock(key,y){
 const x=key==="A"?"#006953":"#ac4519";
 return `<g transform="translate(0 ${y})">
 <g id="block${key}">
  <ellipse cx="2" cy="4" rx="40" ry="6" fill="#14362a" opacity=".13"/>
  <path d="M-32 -46 l10 -10 h66 l-10 10Z" fill="url(#top)"/>
  <path d="M34 -46 l10 -10 v45 L34 0Z" fill="#b5763c"/>
  <rect x="-32" y="-46" width="66" height="46" rx="1.8" fill="url(#wood)"/>
  <g fill="none" stroke="#934e1b" opacity=".39" stroke-width="1.1">
   <path d="M-30 -37q7 -4 21 -1t39 0M-30 -31q6 3 19 -1t40 1M-30 -10q8 -6 19 -1t42 -3M-26 -5q8 -3 23 0t31 -1"/>
   <ellipse cx="-21" cy="-22" rx="8" ry="3"/>
   <path d="M-30 -24q5 -7 16 -2t30 0t14 1M-30 -19q7 4 20 0t39 0"/>
  </g>
  <rect x="-14" y="-46" width="28" height="46" fill="${x}"/>
  <path d="M-14 -46 l10 -10h28l-10 10Z" fill="${x}" opacity=".8"/>
  <text y="-16" fill="white" text-anchor="middle" font-weight="700" font-size="21">${key}</text>
  <path d="M-6 1h12l-6 8Z" fill="${x}"/>
 </g></g>`;
}
function scene(){
 narrow=by("track").getBoundingClientRect().width<510;
 width=narrow?550:840;x0=narrow?50:65;dx=(width-x0*2)/10;
 by("track").setAttribute("width",width);
 by("track").setAttribute("viewBox","0 0 "+width+" 316");
 let out=`<defs>
  <linearGradient id="wood" x2="0" y2="1"><stop stop-color="#f5ca89"/><stop offset="1" stop-color="#dca365"/></linearGradient>
  <linearGradient id="top" x2="0" y2="1"><stop stop-color="#fae0a5"/><stop offset="1" stop-color="#f0c884"/></linearGradient>
  <pattern width="${dx/2}" height="20" id="grid" patternUnits="userSpaceOnUse" x="${x0}">
   <path d="M0 20V0H${dx/2}" stroke="#d8e5dc" stroke-width="1" fill="none"/>
  </pattern>
 </defs>
 <rect width="${width}" height="316" fill="url(#grid)"/>`;
 for(let i=0;i<=10;i++){
   const x=x0+dx*i;
   out+=`<path d="M${x} 17V301" stroke="${i?"#d2dfd4":"#668479"}" stroke-dasharray="4 4" fill="none"/>`;
 }
 for(const [key,y] of [["A",91],["B",237]]){
   const color=colors[key];
   out+=`<rect x="4" y="${y}" width="${width-8}" height="36" rx="5" fill="#d3dfd4"/>
   <rect x="4" y="${y}" width="${width-8}" height="33" rx="4" fill="#fffdf2"/>
   <rect x="4" y="${y-4}" width="${width-8}" height="5" rx="2" fill="#90a395"/>
   <rect id="trail${key}" x="${x0}" y="${y-5}" height="7" fill="${color}"/>
   <g fill="#476159" text-anchor="middle" font-size="${narrow?20:15}" font-weight="550">`;
   for(let i=0;i<=50;i++){
     const x=x0+i*dx/5;
     out+=`<path d="M${x} ${y+2}v${i%5===0?9:5}" stroke="#7e9187" stroke-width="1.2"/>`;
     if(i%5===0)out+=`<text y="${y+28}" x="${x}">${i/5}</text>`;
   }
   out+=`<text y="${y+27}" x="${width-17}">格</text></g>
    <text x="${width-21}" y="${y-66}" font-size="${narrow?17:15}" text-anchor="end" font-weight="600" fill="${color}" id="state${key}"></text>`;
   out+=woodBlock(key,y-1);
 }
 by("track").innerHTML=out;
}
function graph(){
 let content="";
 for(let i=0;i<=10;i+=2){
   const h=171-i*15.2;
   content+=`<path d="M32 ${h}h350" stroke="#dbe6dc"/><text x="20" y="${h+4}" text-anchor="end">${i}</text>`;
 }
 for(let i=0;i<=3;i++){
   const x=32+i*350/3;
   content+=`<path d="M${x} 19v152" stroke="#dbe6dc"/><text x="${x}" y="189" text-anchor="middle">${i}</text>`;
 }
 by("plot").innerHTML=`<g fill="#5c716b" font-size="12">${content}<text x="12" y="11">格</text><text x="389" y="189">秒</text></g>
 <path id="cursor" d="M0 17V171" stroke="#8c9c94" stroke-dasharray="4 3"/>
 <path id="lineA" stroke="${colors.A}" fill="none" stroke-width="3.5"/>
 <path id="lineB" stroke="${colors.B}" fill="none" stroke-width="2.6" stroke-dasharray="7 4"/>
 <circle id="pointA" r="4.5" fill="${colors.A}"/>
 <circle id="pointB" r="3" fill="${colors.B}"/>`;
}
function inform(title,text,found=false){
 by("msgTitle").textContent=title;by("msg").textContent=text;
 by("msg").parentElement.classList.toggle("found",found);
}
function feedback(){
 if(tick===end){
   const a=distance("A"),b=distance("B"),answer=outcome(a,b),matched=answer===predicted;
   const result=answer==="same"?"两块木头一样远":answer+" 多滑了 "+fmt(Math.abs(a-b))+" 格";
   const q=answer==="same"?"把 A 调到另一档，再观察两条线怎样分开。":"摩擦较大的一块滑得更近。把 A 调到 "+fixed+" 档，两条线会怎样？";
   inform(result,(predicted?(matched?"和你的预测一致。":"你猜的是“"+wording[predicted]+"”。"):"")+q,true);
 }else if(playing){
   inform("正在滑行","看木块中心的小三角。哪一块先不动了？暂停后可以逐步观察。");
 }else if(tick>0){
   inform("定格在 "+fmt(tick/hz)+" 秒","拖动时间轴，比较同一时刻两块木头的位置。要比较总距离，请看到最后。");
 }else if(seen){
   inform("已回到起点","继续播放可复看本组。按“复位”重新预测，已有记录会保留。");
 }else{
   inform(predicted?"你的预测 · "+wording[predicted]:"准备就绪","沿着小三角读刻度。点击“同时出发”，再用时间轴找出木块停止的时刻。");
 }
}
function paint(){
 const a=distance("A"),b=distance("B");
 by("time").textContent=fmt(tick/hz)+" s";
 by("scrub").value=tick;
 by("scrub").setAttribute("aria-valuetext",fmt(tick/hz)+" 秒");
 by("da").textContent=fmt(a);by("db").textContent=fmt(b);
 by("delta").textContent=fmt(Math.abs(a-b));
 by("cursor").setAttribute("transform","translate("+(32+350*tick/end)+" 0)");
 for(const key of ["A","B"]){
   const d=key==="A"?a:b;
   by("block"+key).setAttribute("transform","translate("+(x0+dx*d)+" 0)");
   by("trail"+key).setAttribute("width",dx*d);
   const stopped=tick>0&&Math.abs(distance(key,tick-1)-d)<1e-8;
   by("state"+key).textContent=key+" · "+(tick===0?"起点":stopped?"已停稳":playing?"滑行中":"暂停");
   let line="M"+xy(key,0);
   for(let i=3;i<tick;i+=3)line+="L"+xy(key,i);
   by("line"+key).setAttribute("d",line+"L"+xy(key,tick));
   const [x,y]=xy(key,tick).split(",");
   by("point"+key).setAttribute("cx",x);by("point"+key).setAttribute("cy",y);
 }
 by("prev").disabled=tick===0;by("next").disabled=tick===end;
 by("play").textContent=playing?"暂停":tick===end?"重播":tick===0?"同时出发":"继续";
}
function syncGuess(){
 for(const b of by("guesses").children){
  b.disabled=seen;b.setAttribute("aria-pressed",String(b.dataset.guess===predicted));
 }
}
function stop(){
 cancelAnimationFrame(request);playing=false;
}
function position(i){
 tick=i;
 if(i>0&&!seen){seen=true;syncGuess()}
 if(i===end){
   stop();
   if(!submitted){
     if(rows.length<30){
       rows.push({level,a:distance("A"),b:distance("B"),predicted});
       submitted=true;renderLedger();
     }else by("downloadNote").textContent="已满 30 组，本次尚未保存。请先下载并清空记录。";
   }
 }
 paint();
}
function reset(){
 stop();predicted="";seen=false;submitted=false;
 by("fa").textContent="摩擦 "+level+" 档";
 for(const b of by("levels").children)b.setAttribute("aria-pressed",String(+b.dataset.level===level));
 syncGuess();position(0);feedback();
}
function frame(now){
 if(!playing)return;
 const t=Math.min(end,offset+Math.floor(Math.max(0,now-start)*hz*Number(by("rate").value)/1000));
 if(t!==tick)position(t);
 if(playing)request=requestAnimationFrame(frame);
 else feedback();
}
function seek(n){
 stop();position(Math.max(0,Math.min(end,n)));feedback();
}
by("play").onclick=()=>{
 if(playing){seek(tick);return}
 if(tick===end)position(0);
 seen=true;syncGuess();playing=true;offset=tick;start=performance.now();
 paint();feedback();request=requestAnimationFrame(frame);
};
by("prev").onclick=()=>seek(tick-12);
by("next").onclick=()=>seek(tick+12);
by("rate").onchange=()=>{offset=tick;start=performance.now()};
by("scrub").oninput=e=>seek(+e.target.value);
by("scrub").onpointerdown=()=>{if(playing)seek(tick)};
by("reset").onclick=reset;
for(const b of by("levels").children)b.onclick=()=>{
 const next=+b.dataset.level;
 if(level!==next){level=next;reset()}
};
for(const b of by("guesses").children)b.onclick=()=>{
 if(seen)return;
 predicted=predicted===b.dataset.guess?"":b.dataset.guess;syncGuess();feedback();
};
document.addEventListener("visibilitychange",()=>{if(document.hidden&&playing)seek(tick)});
function renderLedger(){
 by("counter").textContent="实验记录 · "+rows.length;
 by("total").textContent=rows.length+" 组";
 by("clear").disabled=by("csv").disabled=by("chart").disabled=!rows.length;
 by("rows").innerHTML=rows.length?rows.map(({level:l,a,b},i)=>`<div role="listitem" class="record">
 <div><strong>第 ${i+1} 组</strong><small>A ${l} 档 · B ${fixed} 档</small></div>
 <svg class="bar" viewBox="0 0 100 37" preserveAspectRatio="none" aria-hidden="true">
  <rect x="0" y="2" width="100" height="12" rx="1" fill="#e7f0ea"/>
  <rect x="0" y="23" width="100" height="12" rx="1" fill="#f7ece2"/>
  <rect x="0" y="2" width="${a*10}" height="12" rx="1" fill="${colors.A}"/>
  <rect x="0" y="23" width="${b*10}" height="12" rx="1" fill="${colors.B}"/>
 </svg><div class="dist"><span aria-label="A ${fmt(a)} 格">${fmt(a)} 格</span><span aria-label="B ${fmt(b)} 格">${fmt(b)} 格</span></div>
 </div>`).reverse().join(""):'<div class="empty">完成一次滑行，这里就会出现对照图。</div>';
 by("rows").scrollTop=0;
 by("downloadNote").textContent=rows.length===30?"已满 30 组。请先下载并清空记录。":"记录只保留在当前页面。图表原稿可交给课件工坊的数据图表工具。";
}
by("clear").onclick=()=>{
 if(!confirm("清空全部实验记录？需要保留时，请先下载。"))return;
 rows.length=0;renderLedger();reset();
};
function save(data,mime,ext){
 const url=URL.createObjectURL(new Blob([data],{type:mime}));
 const a=document.createElement("a");a.href=url;a.download=spec.id+"."+ext;
 document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
 by("downloadNote").textContent="已发起下载 "+a.download+"，共 "+rows.length+" 组。";
}
by("csv").onclick=()=>{
 const data=rows.map(({level:l,a,b,predicted:g},i)=>[i+1,l,fixed,spec.initialSpeed,fmt(a),fmt(b),fmt(Math.abs(a-b)),wording[g]||"未预测",wording[outcome(a,b)]].join(","));
 save("\uFEFF组别,A摩擦档位,B摩擦档位,相同初速(格/秒),A模拟距离(格),B模拟距离(格),距离差(格),预测,模拟结果\r\n"+data.join("\r\n"),"text/csv;charset=utf-8","csv");
};
by("chart").onclick=()=>{
 const source={id:spec.id+"-chart",title:spec.title+" · 双轨滑行记录",audience:spec.grade,
   measure:"模拟滑行距离",unit:"格",mode:"compare",digits:2,itemName:"木块",quiz:false,
   source:"课件工坊双轨滑行模拟，Matter.js 0.20.0。模拟单位，不是实测值。",
   period:"各组从同时出发到第 3 秒",
   method:"初速均为 "+spec.initialSpeed+" 格/秒。相同木块在水平面滑行，B 固定 "+fixed+" 档，改变 A 的摩擦档位。每秒模拟 120 步，比较到终点时的滑行距离。",
   rows:rows.flatMap(({level:l,a,b},i)=>[
     {label:"第 "+(i+1)+" 组 A · "+l+" 档",group:"A 轨道",value:+fmt(a)},
     {label:"第 "+(i+1)+" 组 B · "+fixed+" 档",group:"B 轨道",value:+fmt(b)}
   ])};
 save(JSON.stringify(source,null,2),"application/json","json");
};
scene();graph();renderLedger();reset();
new ResizeObserver(()=>{
 if(narrow!==(by("track").getBoundingClientRect().width<510)){scene();paint()}
}).observe(by("track"));
})();
