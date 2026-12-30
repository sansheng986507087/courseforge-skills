// 两行独立排版。相同标识的片段从旧行滑入新行，任一时刻可从头计算。
function drawSteps(svg,lesson,step,p){
  const current=lesson.play[step];
  const previous=lesson.play[step-1];
  const ease=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
  const move=previous?ease(p/.34):1;
  const draw=ease((p-(previous ? .36 : .10))/.25);
  const ink='#153f46',green='#08796d',rust='#bb512c';
  const text=(parent,name,x,y,value,size,fill)=>{
    const el=document.createElementNS('http://www.w3.org/2000/svg',name);
    parent.appendChild(el);
    for(const [k,v] of Object.entries({x,y,fill,'font-size':size,'text-anchor':'middle'}))
      el.setAttribute(k,v);
    el.textContent=value;
    return el;
  };
  const id=lesson.id+'|'+step;
  let model=svg.math;
  if(!model||model.id!==id){
    svg.replaceChildren();
    const group=document.createElementNS('http://www.w3.org/2000/svg','g');
    svg.appendChild(group);
    group.setAttribute('font-weight','650');
    const tag=(val,y,color)=>{
      const node=text(group,'text',400,y,val,25,color);
      node.setAttribute('letter-spacing','1');
    };
    tag('第 '+(step+1)+' 步　·　'+current.title,59,green);
    function row(action,y,size,fill){
      const items=action.ids.map(k=>{
        const node=text(group,'text',0,y,lesson.doc[k],size,fill);
        node.setAttribute('font-family','Georgia, "PingFang SC", serif');
        const width=node.getComputedTextLength();
        return {node,k,width};
      });
      const gap=20;
      const total=items.reduce((t,m)=>t+m.width+gap,-gap);
      const scale=Math.min(1,710/total);
      let x=400-scale*total/2;
      for(const it of items){
        it.width*=scale;
        it.size=size*scale;
        it.x=x+it.width/2;
        it.y=y;
        it.node.setAttribute('x',it.x);
        it.node.setAttribute('font-size',it.size);
        it.node.setAttribute('data-piece',it.k);
        x+=it.width+gap*scale;
      }
      return items;
    }
    const compare=!!lesson.bars;
    const old=previous?row(previous,compare?111:150,compare?35:42,'#547977'):[];
    if(previous){
      const arrow=text(group,'path',0,0,'',0,'none');
      arrow.setAttribute('d',compare?'M400 120v20m-7-7 7 7 7-7':'M400 186v41m-10-10 10 10 10-10');
      arrow.setAttribute('stroke',green);
      arrow.setAttribute('stroke-width',3.6);
      arrow.setAttribute('stroke-linecap','round');
    }
    const fresh=row(current,compare?(previous?207:164):(previous?326:258),compare?52:62,ink);
    const mark=fresh.find(it=>it.k===current.target);
    const {x,y,size,width}=mark;
    const pen=text(group,'path',0,0,'',0,'none');
    const rx=width/2+10, ry=size*.69;
    const mid=y-size*.34;
    let path='';
    switch(current.effect){
      case 'circle':
        path='M'+(x+4)+' '+(mid-ry)+'a'+rx+' '+ry+' 0 1 0 .1 0l-12 2'; break;
      case 'strike':
        path='M'+(x-rx)+' '+(mid+10)+'l'+2*rx+' -20';break;
      case 'highlight':
        path='M'+(x-rx+size*.35)+' '+mid+'h'+(2*rx-size*.70);break;
      case 'underline':
        path='M'+(x-rx)+' '+(y+13)+'q'+rx+' -5 '+(2*rx)+' 0';break;
    }
    const high=current.effect==='highlight';
    for(const [k,v] of Object.entries({d:path,stroke:high?'#f1ca56':rust,
      'stroke-width':high?size*.8:4,'stroke-linecap':'round',
      pathLength:1,'stroke-dasharray':'1 1',opacity:high ? .48 : 1}))pen.setAttribute(k,v);
    if(high)group.insertBefore(pen,fresh[0].node);
    if(path)mark.node.setAttribute('fill',green);
    const hint=previous?'对照上一步，看看哪些量变了':'先看题目中给出的量';
    tag(hint,417,'#547977');
    svg.math=model={id,fresh,old,pen,bars:compare?quantityBars(group,lesson.bars,current.ids,mark.k):null};
  }
  for(const it of model.fresh){
    const from=model.old.find(o=>o.k===it.k);
    it.node.setAttribute('opacity',from?move:ease((move-.12)/.88));
    it.node.setAttribute('x',from?it.x*move+from.x*(1-move):it.x);
    it.node.setAttribute('y',from?it.y*move+from.y*(1-move):it.y);
    it.node.setAttribute('font-size',from?it.size*move+from.size*(1-move):it.size);
  }
  model.pen.setAttribute('stroke-dashoffset',1-draw);
  if(model.bars)model.bars(draw);
}
