const plan=JSON.parse(by("plan").textContent), clips=plan.play;
const startState=clips[0].state, heavier=clips[1].state, answer=clips[2].state;
const staticSide=clips[1].targets[0], movingSide=clips[2].targets[0];
const staticLabel=staticSide==="left"?"左边":"右边", movingLabel=movingSide==="left"?"左边":"右边";
const massIndex=staticSide==="left"?0:2, slotIndex=movingSide==="left"?1:3;
const audio=by("voice"), slider=by("seek"), total=plan.total;
let at=0, current=startState.slice(), angle=0, paused=true, rate=1, drag=null;
let manual=false, saved=null, probe=null, records=[], frame=0, last=0, silent=!plan.audio;
const secs=t=>Math.floor(t/60000)+":"+String(Math.floor(t/1000)%60).padStart(2,"0");
const btn=(label,fn)=>{
  const b=document.createElement("button");b.textContent=label;b.onclick=fn;return b;
};
const asText=([l,x,r,y])=>l+" × "+x+" = "+l*x+"　"+r+" × "+y+" = "+r*y;
by("grade").textContent=plan.grade;
by("lead").textContent=plan.lead;
slider.max=total;by("total").textContent=secs(total);
by("speaker").hidden=silent;
if(!silent)audio.src=plan.audio;
function seekCue(clip,p){
  const {text,marks}=clip;
  if(!marks.length)return text;
  let i=0;
  for(const [ms,index] of marks){if(ms>clip.duration*p+30)break;i=index}
  const end=text.slice(i).search(/[！。？]/);
  const first=Math.max(...["！","。","？"].map(c=>text.lastIndexOf(c,i-1)))+1;
  return text.slice(first,end<0?text.length:end+i+1);
}
function project(t){
  const i=clips.reduce((n,c,j)=>c.start<=t?j:n,0), clip=clips[i];
  const time=clamp((t-clip.start)/clip.duration,0,1);
  // A cue is a word in the recording. Remap only the visual clock around that word.
  const anchor=[.045,.26,.633,.272][i], word=clip.cue/clip.duration;
  const p=!clip.cue?time:time<word?anchor*time/word:anchor+(1-anchor)*(time-word)/(1-word);
  const cue=(a,b)=>p>=a&&p<b?(reduced?1:easing(p,a,a+.066)):0;
  const ink={}, onset=easing(p,.633,.776);
  let s=clip.state.slice(),a=tilt(s);
  if(i===0){
    ink.pivot=cue(.045,.292);ink.left=cue(.302,.61);ink.right=cue(.36,.61);
  }else if(i===1){
    if(p<.26)s=startState.slice();
    ink[staticSide]=cue(.2,.53);ink[movingSide]=cue(.53,.714);
    a=reduced?tilt(s):tilt(heavier)*easing(p,.26,.402);
  }else if(i===2){
    ink[movingSide]=cue(.015,.235)||cue(.484,.642);
    const from=heavier[slotIndex], to=answer[slotIndex];
    if(p>.47&&p<.73)ink.to=(movingSide==="right"?1:-1)*to;
    s[slotIndex]=reduced?(p<.71?from:to):Math.round((from+(to-from)*onset)*10)/10;
    a=reduced?tilt(s):tilt(heavier)*(1-onset);
  }else{
    ink.l=cue(.002,.269);ink.r=cue(.272,.53);
    ink.left=ink.l;ink.right=ink.r;
  }
  return {i,s,a,ink,text:seekCue(clip,time)};
}
function paint(ms){
  at=clamp(Math.round(ms),0,total);
  const result=project(at);
  current=result.s;angle=result.a;
  draw(current,angle,result.ink);
  by("caption").textContent=at===total?"试着拖一拖砝码，找出另一种平衡挂法。":result.text;
  by("now").textContent=secs(at);
  slider.value=at;
  slider.style.setProperty("--frac",(100*at/total)+"%");
  [...by("steps").children].forEach((b,i)=>b.setAttribute("aria-current",i===result.i?"step":"false"));
}
function transport(){
  by("play").querySelector("use").setAttribute("href",paused?"#triangle":"#bars");
  by("play").querySelector("span").textContent=!paused?"暂停":at===total?"再播一遍":at?"继续":silent?"看演示":"听讲解";
}
let runId=0,lastAdvance=0;
function useClock(){
  silent=true;audio.pause();by("speaker").hidden=true;last=performance.now();transport();
}
function pause(){
  runId++;paused=true;cancelAnimationFrame(frame);
  audio.pause();transport();
}
function tick(now){
  if(paused||manual)return;
  if(silent)paint(at+Math.max(0,now-last)*rate);
  else if(!audio.seeking&&audio.readyState>=2&&audio.currentTime*1000>at+.5){
    paint(audio.currentTime*1000);lastAdvance=now;
  }else if(now-lastAdvance>2200&&!audio.ended)useClock();
  last=now;
  if(at>=total||!silent&&audio.ended){paint(total);pause();return}
  frame=requestAnimationFrame(tick);
}
function play(){
  if(manual)return;
  cancelAnimationFrame(frame);
  if(at>=total)paint(0);
  const run=++runId;
  paused=false;lastAdvance=last=performance.now();
  if(!silent){
    audio.currentTime=at/1000;audio.playbackRate=rate;
    audio.play().catch(e=>{if(run===runId&&e.name!=="AbortError"&&!paused)useClock()});
  }
  transport();frame=requestAnimationFrame(tick);
}
function jump(ms,run){
  pause();paint(ms);if(run&&ms<total)play();else transport();
}
audio.onended=()=>{if(!manual&&!silent&&audio.ended&&!paused){paint(total);pause()}};
by("play").onclick=()=>paused?play():pause();
by("reset").onclick=()=>jump(0,true);
by("speaker").onclick=()=>{
  audio.muted=!audio.muted;
  const name=audio.muted?"开启声音":"关闭声音";
  by("speaker").title=name;by("speaker").setAttribute("aria-label",name);
  by("speaker").querySelector("use").setAttribute("href",audio.muted?"#mute":"#speak");
};
by("rate").onclick=()=>{
  const rates=[.75,1,1.25,1.5];
  rate=rates[(rates.indexOf(rate)+1)%rates.length];
  by("rate").textContent=rate+"×";audio.playbackRate=rate;
};
let scrub=null,resume=false;
function trace(e){
  const rect=slider.getBoundingClientRect();
  paint(total*clamp((e.clientX-rect.left-8)/(rect.width-16),0,1));transport();
}
slider.onpointerdown=e=>{
  if(scrub!==null||e.button!==0)return;
  e.preventDefault();resume=!paused;pause();
  scrub=e.pointerId;slider.focus({preventScroll:true});slider.setPointerCapture(scrub);trace(e);
};
slider.onpointermove=e=>{if(e.pointerId===scrub)trace(e)};
slider.onpointerup=slider.onpointercancel=slider.onlostpointercapture=e=>{
  if(e.pointerId!==scrub)return;
  if(e.type==="pointerup")trace(e);
  scrub=null;if(resume&&at<total)play();
};
slider.oninput=()=>{if(scrub===null)jump(Number(slider.value),!paused)};
clips.forEach((c,i)=>{
  const b=btn(c.title,()=>jump(c.start,true));
  const tag=document.createElement("span");tag.textContent="0"+(i+1);
  b.prepend(tag);by("steps").append(b);
});
const added=heavier[massIndex]-startState[massIndex];
by("question").textContent="从最初的平衡挂法出发，"+staticLabel+"再加 "+added+" 个砝码，挂点不动，会怎样？";
["右边下沉","保持平衡","左边下沉"].forEach((label,i)=>{
  const b=btn(label,()=>{
    const ok=label===response(heavier);
    [...by("choices").children].forEach((c,j)=>{
      c.setAttribute("aria-pressed",i===j?"true":"false");
      c.className=j!==i?"":ok?"pass":"retry";
    });
    by("feedback").textContent=ok?"猜对了！挂点离支点一样远，"+staticLabel+"更重，"+response(heavier)+"。":"再看看两边的挂点。距离相同，增加砝码的一侧会怎样？";
    by("feedback").className=ok?"cool":"warm";
    by("verify").firstChild.textContent=ok?"回看实验验证":"看演示再猜";
  });
  const t=document.createElement("span");t.textContent="ABC"[i];b.prepend(t);by("choices").append(b);
});
function watch(){if(innerWidth<810)by("score").scrollIntoView({block:"start"})}
by("verify").onclick=()=>{jump(clips[1].start,true);watch()};
by("target").textContent=staticLabel+" "+heavier[massIndex]+" 个挂第 "+heavier[massIndex+1]+" 格，"+movingLabel+" "+heavier[slotIndex-1]+" 个。只移动"+movingLabel+"的挂点，怎样才能平衡？";
function own(s){
  const changed=manual?current:null;
  pause();manual=true;
  current=(s||probe||changed||heavier).map(Math.round);probe=current.slice();
  by("player").hidden=by("prediction").hidden=by("switch").hidden=true;
  by("lab").hidden=by("challenge").hidden=false;
  by("free").setAttribute("aria-pressed","true");by("guide").setAttribute("aria-pressed","false");
  update();
}
function explain(){
  if(manual)probe=current.slice();
  manual=false;cancelAnimationFrame(frame);
  by("player").hidden=by("prediction").hidden=by("switch").hidden=false;
  by("lab").hidden=by("challenge").hidden=true;
  by("free").setAttribute("aria-pressed","false");by("guide").setAttribute("aria-pressed","true");
  jump(at,false);
}
by("free").onclick=()=>own();
by("guide").onclick=()=>{if(manual)explain()};
by("switch").onclick=()=>{own();watch()};
by("attempt").onclick=()=>{own(heavier);watch()};
by("initial").onclick=()=>{own(startState);watch()};
function set(j,n){
  if(!manual)own(current);
  current[j]=clamp(Math.round(n),1,5);
  update(true);
}
for(let k=0;k<2;k++){
  const panel=document.createElement("div"), name=k?"右":"左";
  panel.className=k?"cool":"warm";
  for(let i=k*2;i<k*2+2;i++){
    const title=name+(i%2?"侧挂点":"侧砝码"),row=document.createElement("div");
    const label=document.createElement("label");label.textContent=title;
    const less=btn("−",()=>set(i,current[i]-1)),more=btn("+",()=>set(i,current[i]+1));
    less.title=title+"减少";more.title=title+"增加";
    less.setAttribute("aria-label",less.title);more.setAttribute("aria-label",more.title);
    less.id="minus"+i;more.id="plus"+i;
    const n=document.createElement("b");n.id="amount"+i;row.append(label,less,n,more);
    panel.append(row);
  }
  by("steppers").append(panel);
}
function update(animate=false){
  by("toast").textContent="";
  probe=current.slice();
  current.forEach((x,i)=>{
    by("amount"+i).textContent=x+(i%2?" 格":" 个");
    by("minus"+i).disabled=x<=1;by("plus"+i).disabled=x>=5;
  });
  const [l,x,r,y]=current,delta=l*x-r*y;
  const fixed=heavier.every((v,i)=>i===slotIndex||v===current[i]);
  const solved=fixed&&delta===0;
  by("hint").textContent=solved?"挑战成功！两边都是 "+l*x+" 牛·厘米。再试一种挂法吧。":
    !fixed?"自由探索中。要做挑战，请先摆好题目里的砝码。":current[slotIndex]<answer[slotIndex]?
      movingLabel+"的力矩还小一些。试着把砝码往外移。":movingLabel+"的力矩太大了。试着把砝码移近支点。";
  by("hint").className=solved?"cool":"";
  by("attempt").hidden=fixed;
  by("baseline").hidden=!saved;
  if(saved){
    const diff=saved.map((n,i)=>n!==current[i]?["左砝码","左挂点","右砝码","右挂点"][i]:"").filter(Boolean);
    by("contrast").textContent="对照　"+asText(saved)+"。"+(diff.length===0?"挂法相同。":diff.length===1?"只改变了"+diff[0]+"。":"同时改变了 "+diff.length+" 项，可逐项验证。");
  }
  const from=angle, target=tilt(current), began=performance.now();
  cancelAnimationFrame(frame);
  function settle(now){
    if(!manual)return;
    const p=animate&&!reduced?clamp((now-began)/280,0,1):1;
    const f=1-Math.pow(1-p,3)*Math.cos(5*p);
    angle=from+(target-from)*f;draw(current,angle);
    if(p<1)frame=requestAnimationFrame(settle);
  }
  settle(began);
}
function localPoint(e){return new DOMPoint(e.clientX,e.clientY).matrixTransform(stage.getScreenCTM().inverse())}
stage.onpointerdown=e=>{
  const g=e.target.closest("[data-index]");
  if(!g||drag||e.button!==0)return;
  e.preventDefault();
  const side=Number(g.dataset.index);
  if(!manual)own(current);
  if(g.dataset.slot){set(side*2+1,Number(g.dataset.slot));return}
  const pt=localPoint(e);
  drag={id:e.pointerId,side,x:pt.x,slot:current[side*2+1]};
  stage.setPointerCapture(e.pointerId);stage.classList.add("holding");
};
stage.onpointermove=e=>{
  if(!drag||e.pointerId!==drag.id)return;
  const dx=(localPoint(e).x-drag.x)*(drag.side?1:-1);
  const i=drag.side*2+1,n=clamp(Math.round(drag.slot+dx/unit),1,5);
  if(n!==current[i])set(i,n);
};
stage.onlostpointercapture=()=>{drag=null;stage.classList.remove("holding")};
stage.onkeydown=e=>{
  const side=Number(e.target.dataset.index),shift=side?1:-1;
  const offset={ArrowUp:1,ArrowDown:-1,ArrowRight:shift,ArrowLeft:-shift}[e.key];
  if(offset&&Number.isFinite(side)){e.preventDefault();set(side*2+1,current[side*2+1]+offset)}
};
function renderLog(){
  const list=by("records");list.replaceChildren();
  by("count").textContent=records.length;by("empty").hidden=records.length>0;
  by("clear").disabled=by("csv").disabled=!records.length;
  records.forEach((s,i)=>{
    const row=document.createElement("div");
    const label=document.createElement("b");label.textContent="实验 "+(i+1);
    const amounts=document.createElement("span");amounts.textContent=asText(s);
    const status=document.createElement("strong");status.textContent=response(s);
    const b=btn(s===saved?"正在对照":"设为对照",()=>{
      saved=s;own(probe||heavier);renderLog();by("score").scrollIntoView({block:"start"});
    });
    const restore=btn("重现",()=>{own(s);by("score").scrollIntoView({block:"start"})});
    row.append(label,amounts,status,b,restore);list.append(row);
  });
}
by("save").onclick=()=>{
  records.push(current.slice());
  if(!saved)saved=records[0];
  renderLog();update();by("toast").textContent="已保存实验 "+records.length+"，可在下方对照。";
};
by("restore").onclick=()=>own(saved);
by("clearBase").onclick=()=>{saved=null;renderLog();update()};
by("clear").onclick=()=>{
  if(!confirm("清空本页全部实验记录和对照？"))return;
  records=[];saved=null;renderLog();if(manual)update();
};
by("csv").onclick=()=>{
  const rows=records.map(([l,x,r,y],i)=>[i+1,l,x,l*x,r,y,r*y,response([l,x,r,y])].join(","));
  const data="\uFEFF模拟实验,左个数,左格数,左水平力矩(牛·厘米),右个数,右格数,右水平力矩(牛·厘米),平衡情况\r\n"+rows.join("\r\n");
  const url=URL.createObjectURL(new Blob([data],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download="杠杆模拟实验.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),2500);
};
renderLog();explain();
