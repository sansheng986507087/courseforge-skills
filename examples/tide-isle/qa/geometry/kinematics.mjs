import {T,model,spec,entries,cam,v,shots,at,dir,id,trainPose,frame,output,rnd} from './runtime.mjs';
const movers=kind=>model.movers.filter(o=>o.userData.mover===kind),period=2*Math.PI/.18;
const cars=movers('train'),wheels=movers('axle'),rods=movers('rod'),hour=movers('hour'),minute=movers('minute'),wind=movers('wind')[0];
const tangent=q=>v(q.z*7.62/6.36,0,-q.x*6.36/7.62).normalize(),side=q=>v(-q.x/(7.62*7.62),0,-q.z/(6.36*6.36)).normalize();
const stats={samples:0,minTrainTangentDot:1,minTrainMotionDot:1,minAxleNormalDot:1,minWindNormalDot:1,minHandNormalDot:1,minHandVectorDot:1,maxTrackResidual:0,maxAxleTrackResidual:0,maxRodError:0,maxWindCenterError:0,maxDialAxisError:0,maxTrainStepAngle:0,maxRevisitMatrixError:0};
const lower=(k,x)=>stats[k]=Math.min(stats[k],x),upper=(k,x)=>stats[k]=Math.max(stats[k],x);
const residual=(point,y)=>Math.max(Math.abs((point.x/7.62)**2+(point.z/6.36)**2-1),Math.abs(point.y-y));
const sides=hour.map(o=>at(o).sub(at(model.layers.get('tower'))).setY(0).normalize()),fractions=[0,.125,.5,.825,1,0];
const rows=[];
for(let k=0;k<=768;k++){
 const t=period*3*k/768;
 const exp=(k%9)/8;
 frame(t-.0004,exp);const pre=cars.map(at);frame(t+.0004,exp);const post=cars.map(at);frame(t,exp);
 const row={t:rnd(t),err:0,dot:1,carYaw:[]};
 stats.samples++;
 for(const [i,c] of cars.entries()){
   const q=at(c),f=dir(c),u=tangent(q),delta=post[i].sub(pre[i]).normalize();
   lower('minTrainTangentDot',f.dot(u));lower('minTrainMotionDot',f.dot(delta));
   upper('maxTrackResidual',residual(q,1.24));
   row.err=Math.max(row.err,residual(q,1.24));row.dot=Math.min(row.dot,f.dot(u));row.carYaw.push(Math.atan2(f.x,f.z));
   if(k)upper('maxTrainStepAngle',Math.abs(Math.atan2(Math.sin(row.carYaw[i]-rows[k-1].carYaw[i]),Math.cos(row.carYaw[i]-rows[k-1].carYaw[i])))*180/Math.PI)
 }
 rows.push(row);
 for(const wheel of wheels){
    const p=at(wheel);upper('maxAxleTrackResidual',residual(p,1.24+wheel.userData.r));
    lower('minAxleNormalDot',dir(wheel,1,0,0).dot(side(p)))
 }
 for(const rod of rods)for(let n=0;n<2;n++){
   const contact=v(0,0,(2*n-1)*.205).applyMatrix4(rod.matrixWorld);
   const pin=v(rod.userData.side*.409,.074,0).applyMatrix4(wheels[n].matrixWorld);
   upper('maxRodError',pin.distanceTo(contact));
 }
 const windAxis=at(wind).sub(at(model.layers.get('mill')));
 upper('maxWindCenterError',windAxis.distanceTo(v(0,2.05,.903)));lower('minWindNormalDot',dir(wind).z);
 for(let i=0;i<4;i++){
    const normal=sides[i],right=v(normal.z,0,-normal.x),up=v(0,1,0);
    for(const [hand,angle] of [[hour[i],(10+8/60)*Math.PI/6+t*Math.PI/21600],[minute[i],8*Math.PI/30+t*Math.PI/1800]]){
       const expected=right.clone().multiplyScalar(Math.sin(angle)).addScaledVector(up,Math.cos(angle));
       lower('minHandNormalDot',dir(hand).dot(normal));lower('minHandVectorDot',dir(hand,0,1,0).dot(expected));
       const lever=at(hand).sub(at(model.layers.get('tower')));
       const arm=lever.dot(normal);upper('maxDialAxisError',lever.addScaledVector(normal,-arm).distanceTo(v(0,2.585,0)))
    }
 }
}
const dials=hour.map((h,i)=>({normal:sides[i].toArray().map(x=>rnd(x)),hourNode:id(h),minuteNode:id(minute[i])}));
const cardinal=[[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]].map(a=>Math.min(...sides.map(n=>n.distanceTo(v(...a)))));
stats.maxCardinalError=Math.max(...cardinal);
for(const t of [0,.56,8.2,37.12,400.153,3600,43200]){
 frame(t,0);const snap=entries.map(o=>o.matrixWorld.toArray());frame(t+17.2,.762);frame(t,0);
 entries.forEach((o,i)=>o.matrixWorld.elements.forEach((x,j)=>upper('maxRevisitMatrixError',Math.abs(snap[i][j]-x))))
}
frame(0);const clock0=[...hour,...minute].map(o=>o.matrixWorld.clone());frame(43200);
const clockEndError=Math.max(...[...hour,...minute].map((o,i)=>Math.max(...o.matrixWorld.elements.map((q,k)=>Math.abs(q-clock0[i].elements[k])))));
const buildingChecks={};
for(const part of spec.parts){
 const tests=[];const root=model.layers.get(part.id);
 for(const exp of fractions){
  frame(14,exp);
  const pt=v(...part.center).addScaledVector(v(...part.explode),exp);
  const height=part.pieces[0].size[part.pieces[0].shape==='box'?1:2];
  const independent=at(root).add(v(0,height*.5,0));
  tests.push({exp,anchorError:pt.distanceTo(model.center(part.id)),heightReferenceError:pt.distanceTo(independent)})
 }
 const p=model.center(part.id),ray=new T.Raycaster(v(p.x,8,p.z),v(0,-1,0)),support=ray.intersectObject(model.layers.get('island'),false).map(h=>h.point.y);
 const nearest=support.sort((a,b)=>Math.abs(root.position.y-a)-Math.abs(root.position.y-b))[0];
 buildingChecks[part.id]={anchor:p.toArray(),base:at(root).toArray(),nominalHeight:part.pieces[0].size[part.pieces[0].shape==='box'?1:2],nearestSupport:nearest,groundGap:root.position.y-nearest,maxTransitionError:Math.max(...tests.flatMap(t=>[t.anchorError,t.heightReferenceError]))};
}
const observations=spec.observations.map(o=>{
 const a=model.center(o.from),b=model.center(o.to),axis={front:'z',right:'x',top:'y'}[o.view];
 const projected=b.clone().sub(a);projected[axis]=0;
 const measured=o.kind==='alignment'?projected.length()<1e-8:o.kind==='depth'?a[axis]===b[axis]?'same':a[axis]>b[axis]?'from':'to':a.distanceTo(b);
 return {pair:[o.from,o.to],view:o.view,kind:o.kind,expected:o.expected,measured,ok:measured===o.expected,gap:projected.length()}
});
const summary={stats,counts:{cars:cars.length,wheels:wheels.length,rods:rods.length,clocks:hour.length},dials,clockEndError,buildingChecks,observations};
const checks={
 train:cars.length===4&&stats.minTrainTangentDot>.9999999&&stats.minTrainMotionDot>.9999999&&stats.maxTrackResidual<1e-8,
 wheels:wheels.length===9&&stats.minAxleNormalDot>.9999999&&stats.maxAxleTrackResidual<1e-8,
 linkage:rods.length===2&&stats.maxRodError<1e-8,wind:stats.maxWindCenterError<1e-8&&stats.minWindNormalDot>.9999999,
 clocks:hour.length===4&&minute.length===4&&stats.maxCardinalError<1e-8&&clockEndError<1e-8&&stats.minHandNormalDot>.9999999&&stats.minHandVectorDot>.9999999&&stats.maxDialAxisError<1e-8,
 replay:stats.maxRevisitMatrixError<1e-8,
 anchors:Object.values(buildingChecks).every(o=>o.maxTransitionError<1e-8),
 observations:observations.every(o=>o.ok)
};
output('kinematics.json',{...summary,checks});console.log('samples',stats.samples,'checks',checks,'max-gap',Math.max(...Object.values(buildingChecks).map(b=>b.groundGap)));
if(!Object.values(checks).every(Boolean))process.exitCode=1;
