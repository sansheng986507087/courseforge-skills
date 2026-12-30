// u、v 分别沿底边和垂线，单位为半条底边的百分之一。
function drawBisector(svg,step,p,probe,lesson){
  const {distance,angle,unit,doc,play}=lesson;
  const ink='#173e46',green='#08796d',rust='#bb512c';
  const r=angle*Math.PI/180,c=Math.cos(r),s=Math.sin(r),k=1.85;
  const toXY=([u,v])=>[400+k*(c*u-s*v),218-k*(s*u+c*v)];
  const frame=play[step],prev=play[Math.max(0,step-1)];
  const f=clamp((p-.06)/.66,0,1),mix=f*f*(3-2*f);
  const point=frame.point.map((v,i)=>prev.point[i]+(v-prev.point[i])*mix);
  const [x,y]=probe?[probe.x,probe.y]:toXY(point);
  const A=toXY([-100,0]),B=toXY([100,0]),M=toXY([0,0]),P=[x,y];
  const length=Q=>Math.hypot(Q[0]-x,Q[1]-y);
  const dist=Q=>length(Q)*distance/(200*k);
  const da=dist(A),db=dist(B),equal=Math.abs(da-db)<1e-8;
  const fmt=n=>Number(n.toFixed(2))+unit;
  const show=id=>frame.ids.includes(id);
  let g=svg.geometry;
  if(!g||g.lesson!==lesson||!svg.contains(g.point)){
    svg.replaceChildren();
    const node=(type,attrs,parent=svg)=>{
      const element=document.createElementNS('http://www.w3.org/2000/svg',type);
      for(const [k,v] of Object.entries(attrs))element.setAttribute(k,v);
      parent.appendChild(element);return element;
    };
    const mark=(X,Y,color,w=4)=>node('line',{x1:X[0],y1:X[1],x2:Y[0],y2:Y[1],stroke:color,'stroke-width':w,'stroke-linecap':'round'});
    const label=(value,xx,yy,color=ink,size=26)=>
      Object.assign(node('text',{x:xx,y:yy,'font-size':size,fill:color,'font-weight':650,
        'text-anchor':'middle',stroke:'#fffef9','stroke-width':6,'paint-order':'stroke'}),{textContent:value});
    const base=mark(A,B,ink),normal=mark(toXY([0,-84]),toXY([0,84]),green,3);
    normal.setAttribute('stroke-dasharray','7 7');
    const square=node('path',{d:'M'+toXY([0,10])+'L'+toXY([10,10])+'L'+toXY([10,0]),
      fill:'none',stroke:green,'stroke-width':3});
    const links=[mark(A,P,green),mark(B,P,rust)];
    const fixed=[A,B,M].map(([xx,yy],index)=>{
      const key='ABM'[index],dx=[-30,30,0][index];
      const dot=node('circle',{cx:xx,cy:yy,r:8,fill:ink,stroke:'white','stroke-width':2});
      return {dot,tag:label(doc[key],xx+dx,yy+(dx===0?37:9)),xx,yy,key};
    });
    label(doc.A+doc.B+' = '+fmt(distance),400,38);
    const left=label('',197,428,green),right=label('',603,428,rust);
    const relation=label('',400,428);
    const name=label(doc.P,0,0,green);
    const marker=node('g',{id:'moving-point'});
    node('circle',{r:34,fill:'transparent','pointer-events':'all'},marker);
    node('circle',{r:20,fill:'#79dac0',opacity:.32},marker);
    node('circle',{r:11,fill:green,stroke:'white','stroke-width':3},marker);
    svg.geometry=g={lesson,base,normal,square,links,fixed,left,right,relation,name,point:marker};
  }
  const attr=(el,key,v)=>el.setAttribute(key,v);
  const toggle=(el,visible)=>attr(el,'opacity',visible?1:0);
  const leader=show('normal'),base=show('base');
  toggle(g.base,base);toggle(g.normal,leader);toggle(g.square,base&&leader);
  for(const link of g.links){
    attr(link,'x2',x);attr(link,'y2',y);toggle(link,show('radii'));
  }
  for(const item of g.fixed){
    const visible=item.key!=='M'||show('midpoint');
    toggle(item.dot,visible);toggle(item.tag,visible);
  }
  let pointName=doc.P;
  const overlap=g.fixed.find(t=>(t.key!=='M'||show('midpoint'))&&length([t.xx,t.yy])<20);
  if(overlap){
    toggle(overlap.tag,false);pointName+=' = '+doc[overlap.key];
    if(length([overlap.xx,overlap.yy])>1e-5)pointName=doc.P;
  }
  const textDir=(y<117||y<218&&y>184)?1:-1;
  attr(g.name,'x',x+((x<400||overlap)?44:-44));
  attr(g.name,'y',y+textDir*28+8);
  g.name.textContent=pointName;
  attr(g.point,'transform','translate('+x+' '+y+')');
  attr(g.point,'data-equal',equal);
  for(const el of [g.left,g.right,g.relation])toggle(el,show('radii'));
  g.left.textContent=doc.A+doc.P+' '+fmt(da);
  g.right.textContent=doc.B+doc.P+' '+fmt(db);
  for(const el of [g.left,g.right])attr(el,'font-size',Math.min(26,Math.floor(450/el.textContent.length)));
  g.relation.textContent=equal?'=':da>db?'＞':'＜';
  svg.projectPoint=(xx,yy,mode)=>{
    let dx=clamp(xx,86,714)-400,dy=clamp(yy,82,354)-218;
    const along=dx*c-dy*s;
    if(mode==='force'||(mode==='auto'&&Math.abs(along)<10)){
      const perp=clamp(dx*s+dy*c,-138,138);
      dx=perp*s;dy=perp*c;
    }
    return {x:400+dx,y:218+dy};
  };
}
function bindGeometry(svg,move){
  const local=e=>new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  const origin=()=>svg.querySelector('#moving-point').transform.baseVal.consolidate().matrix;
  svg.addEventListener('pointerdown',e=>{
    if(drag||!svg.classList.contains('draggable')||!e.target.closest('#moving-point')||e.button!==0)return;
    e.preventDefault();halt();const pt=local(e),pos=origin();
    drag={id:e.pointerId,dx:pos.e-pt.x,dy:pos.f-pt.y};
    svg.setPointerCapture(e.pointerId);svg.classList.add('dragging');
  });
  svg.addEventListener('pointermove',e=>{
    if(!drag||e.pointerId!==drag.id||!svg.classList.contains('draggable'))return;
    const pt=local(e);move(svg.projectPoint(pt.x+drag.dx,pt.y+drag.dy,'auto'));
  });
  svg.onlostpointercapture=()=>{drag=null;svg.classList.remove('dragging')};
  svg.onkeydown=e=>{
    const dirs={ArrowUp:[0,-16],ArrowDown:[0,16],ArrowLeft:[-16,0],ArrowRight:[16,0]};
    if(!svg.classList.contains('draggable')||!Object.hasOwnProperty.call(dirs,e.key))return;
    e.preventDefault();const pos=origin(),d=dirs[e.key];
    move(svg.projectPoint(pos.e+d[0],pos.f+d[1],'free'));
  };
  $('snap').onclick=()=>{if(probe)move(svg.projectPoint(probe.x,probe.y,'force'))};
}
