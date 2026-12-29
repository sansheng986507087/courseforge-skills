// Parametric key, fill, emissive response and background. A second palette
// is supplied only when changing the light helps reveal the subject.
function lighting(stage){
  const colors={sky:'#76b9ed',horizon:'#f6eee0',floor:stage.surface==='water'?'#24bbcb':'#c8dbdc',
                sun:'#ffe4be',fill:'#c3dcff',accent:'#ffca58',glow:.35,...stage.palette};
  const other={...colors,...stage.alternate};
  const sun=vector(stage.light||[-.633,1,.795]).normalize();
  const fields={Sky:'sky',Fog:'horizon',Floor:'floor',Key:'sun',Fill:'fill',Accent:'accent'};
  const ramps=Object.entries(fields).map(([key,name])=>[key,vector(rgb(colors[name])).multiplyScalar(1/255),
    vector(rgb(other[name])).multiplyScalar(1/255)]);
  function sample(t){
    const p={glow:lerp(colors.glow,other.glow,t),sun};
    for(const [name,a,b] of ramps)p[name]=a.clone().lerp(b,t);
    return p;
  }
  return {sample,sun};
}

function texture(){
 let n=673877;
 const bytes=new Uint8Array(256*256*4);
 for(let i=0;i<bytes.length;i++)bytes[i]=((n=(1664525*n+1013904223)>>>0)>>>24);
 const t=new T.DataTexture(bytes,256,256,T.RGBAFormat);
 t.magFilter=t.minFilter=T.LinearFilter;
 t.wrapS=t.wrapT=T.RepeatWrapping;t.needsUpdate=true;return t
}

// Instanced and depth-tested. Every halo stays attached to its own emitter.
const vs=`
 attribute vec3 spot;
 attribute vec3 rad;
 attribute vec3 hue;
 varying vec2 vPos;
 varying vec3 vTint;
 uniform float uGlow;
 void main(){
  vec4 p=viewMatrix*vec4(spot,1.);
  float shift=min(rad.x,max(0.,-p.z-.00001));
  p.xyz+=normalize(-p.xyz+vec3(.0001))*shift;
  p.xy+=position.xy*rad.y;
  gl_Position=projectionMatrix*p;
  vTint=hue*rad.z*uGlow;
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

function glow(model,uni){
 const scene=new T.Scene(),list=model.lamps;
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
 function update(){
  for(let i=0;i<count;i++){
   const l=list[i];
   point.copy(l.local).applyMatrix4(l.node.matrixWorld);
   spots.setXYZ(i,point.x,point.y,point.z);
  }
  spots.needsUpdate=true;
 }
 return {scene,update,count}
}


function webgl(canvas,context,model,lights){
  const {world,radius,center,unit,stage,floor}=model;
  const renderer=new T.WebGLRenderer({canvas,context,antialias:true,alpha:false});
  renderer.debug.onShaderError=()=>{
    throw Error('当前设备无法编译精细材质');
  };
  renderer.autoClear=false;
  renderer.info.autoReset=false;
  const sun=lights.sun,side=radius*1.15;
  const shadowCam=new T.OrthographicCamera(-side,side,side,-side,.01*radius,6*radius);
  shadowCam.position.copy(sun).multiplyScalar(3*radius).add(center);
  if(sun.y>.995)shadowCam.up.set(0,0,-1);
  shadowCam.lookAt(center);
  shadowCam.updateMatrixWorld();
  const shadowVP=new M().multiplyMatrices(shadowCam.projectionMatrix,shadowCam.matrixWorldInverse);
  const ss=Math.min(2048,renderer.capabilities.maxTextureSize);
  const depth=new T.DepthTexture(ss,ss,T.UnsignedIntType);
  depth.compareFunction=T.LessEqualCompare;
  depth.magFilter=depth.minFilter=T.LinearFilter;
  const shadow=new T.WebGLRenderTarget(ss,ss,{depthTexture:depth});
  const mirror=new T.WebGLRenderTarget(8,8,{depthBuffer:true,minFilter:T.LinearFilter,magFilter:T.LinearFilter});
  const mirrorCam=new T.Camera(),flipY=new M().makeScale(1,-1,1).setPosition(0,2*floor,0);
  const flipX=new M().makeScale(-1,1,1);
  mirrorCam.matrixAutoUpdate=false;
  const surface=['none','matte','mirror','water'].indexOf(stage.surface||'matte');
  const uni={};
  for(const [key,value] of Object.entries({
    uTime:0,uGlow:0,uHot:0,uMap:0,uExplode:0,uReflect:0,uSun:sun,uUnit:unit,uCenter:center,
    uBackdrop:['gradient','clouds','stars'].indexOf(stage.backdrop||'gradient'),
    uFloorY:floor,uSurface:surface,uSky:new V(),uFog:new V(),uFloor:new V(),uKey:new V(),
    uFill:new V(),uAccent:new V(),uNoise:texture(),uShadow:depth,uSunMatrix:shadowVP,
    uTexel:1.11/ss,uReflection:mirror.texture,uReflVP:new M(),uUnproject:new M()
  }))uni[key]={value};
  const material=new T.ShaderMaterial({vertexShader:shaders['model.vert'],
    fragmentShader:shaders['model.frag'],uniforms:uni});
  const ground=new T.Scene();
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    vertexShader:shaders['surface.vert'],fragmentShader:shaders['surface.frag'],
    uniforms:uni,depthFunc:T.LessEqualDepth,depthWrite:false
  }));
  quad.frustumCulled=false;ground.add(quad);
  const flat=new T.MeshBasicMaterial({colorWrite:false});
  const halos=model.lamps.length?glow(model,uni):null;
  let selected='',shadowT=-Infinity,shadowE=-1;
  for(const mesh of model.pick){
    mesh.material=material;
    mesh.onBeforeRender=(r,s,c,g,mat)=>{
      if(mat!==material)return;
      const hot=selected&&mesh.userData.id===selected?1:0;
      if(uni.uHot.value!==hot){
        uni.uHot.value=hot;material.uniformsNeedUpdate=true;
      }
    };
  }
  function size(w,h,ratio){
    const width=Math.round(w*ratio),height=Math.round(h*ratio);
    renderer.setSize(width,height,false);
    if(surface>=2)mirror.setSize(Math.ceil(width*.5),Math.ceil(height*.5));
  }
  function render(cam,state){
    const {time,map,explode,palette,precise}=state;
    selected=state.selected;
    renderer.info.reset();
    uni.uTime.value=time;
    uni.uMap.value=map;
    uni.uGlow.value=palette.glow*(1-map);
    uni.uExplode.value=explode;
    for(const name of ['Sky','Fog','Floor','Key','Fill','Accent'])uni['u'+name].value.copy(palette[name]);
    uni.uUnproject.value.multiplyMatrices(cam.matrixWorld,cam.projectionMatrixInverse);
    const changed=model.joints.length&&time!==shadowT&&(precise||Math.abs(time-shadowT)>.045);
    if(changed||explode!==shadowE){
      world.overrideMaterial=flat;
      renderer.setRenderTarget(shadow);renderer.clear();
      renderer.render(world,shadowCam);
      world.overrideMaterial=null;shadowT=time;shadowE=explode;
    }
    const glowOn=halos&&uni.uGlow.value>.001;
    if(glowOn)halos.update();
    const reflect=surface>=2&&map<.99&&cam.position.y>floor;
    uni.uReflect.value=reflect?1:0;
    if(reflect){
      mirrorCam.projectionMatrix.copy(cam.projectionMatrix);
      mirrorCam.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
      mirrorCam.matrix.multiplyMatrices(flipY,cam.matrixWorld).multiply(flipX);
      mirrorCam.matrixWorldNeedsUpdate=true;mirrorCam.updateMatrixWorld(true);
      uni.uReflVP.value.multiplyMatrices(mirrorCam.projectionMatrix,mirrorCam.matrixWorldInverse);
      renderer.setRenderTarget(mirror);renderer.setClearColor(0,0);renderer.clear();
      renderer.render(world,mirrorCam);
      if(glowOn)renderer.render(halos.scene,mirrorCam);
    }
    renderer.setRenderTarget(null);renderer.setClearColor(0,1);renderer.clear();
    renderer.render(world,cam);renderer.render(ground,cam);
    if(glowOn)renderer.render(halos.scene,cam);
  }
  return {renderer,render,size,kind:'webgl2'};
}
