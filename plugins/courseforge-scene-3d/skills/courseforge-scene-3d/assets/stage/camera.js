// The author uses the same axes as the basic renderer (right view = -90°).
const views={front:[0,0],right:[-90,0],top:[0,90],back:[180,0]};
const angles=(yaw,pitch)=>new T.Euler(-pitch*D,-yaw*D,0,'YXZ');
const wrapAngle=(a,b)=>a+T.MathUtils.euclideanModulo(b-a+180,360)-180;
function blendPose(a,b,t,arc=0){
  if(t<=0)return a;
  if(t>=1)return b;
  const lift=Math.sin(Math.PI*t)*arc;
  return {
    yaw:lerp(a.yaw,wrapAngle(a.yaw,b.yaw),t),
    pitch:clamp(lerp(a.pitch,b.pitch,t)+lift,-90,90),
    at:a.at.clone().lerp(b.at,t),
    r:lerp(a.r,b.r,t),h:lerp(a.h,b.h,t)*(1+lift/90),
    map:lerp(a.map,b.map,t),sx:lerp(a.sx,b.sx,t),sy:lerp(a.sy,b.sy,t)
  };
}

// The perspective divisor (1-map)*depth/r + map becomes exactly 1 at
// an orthographic endpoint. The shift is in screen space, never model space.
function pointCamera(cam,p,ar,radius){
  const {yaw,pitch,r,h,map,sx,sy}=p;
  cam.quaternion.setFromEuler(angles(yaw,pitch));
  cam.position.set(0,0,r).applyQuaternion(cam.quaternion).add(p.at);
  const n=.018*radius,f=r+radius*80,g=(1-map)/r,j=map;
  const A=-((f+n)*g+2*j)/(f-n),B=A*n-(g*n+j);
  cam.projectionMatrix.set(2/(h*ar),0,-g*sx,j*sx,0,2/h,-g*sy,j*sy,
                          0,0,A,B,0,0,-g,j);
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  cam.matrixWorldNeedsUpdate=true;
  cam.updateMatrixWorld(true);
}

function createFraming(work,model){
  const {layers,unit,center,radius,anchor}=model;
  const home=[work.view?.yaw??-26,work.view?.pitch??22];
  const samples=[],cache=new Map();
  // Frame the actual silhouette instead of fitting a large bounding sphere.
  // Snapshot the assembled mesh once, never reframe on each moving frame.
  for(const o of model.pick){
    if(!o.userData.id)continue;
    const points=o.geometry.attributes.position.clone().applyMatrix4(o.matrixWorld);
    samples.push({points,delta:layers.get(o.userData.id).delta});
  }
  const moving=model.joints.length>0;
  const margin=1.12;
  function overview(yaw,pitch,ar,map=0,amount=0){
    const key=[yaw,pitch,ar,map,amount].join('/');
    if(cache.has(key))return cache.get(key);
    const box=model.fit.clone();
    if(amount>0)box.copy(model.open);
    else if(!map&&moving)box.union(model.envelope);
    const at=box.getCenter(new V()),r=Math.max(unit*2.75,radius*1.2+center.distanceTo(at));
    const inv=new T.Quaternion().setFromEuler(angles(yaw,pitch)).invert();
    const q=new V();
    let l=Infinity,b=Infinity,t=-Infinity,d=-Infinity;
    function include(){
      q.sub(at).applyQuaternion(inv);
      const z=1/(1-(1-map)*q.z/r),x=q.x*z,y=q.y*z;
      l=Math.min(l,x);d=Math.max(d,x);b=Math.min(b,y);t=Math.max(t,y);
    }
    for(const {points,delta} of samples){
      for(let i=0;i<points.count;i++){
        q.fromBufferAttribute(points,i).addScaledVector(delta,amount);
        include();
      }
    }
    if(moving&&!map&&!amount){
      for(let i=0;i<model.trajectory.length;i+=3){
        q.fromArray(model.trajectory,i);include();
      }
    }
    const h=Math.max((d-l)/ar,t-b,unit*.006)*margin;
    const result={yaw,pitch,h,at,r,map,sx:-(d+l)/(h*ar),sy:-(t+b)/h};
    if(cache.size>32)cache.clear();
    cache.set(key,result);
    return result;
  }
  function preset(key,ar,amount){
    const [yaw,pitch]=views[key]||home;
    return overview(yaw,pitch,ar,key==='home'?0:1,amount);
  }
  function frame(spec,id,ar,point=null){
    if(!id&&!spec.span&&!spec.offset)return overview(spec.yaw,spec.pitch,ar);
    const part=id&&layers.get(id),at=point||(id?anchor(id):center.clone());
    at.add(vector(spec.offset));
    const span=spec.span||(part?part.bounds.getSize(new V()).length()*1.22:unit*2.15);
    // A long lens gives a close-up without flying through unrelated geometry.
    const r=Math.max(2.65*unit,1.18*radius+at.distanceTo(center));
    return {yaw:spec.yaw,pitch:spec.pitch,at,r,h:span/Math.min(1,ar),map:0,sx:0,sy:0};
  }
  function detail(id,ar,point=null){
    const spec=layers.get(id).part.focus||{yaw:home[0],pitch:home[1]};
    return frame(spec,id,ar,point);
  }
  return {preset,overview,detail,frame};
}

// Sample *both* ends at the current mechanism time, including the subject's
// position while a shot is held. Rewinding gives the same composition.
function director(shots,framing){
  let duration=0;
  const marks=shots.map(s=>{
    const from=duration;duration+=s.move+s.hold;
    return {...s,from,end:duration};
  });
  function sample(seconds,ar,initial,light){
    let a=initial,level=light;
    const t=clamp(seconds,0,duration);
    for(let i=0;i<marks.length;i++){
      const s=marks[i],next=s.light??level;
      if(t<=s.end||i===marks.length-1){
        const b=framing.frame(s,s.part,ar);
        if(i>0){
          const prev=marks[i-1];
          a=framing.frame(prev,prev.part,ar);
        }
        const mix=smooth((t-s.from)/s.move);
        return {pose:blendPose(a,b,mix,s.arc),light:lerp(level,next,mix),label:s.label,index:i};
      }
      level=next;
    }
  }
  return {duration,marks,sample};
}

// The ray uses the exact inverse projection in both camera modes. Background
// geometry can occlude a part but can never be an answer.
function pickAt(model,cam,x,y){
  const a=new V(x,y,-1).unproject(cam),b=new V(x,y,1).unproject(cam);
  const ray=new T.Raycaster(a,b.clone().sub(a).normalize(),0,b.distanceTo(a));
  return ray.intersectObjects(model.pick,false)[0];
}
