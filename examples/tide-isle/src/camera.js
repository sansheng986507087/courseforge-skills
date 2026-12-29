import * as T from 'three';
import {trainPose} from './rail.js';
import spec from './work.json';
const D=Math.PI/180;
export const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
export const lerp=(a,b,t)=>a+(b-a)*t;
export const ease=x=>clamp(x)**2*(3-2*clamp(x));
export const wrap=(a,b)=>a+T.MathUtils.euclideanModulo(b-a+180,360)-180;
export const duration=34;
export function pose(yaw,pitch,r,h,at=[0,2.47,0],map=0,shiftX=0,shiftY=0){
 return {yaw,pitch,r,h,at,map,shiftX,shiftY}
}
export function between(a,b,t,arc=0){
 const angle=wrap(a.yaw,b.yaw);
 const u=clamp(t),ramp=Math.sin(Math.PI*u)*arc;
 return pose(lerp(a.yaw,angle,u),lerp(a.pitch,b.pitch,u)+ramp,
  lerp(a.r,b.r,u)+ramp*.22,lerp(a.h,b.h,u)+ramp*.15,a.at.map((v,i)=>lerp(v,b.at[i],u)),
  lerp(a.map,b.map,u),lerp(a.shiftX,b.shiftX,u),lerp(a.shiftY,b.shiftY,u))
}
export function preset(key,box,expanded=0){
 const {ar,sx,sy,mobile}=box;
 const [yaw,pitch]=({front:[0,0],right:[90,0],top:[0,90],back:[180,0],home:[-spec.view.yaw,spec.view.pitch]})[key]||[-spec.view.yaw,spec.view.pitch];
 const map=key!=='home',top=key==='top';
 let h=map?Math.max(top?17.8:11.76,18.95/ar):Math.max(15.67,(mobile?18.96:20.31)/ar);
 if(mobile)h=Math.max(h,(map?(top?14.43:8.24):13.88)/(box.safeH||1));
 const y=map?(top?0:3.68+expanded*1.27):2.47+expanded*1.52;
 return pose(yaw,pitch+(mobile&&!map?6.7:0)+(map?0:expanded*4),map?26:20.4,h*(1+expanded*(top?.105:.103)),[0,y,0],+map,sx,sy)
}
export function detail(key,model,box){
 const {ar,sx,sy}=box,base=model.layers.get(key).position;
 const [pitch,yaw,h,y]=({
  library:[12,21,4.49,1.49],post:[22,17,3.91,1.37],bakery:[15,-25,4.27,1.42],
  tower:[14,-41,7.39,2.86],mill:[12,23,4.99,1.73],light:[14,58,7.06,2.55]
 })[key];
 // For the post office, approach down the street rather than through the library.
 const fit=box.mobile?.948/(box.safeH||.48):1;
 if(key==='post')return pose(3.6,32,2.73,Math.max(4.76*fit,3.94/ar),[base.x,base.y+1.46,base.z],0,sx,sy);
 return pose(yaw,pitch,h*1.27,Math.max(h*fit,Math.min(h*1.81,3.77/ar)),[base.x,base.y+y,base.z],0,sx,sy);
}
// A projective camera with exact parallel endpoints. A screen-space pan leaves
// the model origin and all of the points used for the exercises untouched.
export function pointCamera(cam,p,ar){
 const {pitch,yaw,h,r,map,at,shiftX,shiftY}=p;
 cam.quaternion.setFromEuler(new T.Euler(-pitch*D,yaw*D,0,'YXZ'));
 cam.position.set(0,0,r).applyQuaternion(cam.quaternion).add(new T.Vector3(...at));
 const n=.069,f=240,g=(1-map)/r,j=map,A=-((f+n)*g+2*j)/(f-n),B=A*n-(g*n+j);
 cam.projectionMatrix.set(2/(h*ar),0,-g*shiftX,j*shiftX,
  0,2/h,-g*shiftY,j*shiftY,0,0,A,B,0,0,-g,j);
 cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
 cam.matrixWorldNeedsUpdate=true;cam.updateMatrixWorld(true);
}
function targetShot(yaw,pitch,r,h,at,ar,minW=5){
 return pose(yaw,pitch,r,Math.max(h,minW/ar),at)
}
export function trainShot(t,phase,ar){
 const k=clamp(phase),p=trainPose(t-lerp(.68,1.31,k));
 const alpha=Math.atan2(p.x,p.z)/D;
 return targetShot(alpha+lerp(51,9,k),lerp(7,16,k),lerp(5.15,6.03,k),lerp(3.39,3.93,k),
 [p.x,lerp(1.949,1.72,k),p.z],ar,lerp(3.94,5.42,k))
}
const segment=(t,a,b)=>ease((t-a)/(b-a));
export function tourShot(begin,t,initial,ar){
 const time=begin+t;
 const engine=trainShot(time,ease((t-2.85)/5.8),ar);
 if(t<3.1){
  // Solve the initial turn against the final yaw, so crossing 180 degrees
  // cannot switch the orbit direction in the middle of a shot.
  const head=trainShot(begin+3.1,0,ar);
  const dest=wrap(initial.yaw,head.yaw);
  const diff=wrap(head.yaw,engine.yaw)-head.yaw;
  const f=segment(t,0,3.1);
  const p=between(initial,engine,f,Math.min(16,Math.abs(dest-initial.yaw)*.147));
  p.yaw=lerp(initial.yaw,dest+diff,f);
  return p
 }
 if(t<7.7)return engine;
 const aerial=targetShot(43,52,18.3,16.35,[0,2.98,0],ar,20.26);
 if(t<13.93){
  const f=segment(t,7.7,13.93),p=between(engine,aerial,f,9.5);
  const prev=trainShot(begin+9.7,1,ar);
  const start=wrap(prev.yaw,engine.yaw),end=wrap(prev.yaw,aerial.yaw);
  p.yaw=lerp(start,end,f);return p
 }
 const mill=targetShot(lerp(33,12,segment(t,13,20)),12,6.09,4.54,[3,3.51,1.7],ar,4.72);
 if(t<18)return between(aerial,mill,segment(t,13.93,18));
 if(t<19.62)return mill;
 const lighthouse=targetShot(lerp(79,108,segment(t,19.62,26.98)),8.5,6.74,4.76,[3.62,5.81,-2.18],ar,4.97);
 if(t<23.64)return between(mill,lighthouse,segment(t,19.62,23.64),9.3);
 if(t<25.82)return lighthouse;
 const midnight=targetShot(lerp(27,17,segment(t,26,33.1)),10,19.85,14.95,[0,2.687,0],ar,19.35);
 if(t<30.45)return between(lighthouse,midnight,segment(t,25.82,30.45),7);
 if(t<31.4)return midnight;
 return between(midnight,initial,segment(t,31.4,duration))
}
export function sunPhase(night,t){
 return lerp(lerp(night,0,segment(t,7.3,12.9)),lerp(1,night,segment(t,30.86,34)),segment(t,19.07,24.1))
}
