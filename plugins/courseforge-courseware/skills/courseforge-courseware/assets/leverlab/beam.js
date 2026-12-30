"use strict";
// One fixed scale. Hanging masses use world-vertical gravity even when the beam turns.
const by = id => document.getElementById(id);
const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
const easing = (x,a,b) => {
  const u=clamp((x-a)/(b-a),0,1);
  return u*u*(3-2*u);
};
const stage=by("stage"), cx=410, cy=161, unit=66;
const colors=["#bd4c26","#007569"];
const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
function buildInstrument(){
  const metal=(name,c1,c2,c3)=>`<linearGradient id="${name}" x1="0" y1="0" x2="1" y2=".14"><stop stop-color="${c1}"/><stop offset=".23" stop-color="${c2}"/><stop offset=".65" stop-color="${c3}"/><stop offset="1" stop-color="${c1}"/></linearGradient>`;
  const pin=(x,y,r)=>`<g transform="translate(${x} ${y})"><circle r="${r}" fill="url(#brass)" stroke="#765632" stroke-width="2"/><path d="M-${r*.6} 0H${r*.6}" stroke="#856331" stroke-width="2.6" stroke-linecap="round" transform="rotate(-35)"/></g>`;
  const arm=[-1,1].map((side,j)=>Array.from({length:5},(_,i)=>{
    const x=side*unit*(i+1);
    return `<g transform="translate(${x} 0)">
      <rect x="-18" y="-21" width="36" height="42" rx="6" fill="#d2ad66" id="hit${j}-${i+1}" opacity="0"/>
      <path d="M0 -20V-11" stroke="#b69c6b" stroke-width="2.3"/>
      <circle r="9" fill="#315754" stroke="#b29166" stroke-width="2.8"/><circle cy="2" r="5.6" fill="#1b3d3c"/>
      <text id="mark${j}-${i+1}" y="25" font-size="17" font-weight="700" fill="#795536">${i+1}</text>
      <rect x="-32" y="-30" width="64" height="60" rx="9" fill="transparent" class="socket" data-index="${j}" data-slot="${i+1}"/>
    </g>`;
  }).join("")).join("");
  const weight=(j,i)=>`<g id="weight${j}-${i}" transform="translate(0 ${36+23*i})">
    <rect x="-35" y="-2" width="70" height="22" rx="5" fill="url(#m${j})" stroke="${j?"#0d5d57":"#a94b27"}" stroke-width="1.8"/>
    <path d="M-31 1 H30" stroke="#fff9d8" stroke-opacity=".7" stroke-width="1.6"/><path d="M-31 16H31" stroke="#50321b" stroke-opacity=".22" stroke-width="2"/>
    <path d="M-27 5V12M-23 5V12M27 5V12M23 5V12" stroke="#fff" stroke-width="2" stroke-opacity=".53"/>
    <text y="15" font-size="16" font-weight="800" fill="#fffef6">1 N</text>
  </g>`;
  const masses=["left","right"].map((id,j)=>`<g id="${id}" class="handle" data-index="${j}" role="slider" tabindex="0" aria-label="${j?"右":"左"}侧砝码距支点格数" aria-valuemin="1" aria-valuemax="5">
    <path d="M0 0V19Q-8 16 -12 26L-18 35M0 19Q8 16 12 26L18 35" fill="none" stroke="#243b39" stroke-width="5" stroke-linecap="round"/>
    <path d="M1 1V17" stroke="#fff4d2" stroke-width="1.7"/>
    <circle r="8" fill="${colors[j]}" stroke="#fffef5" stroke-width="2.5"/>
    ${Array.from({length:5},(_,i)=>weight(j,i)).join("")}
    <rect class="grab" x="-41" y="-8" width="82" height="154" rx="9" fill="transparent"/>
  </g>`).join("");
  const rulers=[0,1].map(j=>`<g id="ruler${j}" fill="${colors[j]}">
    <path id="line${j}" stroke="currentColor" fill="none" stroke-width="2.4"/>
    <rect id="tag${j}" y="-20" x="-42" width="84" height="35" rx="17" fill="${j?"#d2f0e6":"#fae2d0"}"/>
    <text id="length${j}" y="6" font-size="23" font-weight="700"></text>
  </g>`).join("");
  stage.innerHTML=`<defs>
    ${metal("brass","#c28a40","#ffe6a0","#e5ac52")}
    ${metal("stand","#173c3a","#4e8880","#26635c")}
    ${metal("m0","#b34521","#f18c5d","#d65c33")}
    ${metal("m1","#066158","#32af99","#0e887a")}
    <linearGradient id="wood" x2="0" y2="1"><stop stop-color="#fff5d4"/><stop offset="1" stop-color="#e6c788"/></linearGradient>
    <pattern id="paper" width="22" height="22" patternUnits="userSpaceOnUse"><path d="M22 0H0V22" fill="none" stroke="#9eb8ac" opacity=".29" stroke-width="1"/></pattern>
    <pattern id="oak" width="270" height="20" patternUnits="userSpaceOnUse"><path d="M0 3Q62 0 150 4T270 3M0 15Q135 20 270 15" stroke="#c49b63" opacity=".4" stroke-width="1.6" fill="none"/></pattern>
  </defs>
  <rect width="820" height="392" fill="#fcfaf0"/><rect width="820" height="378" fill="url(#paper)"/>
  <path d="M0 364H820V392H0Z" fill="#e5c08a"/><rect y="366" width="820" height="26" fill="url(#oak)"/>
  <path d="M0 362H820" stroke="#c5975d" stroke-width="3"/><path d="M0 366H820" stroke="#ffe1ac" stroke-width="3"/>
  <ellipse cx="413" cy="372" rx="134" ry="9" fill="#885929" opacity=".22"/>
  <g id="standBase" stroke="#18413f" stroke-width="3">
    <path d="M361 353Q399 317 396 166L425 166Q422 317 460 353Z" fill="url(#stand)"/>
    <path d="M307 363L317 348Q319 344 328 344H492Q501 344 503 348L513 363V370H307Z" fill="#205854"/>
    <rect x="325" y="335" width="170" height="17" rx="6" fill="url(#stand)"/>
    <path d="M310 361H510" stroke="#76a59c"/>${pin(329,359,6)}${pin(491,359,6)}
    <rect x="350" y="349" width="120" height="17" rx="3" fill="url(#brass)" stroke-width="1.8"/>
    <text x="410" y="362" font-size="13" font-weight="800" fill="#624720" stroke="none" letter-spacing="2">0 — 5 cm</text>
    <path d="M368 298Q410 312 452 298L443 268Q410 278 377 268Z" fill="#f6edd3"/>
    ${Array.from({length:11},(_,i)=>`<path transform="rotate(${(i-5)*3} 410 161)" d="M410 276V${i===5?296:285}" stroke-width="2" stroke="${i===5?"#bd4c26":"#45635e"}"/>`).join("")}
  </g>
  <path d="M18 161H802" stroke="#81998f" stroke-width="2" stroke-dasharray="8 5" opacity=".85"/>
  <rect x="367" y="14" width="86" height="35" rx="18" fill="#1d4a47"/><text x="410" y="39" font-size="22" fill="#fffdf2" font-weight="700">支点</text>
  <path d="M410 50V132" stroke="#45645c" stroke-dasharray="5 4" stroke-width="2"/>
  <g id="beam" transform="translate(410 161)">
    <path d="M-7 16L0 126L7 16" fill="#d15038" stroke="#9e351e" stroke-width="1.7"/>
    <rect x="-365" y="-19" width="730" height="53" rx="12" fill="#906132" stroke="#6d4b29" stroke-width="2"/>
    <rect x="-365" y="-23" width="730" height="52" rx="10" fill="url(#wood)" stroke="#8d693d" stroke-width="2"/>
    <path d="M-349 -19H349" stroke="#fffbe7" stroke-width="3"/>
    ${[-1,1].map(s=>`<path transform="scale(${s},1)" d="M350 -23H359Q366 -23 366 -14V24Q366 33 356 33H350Z" fill="url(#brass)" stroke="#825a30" stroke-width="2"/>`).join("")}
    ${arm}
  </g>
  <g id="pivot">${pin(410,161,21)}<circle cx="410" cy="161" r="13" fill="#2a5752"/>${pin(410,161,8)}</g>
  ${rulers}${masses}
  <g id="ink" pointer-events="none" fill="none" stroke-linecap="round" stroke-width="4">
   <path id="inkPivot" stroke="#d48a2a"/><path id="inkL" stroke="#d4562f"/><path id="inkR" stroke="#018a79"/>
   <path id="arrow" stroke="#0b887c"/>
  </g>`;
}
function attr(id,key,value){by(id).setAttribute(key,value)}
function circleInk(id,x,y,r,ry,p){
  if(p<=0){attr(id,"d","");return}
  let d="";
  for(let i=0;i<=Math.ceil(62*clamp(p,0,1));i++){
    const a=i*.107-1.55;
    d+=(i?"L":"M")+(x+r*Math.cos(a)+2.3*Math.cos(4*a))+" "+(y+ry*Math.sin(a)+2*Math.cos(3*a));
  }
  attr(id,"d",d);
}
const tilt=([l,x,r,y])=>Math.sign(r*y-l*x)*Math.min(9,4+Math.abs(r*y-l*x)*1.6);
const response=([l,x,r,y])=>l*x===r*y?"达到平衡":l*x>r*y?"左边下沉":"右边下沉";
const quantity=x=>Number(x.toFixed(1));
function draw(s,a,ink={}){
  const rad=Math.PI*a/180;
  attr("beam","transform","translate(410 161) rotate("+a+")");
  const [l,x,r,y]=s;
  by("state").textContent=response(s);
  by("state").className=l*x===r*y?"equal":l*x>r*y?"warm":"cool";
  by("valL").textContent=l+" × "+quantity(x)+" = "+quantity(l*x);
  by("valR").textContent=r+" × "+quantity(y)+" = "+quantity(r*y);
  circleInk("inkPivot",410,161,32,32,ink.pivot||0);
  for(let j=0;j<2;j++){
    const sign=j?1:-1, len=s[j*2+1], n=s[j*2], id=j?"right":"left";
    const X=cx+unit*len*sign*Math.cos(rad), Y=cy+unit*len*sign*Math.sin(rad);
    const labelY=70, labelX=(X+cx)/2+sign*(len<1.4?32:11);
    attr("ruler"+j,"transform","translate("+labelX+" "+labelY+")");
    attr("line"+j,"stroke",colors[j]);
    attr("line"+j,"d",`M${X-labelX} ${Y-labelY-36}V0H${cx-labelX+6*sign}V12`);
    by("length"+j).textContent=quantity(len)+" 格";
    attr(id,"transform","translate("+X+" "+Y+")");
    attr(id,"aria-valuenow",Math.round(len));
    by(id).querySelector(".grab").setAttribute("height",47+n*23);
    for(let i=0;i<5;i++){
      attr("hit"+j+"-"+(i+1),"opacity",Math.abs(len-i-1)<.5?.68:0);
      attr("mark"+j+"-"+(i+1),"visibility",Math.abs(len-i-1)<.5?"hidden":"visible");
      attr("weight"+j+"-"+i,"visibility",i<n?"visible":"hidden");
    }
    circleInk(j?"inkR":"inkL",X,Y+34+n*11,46,15+n*12,j?ink.right||0:ink.left||0);
    by(j?"measureR":"measureL").classList.toggle("mark",!!(j?ink.r:ink.l));
  }
  const offset=ink.to?cx+unit*ink.to*Math.cos(rad):0;
  attr("arrow","d",ink.to?`M${offset-29} 95Q${offset-10} 91 ${offset} 110l-13 -4M${offset} 110l3 -14`:"");
}
buildInstrument();
