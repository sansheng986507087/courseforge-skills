import {spec} from './load.js';
export const names={home:'原视角',front:'正面',right:'右面',top:'俯视',back:'背面'};
export const part=id=>spec.parts.find(p=>p.id===id);
export const namesOf=id=>part(id).name;
export const views=Object.keys(names);
export const round=n=>+(Math.round(n*100)/100);
export function observation(i){
 const ob=spec.observations[i],{from,to,kind,view}=ob;
 const A=part(from),B=part(to),[x,y,z]=B.center.map((v,j)=>v-A.center[j]);
 const [u,v,depth]=({front:[x,y,z],right:[-z,y,x],top:[x,-z,y]})[view];
 const real=round(Math.hypot(x,y,z)),flat=round(Math.hypot(u,v));
 const answer=kind==='distance'?String(flat):kind==='depth'?(depth<0?'from':'to'):flat<.00001?'yes':'no';
 const caption=A.name+'和'+B.name;
 const prompt=kind==='alignment'?'从正面看，书屋和邮局的中心会重合吗？':kind==='depth'?'从正面看，哪座房子离你更近？':'在'+names[view]+'图上，面包铺和邮局的中心相隔几格？';
 const options=kind==='alignment'?[['yes','会重合'],['no','会错开']]:kind==='depth'?[['from',A.name],['to',B.name]]:['3','4','5'].map(t=>[t,t+' 格']);
 const value=kind==='alignment'?(flat===0?'两点重合':'两点分开'):kind==='depth'?(depth<0?A.name:B.name)+'在前面':names[view]+'看是 '+flat+' 格';
 return {...ob,caption,prompt,options,real,flat,answer,value,u:Math.abs(u),v:Math.abs(v)}
}
export function goal(s){
 const {view}=observation(s.lab);
 return s.view===view&&!s.exploded&&!s.busy&&!s.touring
}
export function result(s){return s.mode==='measure'&&s.checked&&!!s.prediction&&goal(s)}
export const scenes=['追上小火车','飞越岛心','掠过风车','点亮灯塔','回到海湾'];
export function act(t){return t<8?0:t<14.08?1:t<19.6?2:t<26.1?3:4}
