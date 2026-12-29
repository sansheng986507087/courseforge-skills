const paths={
 minus:'<path d="M4 12h16"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.4"/>',
 film:'<rect x="2" y="4" width="20" height="16" rx="4"/><path d="m10 9 5 3-5 3Z" fill="currentColor"/>',
 wander:'<circle cx="12" cy="12" r="9.1"/><path fill="currentColor" stroke-width="1.5" d="m15.9 8.1-2.1 5.7L8.1 16l2.1-5.8z"/><circle cx="12" cy="12" r="1" stroke="none" fill="white"/>',
 search:'<circle cx="10.4" cy="10.4" r="6.9"/><path d="m16 16 5.3 5.3M8 8q1.6-1.7 3.1-1.4"/>',
 ruler:'<path d="m3 14.6 11.6-11.5a1.9 1.9 0 0 1 2.7 0l3.6 3.6a1.9 1.9 0 0 1 0 2.7L9.4 20.9a1.9 1.9 0 0 1-2.7 0l-3.6-3.6a1.9 1.9 0 0 1-.1-2.7zm4-3.5 2.5 2.5m1-6 1.4 1.4m2.1-4.8 2.3 2.3"/>',
 full:'<path d="M3.5 9V5.3c0-1 .8-1.8 1.8-1.8H9M15 3.5h3.7c1 0 1.8.8 1.8 1.8V9m0 6v3.7c0 1-.8 1.8-1.8 1.8H15m-6 0H5.3c-1 0-1.8-.8-1.8-1.8V15"/>',
 shrink:'<path d="M3 9h6V3m6 0v6h6m0 6h-6v6m-6 0v-6H3"/>',
 sun:'<circle cx="12" cy="12" r="4.3" fill="currentColor"/><path d="M12 1.6v2.3m0 16.2v2.3M1.6 12h2.3m16.2 0h2.3M4.6 4.6l1.6 1.6m11.6 11.6 1.6 1.6m-14.8 0 1.6-1.6M17.8 6.2l1.6-1.6"/>',
 pause:'<g stroke="none" fill="currentColor"><rect x="5.6" y="3.6" width="4.5" height="16.8" rx="1.7"/><rect x="13.9" y="3.6" width="4.5" height="16.8" rx="1.7"/></g>',
 play:'<path fill="currentColor" d="M6.5 5a1 1 0 0 1 1.6-.87l11.2 7a1 1 0 0 1 0 1.74l-11.2 7A1 1 0 0 1 6.5 19Z"/>',
 plus:'<path d="M12 4v16M4 12h16" stroke-width="2.4"/>',minus:'<path d="M4 12h16" stroke-width="2.4"/>',
 reset:'<path d="M3 4v6h6M3.2 9a9.1 9.1 0 1 1 .7 7.5"/>',
 parts:'<path d="m12 2.6 9.5 4.9-9.5 5-9.5-5zM3 12l9 4.8 9-4.8M3 16.7l9 4.7 9-4.7"/>',
 join:'<path d="M12 2v5m-3-3 3 3 3-3m-3 18v-5m-3 3 3-3 3 3M2 12l10-3.7L22 12l-10 3.7Z"/>',
 list:'<rect x="3.1" y="3.2" width="6.6" height="6.6" rx="1.4"/><rect x="14.3" y="3.2" width="6.6" height="6.6" rx="1.4"/><rect x="3.1" y="14.2" width="6.6" height="6.6" rx="1.4"/><rect x="14.3" y="14.2" width="6.6" height="6.6" rx="1.4"/>',
 close:'<path d="m5.5 5.5 13 13m0-13-13 13" stroke-width="2.25"/>',
 check:'<path d="m4 12 5.4 5.3L20 6.7" stroke-width="2.7"/>',
 next:'<path d="M3 12h17m-6.7-6.7L20 12l-6.7 6.7" stroke-width="2.1"/>',
 near:'<circle cx="10.7" cy="10.7" r="7.1"/><path d="m16.3 16.3 5 5M10.7 7.5v6.4m-3.2-3.2h6.4"/>',
};
for(const key of ['home','front','right','back','top']){
 const face=(d,k)=>'<path d="'+d+'" fill="currentColor" fill-opacity="'+(key===k?.97:key==='home'?(k==='front'?.28:k==='right'?.64:.11):.05)+'"/>';
 const line=key==='back'?'<path d="M12 12V2M3.6 7.2l8.4 5 8.4-5" stroke-dasharray="2 3"/>':'';
 paths[key]='<g stroke-width="1.55">'+face('M3.6 7.2 12 2.4l8.4 4.8L12 12z','top')+face('M3.6 7.2v9.7l8.4 4.8V12Z','front')+face('M20.4 7.2v9.7L12 21.7V12Z','right')+line+'</g>'
}
const icon=k=>'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+paths[k]+'</svg>';
