// Optional GLB actors. All clocks come from the existing book transport.
// A joint is projected through the very same camera used to draw the skin.
const MeshStage=(()=>{
  const objects=new WeakMap(),loading=new WeakMap(),T=BookGL;
  let renderer,software=false;
  const quality=mode=>{software=mode==='lite'};
  function gpu(){
    if(software)return null;
    if(renderer===undefined){
      const canvas=document.createElement('canvas');
      const context=canvas.getContext('webgl2',{alpha:true,antialias:true,preserveDrawingBuffer:true});
      try{renderer=context?new T.WebGLRenderer({canvas,context,alpha:true,antialias:true}):null}
      catch{renderer=null}
      canvas.addEventListener('webglcontextlost',()=>{renderer=null});
    }
    return renderer;
  }
  async function open(spec,pool){
    const cfg=spec.model3d,src=pool[cfg.key];
    const bin=atob(src.slice(src.indexOf(',')+1));
    const raw=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++)raw[i]=bin.charCodeAt(i);
    const loader=new T.GLTFLoader();
    // Embedded textures are blob images. Avoid fetch and leave connect-src closed.
    loader.register(parser=>({name:'LocalBookImages',beforeRoot(){
      parser.textureLoader=new T.TextureLoader(parser.options.manager);
    }}));
    const model=await loader.parseAsync(raw.buffer,'');
    const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.001,1000);
    const half=cfg.frame/2,r=Math.PI/180,yaw=cfg.yaw*r,pitch=cfg.pitch*r;
    const origin=new T.Vector3(...cfg.origin);
    camera.left=camera.bottom=-half;camera.right=camera.top=half;
    camera.near=cfg.frame*.001;camera.far=cfg.frame*12;
    camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
      .multiplyScalar(cfg.frame*4).add(origin);
    camera.lookAt(origin);camera.updateProjectionMatrix();camera.updateMatrixWorld();
    const key=new T.DirectionalLight(0xfff3db,2.15);
    key.position.set(3,6,5);
    scene.add(model.scene,key,new T.HemisphereLight(0xfffaff,0xd9cbbe,1.85));
    const bones=new Map(),meshes=[];
    model.scene.traverse(obj=>{
      const id=model.parser.associations.get(obj)?.nodes;
      if(id!==undefined)bones.set(id,obj);
      if(obj.isMesh){meshes.push(obj);obj.frustumCulled=false}
    });
    if(!meshes.length)throw Error('GLB 缺少可渲染的网格');
    const sockets=Object.entries(cfg.sockets).map(([name,id])=>{
      if(!bones.has(id))throw Error('找不到 GLB 挂点 '+name);
      return [name,bones.get(id)];
    });
    const mixer=new T.AnimationMixer(model.scene);
    const actions=model.animations.map(clip=>{
      const action=mixer.clipAction(clip).play();
      action.paused=true;action.weight=0;return action;
    });
    const canvas=document.createElement('canvas');
    canvas.height=canvas.width=software?Math.min(cfg.resolution,512):cfg.resolution;
    return {scene,camera,meshes,sockets,model,cfg,mixer,actions,canvas,half,ctx:canvas.getContext('2d'),
      sampleKey:null,frameKey:null,mode:null,point:new T.Vector3()};
  }
  function prepare(scene,pool){
    return Promise.all(scene.actors.filter(a=>a.model3d).map(spec=>{
      if(!loading.has(spec)){
        const task=open(spec,pool).then(value=>{objects.set(spec,value)});
        loading.set(spec,task);
      }
      return loading.get(spec);
    }));
  }
  function release(scene){
    for(const actor of Array.isArray(scene.actors)?scene.actors:[]){
      const m=objects.get(actor);
      if(!m)continue;
      m.mixer.stopAllAction();m.mixer.uncacheRoot(m.model.scene);
      for(const mesh of m.meshes){
        mesh.geometry.dispose();mesh.skeleton?.dispose();
        for(const mat of [mesh.material].flat()){
          for(const v of Object.values(mat))if(v?.isTexture)v.dispose();
          mat.dispose();
        }
      }
      m.canvas.width=m.canvas.height=1;
      loading.delete(actor);objects.delete(actor);
    }
  }
  function pose(m,a,world){
    const cfg=m.cfg,now=world.time;
    let active=null,explicit=null;
    for(const o of world.clips){
      if(o.actor!==a.model.id||now<o.start)continue;
      if(o.action==='motionClip'){
        explicit=(now<=o.end||o.hold)?o:null;
      }else if(now<=o.end&&Object.prototype.hasOwnProperty.call(cfg.actions,o.action))active=o;
    }
    const cue=explicit||active;
    const id=explicit?explicit.clip:active?cfg.actions[active.action]:null;
    const state=[];
    function play(index,seconds,loop,weight){
      if(index==null||weight<=0)return;
      const d=m.actions[index].getClip().duration;
      state.push([index,loop&&d>0?seconds%d:Math.min(d,seconds),weight]);
    }
    let weight=0;
    if(cue){
      const span=cue.span,t=Math.min(now-cue.start,span);
      const repeat=explicit?!!cue.loop:['walkTo','runTo','carry','flyTo','speak'].includes(cue.action);
      const seconds=repeat?t*.001*cfg.rate:m.actions[id].getClip().duration*Math.min(1,t/span);
      const blend=Math.min(cfg.blend_ms,span/2);
      weight=blend?Math.max(0,Math.min(1,t/blend,cue.hold?1:(span-t)/blend)):1;
      play(id,seconds,repeat,weight);
    }
    if(cfg.clip!==id||!cue)play(cfg.clip,(world.ms*cfg.rate+cfg.offset_ms)*.001,cfg.loop,1-weight);
    else if(weight<1){
      // A clip occupying both channels cannot be mixed with itself at two times.
      if(state.length)state[0][2]=1;
      else play(id,(world.ms*cfg.rate+cfg.offset_ms)*.001,cfg.loop,1);
    }
    const key=JSON.stringify(state);
    if(m.sampleKey===key)return;
    for(const act of m.actions)act.weight=0;
    for(const [i,time,w] of state){m.actions[i].time=time;m.actions[i].weight=w}
    m.mixer.update(0);m.scene.updateMatrixWorld(true);
    for(const obj of m.meshes)obj.skeleton?.update();
    m.sampleKey=key;
  }
  function project(a,world){
    const m=objects.get(a.model);
    if(!m)throw Error('GLB 尚未加载');
    pose(m,a,world);
    for(const [name,bone] of m.sockets){
      const p=bone.getWorldPosition(m.point).project(m.camera),k=m.half*m.cfg.units;
      a.nodes[name]=Rig.local(a.root,Rig.point(p.x*k,-p.y*k));
    }
  }
  // CPU fallback uses the skinned/morphed positions, with flat colours in
  // depth order. No texture readback, raster tween, or second animation clock.
  function flat(m){
    const faces=[],h=m.canvas.width*.5,ctx=m.ctx;
    for(const mesh of m.meshes){
      const g=mesh.geometry,index=g.index,colors=g.attributes.color;
      const n=g.attributes.position.count,points=new Float32Array(3*n);
      for(let j=0;j<n;j++){
        const p=mesh.getVertexPosition(j,m.point).applyMatrix4(mesh.matrixWorld).project(m.camera);
        points[3*j]=(1+p.x)*h;points[3*j+1]=(1-p.y)*h;points[3*j+2]=p.z;
      }
      const groups=Array.isArray(mesh.material)?g.groups:[{start:0,count:index?.count??n}];
      for(const group of groups){
        const mat=Array.isArray(mesh.material)?mesh.material[group.materialIndex]:mesh.material;
        if(!mat?.visible||mat.opacity===0)continue;
        const base=mat.color||new T.Color(0xffffff),ink=base.getStyle();
        for(let i=group.start;i+2<group.start+group.count;i+=3){
          const a=3*(index?index.getX(i):i),b=3*(index?index.getX(i+1):i+1),c=3*(index?index.getX(i+2):i+2);
          const x=points[a],y=points[a+1],u=points[b],v=points[b+1],s=points[c],t=points[c+1];
          const area=(u-x)*(t-y)-(v-y)*(s-x);
          if(Math.abs(area)<.01||(mat.side===0&&area>0)||(mat.side===1&&area<0))continue;
          const colour=colors?new T.Color().fromBufferAttribute(colors,a/3).multiply(base).getStyle():ink;
          faces.push([(points[a+2]+points[b+2]+points[c+2]),colour,mat.opacity,x,y,u,v,s,t]);
        }
      }
    }
    faces.sort((a,b)=>b[0]-a[0]);
    for(const [,color,alpha,x,y,u,v,s,t] of faces){
      ctx.fillStyle=color;ctx.globalAlpha=alpha;ctx.beginPath();ctx.moveTo(x,y);
      ctx.lineTo(u,v);ctx.lineTo(s,t);ctx.closePath();ctx.fill();
    }
    ctx.globalAlpha=1;
  }
  function draw(c,a){
    const m=objects.get(a.model),size=m.canvas.width,edge=m.cfg.units*m.half;
    if(m.frameKey!==m.sampleKey){
      m.ctx.clearRect(0,0,size,size);
      const gl=gpu();
      if(gl){
        gl.setSize(size,size,false);gl.render(m.scene,m.camera);
        m.ctx.drawImage(gl.domElement,0,0);m.mode='webgl2';
      }else{flat(m);m.mode='cpu'}
      m.frameKey=m.sampleKey;
    }
    c.drawImage(m.canvas,-edge,-edge,2*edge,2*edge);
  }
  return {prepare,release,project,draw,quality,ready:a=>objects.has(a),mode:a=>objects.get(a)?.mode};
})();
