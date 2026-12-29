const paths={
 wander:'<circle cx="12" cy="12" r="9.1"/><path fill="currentColor" stroke-width="1.5" d="m15.9 8.1-2.1 5.7L8.1 16l2.1-5.8z"/><circle cx="12" cy="12" r="1" stroke="none" fill="white"/>',
 search:'<circle cx="10.4" cy="10.4" r="6.9"/><path d="m16 16 5.3 5.3M8 8q1.6-1.7 3.1-1.4"/>',
 ruler:'<path d="m3 14.6 11.6-11.5a1.9 1.9 0 0 1 2.7 0l3.6 3.6a1.9 1.9 0 0 1 0 2.7L9.4 20.9a1.9 1.9 0 0 1-2.7 0l-3.6-3.6a1.9 1.9 0 0 1-.1-2.7zm4-3.5 2.5 2.5m1-6 1.4 1.4m2.1-4.8 2.3 2.3"/>',
 full:'<path d="M3.5 9V5.3c0-1 .8-1.8 1.8-1.8H9M15 3.5h3.7c1 0 1.8.8 1.8 1.8V9m0 6v3.7c0 1-.8 1.8-1.8 1.8H15m-6 0H5.3c-1 0-1.8-.8-1.8-1.8V15"/>',
 shrink:'<path d="M3 9h6V3m6 0v6h6m0 6h-6v6m-6 0v-6H3"/>',
 moon:'<path stroke="none" fill="currentColor" d="M18.9 15a8.96 8.96 0 0 1-9.7-11.3c.12-.43-.32-.81-.75-.64a9.3 9.3 0 1 0 12.16 12.33c.2-.49-.27-.91-.76-.74q-.55.24-.95.35Z"/><path d="M16.6 2.5v5.8m-2.9-2.9h5.8m1.2 4.5v2.3m-1.1-1.1h2.3" stroke-width="1.6"/>',
 sun:'<circle cx="12" cy="12" r="4.3" fill="currentColor"/><path d="M12 1.6v2.3m0 16.2v2.3M1.6 12h2.3m16.2 0h2.3M4.6 4.6l1.6 1.6m11.6 11.6 1.6 1.6m-14.8 0 1.6-1.6M17.8 6.2l1.6-1.6"/>',
 pause:'<g stroke="none" fill="currentColor"><rect x="5.6" y="3.6" width="4.5" height="16.8" rx="1.7"/><rect x="13.9" y="3.6" width="4.5" height="16.8" rx="1.7"/></g>',
 play:'<path fill="currentColor" d="M6.5 5a1 1 0 0 1 1.6-.87l11.2 7a1 1 0 0 1 0 1.74l-11.2 7A1 1 0 0 1 6.5 19Z"/>',
 train:'<path d="M5.4 13.6V5.8Q5.4 3 12 3t6.6 2.8v7.8a3 3 0 0 1-3 3H8.4a3 3 0 0 1-3-3zm.1-4.2h13M12 5v4M8 17l-3.4 4.2m11.4-4.2 3.4 4.2m-13-1.7h11.2M9 12.9h.35m5.3 0H15" stroke-width="2.15"/>',
 plus:'<path d="M12 4v16M4 12h16" stroke-width="2.4"/>',minus:'<path d="M4 12h16" stroke-width="2.4"/>',
 reset:'<path d="M3 4v6h6M3.2 9a9.1 9.1 0 1 1 .7 7.5"/>',
 parts:'<path d="m12 2.6 9.5 4.9-9.5 5-9.5-5zM3 12l9 4.8 9-4.8M3 16.7l9 4.7 9-4.7"/>',
 join:'<path d="M12 2v5m-3-3 3 3 3-3m-3 18v-5m-3 3 3-3 3 3M2 12l10-3.7L22 12l-10 3.7Z"/>',
 list:'<rect x="3.1" y="3.2" width="6.6" height="6.6" rx="1.4"/><rect x="14.3" y="3.2" width="6.6" height="6.6" rx="1.4"/><rect x="3.1" y="14.2" width="6.6" height="6.6" rx="1.4"/><rect x="14.3" y="14.2" width="6.6" height="6.6" rx="1.4"/>',
 close:'<path d="m5.5 5.5 13 13m0-13-13 13" stroke-width="2.25"/>',
 check:'<path d="m4 12 5.4 5.3L20 6.7" stroke-width="2.7"/>',
 next:'<path d="M3 12h17m-6.7-6.7L20 12l-6.7 6.7" stroke-width="2.1"/>',
 near:'<circle cx="10.7" cy="10.7" r="7.1"/><path d="m16.3 16.3 5 5M10.7 7.5v6.4m-3.2-3.2h6.4"/>',
 pin:'<path d="M20 9.5C20 15.4 12 22 12 22S4 15.4 4 9.5a8 8 0 0 1 16 0Z"/><circle cx="12" cy="9.5" r="2.9"/>',
 hand:'<path d="M7.3 13V4.6a1.6 1.6 0 0 1 3.2 0V11 8a1.63 1.63 0 0 1 3.26 0v3.3-2.1a1.6 1.6 0 0 1 3.2 0V12v-1.6a1.6 1.6 0 0 1 3.2 0V15c0 3.5-2.4 6-6 6h-1.8c-2.2 0-3.7-.87-5-2.8l-3.65-5.3a1.65 1.65 0 0 1 2.37-2.15z"/>'
};
for(const key of ['home','front','right','back','top']){
 const face=(d,k)=>'<path d="'+d+'" fill="currentColor" fill-opacity="'+(key===k?.97:key==='home'?(k==='front'?.28:k==='right'?.64:.11):.05)+'"/>';
 const line=key==='back'?'<path d="M12 12V2M3.6 7.2l8.4 5 8.4-5" stroke-dasharray="2 3"/>':'';
 paths[key]='<g stroke-width="1.55">'+face('M3.6 7.2 12 2.4l8.4 4.8L12 12z','top')+face('M3.6 7.2v9.7l8.4 4.8V12Z','front')+face('M20.4 7.2v9.7L12 21.7V12Z','right')+line+'</g>'
}
export const icon=k=>'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+paths[k]+'</svg>';
export const identity=`<svg class="logo" aria-hidden="true" viewBox="0 0 76 74" fill="none">
<g stroke-linejoin="round" stroke-linecap="round">
 <path d="M9 52C-4 29 15 13 31 12l6-7 8 4 5 3 2 6c19 6 21 21 14 34l3 6-6 4q-10 11-24 7Q19 69 7 58Z" stroke="#fffdf1" fill="#fffdf1" stroke-width="6"/>
 <circle cx="37" cy="39" r="30" fill="#24bad0"/>
 <circle cx="27" cy="28" r="16" fill="#ffd84c"/>
 <path d="M7 44q6-12 15-6t16-2q10-8 18 0t11 2L64 54 9 55Z" fill="#fff9eb"/>
 <g transform="rotate(9 40 38)" stroke="#133d5b" stroke-width="2.9">
  <path d="M27 55 33 23H47L53 55Z" fill="#fff9dc"/>
  <path d="M31.2 32h17.5l1.9 9.2H29.1z" fill="#ff6042" stroke="none"/>
  <path d="M40 26v3m0 7v3M35 55l.8-6.5a4 4 0 0 1 8.2 0l1 6.5" fill="#133d5b"/>
  <path d="M30.2 13.8v8.8h19.4v-8.8Z" fill="#ffce46"/>
  <path d="M41 13.8v8.8M27 23h26" stroke-width="3.8"/>
  <path d="M27 14 40 4l13 10Z" fill="#ff5e38"/>
 </g>
 <path d="M7 51q7 5 15 1 8-4 15 0 9 5 15 0 7-4 16 0L59 63 38 69 16 64Z" fill="#137db4" stroke="#133d5b" stroke-width="3.5"/>
 <path d="M16 59q6 3 14-1 7-3 12 1 7 4 17-1" stroke="white" stroke-width="3.2"/>
</g></svg>`;
