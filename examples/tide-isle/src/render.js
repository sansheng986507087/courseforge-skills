import * as T from 'three';
import {glow} from './glow.js';
import vertexShader from './mini.vert.glsl';
import fragmentShader from './mini.frag.glsl';
import seaVert from './sea.vert.glsl';
import seaFrag from './sea.frag.glsl';
const V=T.Vector3,M=T.Matrix4;
function texture(){
 let n=673877;
 const bytes=new Uint8Array(256*256*4);
 for(let i=0;i<bytes.length;i++)bytes[i]=((n=(1664525*n+1013904223)>>>0)>>>24);
 const t=new T.DataTexture(bytes,256,256,T.RGBAFormat);
 t.magFilter=t.minFilter=T.LinearFilter;
 t.wrapS=t.wrapT=T.RepeatWrapping;t.needsUpdate=true;return t
}
export function webgl(canvas,context){
 const renderer=new T.WebGLRenderer({canvas,context,antialias:true,alpha:false,powerPreference:'high-performance'});
 renderer.autoClear=false;renderer.info.autoReset=false;
 const sun=new V(-.633,1.,.795).normalize();
 const shadowCam=new T.OrthographicCamera(-10,10,10,-10,.5,54);
 shadowCam.position.copy(sun).multiplyScalar(26).add(new V(0,3,0));shadowCam.lookAt(0,3,0);shadowCam.updateMatrixWorld();
 const shadowVP=new M().multiplyMatrices(shadowCam.projectionMatrix,shadowCam.matrixWorldInverse);
 const ss=2048,depth=new T.DepthTexture(ss,ss,T.UnsignedIntType);
 depth.compareFunction=T.LessEqualCompare;depth.magFilter=depth.minFilter=T.LinearFilter;
 const shadow=new T.WebGLRenderTarget(ss,ss,{depthTexture:depth});
 const mirror=new T.WebGLRenderTarget(8,8,{depthBuffer:true,minFilter:T.LinearFilter,magFilter:T.LinearFilter});
 const mirrorCam=new T.Camera(),flipY=new M().makeScale(1,-1,1),flipX=new M().makeScale(-1,1,1);
 mirrorCam.matrixAutoUpdate=false;
 const uni={};
 for(const [key,value] of Object.entries({
  uTime:0,uNight:0,uHot:0,uHorizon:0,uMirror:0,uMap:0,uQuiet:0,uReflect:1,uSun:sun,uLens:new V(),uAim:new V(),
  uNoise:texture(),uShadow:depth,uSunMatrix:shadowVP,uTexel:1.11/ss,
  uReflection:mirror.texture,uReflVP:new M(),uUnproject:new M()
 }))uni[key]={value};
 const material=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms:uni});
 const ground=new T.Scene(),quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
  vertexShader:seaVert,fragmentShader:seaFrag,uniforms:uni,depthFunc:T.LessEqualDepth,depthWrite:false
 }));
 quad.frustumCulled=false;ground.add(quad);
 const flat=new T.MeshBasicMaterial({colorWrite:false});
 let model,lights,prevS=-1e3,prevE=-1,w=0,h=0,lastNight=-1;
 function size(width,height,ratio=1){
  w=Math.max(1,Math.round(width*ratio));h=Math.max(1,Math.round(height*ratio));
  renderer.setSize(w,h,false);mirror.setSize(Math.ceil(w*.49),Math.ceil(h*.49));
 }
 function use(scene){
  model=scene;lights=glow(model,uni);
  for(const o of model.pick)o.onBeforeRender=(r,s,c,geo,mat)=>{
   if(mat!==material)return;
   const kind=o.userData.mover==='air'?2:o.userData.partId==='horizon'?1:0;
   if(uni.uHorizon.value!==kind){uni.uHorizon.value=kind;material.uniformsNeedUpdate=true}
   const value=o.userData.partId===model.hot?1:0;
   if(uni.uHot.value!==value){uni.uHot.value=value;material.uniformsNeedUpdate=true}
  };
 }
 function render(cam,{t,night=0,explode=0,map=0,selected='',quiet=0,precise=false}){
  const {world}=model;model.hot=selected;
  renderer.info.reset();
  uni.uTime.value=t;uni.uNight.value=night;uni.uMap.value=map;uni.uQuiet.value=quiet;
  uni.uLens.value.copy(model.layers.get('light').position);uni.uLens.value.y+=4.28;
  uni.uAim.value.set(Math.sin(t*.62+1.645),-.135,Math.cos(t*.62+1.645)).normalize();
  uni.uUnproject.value.multiplyMatrices(cam.matrixWorld,cam.projectionMatrixInverse);
  // Rebuild the light map when a building or train moves, never on camera orbit alone.
  if((Math.abs(t-prevS)>.09||explode!==prevE||night!==lastNight||precise)&&night<.997){
   world.overrideMaterial=flat;
   renderer.setRenderTarget(shadow);renderer.clear();
   renderer.render(world,shadowCam);
   world.overrideMaterial=null;prevS=t;prevE=explode;lastNight=night;
  }
  if(night>.001)lights.update();
  const reflect=map<.96&&cam.position.y>.05;
  uni.uReflect.value=reflect?1:0;
  if(reflect){
   mirrorCam.projectionMatrix.copy(cam.projectionMatrix);mirrorCam.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
   mirrorCam.matrix.multiplyMatrices(flipY,cam.matrixWorld).multiply(flipX);
   mirrorCam.matrixWorldNeedsUpdate=true;mirrorCam.updateMatrixWorld(true);
   uni.uReflVP.value.multiplyMatrices(mirrorCam.projectionMatrix,mirrorCam.matrixWorldInverse);
   renderer.setRenderTarget(mirror);renderer.setClearColor(0,0);renderer.clear();
   uni.uMirror.value=1;renderer.render(world,mirrorCam);if(night>.001)renderer.render(lights.scene,mirrorCam);uni.uMirror.value=0;
  }
  renderer.setRenderTarget(null);renderer.setClearColor(0x94dfff,1);renderer.clear();
  renderer.render(world,cam);renderer.render(ground,cam);
  if(night>.001)renderer.render(lights.scene,cam);
 }
 return {renderer,material,use,render,size,uni,kind:'webgl2'};
}
