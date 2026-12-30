// 相同的长度代表相同的量。未知项分段与整数格的间距来自当题系数。
function quantityBars(group,params,ids){
  const [a,b,c]=params;
  const rest=c-b,unit=660/c,span=unit*rest/a;
  const make=(tag,attrs,parent=group)=>{
    const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
    parent.appendChild(n);return n;
  };
  const tick=(x,y,w,h,fill,parent=group)=>
    make('rect',{x,y,width:w,height:h,rx:4,fill,stroke:'#fffefa','stroke-width':1.5},parent);
  const trial=ids.includes('trial'),cancel=ids.includes('cancelL');
  const known=ids.includes('answer')||trial,fade=ids.includes('divisor')||ids.includes('answer');
  const begin=70;
  const constants=make('g',{'data-part':'constant'});
  for(let i=0;i<a;i++){
    const x=begin+i*span;
    tick(x,263,span,50,'#08796d');
    if(span>=22)make('text',{x:x+span/2,y:298,fill:'white','text-anchor':'middle',
      'font-size':Math.min(32,span*.74)}).textContent=known?rest/a:'x';
  }
  for(let i=0;i<c;i++){
    if(i>=rest)tick(begin+i*unit,263,unit,50,'#ce6943',constants);
    tick(begin+i*unit,326,unit,45,i>=rest?'#ce6943':'#8ecabb',i>=rest?constants:group);
  }
  const divider=make('g',{stroke:'#163e44','stroke-width':3});
  for(let i=1;i<a;i++){
    const x=begin+i*span;
    make('path',{d:'M'+x+' 318v59'},divider);
  }
  return progress=>{
    constants.setAttribute('opacity',trial?progress:cancel?1-.9*progress:ids.includes('const')?1:.1);
    divider.setAttribute('opacity',fade?(known?1:progress):0);
  };
}
