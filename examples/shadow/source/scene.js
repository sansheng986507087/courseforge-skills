// Original vector artwork. World coordinates are fixed at 10 drawing units per cm.
const O=185, axisY=212, K=10;
const catPath='M-22 -50 Q-21 -50 -10 -40 Q0 -43 10 -40 L23 -50 Q27 -49 27 -24 Q34 -7 19 1 Q16 3 12 4 Q22 15 21 31 C33 35 33 26 32 20 C30 7 43 5 45 18 C50 44 35 48 21 46 Q21 50 14 50 H-14 Q-26 50 -20 41 Q-26 22 -13 4 Q-34 -3 -27 -24 Q-26 -47 -22 -50 Z';
function gradient(id,colors,vertical=true){
  return `<linearGradient id="${id}" x2="${vertical?0:1}" y2="${vertical?1:0}">${colors.map((c,i)=>`<stop offset="${i/(colors.length-1)}" stop-color="${c}"/>`).join('')}</linearGradient>`
}
function definitions(){return `<defs>
${gradient('sky',['#78c7ce','#c4ebdc','#fff7c2'])}
${gradient('wall',['#f9c87a','#ffde95','#fed080'])}
${gradient('wood',['#f5b667','#ffd38b','#f5ad5e'])}
${gradient('strip',['#f9c069','#ffdf90','#ffeebf','#ffda8c'])}
${gradient('metal',['#233238','#80a2a1','#416466','#2e3d43'],false)}
${gradient('lamp',['#fff091','#ffbf37','#ed7224','#b7441e'])}
${gradient('amber',['#ee6e26','#ffca4f','#e15420'],false)}
${gradient('case',['#526166','#23464e','#233138'])}
${gradient('rim',['#3e8a82','#1c6264','#134953'])}
${gradient('canvas',['#ffefb7','#fffde7','#fff8d8','#f9e0aa'])}
${gradient('fur',['#ffa33e','#f86b2b','#db441f'])}
${gradient('ink',['#685073','#473654','#2c2641'])}
<radialGradient id="glow"><stop stop-color="white"/><stop offset=".16" stop-color="#fffbd7"/><stop offset=".42" stop-color="#ffe26a" stop-opacity=".95"/><stop offset="1" stop-color="#ffb846" stop-opacity="0"/></radialGradient>
<linearGradient id="beam"><stop stop-color="#fffcdc"/><stop offset=".48" stop-color="#fff5a7" stop-opacity=".92"/><stop offset="1" stop-color="#fffde6" stop-opacity=".67"/></linearGradient>
<pattern id="papertint" width="26" height="26" patternUnits="userSpaceOnUse"><circle r="1.1" cx="13" cy="13" fill="#c87041" opacity=".22"/></pattern>
<pattern id="grain" width="230" height="56" patternUnits="userSpaceOnUse"><path d="M0 7Q48 8 130 6T230 7M13 14Q58 11 80 15T214 18M0 30Q35 32 75 27T160 28T230 30M0 46Q17 42 119 45T230 46" stroke="#ac612b" opacity=".25" stroke-width="1.4" fill="none"/></pattern>
<path id="kitty" d="${catPath}"/>
<g id="shine"><path d="M0-13Q2-1 11 0Q2 1 0 13Q-2 1-11 0Q-2-1 0-13" fill="#fffdec"/></g>
<g id="leaf"><path d="M0 0Q-3-45 54-44Q53-10 0 0" fill="currentColor"/><path d="M0 0Q17-24 46-39" fill="none" stroke="#f9eaa2" stroke-width="2.4" opacity=".7"/></g>
<g id="rivet"><circle r="5.5" fill="#302933" opacity=".6"/><circle cy="-1.3" r="4.6" fill="#b3cdc1"/><path d="M-2.1 1 2-3" stroke="#486565" stroke-width="1.8" stroke-linecap="round"/></g>
<g id="grip"><path d="M-27 0H27M-18-9-27 0-18 9M18-9 27 0 18 9" stroke="white" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/></g>
</defs>`}
function room(m){
const plants=[[0,50,-55,1.36,'#4f8970'],[27,75,31,1.2,'#5d9a73'],[82,92,-23,.87,'#82ab63'],[112,120,65,.67,'#689961'],[104,110,5,.82,'#6ba365'],[6,112,52,.95,'#2b7868'],[68,168,53,.66,'#579471']];
const glints=[[320,107,.85],[274,280,.66],[338,314,.9],[739,105,.7],[790,328,1.1],[1180,56,.7],[193,96,.6],[1215,353,.48],[383,206,.35]];
const dust=Array.from({length:61},(_,i)=>`<circle cx="${(i*1367)%1313}" cy="${(i*2767)%557-173}" r="${1+i%5*.58}" fill="#fff7cd" opacity="${.25+i%6/10}"/>`).join('');
const ticks=Array.from({length:101},(_,i)=>{
const n=i-5,x=O+n*K,major=n%10===0,half=n%5===0;
return `<path d="M${x} 428v${major?22:half?14:8}" stroke="#925c36" stroke-width="${major?3:1.35}"/>${major&&n>=0?`<text x="${x}" y="${m?497:478}" font-size="${m?43:25}" font-weight="bold" text-anchor="middle" fill="#74492e">${n}</text>`:''}`}).join('');
return `<g>
<path fill="url(#wall)" d="M0-260H1280V580H0Z"/>
<path fill="url(#papertint)" d="M0-260H1280V392H0Z"/>
<path d="M309-230 44 370H537L832-230M870-230 567 370H709L1033-230M1120-230 799 370H876L1201-230" fill="#fff9b0" opacity=".46"/>
<path d="M0-230H300V312H0" fill="#e4a666"/>
<path d="M0-230H286V287H0" fill="#fff0b9"/>
<path d="M0-230H266V267H0" fill="url(#sky)"/>
<path d="M0 98Q25 62 73 73Q91 29 151 42Q198-7 237 54Q250 55 266 71V122H0M0-83Q37-105 67-90Q92-129 139-106Q152-151 189-119Q224-116 266-97V-70H0" fill="#fffdec" opacity=".86"/>
<path d="M0 212Q74 138 138 182Q216 113 266 154V267H0Z" fill="#93bc84"/>
<path d="M0 221Q89 185 137 214Q218 167 266 198V267H0Z" fill="#68a77c"/>
<path d="M200-230-10 145M279-156 81 188" stroke="white" stroke-width="18" opacity=".29"/>
<path d="M164-230V267M0 127H267" stroke="#e7b979" stroke-width="17"/>
<path d="M158-230V267M0 122H267" stroke="#fff9da" stroke-width="12"/>
<path d="M0 266H306V291H0" fill="#ffedb7"/><path d="M0 289H302V303H0" fill="#c77a44"/>
<g transform="translate(0 ${m?-86:-32})">
<path d="M-40-22Q-9 55 63 84T121 137M-20 41Q1 92 43 134T85 210" fill="none" stroke="#647d46" stroke-width="5"/>
${plants.map(([x,y,r,s,c])=>`<use href="#leaf" transform="translate(${x} ${y}) rotate(${r}) scale(${s})" color="${c}"/>`).join('')}</g>
<g transform="translate(1265 78) scale(-1 1)" opacity=".82">
<path d="M-12-240Q127-193 49-73Q-5 11 24 61" stroke="#5b8548" stroke-width="6" fill="none"/>
${[[-3,-191,33],[31,-141,51],[43,-80,21],[13,-31,55],[6,12,84],[21,55,91]].map(([x,y,r],i)=>`<use href="#leaf" color="${i%2?'#648e50':'#86ab54'}" transform="translate(${x} ${y}) rotate(${r}) scale(${1-i*.074})"/>`).join('')}</g>
<path d="M0 348H1280V410H0" fill="#e29a53"/><path d="M0 344H1280" stroke="#ffe99a" stroke-width="7"/>
<path d="M0 365H1280V733H0Z" fill="url(#wood)"/><path d="M0 365H1280V733H0Z" fill="url(#grain)"/>
<path d="M0 369H1280M0 405H1280M0 518H1280M0 603H1280" stroke="#bc6d38" opacity=".4" stroke-width="3"/>
<path d="M0 407H1280M0 522H1280M0 607H1280" stroke="#ffd88e" stroke-width="3"/>
<g transform="translate(1238 365)"><ellipse rx="72" ry="8" fill="#8d4a2a" opacity=".26"/>
<g transform="translate(-24 -53) rotate(-10)"><rect x="0" y="-73" width="12" height="112" rx="4" fill="#d55334"/><path d="M0-73 6-93 12-73Z" fill="#ffefbf"/><path d="M3-83 6-93 9-83" fill="#544149"/></g>
<g transform="translate(-9 -50) rotate(9)"><rect y="-120" width="15" height="155" rx="3" fill="#246564"/><path d="M0-120 7-140 15-120Z" fill="#fff4cc"/><path d="M4-132 7-140 11-132" fill="#544149"/></g>
<g transform="translate(12 -52) rotate(20)"><rect y="-96" width="12" height="140" fill="#e8801d"/><rect y="-107" width="12" height="12" rx="3" fill="#e97a66"/><rect y="-99" width="12" height="6" fill="#d9a770"/></g>
<path d="M-49-88H52L42-7Q38 3 0 2T-40-7Z" fill="#bd5a39"/><path d="M-44-85H22L21-10Q-31-5-38-10Z" fill="#f47f4f"/><path d="M-49-87H51" stroke="#ffbc72" stroke-width="9" stroke-linecap="round"/><path d="M-37-72V-54" stroke="#ffcd8f" stroke-width="5" stroke-linecap="round"/>
</g>
${dust}${glints.map(([x,y,s])=>`<use href="#shine" transform="translate(${x} ${y}) scale(${s})"/>`).join('')}
<g><rect x="31" y="426" width="1218" height="${m?97:80}" rx="15" fill="#a15d36"/><rect x="31" y="419" width="1218" height="${m?97:80}" rx="15" stroke="#ac652f" stroke-width="2.5" fill="url(#strip)"/><path d="M44 425H1236" stroke="#fff1bc" stroke-width="4" stroke-linecap="round"/>
<circle cx="67" cy="463" r="12" fill="#985629"/><circle cx="67" cy="466" r="9" fill="#c87a38"/>
${ticks}<text x="1181" y="${m?496:478}" fill="#764223" font-size="${m?38:23}" font-weight="bold">cm</text></g>
<path d="M185 210V423" stroke="#745038" stroke-width="2.6" stroke-dasharray="6 7" opacity=".65"/>
<path d="M172 413H198L185 426Z" fill="#71412a"/>
</g>`}
function lamp(){
return `<g aria-hidden="true">
<ellipse cx="119" cy="394" rx="108" ry="13" fill="#954831" opacity=".33"/>
<rect x="23" y="371" width="150" height="26" rx="12" fill="#352d34"/>
<path d="M28 377Q24 354 54 349H145Q172 352 168 380H28Z" fill="url(#lamp)" stroke="#993e26" stroke-width="3"/>
<path d="M41 365Q46 356 60 356H102" stroke="#ffecac" fill="none" stroke-width="5" stroke-linecap="round"/>
<rect x="125" y="340" width="21" height="12" rx="5" fill="#2c4447"/>
<rect x="129" y="341" width="12" height="4" rx="2" fill="#86c695"/>
<path d="M83 349 50 294 94 231" stroke="#3b3434" stroke-width="32" stroke-linejoin="round" fill="none"/>
<path d="M83 349 50 294 94 231" stroke="#426169" stroke-width="20" stroke-linejoin="round" fill="none"/>
<path d="M72 344 42 294 83 232" stroke="#b5c2a1" stroke-width="4" stroke-linejoin="round" fill="none"/>
<circle cx="50" cy="294" r="18" fill="url(#lamp)" stroke="#523936" stroke-width="4"/><use href="#rivet" transform="translate(50 294) scale(1.6)"/>
<rect x="24" y="182" width="86" height="60" rx="21" fill="url(#case)" stroke="#342f32" stroke-width="4"/>
<rect x="36" y="195" width="28" height="6" rx="3" fill="#a8b8a2"/>
<path d="M64 191Q64 171 85 167L149 144V280L85 257Q64 253 64 236Z" fill="url(#lamp)" stroke="#91422d" stroke-width="4"/>
<path d="M76 183Q79 176 92 175L137 159" fill="none" stroke="#fff1af" stroke-width="7" stroke-linecap="round"/>
<path d="M79 219V235M91 223V239M103 227V243" fill="none" stroke="#8e402a" stroke-width="6" stroke-linecap="round"/>
<ellipse cx="151" cy="212" rx="34" ry="72" fill="url(#amber)" stroke="#a03f21" stroke-width="4"/>
<ellipse cx="156" cy="212" rx="27" ry="63" fill="#ffe57b" stroke="#fff0a3" stroke-width="5"/>
<ellipse cx="157" cy="212" rx="15" ry="32" fill="#c37130"/>
<rect x="151" y="198" width="27" height="28" rx="7" fill="#7a5a3a"/>
<circle cx="185" cy="212" r="107" fill="url(#glow)" opacity=".65"/>
<circle cx="185" cy="212" r="24" fill="#fff5a6" stroke="#fffce3" stroke-width="4"/>
<path d="M198 183 209 165M217 195 236 186M196 242 212 261M216 227 234 237" stroke="#fffcba" stroke-width="5" stroke-linecap="round"/>
<circle cx="185" cy="212" r="13" fill="#ffffff"/>
</g>`}
function orangeCat(){
return `<g>
<use href="#kitty" fill="#aa391a" transform="translate(1 2)" opacity=".7"/>
<use href="#kitty" fill="url(#fur)" stroke="#a63422" stroke-width="2.4" stroke-linejoin="round"/>
<path d="M-22-31 -21-44 -13-37M14-37 22-44 23-31" fill="#af3523"/>
<path d="M-7-40Q-6-30-3-32L-2-41M3-41Q6-28 8-39M-27-19-19-17-26-14M26-19 19-17 27-14M21 19Q13 20 14 22T21 25" fill="#c54122"/>
<path d="M-14 42Q-14 15-8 12Q0 6 8 12Q15 15 14 42Q1 35-14 42" fill="#ffdea2"/>
<path d="M-15 4Q0 10 16 4L17 10Q0 17-17 10Z" fill="#1c6b65"/>
<circle cx="0" cy="13" r="4.5" fill="#ffcf45" stroke="#9e521f" stroke-width="1.2"/>
<path d="M-11 32V42Q-16 42-16 48M11 32V42Q16 42 16 48M0 37V49" stroke="#ad3e22" stroke-width="1.7" fill="none" stroke-linecap="round"/>
<path d="M-10-21V-16M10-21V-16" stroke="#312431" stroke-width="4.6" stroke-linecap="round"/>
<ellipse cx="-17" cy="-10" rx="5" ry="2.5" fill="#ffbd83"/><ellipse cx="17" cy="-10" rx="5" ry="2.5" fill="#ffbd83"/>
<path d="M-5-8Q-3-5 0-9Q3-5 5-8" fill="none" stroke="#5f2c23" stroke-width="1.8" stroke-linecap="round"/><path d="M-3-13H3L0-9Z" fill="#66352f"/>
<path d="M33 21 45 19M34 28 45 29M28 34 35 44" stroke="#bc3f23" stroke-width="4"/>
</g>`}

function createScene(m) {
 const s=$('diagram');
 s.setAttribute('viewBox', m?'0 -125 1280 730':'0 0 1280 520');
 s.innerHTML=definitions()+room(m)+'<g id="paper"></g><g id="rays"></g>'+lamp()+'<g id="ghost"></g><g id="screenHandle" aria-label="灯到光屏，厘米" role="slider" tabindex="0" data-handle="screen"></g><g id="catHandle" aria-label="灯到纸猫，厘米" role="slider" tabindex="0" data-handle="cat"></g><g id="labLabels" pointer-events="none"></g>';
}
function marker(x,color,m) {
 const f=m?1.58:1;
 return `<g transform="translate(${x} 395) scale(${f})">
 <ellipse cy="4" rx="56" ry="11" fill="#803e1e" opacity=".26"/>
 <path d="M-12 15H12L0 29Z" fill="${color}"/>
 <rect class="hot" x="-46" y="-24" width="92" height="39" rx="17" fill="${color}" stroke="#fff9db" stroke-width="3"/>
 <use href="#grip" y="-5"/></g>`
}
function label(x,y,str,color,m,size=22) {
 const fs=m?size*1.72:size;
 return `<text x="${x}" y="${y}" font-weight="800" text-anchor="middle" font-size="${fs}" fill="${color}" stroke="#fff1b7" stroke-linejoin="round" stroke-width="${m?10:6}" paint-order="stroke">${str}</text>`
}
function drawScene(state,saved,focused,m){
 const {cat,screen}=state,X=O+K*cat,S=O+K*screen, z=screen/cat,half=50*z,prev=saved?saved.screen/saved.cat:0;
 const baseX=saved?O+K*saved.cat:0,baseS=saved?O+K*saved.screen:0;
 const Y=axisY;
 $('paper').innerHTML=`<g transform="translate(${S} ${Y})">
 <ellipse cy="181" rx="165" ry="12" fill="#a96831" opacity=".33"/>
 <path d="M-109 149V177H-81V149M109 149V177H81V149" fill="url(#metal)"/>
 <rect x="-152" y="-170" width="304" height="339" rx="19" fill="#183743"/>
 <rect x="-154" y="-174" width="304" height="338" rx="17" stroke="#2b494c" stroke-width="3" fill="url(#rim)"/>
 <path d="M-143-163Q-143-167-134-167H137" stroke="#85c4ad" stroke-width="4" fill="none" stroke-linecap="round"/>
 <rect x="-140" y="-157" width="276" height="309" rx="6" stroke="#163d44" stroke-width="3" fill="url(#canvas)"/>
 <path d="M-133-151H129V144" fill="none" stroke="#fcf5cf" stroke-width="4"/>
 <g opacity=".5" stroke="#d5a673" stroke-width="1.2" stroke-dasharray="5 6"><path d="M-136-100H133M-136-50H133M-136 50H133M-136 100H133"/></g>
 <use href="#rivet" x="-145" y="-164"/><use href="#rivet" x="141" y="-164"/><use href="#rivet" x="-145" y="154"/><use href="#rivet" x="141" y="154"/>
 </g>`;
 $('rays').innerHTML=`<path d="M${O} ${Y} L${S-140} 56V363Z" fill="url(#beam)" opacity=".59"/>
 <path d="M${O} ${Y} L${S-22*z} ${Y-half} H${S} V${Y+half} Z" fill="url(#beam)"/>
 <path d="M${X-22} ${Y-50}L${S-22*z} ${Y-half}H${S}V${Y+half}L${X} ${Y+50}Z" fill="#a87c85" opacity=".18"/>
 <path d="M${O} ${Y}H${S+132}" stroke="#a3703f" opacity=".54" stroke-width="2" stroke-dasharray="10 8"/>
 <path d="M${S-22*z} ${Y-half}L${O} ${Y}L${S} ${Y+half}" fill="none" stroke="#fffbe1" stroke-linejoin="round" stroke-width="7"/>
 <path d="M${S-22*z} ${Y-half}L${O} ${Y}L${S} ${Y+half}" fill="none" stroke="#ef8226" stroke-linejoin="round" stroke-width="3.8"/>
 <path d="M${S-22*z} ${Y-half}H${S+165}M${S} ${Y+half}H${S+165}" stroke="#79507d" stroke-width="2" stroke-dasharray="5 4" opacity=".7" fill="none"/>`;
 $('ghost').innerHTML= !saved?'':`${baseX===X?'':`<g transform="translate(${baseX} ${Y})"><use href="#kitty" fill="#fff2c8" fill-opacity=".42" stroke="#a74b37" stroke-width="3.5" stroke-dasharray="6 5"/><path d="M0 50V210" stroke="#a74b37" stroke-width="3" stroke-dasharray="5 6"/></g>`}
 ${baseS===S?'':`<g transform="translate(${baseS} ${Y})"><rect x="-154" y="-174" width="304" height="338" rx="17" stroke="#385b62" fill="none" stroke-width="3.5" stroke-dasharray="8 6"/><path d="M0 164V210" stroke="#385b62" stroke-width="3" stroke-dasharray="6 5"/></g>`}`;
 const bracket=Math.min(S+172,1248);
 $('screenHandle').innerHTML=`<rect x="${S-154}" y="38" width="304" height="369" fill="transparent"/>
 <g transform="translate(${S} ${Y}) scale(${z})"><use href="#kitty" fill="url(#ink)"/></g>
 ${saved && (baseS!==S||Math.abs(prev-z)>.00001)?`<g transform="translate(${baseS} ${Y}) scale(${prev})"><use href="#kitty" fill="none" stroke="#fffbe7" stroke-width="${6/prev}" opacity=".96" stroke-dasharray="${8/prev} ${6/prev}"/><use href="#kitty" fill="none" stroke="#965069" stroke-width="${3/prev}" stroke-dasharray="${8/prev} ${6/prev}"/></g>`:''}
 <g stroke="#533759" stroke-width="3.5" stroke-linecap="round"><path d="M${bracket} ${Y-half}v${2*half}M${bracket-9} ${Y-half}h18M${bracket-9} ${Y+half}h18"/></g>
 ${m?'':`<g transform="translate(${bracket+22} ${Y}) rotate(90)"><rect x="-63" y="-17" width="126" height="34" rx="16" fill="#fff8d8"/><text font-size="22" fill="#513d65" y="8" text-anchor="middle" font-weight="800">${fmt(heightOf(state))} cm</text></g>`}
 ${marker(S,'#176766',m)}
 ${m?`<rect x="${S-100}" y="315" width="200" height="175" fill="transparent"/>`:''}`;
 $('catHandle').innerHTML=`<g transform="translate(${X} ${Y})">
 <rect x="${m?-92:-66}" y="-88" width="${m?184:132}" height="${m?344:290}" fill="transparent"/>
 <ellipse cy="181" rx="70" ry="11" fill="#a65d35" opacity=".45"/>
 <rect x="-6" y="42" width="12" height="134" rx="5" fill="url(#metal)" stroke="#594a42" stroke-width="1.8"/>
 <path d="M-15 161V147Q-15 139-7 139H7Q15 139 15 147V161Z" fill="url(#amber)" stroke="#993e29" stroke-width="2"/>
 <path d="M-58 181Q-57 164-41 159H41Q56 164 58 181Z" fill="url(#lamp)" stroke="#a94229" stroke-width="3"/>
 <rect x="-12" y="46" width="24" height="13" rx="4" fill="#956b4a" stroke="#683920" stroke-width="2"/>
 ${orangeCat()}</g>${marker(X,'#c54823',m)}`;
 let notes=label(O-45,m?91:101,'点光源','#7f3f23',m,21)+label(X,m?126:124,'纸猫 10 cm','#9b391b',m,22)
 +label(S,m?0:27,'光屏','#135a59',m,22);
 if(focused){
 const isCat=focused==='cat',x=isCat?X:S,dx=isCat?-116:-227;
 const y=isCat?(m?7:52):(m?35:65);
 notes+=`<g transform="translate(${x+dx} ${y})"><path d="M${isCat?0:27} 14q9 40 ${isCat?52:42} 54l-17 3m17-3-6-17" fill="none" stroke="#8e4526" stroke-linejoin="round" stroke-linecap="round" stroke-width="${m?5:3.5}"/>${label(0,0,isCat?'左右拖动':'移动光屏','#8e4526',m,23)}</g>`
 }
 if(m)notes+=label(S,-64,'影高 '+fmt(heightOf(state))+' cm','#5c407c',m,23);
 $('labLabels').innerHTML=notes;
}
