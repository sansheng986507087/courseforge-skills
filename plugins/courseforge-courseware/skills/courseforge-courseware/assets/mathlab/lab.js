(() => {
'use strict';
const $=id=>document.getElementById(id), specs=JSON.parse($('work').textContent).labs;
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x)), snap=(v,d=.5)=>Math.round(v/d)*d;
const num=x=>String(+x.toFixed(2)).replace('-','−'), signed=x=>x<0?' − '+num(-x):' + '+num(x);
const point=p=>'('+num(p[0])+', '+num(p[1])+')';
const green='#007565', orange='#c44d19', blue='#5059ad', navy='#244e55', ghost='#8189a9';
const modes={
  linear:{title:'一次函数',icon:'M3 3v18h18M6 16l14-12',keys:['A','B'],labels:['截距点 A','观察点 B'],colors:[green,orange],
    controls:[['slope','斜率 k',2,.5],['intercept','截距 b',2,.5]],action:'切换斜率正负',
    hint:'上下拖动 A 改截距，拖动 B 改斜率。',method:'每格 1 个单位。B 的横坐标固定为 2。'},
  bisector:{title:'垂直平分线',icon:'M3 17L21 7M7 3l10 18M12 12l3-1.5L16.5 14.5',keys:['A','B','P'],labels:['端点 A','端点 B','观察点 P'],colors:[green,orange,blue],
    controls:[['offset','沿垂线移动',3,.5],['shift','沿 AB 偏移',2,.5]],action:'回到中垂线',
    hint:'拖动 A、B 改变线段，拖动 P 比较距离。',method:'横纵同尺度。长度最多保留两位小数，关系按未舍入值判断。'},
  numberline:{title:'数轴加法',icon:'M2 12h20l-4-4m4 4-4 4M5 9v6m5-6v6m5-6v6',keys:['A','B'],labels:['起点 A','终点 B'],colors:[green,orange],
    controls:[['start','起点',5,1],['delta','加数',5,1]],action:'逐格演示',
    hint:'左右拖动起点或终点。向右为正，向左为负。',method:'每小格 1 个单位。方向由正负号决定，移动格数为加数的绝对值。'}
};
const keys=Object.keys(modes).filter(k=>k in specs);
const initial=k=>({...specs[k],...(k==='bisector'?{shift:0}:{})});
const fresh=k=>({current:initial(k),saved:null,round:0,choice:null,done:false});
const states=Object.fromEntries(keys.map(k=>[k,fresh(k)]));
let key,mode,state,s,board,objects=[],dims,drag,walkTimer,walkStep,messageTimer;
const speak=text=>{clearTimeout(messageTimer);$('toast').textContent=text;$('toast').hidden=false;messageTimer=setTimeout(()=>$('toast').hidden=true,2400)};
const eqLine=(m,rich=false)=>{
  const x=rich?'<i>x</i>':'x',y=rich?'<i>y</i>':'y',k=m.slope,b=m.intercept;
  return y+' = '+(k===0?num(b):((k===1?'':k===-1?'−':num(k))+x+(b===0?'':signed(b))));
};
const eqSum=m=>num(m.start)+' + '+(m.delta<0?'('+num(m.delta)+')':num(m.delta))+' = '+num(m.start+m.delta);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function shape(m){
 if(key==='linear')return {A:[0,m.intercept],B:[2,m.intercept+2*m.slope]};
 if(key==='numberline')return {A:[m.start,0],B:[m.start+m.delta,0]};
 const A=m.a,B=m.b,M=[(A[0]+B[0])/2,(A[1]+B[1])/2],length=distance(A,B);
 const u=[(B[0]-A[0])/length,(B[1]-A[1])/length],n=[-u[1],u[0]];
 const at=(d,h)=>[M[0]+d*u[0]+h*n[0],M[1]+d*u[1]+h*n[1]];
 const P=at(m.shift,m.offset);
 return {A,B,M,P,n,u,at,D:at(0,1),left:distance(P,A),right:distance(P,B)};
}
function lineLabel(m){return m.slope===0?'常值函数':'一次函数'}
function title(m){
 if(key==='linear')return eqLine(m,true);
 if(key==='numberline')return eqSum(m);
 return '<i>PA</i> '+(m.shift===0?'=':m.shift>0?'&gt;':'&lt;')+' <i>PB</i>';
}
function record(m){
 if(key==='linear')return eqLine(m);
 if(key==='numberline')return eqSum(m);
 const g=shape(m);return 'PA = '+num(g.left)+'，PB = '+num(g.right);
}
function observe(){
 if(key==='linear')return s.slope===0?'k = 0 时，图像是水平直线。此时为常值函数。':
  '从左往右，直线'+(s.slope>0?'上升':'下降')+'。横坐标增加 1，纵坐标'+(s.slope>0?'增加 ':'减少 ')+num(Math.abs(s.slope))+'。';
 if(key==='bisector')return s.shift===0?'P 在线段 AB 的垂直平分线上，到两个端点的距离相等。':
  'P 偏向 '+(s.shift>0?'B':'A')+' 一侧，到 '+(s.shift>0?'B':'A')+' 的距离更短。把偏移调回 0 试试看。';
 return s.delta===0?'加上 0，终点和起点重合。':'从 '+num(s.start)+' 出发，向'+(s.delta>0?'右':'左')+'走 '+Math.abs(s.delta)+' 格，到达 '+num(s.start+s.delta)+'。';
}
// JSXGraph supplies the coordinate transform and the live mathematical objects.
// Both the touch handles and the light SVG annotations use that same transform.
const xy=([x,y])=>[board.origin.scrCoords[1]+board.unitX*x,board.origin.scrCoords[2]-board.unitY*y];
const screen=(x,y)=>[(x-board.origin.scrCoords[1])/board.unitX,(board.origin.scrCoords[2]-y)/board.unitY];
const svgLine=([x,y],[a,b],color,width=1,dash='')=>'<line x1="'+x+'" y1="'+y+'" x2="'+a+'" y2="'+b+'" stroke="'+color+'" stroke-width="'+width+'" stroke-dasharray="'+dash+'"/>';
const text=(x,y,value,color=navy,size=13,weight=500,anchor='middle')=>'<text x="'+x+'" y="'+y+'" fill="'+color+'" font-size="'+size+'" font-weight="'+weight+'" text-anchor="'+anchor+'" paint-order="stroke" stroke="#fcfdfa" stroke-width="3" stroke-linejoin="round">'+value+'</text>';
function grid(){
 const {w,h}=dims,cx=w/2,cy=h/2,isNum=key==='numberline',step=board.unitX;
 let out='';
 if(!isNum){
  for(let i=-Math.floor(cx/step);i<=Math.floor(cx/step);i++){
   const x=xy([i,0])[0];
   out+=svgLine([x,0],[x,h],'#e2ebe6');
  }
  for(let i=-Math.floor(cy/step);i<=Math.floor(cy/step);i++){
   const y=xy([0,i])[1];
   out+=svgLine([0,y],[w,y],'#e2ebe6');
  }
 }
 if(key!=='bisector'){
  out+=svgLine([0,cy],[w-6,cy],'#728989',isNum?2:1.35);
  out+='<path d="M'+(w-14)+' '+(cy-4)+'l8 4-8 4" fill="none" stroke="#728989" stroke-width="1.8"/>';
  const low=isNum?-10:-Math.floor((cx-14)/step);
  for(let i=low;i<=-low;i++){
   const x=xy([i,0])[0],tall=isNum?7:3;
   out+=svgLine([x,cy-tall],[x,cy+tall],'#728989',1.5);
   if((step<31&&i%2)||(!isNum&&i===0))continue;
   out+=text(x,cy+(isNum?27:18),num(i),'#546869',isNum?14:12,i===0?700:500);
  }
  if(!isNum){
   out+=svgLine([cx,7],[cx,h],'#728989',1.35);
   out+='<path d="M'+(cx-4)+' 14l4 -8 4 8" fill="none" stroke="#728989" stroke-width="1.8"/>';
   out+=text(w-12,cy-11,'x')+text(cx+13,16,'y')+text(cx-11,cy+16,'0','#546869',12);
   const limit=Math.floor((cy-14)/step);
   for(let i=-limit;i<=limit;i++)if(i!==0){
    const y=xy([0,i])[1];
    out+=svgLine([cx-3,y],[cx+3,y],'#728989',1.5)+text(cx-8,y+4,num(i),'#546869',12,500,'end');
   }
  }
 }
 $('grid').innerHTML=out;
}
function makeBoard(){
 if(!key)return;
 const w=$('plane').clientWidth,h=$('plane').clientHeight;
 if(!w||!h)return;
 if(board&&dims.w===w&&dims.h===h&&dims.key===key)return;
 if(board)JXG.JSXGraph.freeBoard(board);
 dims={w,h,key};objects=[];
 const unit=key==='numberline'?w/23:Math.min(h/13.65,w/14.3);
 board=JXG.JSXGraph.initBoard('graph',{boundingbox:[-w/(2*unit),h/(2*unit),w/(2*unit),-h/(2*unit)],
  renderer:'svg',axis:false,showInfobox:false,showCopyright:false,showNavigation:false,registerEvents:false,pan:{enabled:false},zoom:{enabled:false},resize:{enabled:false}});
 board.suspendUpdate();
 function create(kind,start,end,color,width=3,dash=0,show=()=>true){
  const endpoints=[start,end].map(p=>board.create('point',[0,1].map(i=>()=>p()[i]),{visible:false,fixed:true,name:'',withLabel:false}));
  const obj=board.create(kind,endpoints,{fixed:true,highlight:false,strokeWidth:width,strokeColor:color,dash,visible:true,layer:5});
  objects.push({obj,show});
 }
 const g=()=>shape(s),previous=()=>shape(state.saved||s),prev=()=>Boolean(state.saved);
 if(key==='linear'){
  create('line',()=>previous().A,()=>previous().B,ghost,2.4,3,prev);
  create('line',()=>g().A,()=>g().B,green,3.5);
 }else if(key==='bisector'){
  for(const p of ['A','B'])create('segment',()=>previous()[p],()=>previous().P,ghost,2,3,prev);
  create('segment',()=>g().A,()=>g().B,navy,2.5);
  create('line',()=>g().M,()=>g().D,blue,2.1,3);
  create('segment',()=>g().A,()=>g().P,green,3);
  create('segment',()=>g().B,()=>g().P,orange,3);
 }else{
  const y=()=>Math.min(68,h*.22)/unit;
  create('arrow',()=>[previous().A[0],-y()],()=>[previous().B[0],-y()],ghost,2,3,()=>prev()&&state.saved.delta!==0);
  create('arrow',()=>[s.start,y()],()=>[s.start+(walkStep??s.delta),y()],orange,Math.min(3,unit/8),0,()=>(walkStep??s.delta)!==0);
 }
 board.unsuspendUpdate();grid();draw();
}
function draw(){
 if(!board)return;
 for(const o of objects){
  const visible=o.show();
  if(o.last!==visible){o.obj.setAttribute({visible});o.last=visible}
 }
 board.update();
 const g=shape(s),{w,h}=dims,unit=board.unitX,cy=h/2;
 let out='';
 if(key==='linear'){
  const a=xy(g.A),b=xy(g.B),c=[b[0],a[1]];
  if(s.slope!==0){
   out+='<polygon points="'+[a,b,c].join(' ')+'" fill="#2c9d8520"/>';
   out+=svgLine(a,c,green,1.5,'4 4')+svgLine(c,b,orange,1.5,'4 4');
   out+=text((a[0]+c[0])/2,c[1]+(s.slope>0?17:-9),'+2',green,13,700);
   out+=text(c[0]+12,(b[1]+c[1])/2+5,(s.slope>0?'+':'')+num(s.slope*2),orange,13,700,'start');
  }
 }else if(key==='bisector'){
  const m=xy(g.M),p=xy(g.P),d=10/unit;
  out+='<polygon points="'+[xy(g.A),xy(g.B),p].join(' ')+'" fill="#6180c00d"/>';
  out+='<polyline points="'+[xy(g.at(d,0)),xy(g.at(d,d)),xy(g.at(0,d))].join(' ')+'" stroke="'+blue+'" stroke-width="1.4" fill="none"/>';
  if(distance(m,p)>19)out+=text(m[0]+g.n[0]*-18,m[1]+g.n[1]*18+4,'M',navy,13,650);
  if(s.shift!==0)out+=svgLine(p,xy(g.at(0,s.offset)),blue,1.5,'3 4');
 }else{
  const start=xy(g.A)[0],end=xy(g.B)[0],u=Math.min(68,h*.22),delta=walkStep??s.delta,x=start+delta*unit;
  out+=svgLine([start,cy-u],[start,cy],green,1.7,'4 4')+svgLine([x,cy-u],[x,cy],orange,1.7,'4 4');
  out+=text((start+x)/2,cy-u-16,(delta>0?'+':'')+num(delta),orange,18,700);
  if(state.saved){
   const t=shape(state.saved);
   for(const p of [t.A,t.B])out+=svgLine(xy(p),[xy(p)[0],cy+u],ghost,1.3,'4 4');
   out+=text(clamp((xy(t.A)[0]+xy(t.B)[0])/2,68,w-68),cy+u+23,'对照  '+eqSum(state.saved),ghost,14,650);
  }
  if(walkStep!==null)out+='<circle cx="'+x+'" cy="'+cy+'" r="11" stroke="#c44d19" stroke-width="3" fill="#ffefce"/>';
 }
 for(const [i,id] of mode.keys.entries()){
  const pos=xy(g[id]),handle=$('handle'+id),color=mode.colors[i];
  let [x,y]=pos;
  if(key==='numberline'&&id==='B'&&Math.abs(s.delta)*unit<37)y-=33;
  handle.style.left=x+'px';handle.style.top=y+'px';
  handle.setAttribute('aria-label',mode.labels[i]+' '+(key==='numberline'?num(g[id][0]):point(g[id]))+'，方向键可调');
  let dx=id==='A'?-22:22,dy=y<26?18:-13;
  if(key==='numberline'){dx=0;dy=id==='B'?-19:52}
  if(key==='linear'){
   // Keep point names clear of the graph and the gradient triangle.
   if(id==='A'){dx=-33;dy=s.slope<0?21:-12}
   if(id==='B'){dx=7;dy=s.slope<0?28:-20}
  }
  out+=text(clamp(x+dx,10,w-10),clamp(y+dy,16,h-7),id,color,15,750);
 }
 $('notes').innerHTML=out;
 $('caption').textContent=key==='linear'?lineLabel(s)+'  ·  图像与坐标':key==='bisector'?'点到两个端点的距离':'有理数加法';
 $('formula').innerHTML=title(s);
 const labels=key==='linear'?['A '+point(g.A),'B '+point(g.B)]:key==='bisector'?['PA = '+num(g.left),'PB = '+num(g.right)]:['起点 '+num(s.start),'终点 '+num(s.start+s.delta)];
 $('coordinates').innerHTML=labels.map((v,i)=>'<span><i style="background:'+mode.colors[i]+'"></i>'+v+'</span>').join('');
 $('observation').textContent=observe();
 if(key==='linear')$('action').textContent=s.slope===0?'斜率设为 1':mode.action;
 $('record').hidden=!state.saved;
 $('save').querySelector('span').textContent=state.saved?'更新对照':'保留对照';
 $('old').textContent=state.saved?'对照　'+record(state.saved):'';
 for(const [name,,bound] of mode.controls){
  $(name).value=s[name];$('val-'+name).textContent=num(s[name]);
  $('minus-'+name).disabled=s[name]<=-bound;$('plus-'+name).disabled=s[name]>=bound;
 }
}
function setControl(name,x){
 stopWalk();
 const [,,bound,step]=mode.controls.find(c=>c[0]===name);
 s[name]=clamp(snap(x,step),-bound,bound);
 draw();
}
function move(id,p){
 stopWalk();
 if(key==='linear'){
  if(id==='A')s.intercept=clamp(snap(p[1]),-2,2);else s.slope=clamp(snap((p[1]-s.intercept)/2),-2,2);
 }else if(key==='bisector'){
  if(id==='P'){
   const {u,n,M}=shape(s),dot=v=>v[0]*(p[0]-M[0])+v[1]*(p[1]-M[1]);
   s.offset=clamp(snap(dot(n)),-3,3);s.shift=clamp(snap(dot(u)),-2,2);
  }else{
   const dest=[clamp(Math.round(p[0]),-3,3),clamp(Math.round(p[1]),-2,2)];
   if(!distance(dest,s[id==='A'?'b':'a'])){speak('两端点不能重合，请分开 A 和 B。');return}
   s[id.toLowerCase()]=dest;
  }
 }else{
  if(id==='A')s.start=clamp(Math.round(p[0]),-5,5);else s.delta=clamp(Math.round(p[0])-s.start,-5,5);
 }
 draw();
}
function handle(id,i){
 const el=document.createElement('button');el.id='handle'+id;el.className='handle';el.style.setProperty('--p',mode.colors[i]);
 el.addEventListener('pointerdown',e=>{
  if(drag||e.button!==0)return;
  e.preventDefault();el.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,pos:xy(shape(s)[id])};
 });
 el.addEventListener('pointermove',e=>{
  if(drag?.id!==e.pointerId)return;
  move(id,screen(drag.pos[0]+e.clientX-drag.x,drag.pos[1]+e.clientY-drag.y));
 });
 for(const type of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(type,e=>{if(drag?.id===e.pointerId)drag=null});
 el.onkeydown=e=>{
  const n=key==='linear'&&id==='A' ? .5 : 1;
  const dir={ArrowUp:[0,n],ArrowDown:[0,-n],ArrowLeft:[-n,0],ArrowRight:[n,0]}[e.key];
  if(dir){e.preventDefault();const current=shape(s)[id];move(id,[current[0]+dir[0],current[1]+dir[1]])}
 };
 $('handles').append(el);
}
function save(){state.saved={...s};draw();speak('已保留。现在移动彩色点，比较前后变化。')}
function stopWalk(){
 clearInterval(walkTimer);walkTimer=undefined;walkStep=null;
 if(key==='numberline')$('action').textContent=mode.action;
}
function action(){
 if(key==='linear'){s.slope=-s.slope||1;draw()}
 if(key==='bisector')setControl('shift',0);
 if(key==='numberline'){
  if(walkTimer){stopWalk();draw();return}
  if(!s.delta){speak('加数为零，起点和终点重合。');return}
  walkStep=0;$('action').textContent='结束演示';draw();
  walkTimer=setInterval(()=>{walkStep+=Math.sign(s.delta);if(walkStep===s.delta)stopWalk();draw()},610);
 }
}
function task(){
 const base=initial(key),round=state.round;
 if(key==='linear'){
  if(round%2){
   const inc=base.intercept>0?-1:1,next={...base,intercept:base.intercept+inc};
   return {base,next,question:'保持 k = '+num(base.slope)+'，把 b 从 '+num(base.intercept)+' 调到 '+num(next.intercept)+'。图像怎样移动？',
    options:['向上平移','向下平移','保持原位'],answer:inc>0?0:1,reason:'同一横坐标下，纵坐标都'+(inc>0?'增加':'减少')+' 1，图像整体'+(inc>0?'上移':'下移')+' 1 格。'}
  }
  const next={...base,slope:base.targetSlope};
  return {base,next,question:'固定 b = '+num(base.intercept)+'，把 k 从 '+num(base.slope)+' 调到 '+num(next.slope)+'。点 B 怎样移动？',
   options:['向上','向下','不动'],answer:next.slope>base.slope?0:1,reason:'A 不动。B 的纵坐标从 '+num(shape(base).B[1])+' 变为 '+num(shape(next).B[1])+'。'}
 }
 if(key==='bisector'){
  const shift=[0,1,-1][round%3],next={...base,shift,offset:shift!==0?base.offset:(base.offset===0?2:-base.offset)};
  return {base,next,question:shift===0?'P 沿着 AB 的垂直平分线移动，PA 和 PB 哪一段更长？':'从中垂线出发，P 沿 AB 方向向 '+(shift>0?'B':'A')+' 偏移 1 格。哪一段更长？',
   options:['PA 更长','PB 更长','一样长'],answer:shift===0?2:shift>0?0:1,reason:record(next)+'。'+(shift===0?'中垂线上的点到两端点等距。':'偏向哪个端点，就离它更近。')}
 }
 const delta=round%2?(base.delta===0?-3:-base.delta):base.delta;
 const next={...base,delta},target=next.start+delta,answer=(Math.abs(target)+round)%3;
 const alternatives=[target-1,target+1,target-2,target+2].filter(x=>Math.abs(x)<=10);
 const options=alternatives.slice(0,2).map(num);
 options.splice(answer,0,num(target));
 return {base:{...base,delta:0},next,question:'从 '+num(base.start)+' 出发，加上 '+num(delta)+' 后，终点在哪里？',
  options,answer,reason:eqSum(next)+'。'+(delta===0?'起点也是终点。':'向'+(delta>0?'右':'左')+'移动 '+Math.abs(delta)+' 格。')}
}
function quiz(){
 const q=task(),box=$('options');$('prompt').textContent=q.question;box.replaceChildren();
 q.options.forEach((v,i)=>{
  const btn=document.createElement('button');btn.textContent=v;btn.setAttribute('aria-pressed',String(state.choice===i));
  btn.onclick=()=>{
   state.choice=i;state.done=false;
   [...box.children].forEach((el,j)=>el.setAttribute('aria-pressed',String(i===j)));
   $('verify').disabled=false;$('answer').hidden=true;
  };box.append(btn)
 });
 $('verify').disabled=state.choice===null;$('answer').hidden=!state.done;
 if(state.done){
  const ok=state.choice===q.answer;$('answer').className=ok?'':'wrong';
  $('answer').textContent=(ok?'猜对了！':'再看一看，答案是“'+q.options[q.answer]+'”。')+q.reason;
 }
}
function select(k){
 stopWalk();$('toast').hidden=true;drag=null;key=k;mode=modes[k];state=states[k];s=state.current;
 for(const btn of $('tabs').children)btn.setAttribute('aria-pressed',String(btn.dataset.key===key));
 $('handles').replaceChildren();mode.keys.forEach(handle);
 $('sliders').replaceChildren();
 for(const [name,label,bound,step] of mode.controls){
  const row=document.createElement('div');
  row.innerHTML='<label for="'+name+'">'+label+'<b id="val-'+name+'"></b></label><div class="rail"><button id="minus-'+name+'" aria-label="减小'+label+'">−</button><input type="range" id="'+name+'" min="'+(-bound)+'" max="'+bound+'" step="'+step+'"><button id="plus-'+name+'" aria-label="增大'+label+'">+</button></div>';
  $('sliders').append(row);
  $(name).oninput=e=>setControl(name,+e.target.value);
  for(const [prefix,d] of [['plus-',1],['minus-',-1]])$(prefix+name).onclick=()=>setControl(name,s[name]+d*step);
 }
 $('instruction').textContent=mode.hint;$('method').textContent=mode.method;$('action').textContent=mode.action;
 quiz();makeBoard();draw();
}
$('verify').onclick=()=>{
 if(state.choice===null)return;
 stopWalk();const q=task();state.saved=q.base;state.current=s=q.next;state.done=true;quiz();draw();
 if(innerWidth<920)$('answer').scrollIntoView({block:'nearest'});
};
$('newQuestion').onclick=()=>{state.round++;state.choice=null;state.done=false;quiz()};
$('save').onclick=save;
$('clear').onclick=()=>{state.saved=null;draw()};
$('restore').onclick=()=>{stopWalk();s=state.current={...state.saved};draw()};
$('action').onclick=action;
$('reset').onclick=()=>{states[key]=fresh(key);select(key);speak('当前实验已复位。')};
$('full').hidden=!document.fullscreenEnabled;
$('full').onclick=async()=>{
 try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
 catch(e){speak('浏览器未允许全屏。')}
};
document.addEventListener('fullscreenchange',()=>{const label=document.fullscreenElement?'退出全屏':'全屏';$('full').title=label;$('full').setAttribute('aria-label',label)});
for(const k of keys){
 const btn=document.createElement('button');btn.dataset.key=k;
 btn.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+modes[k].icon+'"/></svg>'+modes[k].title;
 btn.onclick=()=>select(k);$('tabs').append(btn);
}
select(keys[0]);
new ResizeObserver(makeBoard).observe($('plane'));
})();
