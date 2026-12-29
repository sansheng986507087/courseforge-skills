// Original vector scenery, actors and game pieces in one coordinate system.
const pondPalettes=[
 ['#95dcf2','#fff6bc','#acd996','#5db083','#adede2','#51caca','#27aab7','#197780'],
 ['#a4dde5','#fff2a1','#94cc85','#4dab83','#b8edd9','#58cbb5','#2ca9a8','#1b7d7c'],
 ['#8eaae4','#ffc3a5','#9a9bc3','#676ca2','#b8c4eb','#619ed4','#3f7eb7','#285985']
];
function grad(id,c){
 return `<linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1">${c.map((v,i)=>`<stop offset="${i/(c.length-1)}" stop-color="${v}"/>`).join('')}</linearGradient>`
}
function stamp(){
 return `<svg aria-hidden="true" viewBox="0 0 60 62"><path d="M4 5H56V57H4Z" fill="#fffbdf" stroke="#fffbdf" stroke-width="8" stroke-dasharray="4 3"/><rect x="7" y="8" width="46" height="46" rx="2" fill="#e65b3f"/><rect x="11" y="12" width="38" height="38" rx="2" fill="#fff5c9"/><path fill="#e65b3f" d="M30 44Q9 28 22 23Q27 21 30 27Q34 21 39 23Q51 29 30 44Z"/><path d="M3 47Q12 43 20 47T37 47M3 53Q12 49 20 53T37 53" fill="none" stroke="#673b34" stroke-width="2" opacity=".65"/></svg>`
}
function definitions(pal){
 const lilypad='M-70-18Q-59-41-18-46Q22-52 55-34Q67-27 73-14Q83 5 65 24Q38 49-9 44Q-42 46-64 26Q-71 21-74 12L-17 1L-77-3Q-76-13-70-18Z';
 return `<defs>
 ${grad('dawn',pal.slice(0,2))}${grad('pondTone',pal.slice(4,8))}${grad('pad',['#bde74d','#8dd63f','#57ad3d'])}${grad('wet',['#90d847','#45bb63','#28884c'])}${grad('darkpad',['#8bd777','#58b069','#288364'])}
 ${grad('petal',['#fffcea','#ffbaca','#fb609a'])}${grad('pink',['#ffdce2','#fa8eb2','#d9417a'])}${grad('rush',['#c8e865','#6bb34c','#257253'])}
 ${grad('frogTone',['#d4f35e','#9ae44d','#61bf4b'])}${grad('belly',['#fffada','#ffe599'])}${grad('cap',['#fff394','#ffce45','#f18e24'])}${grad('post',['#ff9c66','#f44b37','#cc2a2c'])}${grad('wood',['#f7c16f','#cf833e','#915233'])}
 <radialGradient id="fire"><stop offset="0" stop-color="#fffde4"/><stop offset=".22" stop-color="#fff96f"/><stop offset="1" stop-color="#fff853" stop-opacity="0"/></radialGradient>
 <path id="blank" d="${lilypad}"/>
 <g id="leaf"><use href="#blank" fill="#1b7658" transform="translate(0 6)"/><use href="#blank" fill="url(#pad)" stroke="#377b41" stroke-width="2.5"/>
 <path d="M-68-17Q-53-40-8-41Q36-44 58-25" stroke="#f6fb8e" stroke-width="5" stroke-linecap="round" fill="none"/>
 <g fill="none" stroke-width="2.5" stroke-linecap="round"><path d="M-62-15Q-6-2 6 0T62-15M-19-37Q-4-3-2 1T-29 34M32-34Q9-7 2-1T28 34M-54 21Q-8 3 0 1T59 20" stroke="#539d3e" opacity=".62"/><path d="M-62-17Q-6-4 6-2T62-17M-19-39Q-4-5-2-1T-29 32" stroke="#d5ef72" opacity=".65"/></g>
 <g transform="translate(43 -14) rotate(-12)"><ellipse rx="9" ry="6" fill="#32784b"/><ellipse rx="8.2" ry="5.5" cy="-2" fill="#d1ffd4"/><ellipse rx="5" ry="3" cx="1.2" cy="-1.4" fill="#79d5a2"/><ellipse rx="2.5" ry="1.7" cx="-2" cy="-4" fill="white"/></g>
 <ellipse cx="54" cy="-4" rx="3.8" ry="2.6" fill="#ddffbf"/></g>
 <g id="star"><path d="M0-15Q1-2 12 0Q1 1 0 15Q-1 1-12 0Q-2-1 0-15" fill="#fffcd7"/></g>
 <g id="ripple" stroke-linecap="round" fill="none"><ellipse rx="95" ry="43" fill="#0d6e74" opacity=".33"/><path d="M-97-12C-132 35-11 72 78 34M89-25Q125-3 99 20" stroke="#caffe8" stroke-width="4" opacity=".82"/><path d="M-91 39Q-66 52-35 53M-72-34Q-31-47 4-44" stroke="#e7fff1" stroke-width="3" opacity=".53"/></g>
 <g id="lotus">
 <path d="M-4 0Q-45-5-52-43Q-9-43 0-8Q2-43 52-43Q40-3-4 0Z" fill="url(#pink)" stroke="#ce4c74" stroke-width="2"/>
 <path d="M0 0Q-42-21-23-67Q0-53 0-22Q2-51 24-67Q43-22 0 0Z" fill="url(#petal)" stroke="#eb5482" stroke-width="2"/>
 <path d="M0-7Q-25-41 0-83Q26-39 0-7Z" fill="url(#pink)" stroke="#d85279" stroke-width="2"/>
 <path d="M-4 5Q-54 11-75-23Q-30-33 0-8Q24-33 75-23Q54 11-4 5Z" fill="url(#petal)" stroke="#e86a8e" stroke-width="2"/>
 <ellipse cy="-13" rx="18" ry="10" fill="#ffdf49"/>
 <path d="M0 7Q-36 12-47-34Q-12-29 0-8Q14-29 47-34Q36 12 0 7Z" fill="url(#petal)" stroke="#f46c96" stroke-width="2"/>
 <path d="M0 9Q-32 7 0-29Q32 7 0 9Z" fill="url(#petal)" stroke="#e65884" stroke-width="2"/>
 </g>
 <g id="reeds" fill="url(#rush)" stroke-linejoin="round">
 <path d="M12 0Q-18-87-52-124Q-17-121 16-55Q10-133-12-174Q37-132 30-33Q39-125 72-149Q43-80 43 0Z"/>
 <path d="M7 0Q-40-63-83-55Q-50-89 0-35Q-41-112-23-145Q-10-71 15-46Q19-67 69-76Q34-46 24 0Z" fill="#499c4c"/>
 <path d="M19 0Q17-100 32-166M24-5Q44-85 69-119" fill="none" stroke="#486d39" stroke-width="5"/>
 <g stroke-linecap="round" fill="none"><path d="M29-150 34-179M64-108 77-133" stroke="#834328" stroke-width="17"/><path d="M28-158 31-175M63-114 72-131" stroke="#d98b47" stroke-width="5"/></g>
 <path d="M-3 1Q20-51 82-49Q35-27 25 2M0 0Q-10-28-50-35Q-4-39 21 0Z" fill="url(#rush)"/></g>
 <g id="dragon"><ellipse rx="32" ry="9" fill="#126778" opacity=".22" transform="translate(14 24)"/><g transform="rotate(16)">
 <g fill="#f9fff1" stroke="#367b82" stroke-width="2"><path d="M5 0Q-28-37-12-43Q5-46 9-4Q20-35 34-30Q43-21 10 2Z"/><path d="M5 1Q-31 26-21 37Q-6 43 9 4Q15 42 28 35Q42 24 12 1Z"/></g>
 <path d="M-52 2L19 0" stroke="#ae452d" stroke-width="8" stroke-linecap="round"/><path d="M-48 0H13" stroke="#ff9152" stroke-width="3" stroke-dasharray="8 3"/><circle cx="19" cy="-5" r="7" fill="#703337"/><circle cx="19" cy="6" r="7" fill="#703337"/><circle cx="21" cy="-7" r="2.5" fill="white"/><circle cx="21" cy="4" r="2.5" fill="white"/>
 </g></g>
 <g id="koi"><path d="M-27 0Q-62-33-77-19L-58-1Q-74 6-80 19Q-55 31-27 0M8-7Q-8-46-19-26L-10 0Q-26 35-13 32Q2 33 8 7Z" fill="#ffdc96"/>
 <path d="M-49 0C-14-23 50-32 54-1Q49 32-49 0" fill="#ffdb97"/><path d="M-20-12Q-18-5-3-1L0 15Q27 21 32 13L20 9Q14-8 24-17Q-2-19-20-12M-44-2-30-8-22 7-39 3" fill="#f4774b"/><circle cx="44" cy="-6" r="3" fill="#592e3a"/><circle cx="44" cy="6" r="3" fill="#592e3a"/></g>
 <g id="envelope"><rect x="-26" y="-18" width="52" height="36" rx="5" fill="#fff5c4" stroke="#935433" stroke-width="3"/><path d="M-23 15 0-2 23 15" stroke="#e6aa57" stroke-width="2" fill="none"/><path d="M-24-14 0 4 24-14" fill="#fff9df" stroke="#984c31" stroke-width="2.5"/><circle cy="3" r="5" fill="#ef4935"/></g>
 </defs>`;
}
function scenery(w,h,level,m){
 const p=pondPalettes[level],night=level===2;
 const trees=Array.from({length:34},(_,i)=>{
   const x=i*w/33,high=(Math.sin(i/4)+1)*10+12+i%3*5;
   return `<ellipse cx="${x}" cy="85" rx="${w/38+6}" ry="${high}" fill="${i%2?p[3]:night?'#55629a':'#489a75'}"/>`
 }).join('');
 const ripples=Array.from({length:m?66:84},(_,i)=>{
  const x=(i*359+5)%(w+30)-24,y=((i*79+124)%(h-110))+110,l=9+i*37%54;
  return `<path d="M${x} ${y}q${l/3} ${i%4+1} ${l} 0${i%3===0?`m11 -6h${l*.4}`:''}" fill="none" stroke="${i%5===1?'#08898b':'#ddfff3'}" opacity="${.13+(i%4)*.075}" stroke-width="${2+i%4}" stroke-linecap="round"/>`
 }).join('');
 const glitter=Array.from({length:22},(_,i)=>`<g transform="translate(${(i*401+35)%w} ${120+((i*311+40)%(h-145))}) scale(${.4+(i%5)*.13})"><g class="waterflash" style="animation-delay:${-i*.37}s">${night?'<circle r="32" fill="url(#fire)"/>':''}<use href="#star"/></g></g>`).join('');
 const groups=m?[[10,150,.96], [735,236,-1.02],[-30,690,.77],[745,787,-.94],[8,h-4,1.06],[677,h-7,-.79]]:[[28,209,1.09],[1291,198,-.85],[28,628,1.22],[1247,623,-1.06]];
 const lilies=m?[[98,140,.76,1],[160,105,.42,0],[657,203,.62,1],[695,503,.34,0],[6,401,.45,0],[61,807,.47,1],[98,896,1.15,1],[191,938,.74,0],[583,913,.86,1],[680,871,1.11,0]]:[[83,147,.61,1],[164,121,.36,0],[1083,129,.63,1],[1237,127,.46,0],[100,543,1.17,1],[207,578,.82,0],[327,605,.42,0],[993,590,.6,0],[1111,574,1,1],[1219,527,.78,0]];
 return `<g aria-hidden="true" class="sideArt"><rect width="${w}" height="110" fill="url(#dawn)"/>
 <circle cx="${w*.72}" cy="46" r="43" fill="#fff7b9" opacity=".52"/><circle cx="${w*.72}" cy="46" r="33" fill="#fffae3"/>
 <g fill="#fffdeb" opacity=".84"><path d="M17 24Q29 6 52 16Q73-10 101 15Q128 4 146 24Z"/><path d="M${w-265} 38q26-21 47-15q23-38 58-9q26-7 39 13q23-4 33 11Z"/></g>
 <path d="M0 57Q120 0 214 47T448 46T690 53T912 59T1140 44T1370 62V105H0Z" fill="${p[2]}"/>
 <path d="M0 83Q160 5 286 67T563 58T772 75T961 64T1200 58T1350 72V110H0Z" fill="${p[3]}"/>
 ${trees}
 <rect y="83" width="${w}" height="${h-83}" fill="url(#pondTone)"/>
 <path d="M0 86H${w}M115 94H${w*.42}M${w*.64} 94H${w*.91}" stroke="#f5ffd8" stroke-width="5" opacity=".68" stroke-linecap="round"/>
 <path d="M${w*.72-45} 104h90m-80 9h62m-44 8h28m-56 10h61m-36 11h23" stroke="#fffccc" stroke-width="4" opacity=".64" stroke-linecap="round"/>
 ${ripples}
 <use href="#koi" opacity="${level===2?0:.56}" transform="translate(${m?100:278} ${m?596:488}) rotate(-48) scale(.74)"/>
 <use href="#koi" opacity="${level===2?0:.51}" transform="translate(${m?648:995} ${m?407:228}) rotate(143) scale(.68)"/>
 ${groups.map(([x,y,s])=>`<use href="#reeds" transform="translate(${x} ${y}) scale(${s} ${Math.abs(s)})"/>`).join('')}
 ${lilies.map(([x,y,s,b],i)=>`<g transform="translate(${x} ${y}) scale(${s})"><use href="#ripple" transform="scale(.9 .6)"/><use href="#blank" fill="url(#${i%2?'darkpad':'wet'})" stroke="#1d805c" stroke-width="4" transform="scale(${i%2?1:-1} .67)"/><path d="M-48-19Q-30-27-6-27" stroke="#c4db68" stroke-width="4" fill="none" stroke-linecap="round"/>${b?'<use href="#lotus" y="-2"/>':''}</g>`).join('')}
 <g transform="translate(${m?581:level===2?210:252} ${m?116:level===2?97:117}) rotate(${m?14:-36}) scale(${m?.7:.82})"><g class="wing"><use href="#dragon"/></g></g>
 ${level===0?'<g transform="translate('+(m?164:1054)+' '+(m?766:482)+') rotate(146) scale(.52)"><g class="wing" style="animation-delay:-1.1s"><use href="#dragon"/></g></g>':''}
 ${glitter}</g>`
}

function frog(){
 return `<g id="frog" class="frog" aria-hidden="true"><g id="body"><g class="drift" stroke="#234e39" stroke-linejoin="round" stroke-linecap="round" stroke-width="3.5">
 <ellipse cx="0" cy="-2" rx="51" ry="8" fill="#145839" stroke="none" opacity=".32"/>
 <g transform="translate(-40 -46) rotate(-17)">
 <rect x="-19" y="-20" width="39" height="52" rx="11" fill="#bc4b2b" stroke="#673823"/>
 <rect x="-23" y="-23" width="38" height="47" rx="9" fill="#f36339" stroke="#78331d"/>
 <path d="M-21-12V3Q-6 14 12 2V-15" fill="#ff9156" stroke="#9a4329"/>
 <path d="M-4 2v6" stroke="#ffc84b" stroke-width="8"/>
 </g>
 <g id="legs" fill="#71bf48">
 <path d="M-25-32C-45-43-67-15-41-10Q-56-1-48 1Q-40 5-33-2Q-30 4-23 0Q-19 4-12 0L-13-15Z"/>
 <path d="M25-32C43-46 65-20 46-11Q59-7 58-1Q54 4 47 0Q41 5 37 1Q31 4 25 0L13-12Z"/>
 </g>
 <path d="M-26-57C-40-40-39-12-22-7Q0 1 22-7C42-17 35-42 26-57Z" fill="url(#frogTone)"/>
 <ellipse cx="3" cy="-25" rx="21" ry="18" fill="url(#belly)" stroke="none"/>
 <path d="M22-49Q11-29-22-10" stroke="#934328" stroke-width="10" fill="none"/>
 <path d="M22-49Q11-29-22-10" stroke="#db8551" stroke-width="5" fill="none"/>
 <path d="M-26-36Q-32-13-18-4Q-9 2-13-7Q-3-1-8-11Q2-9-4-17L-8-29M30-37Q39-20 31-12Q27-5 22-10Q16-6 17-14Q8-10 12-21L16-28" fill="url(#frogTone)"/>
 <path d="M-34-55Q-7-43 31-55Q26-32-2-36Q-34-36-34-55Z" fill="#265571" stroke="#143f41"/>
 <path d="M-19-43Q-48-50-52-40Q-42-36-37-29Q-20-32-19-43" fill="#32748e" stroke="#174c58"/>
 <path d="M-29-38Q-18-42-9-41" stroke="#6cbbbf" stroke-width="3"/>
 <g id="heldMail" transform="translate(15 -22) rotate(12) scale(.61)"><use href="#envelope"/></g>
 <g id="head">
 <path d="M-49-86C-53-119-25-133-8-110Q2-112 15-107C36-130 58-110 53-84Q69-65 49-50Q32-37-2-38Q-47-37-57-61Q-62-76-49-86Z" fill="url(#frogTone)" stroke-width="4"/>
 <path d="M-46-61Q-19-80 13-73Q39-74 49-61Q35-43 2-43Q-33-44-46-61Z" stroke="none" fill="#e9f797"/>
 <g class="blink">
 <ellipse cx="-28" cy="-91" rx="17.5" ry="20" fill="#fffce7" stroke-width="2.5"/>
 <ellipse cx="33" cy="-91" rx="17.5" ry="20" fill="#fffce7" stroke-width="2.5"/>
 <g stroke="none" fill="#203935"><ellipse cx="-24" cy="-89" rx="11" ry="14"/><ellipse cx="36" cy="-89" rx="11" ry="14"/>
 <g fill="white"><circle cx="-20" cy="-95" r="4"/><circle cx="40" cy="-95" r="4"/><circle cx="-29" cy="-85" r="2"/><circle cx="31" cy="-85" r="2"/></g></g>
 </g>
 <g stroke="none"><ellipse cx="-38" cy="-63" rx="10" ry="5.5" fill="#ff9971"/><ellipse cx="42" cy="-63" rx="9" ry="5.5" fill="#ff9971"/><path d="M-43-64l2-2m3 3 2-2m74 0 2-2m3 3 1-2" stroke="#fff6b5" stroke-width="1.8"/>
 <circle cx="-2" cy="-77" r="2.2" fill="#478643"/><circle cx="11" cy="-77" r="2.2" fill="#478643"/></g>
 <path d="M-18-64Q6-58 29-65Q20-44 4-48Q-9-48-18-64Z" fill="#73372d" stroke="#392e29" stroke-width="2.5"/>
 <path d="M-8-55Q5-63 19-55Q7-45-8-55Z" fill="#fa8069" stroke="none"/>
 <g transform="translate(-4 -115) rotate(-8)">
 <path d="M-31 0Q-47-27-12-32Q12-38 37-22Q44-15 32-4Z" fill="url(#cap)" stroke="#814322"/>
 <path d="M-23-22Q-14-28-2-26" stroke="#fff9ba" stroke-width="5" fill="none"/>
 <path d="M-31-7Q6-14 33-8L34 1H-29Z" fill="#214f67" stroke="#234354"/>
 <path d="M-25 0Q7-8 34-3Q56-1 53 5Q46 13 20 10Q-13 6-25 0Z" fill="#ffbd37" stroke="#7e4426"/>
 <circle cx="8" cy="-11" r="11" fill="#fff19a" stroke="#844924" stroke-width="2.5"/>
 <g transform="translate(8 -11) scale(.28)"><use href="#envelope"/></g>
 </g></g>
 </g></g></g>`
}
function mailbox(x,y,m,delivered){
 const scale=m?.86:1;
 return `<g transform="translate(${x} ${y}) scale(${scale})" aria-hidden="true">
 <use href="#ripple" transform="scale(1.14 .8)"/>
 <g stroke="#743f28" stroke-width="3.5" stroke-linejoin="round">
 <path d="M-86-23H76Q99-23 99-4V8Q99 23 73 23H-77Q-90 23-90 9V-14Z" fill="#a9552c"/>
 <path d="M-73-51H56L101-6Q101 3 90 5H-84Q-97 5-93-5Z" fill="url(#wood)"/>
 <path d="M-64-45-71 3M-26-45-28 3M11-45 21 3M42-45 66 3" stroke="#8d542c" stroke-width="3"/>
 <path d="M-53-7H-43M-16-32H-3M36-12H44M69-6H78" stroke-linecap="round"/>
 <path d="M-15-90H10V-24Q-2-16-15-24Z" fill="url(#wood)"/>
 <path d="M-7-62V-31" stroke="#ffd788" stroke-width="4"/>
 </g>
 <g transform="translate(0 -77)" stroke="#853127" stroke-width="4" stroke-linejoin="round">
 <path d="M-51 2V-44Q-51-79-22-80H17Q57-80 60-44V2Z" fill="url(#post)"/>
 <path d="M-51 2V-44Q-50-74-25-75Q5-74 6-44V2Z" fill="#ff7651"/>
 <path d="M-43-51Q-38-65-25-66M13-69Q37-70 43-56" fill="none" stroke="#ffce87" stroke-linecap="round" stroke-width="5"/>
 <rect x="-44" y="-46" width="43" height="11" rx="5" fill="#5a2d27"/>
 <g transform="translate(-22 -17) scale(.67)"><use href="#envelope"/></g>
 <rect x="-58" width="126" height="10" rx="4" fill="#e53727"/>
 <g transform="translate(33 -25) rotate(${delivered?0:76})"><path d="M0 0V-65" stroke="#763523" stroke-width="7"/><path d="M0-64H33L24-53 33-41H0Z" fill="#ffd157" stroke="#8c4327" stroke-width="3.3"/></g>
 <circle cx="33" cy="-25" r="8" fill="#ffdb71"/>
 </g>
 <g transform="translate(0 13)"><rect x="-55" y="-16" width="110" height="35" rx="12" fill="#fff2b9" stroke="#80442d" stroke-width="3"/><text font-weight="900" font-size="${m?28:24}" y="10" text-anchor="middle" fill="#87432e">${delivered?'已送达':'信箱'}</text></g>
 ${delivered?'<use href="#star" x="-67" y="-133"/><use href="#star" x="79" y="-97"/><use href="#star" x="43" y="-189"/>':''}
 </g>`
}
function splash(){return `<g class="puff" fill="none" stroke="#ecfff3" stroke-width="5" stroke-linecap="round"><ellipse rx="80" ry="34"/><path d="M-75-16l-12-16M-54-31-63-51M62-26 75-45M78-13 100-19"/></g>`}
function pointLayout(level,m){
 const n=level.cols.length;
 const columns=level.cols.map((col,c)=>{
  const offset=m?(n===3?[326,501,678]:[292,437,582,727]):(n===3?[390,656,922]:[340,552,767,980]);
  const points=m?(col.length===2?[201,519]:[112,360,608]):(col.length===2?[233,440]:[180,338,496]);
  return col.map((v,r)=>({x:m?points[r]:offset[c],y:m?offset[c]:points[r],r,c,v}))
 });
 return {w:m?720:1320,h:m?952:620,m,columns,start:m?{x:360,y:152}:{x:151,y:340},box:m?{x:454,y:915}:{x:1204,y:314},landing:m?{x:284,y:900}:{x:1110,y:407}};
}
function trace(a,b,state){
 const ang=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;
 const solid=state==='used',front=state==='active';
 const color=solid?'#ffdb50':front?'#fffef0':'#cfffe7';
 const t=.43,ax=a.x+(b.x-a.x)*t,ay=a.y+(b.y-a.y)*t;
 return `<g opacity="${solid||front?1:.69}">
 <path d="M${a.x} ${a.y}L${b.x} ${b.y}" stroke="${solid?'#9a6226':'#11757e'}" opacity="${solid?.8:.43}" stroke-width="${solid?13:10}" stroke-linecap="round"/>
 <path d="M${a.x} ${a.y}L${b.x} ${b.y}" stroke="${color}" stroke-dasharray="${solid?'none':'7 13'}" stroke-width="${solid?9:6}" stroke-linecap="round"/>
 ${front||solid?`<g transform="translate(${ax} ${ay}) rotate(${ang})"><path d="M-8-10 5 0-8 10" fill="none" stroke="${color}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/></g>`:''}
 </g>`
}
function pad(point,current,visited,available,m){
 const {v,c,r,x,y}=point;
 const flipped=(r+c*3)%2?-1:1;
 const s=m?1.05:1;
 const shape=`<use href="#leaf" transform="scale(${flipped} 1)"/>`;
 return `<g data-col="${c}" data-row="${r}" id="leaf-${c}-${r}" aria-label="第 ${c+1} 排第 ${r+1} 片荷叶，${v} 枚邮票${visited?'，已经收集':available?'，可以跳':''}" role="button" tabindex="0" transform="translate(${x} ${y}) scale(${s})">
 <rect x="-83" y="-63" width="166" height="126" fill="transparent" rx="35"/>
 <use href="#ripple" transform="scale(.9 .88)" pointer-events="none"/>
 ${available?'<ellipse class="jumpMark" rx="86" ry="56" stroke="#fffce3" stroke-width="6" fill="none"/>':''}
 <ellipse class="halo" rx="92" ry="62" stroke="#fff" fill="none"/>
 <g class="pad">
 ${shape}
 ${visited?'<circle cx="-52" cy="-26" r="16" fill="#ffcf44" stroke="#74412a" stroke-width="2.5"/><path d="M-60-26l6 7 11-13" stroke="#74412a" fill="none" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>':''}
 ${current?`<g transform="translate(48 27)"><circle r="24" fill="#ffe68b" stroke="#74412a" stroke-width="3"/><text text-anchor="middle" font-family="Arial" font-size="35" y="12" font-weight="900" fill="#443c24">${v}</text></g>`:`<text text-anchor="middle" font-family="Trebuchet MS,Arial,sans-serif" font-size="66" font-weight="900" y="22" stroke="#effba1" stroke-linejoin="round" paint-order="stroke" stroke-width="7" fill="#184d36">${v}</text>`}
 </g></g>`
}
