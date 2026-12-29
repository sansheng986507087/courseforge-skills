import * as T from 'three';
import {observation,result} from './tasks.js';
const ray=new T.Raycaster(),dir=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3();
const eye=new T.Vector3();
export function overlay(s,model,cam){
 const pin=document.getElementById('pin'),lines=document.getElementById('rays');
 const zoomed=p=>p.z<1&&p.z> -1&&Math.abs(p.x)<1&&Math.abs(p.y)<1;
 function screen(id){
  const p=model.center(id).project(cam);
  return {x:(p.x*.5+.5)*innerWidth,y:(.5-.5*p.y)*innerHeight,visible:zoomed(p)}
 }
 function pickAt(x,y){
  a.set(2*x/innerWidth-1,1-2*y/innerHeight,-1).unproject(cam);
  b.set(2*x/innerWidth-1,1-2*y/innerHeight,1).unproject(cam);
  dir.subVectors(b,a).normalize();ray.set(a,dir);
  // Only geometry in front of the water surface can win the hit.
  ray.far=dir.y<-.000001?a.y/-dir.y+.001:300;
  const objects=model.pick.filter(o=>o.visible&&!o.userData.culled&&(o.userData.partId!=='horizon'||model.layers.get('horizon').visible));
  for(const hit of ray.intersectObjects(objects,false)){
   const d=hit.object.userData;
   if(hit.point.y<-.01)continue;
   if(d.partId==='horizon'&&-eye.copy(hit.point).applyMatrix4(cam.matrixWorldInverse).z<(d.mover==='air'?10.5:4.48))continue;
   if(d.mover==='steam')return 'train';
   if(d.partId==='rail'&&d.mover)return 'train';
   return d.partId
  }
  return ''
 }
 function circle(p,letter,color='#fdc732'){
  const {x,y}=p;
  return '<circle cx="'+x+'" cy="'+y+'" r="12" stroke="#153b59" fill="'+color+'" stroke-width="2.5"/><text x="'+x+'" y="'+(y+4.7)+'" text-anchor="middle" font-size="14" font-weight="900" fill="#14314a">'+letter+'</text>'
 }
 function line(p,q,col,width,dash=''){
  return '<line x1="'+p.x+'" y1="'+p.y+'" x2="'+q.x+'" y2="'+q.y+'" stroke="'+col+'" stroke-width="'+width+'" stroke-linecap="round" stroke-dasharray="'+dash+'"/>'
 }
 function tag(p,txt,w){
  return '<g transform="translate('+p.x+','+p.y+')"><rect x="'+(-w/2)+'" y="-14" width="'+w+'" height="28" rx="10" fill="#133654" stroke="#fff" stroke-width="1.4"/><text y="5" fill="#fff" font-size="14" text-anchor="middle" font-weight="750">'+txt+'</text></g>'
 }
 function paint(){
  const o=observation(s.lab),p=screen(o.from),q=screen(o.to);
  if(!p.visible||!q.visible){lines.innerHTML='';lines.dataset.signature='';return}
  const half=(x,y)=>({x:(x.x+y.x)/2,y:(x.y+y.y)/2});
  let shape='';
  if(o.flat===0){
   shape=tag({x:p.x,y:p.y-47},o.kind==='alignment'?'A · B 重合':'A 在前 · B 在后',o.kind==='alignment'?94:124);
   shape+=line(p,{x:p.x,y:p.y-33},'#fff',2.5);
   shape+='<circle cx="'+p.x+'" cy="'+p.y+'" r="18" fill="#147995" stroke="white" stroke-width="2"/>'+circle(p,'A')
  }else{
   const mid=half(p,q);
   if(o.u&&o.v){
    const k={x:q.x,y:p.y};
    shape+=line(p,k,'#fff',5)+line(k,q,'#fff',5)+line(p,k,'#124562',3,'5,6')+line(k,q,'#124562',3,'5,6');
    shape+=tag({...half(k,p),y:p.y+19},o.u+' 格',51)+tag({...half(q,k),x:q.x+35},o.v+' 格',51);
   }
   shape+=line(p,q,'#163854',8)+line(p,q,'#ffd14b',4);
   shape+=circle(p,'A')+circle(q,'B','#b3fff3');
   shape+=tag({x:mid.x-(o.v?19:0),y:mid.y-(!o.v?20:9)},o.flat+' 格',53);
  }
  if(lines.dataset.signature!==shape){
   lines.dataset.signature=shape;lines.innerHTML=shape
  }
 }
 let visible=false,lastID='',lastX=0,lastY=0,lastT=-1e3;
 function update(force=false){
  const measure=result(s);
  if(measure)paint();
  else if(lines.childNodes.length){lines.replaceChildren();lines.dataset.signature=''}
  if(!s.selected||s.touring||measure){pin.hidden=true;lastID='';return}
  const p=screen(s.selected);
  const t=performance.now();
  if(force||s.selected!==lastID||Math.abs(p.x-lastX)+Math.abs(p.y-lastY)>10||t-lastT>146){
   visible=p.visible&&pickAt(p.x,p.y)===s.selected;
   lastID=s.selected;lastX=p.x;lastY=p.y;lastT=t
  }
  const blocked=document.getElementById('blocked');
  if(blocked){
   blocked.hidden=visible;
   if(!visible){
    const caption=p.visible?'中心被挡住了，转动小岛或拆开看。':'建筑在画面外，缩小或回到原视角。';
    if(blocked.textContent!==caption)blocked.textContent=caption
   }
  }
  pin.hidden=!!s.focus||!visible||p.y<89||p.x<51||p.x>innerWidth-51||s.busy||s.book;
  if(!pin.hidden)pin.style.transform='translate('+p.x.toFixed(2)+'px,'+p.y.toFixed(2)+'px) translate(-50%,calc(-100% - 34px))';
 }
 return {screen,pickAt,update}
}
