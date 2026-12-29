const {sin,cos,PI}=Math;
export function marine(node,t){
 const d=node.userData;
 switch(d.mover){
 case 'boat':{
  const a=d.a+t*d.speed,rate=Math.sign(d.speed);
  node.position.set(d.r*1.083*sin(a),.018+.023*cos(1.42*t+d.a),d.r*.957*cos(a));
  node.rotation.set(.026*sin(t*1.71+d.a),Math.atan2(1.083*cos(a)*rate,-.957*sin(a)*rate),.057*cos(t*1.3+d.a),'YXZ');
  return true
 }
 case 'air':
  node.position.set(d.x+.65*sin(.115*t+d.a),d.y+.24*cos(.423*t+d.a),d.z+.86*sin(.13*t));
  node.rotation.set(.034*sin(.33*t+d.a),d.a+.05*t,.041*cos(.29*t+d.a));return true
 case 'gull':{
  const a=d.a+t*.094;
  node.position.set(d.r*sin(a),d.y+.31*sin(1.147*t+d.a*4.)+.42*cos(a*4),d.r*cos(a));
  node.rotation.set(.081*sin(t*1.741+d.a),a+PI/2,.199*sin(.39*t+d.a),'YXZ');return true
 }
 case 'wing':
  node.rotation.z=d.side*(.092+.46*sin(6.78*t+d.a*21.)*(.55+.45*cos(1.65*t+d.a*1.8)));return true
 }
 return false
}
