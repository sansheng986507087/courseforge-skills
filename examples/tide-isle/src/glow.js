import * as T from 'three';
// Match each warm halo to its lamp or pane, even when the train or a landmark moves.
// The flares are depth-tested, so a wall between the lamp and viewer hides its glow.
const vs=`
 attribute vec3 spot;
 attribute vec3 rad;
 attribute vec3 hue;
 varying vec2 vPos;
 varying vec3 vTint;
 uniform float uNight;
 void main(){
  vec4 p=viewMatrix*vec4(spot,1.);
  float shift=min(rad.x,max(0.,-p.z-.08));
  p.xyz+=normalize(-p.xyz+vec3(.0001))*shift;
  p.xy+=position.xy*rad.y;
  gl_Position=projectionMatrix*p;
  vTint=hue*rad.z*uNight;
  vPos=position.xy;
 }`;
const fs=`
 varying vec2 vPos;
 varying vec3 vTint;
 void main(){
  float r=length(vPos);
  float halo=exp(-r*6.7)+.114*exp(-r*r*3.9);
  float center=exp(-r*r*231.);
  vec3 col=vTint*(halo+.39*center)*(1.-smoothstep(.68,1.,r));
  gl_FragColor=vec4(col,1.);
 }`;
const coneFrag=`
 uniform vec3 uLens,uAim;
 uniform float uNight;
 varying vec3 vP;
 void main(){
  vec3 v=normalize(cameraPosition-vP),axis=uAim;
  vec3 q=vP-uLens;
  float x=dot(q,axis);
  vec3 later=cross(axis,v);
  float r=abs(dot(q,later))/((.298+.133*x)*max(.0001,length(later)));
  float m=(1.-smoothstep(.064,1.,r))*(1.-smoothstep(1.2,15.,x))*(.93+.07*sin(x*2.));
  float eye=smoothstep(.012,.39,length(later));
  float a=mix(.115,.37,eye)*m;
  vec3 result=vec3(.99,.79,.437)*a*uNight;
  gl_FragColor=vec4(result,1.);
 }`;
function lights(model){
 const list=[];
 for(const node of model.pick){
  const g=node.geometry,cells=new Map(),pos=g.attributes.position,tag=g.attributes.kind;
  if(node.userData.partId==='horizon')continue;
  for(let i=0;i<pos.count;i++){
   const k=tag.getX(i);if(k!==5&&k!==4)continue;
   const p=new T.Vector3().fromBufferAttribute(pos,i);
   const cellSize=k===4?.6:.43;
   let cell;
   for(const box of cells.values())if(box.k===k&&box.first.distanceToSquared(p)<cellSize*cellSize){cell=box;break}
   if(!cell){
    cell={first:p,k,bounds:new T.Box3()};cells.set(i,cell)
   }
   cell.bounds.expandByPoint(p)
  }
  for(const cell of cells.values()){
   const local=cell.bounds.getCenter(new T.Vector3());
   const size=cell.bounds.getSize(new T.Vector3()),r=Math.max(.048,size.length()*.48);
   const lamp=cell.k===5;
   if(node.userData.partId==='light'&&Math.abs(local.y-4.28)<.4&&lamp)continue;
   const bright=node.userData.partId==='rail'&&node.userData.mover==='train'&&local.z>.71&&lamp;
   const rad=bright?[.145,1.337,1.02]:lamp?[r*.95,.39+r*2.7,.647]:[Math.min(.094,r*.35),.39+1.7*r,.12];
   list.push({node,local,rad,hue:lamp?[1,.554,.155]:[1,.434,.078]})
  }
 }
 list.push({node:model.layers.get('light'),local:new T.Vector3(0,4.28,0),rad:[.48,2.37,1.085],hue:[1,.699,.236]});
 return list
}
export function glow(model,uni){
 const scene=new T.Scene(),list=lights(model);
 const point=new T.Vector3(),count=list.length;
 const quad=new T.PlaneGeometry(2,2);
 const geo=new T.InstancedBufferGeometry();geo.setIndex(quad.index);geo.setAttribute('position',quad.attributes.position);
 const spots=new T.InstancedBufferAttribute(new Float32Array(3*count),3);
 spots.setUsage(T.DynamicDrawUsage);geo.setAttribute('spot',spots);
 for(const prop of ['hue','rad']){
  geo.setAttribute(prop,new T.InstancedBufferAttribute(new Float32Array(list.flatMap(l=>l[prop])),3))
 }
 geo.instanceCount=count;
 const glow=new T.Mesh(geo,new T.ShaderMaterial({vertexShader:vs,fragmentShader:fs,
  uniforms:uni,transparent:true,depthWrite:false,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor
 }));
 glow.frustumCulled=false;
 scene.add(glow);
 const geoCone=new T.CylinderGeometry(2.294,.298,15,44,1,true);
 geoCone.translate(0,7.5,0);geoCone.rotateX(Math.PI/2);
 const beam=new T.Mesh(geoCone,new T.ShaderMaterial({
  vertexShader:'varying vec3 vP;void main(){vec4 p=modelMatrix*vec4(position,1.);vP=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
  fragmentShader:coneFrag,uniforms:uni,transparent:true,depthWrite:false,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor
 }));
 scene.add(beam);
 const axis=new T.Vector3(0,0,1);
 function update(){
  for(let i=0;i<count;i++){
   const l=list[i];
   point.copy(l.local).applyMatrix4(l.node.matrixWorld);
   spots.setXYZ(i,point.x,point.y,point.z);
  }
  spots.needsUpdate=true;
  beam.position.copy(uni.uLens.value);beam.quaternion.setFromUnitVectors(axis,uni.uAim.value);
  beam.visible=uni.uMap.value<.75
 }
 return {scene,update,count}
}
