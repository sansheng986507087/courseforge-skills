// This module runs only in the local inspector, never in the exported book.
const inspectFrames=(()=>{
  const diff=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const edges=new Map(),cache=new Map();
  function picture(canvas){
    return canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
  }
  function difference(x,y){
    if(x.width!==y.width||x.height!==y.height)return 1;
    let changed=0;
    for(let i=0;i<x.data.length;i+=4){
      if(Math.abs(x.data[i]-y.data[i])>3||Math.abs(x.data[i+1]-y.data[i+1])>3
        ||Math.abs(x.data[i+2]-y.data[i+2])>3)changed++;
    }
    return changed/(x.width*x.height);
  }
  const legged=a=>!a.model3d&&['biped','quadruped'].includes(a.rig);
  const strideClip=c=>['walkTo','runTo','carry'].includes(c.action)&&c.gait!=='hop';
  function travel(c){
    return strideClip(c)||((c.action==='moveTo'||(c.action==='keyframes'&&(!c.joint||c.joint==='root')))&&c.gait!=='slide');
  }
  function drawsLegs(model){
    if(!model.custom&&['leg','farLeg',...(model.rig==='quadruped'?['frontLeg','farFrontLeg']:[])]
       .some(name=>!model.hide?.includes(name)))return true;
    const legs=new Set(['foot','ankle','knee','farFoot','farAnkle','farKnee',
      'frontFoot','frontKnee','farFrontFoot','farFrontKnee']);
    for(const j of model.joints||[])if(legs.has(j.parent))legs.add(j.id);
    return (model.parts||[]).some(p=>p.opacity!==0&&(legs.has(p.on)||legs.has(p.end)));
  }
  // Measure each leg against the pelvis origin over *this trip*. Head turns,
  // breathing, other characters and steps from a different trip cannot pass it.
  function gait(c,a){
    const range=()=>({low:Infinity,high:-Infinity});
    return {actor:a.id,rendered:drawsLegs(a),origin:null,distance:0,leg:a.metrics?.leg||57,
      sides:[range(),range()],last:-1,switches:0,samples:0,supports:[0,0]};
  }
  function measure(g,a){
    const r=a.root;
    if(!g.origin)g.origin=r;
    g.distance=Math.max(g.distance,diff(g.origin,r));
    const up=[a.nodes.farFoot,a.nodes.foot].map((p,i)=>{
      const dy=p.y-r.y,dx=p.x-r.x,rad=r.angle*Math.PI/180;
      const height=(dx*Math.sin(rad)-dy*Math.cos(rad))/Math.max(.001,Math.abs(r.sy));
      g.sides[i].low=Math.min(g.sides[i].low,height);
      g.sides[i].high=Math.max(g.sides[i].high,height);
      if(a.contacts?.[i]!=null)g.supports[i]++;
      return height;
    });
    if(Math.abs(up[0]-up[1])>g.leg*.08){
      const side=up[0]>up[1]?0:1;
      if(g.last!==-1&&g.last!==side)g.switches++;
      g.last=side;
    }
    g.samples++;
  }

  // Editorial checks run only for --acting. Probe the original painter so the
  // transparent margin of a cutout never stands in for a face, hand or sleeve.
  function artReview(scene,score,coverage,flag){
    const faces=new Map(),sleeves=new Map(),reaches=new Map(),approach=new Map();
    const unit=Math.min(scene.view?.[1]||scene.size[0],scene.size[1]);
    const shown=p=>p?.opacity>.15&&Math.min(Math.abs(p.sx),Math.abs(p.sy))>.01&&
      p.x>=0&&p.y>=0&&p.x<scene.size[0]&&p.y<scene.size[1];
    const ink=(a,parts,at)=>shown(at)&&coverage({nodes:a.nodes,model:{parts,palette:a.model.palette}},at,-Infinity)>.35;
    const between=(p,q,u)=>Rig.point(p.x+(q.x-p.x)*u,p.y+(q.y-p.y)*u);
    const faceActions=new Set(['look','nod','smile','blink','speak','reach','grab','lift','give','throw','bendDown']);
    for(const m of scene.actors){
      if(m.model3d||!['biped','free'].includes(m.rig))continue;
      const builtin=m.rig==='biped'&&!m.custom&&!m.hide?.includes('face');
      const parts=(m.parts||[]).filter(p=>p.opacity!==0&&p.scale!==0&&
        (p.image||p.stroke||!['transparent','none'].includes(p.fill)));
      if(parts.some(p=>p.on?.startsWith('pose.')))continue;
      const head=parts.filter(p=>!p.end&&['head','face'].includes(p.on));
      // Distinct face cels may already animate the expression manually.
      if(!head.length||new Set(head.filter(p=>p.image).map(p=>p.image)).size>1)continue;
      const features=new Set(['eye','mouth']);
      for(const j of m.joints||[])if(features.has(j.parent))features.add(j.id);
      const image=head.find(p=>p.image&&(!builtin||(p.z??40)>=28));
      if(builtin&&!image)continue;
      const single=image&&!parts.some(p=>features.has(p.on)||features.has(p.end));
      faces.set(m.id,{head,image,single,builtin,requested:[]});
    }
    // Keep the existing precise blink/speech messages for visible faces.
    ActingReview.expressions(scene,score,(...issue)=>faces.get(issue[4])?.requested.push(issue));
    function face(a,t,active){
      const m=a.model,n=a.nodes,f=faces.get(m.id);
      if(!f)return;
      const action=active.find(c=>faceActions.has(c.action)&&!(c.action==='speak'&&c.sounds?.length===0)
        &&(m.rig!=='free'||['look','blink','speak','smile','nod'].includes(c.action)));
      if(!action||f.requested.length&&!f.requested.some(issue=>active.some(c=>c.start===issue[2])))return;
      const center=n[f.image?.on]||n.head||n.face;
      if(!shown(center))return;
      const points=[center,n.eye,n.mouth].filter(Boolean);
      if(points.length===1&&f.image?.size)
        points.push(Rig.local(center,Rig.point(f.image.size[0]*.12,0)));
      const art=f.single?[f.image]:f.head;
      if(f.builtin){
        const eyes=[-.27,.36].map(x=>Rig.local(n.eye,Rig.point(a.metrics.head*x,0)));
        if(![...eyes,n.mouth].every(q=>shown(q)&&coverage({nodes:n,model:{parts:art}},q,-Infinity)>.95))return;
      }else if(points.filter(q=>ink(a,art,q)).length<Math.min(points.length,2))return;
      if(f.requested.length){
        f.requested=f.requested.filter(issue=>{
          if(!active.some(c=>c.start===issue[2]))return true;
          flag(...issue);
          return false;
        });
        if(f.requested.length)return;
      }else if(f.single){
        const detail=m.rig==='free'?'自由骨架上的表情指令不会自动改变画里的五官':
          f.builtin?'头部图层盖住了内置眼睛和嘴':'头部只检测到一张图，未发现独立的眼睛或嘴部动作';
        flag('review','acting-rigid-face',t,m.id+' · '+detail+'。请慢放核对视线和表情是否回应了眼前的变化',m.id);
      }
      faces.delete(m.id);
    }
    function arm(a,t,side,shoulder,elbow,hand){
      const m=a.model,n=a.nodes,p=n[shoulder],q=n[hand];
      if(!shown(p)||!shown(q))return;
      const parts=m.parts||[];
      // Compare changes to the same sleeve, removing uniform actor scale.
      for(const part of parts){
        if(!part.image||part.opacity===0||part.scale===0)continue;
        if(!(part.on===shoulder&&part.end===hand||part.on===hand&&part.end===shoulder))continue;
        const length=diff(p,q)/Math.abs(n[part.on].sy);
        const span=sleeves.get(part);
        if(span&&length>=span.min&&length<=span.max)continue;
        if(![.5,.3,.7].some(u=>ink(a,[part],between(p,q,u))))continue;
        if(!span)sleeves.set(part,{id:m.id,side,min:length,max:length,arm:a.metrics.arm,t});
        else{
          span.min=Math.min(span.min,length);
          if(length>span.max){span.max=length;span.t=t}
        }
      }
      if(a.driven||!a.reachIssues?.length)return;
      const hold=a.grip?{hands:a.hands,weight:a.weight}:a.reach;
      if(!hold||hold.weight<.5||(side==='far'&&hold.hands!==2))return;
      const issue=a.reachIssues.find(v=>v.side===side);
      if(!issue||!(issue.reach>0))return;
      const ratio=issue.distance/issue.reach,over=issue.code==='overreach';
      if(!(over?ratio>1.1:issue.code==='folded'&&ratio<.08))return;
      const key=JSON.stringify([m.id,side,issue.code]),prev=reaches.get(key);
      if(prev&&(over?prev.ratio>=ratio:prev.ratio<=ratio))return;
      const builtin=!m.custom&&!m.hide?.includes(side==='far'?'farArm':'arm');
      if(!builtin){
        const painted=parts.filter(part=>[shoulder,elbow,hand].includes(part.on));
        if(!painted.length||![q,between(p,q,.5),between(n[elbow],q,.6)].some(pos=>ink(a,painted,pos)))return;
      }
      reaches.set(key,{id:m.id,side,t,ratio,over});
    }
    function contact(a,t,active,props){
      const id=a.model.id,p=props[a.grip],link=p?.link;
      if(!link||!shown(p.root)||!shown(a.nodes[link.joint]))return;
      const grip=Rig.local(p.root,Rig.point(...(p.model.grips?.[0]||[0,0])));
      const hand=a.nodes[link.joint],anchor=Rig.local(hand,Rig.point(...link.offset));
      const [w,h]=p.model.size||[0,0];
      const span=Math.hypot(w*p.root.sx,h*p.root.sy),limit=Math.max(12,.06*unit,.3*span);
      const visible=()=>{
        const m=a.model;
        if(m.model3d&&a.clippedSockets?.includes(link.joint))return false;
        if(!m.model3d&&(m.custom||m.rig==='free'||m.hide?.includes(link.joint))&&
           !ink(a,m.parts||[],hand))return false;
        return [grip,p.root].some(q=>shown(q)&&coverage(p,q,-Infinity)>.25);
      };
      const grab=active.find(c=>c.action==='grab'&&c.target===p.model.id);
      if(grab){
        // At u=0 the prop is still independent. At u=1 the exact alignment
        // is imposed by the rig, so it cannot prove the hand reached first.
        if(t===grab.start&&diff(anchor,grip)>2*limit&&visible())approach.set(grab,grip);
        const from=approach.get(grab);
        if(from&&t===Math.round((grab.start+grab.end)/2)&&diff(from,grip)>limit&&diff(anchor,grip)>.4*limit&&visible())
          flag('review','acting-grab-gap',grab.start,id+' / '+link.joint+' 离 '+p.model.id+
            ' 的抓点还很远，道具已向手移动。请核对拿起前的接触时刻',id);
      }
      // heldBy.at can be a placeholder. Only test a real hand against a
      // bounded, painted object after the attachment has settled.
      if(link.u<.999||!w||!h||p.model.parts?.length||!(p.model.image||p.model.fill))return;
      const palm=a.model.model3d?.hands?.includes(link.joint)||
        (a.model.rig==='biped'&&['hand','farHand'].includes(link.joint));
      if(!palm)return;
      const [x,y]=p.model.pivot||[.5,.5];
      const radius=Math.hypot(w*p.root.sx*Math.max(x,1-x),h*p.root.sy*Math.max(y,1-y));
      if(diff(hand,p.root)>radius+limit&&visible())
        flag('review','acting-hold-offset',t,id+' / '+link.joint+' 与手持的 '+p.model.id+
          ' 之间有明显空隙，请核对挂点偏移和抓点',id);
    }
    function sample(a,t,active,props){
      if(!shown(a.root))return;
      if(a.grip)contact(a,t,active,props);
      if(a.model.model3d)return;
      face(a,t,active);
      if(a.model.rig!=='biped')return;
      arm(a,t,'near','shoulder','elbow','hand');
      arm(a,t,'far','farShoulder','farElbow','farHand');
    }
    function finish(){
      const diagnoses=[];
      for(const {id,side,min,max,arm,t} of sleeves.values()){
        if(min<=0||max/min<1.35||max-min<.25*arm)continue;
        diagnoses.push({id,side,sleeve:true});
        const peak=reaches.get(JSON.stringify([id,side,'overreach']));
        if(peak&&peak.t===t){
          peak.sleeve=Math.max(peak.sleeve||0,max/min);
          continue;
        }
        flag('review','acting-sleeve',t,id+' · '+(side==='far'?'远侧':'近侧')+
          '肩到手共用一张图，长短相差 '+(max/min).toFixed(2)+' 倍。请检查弯肘时袖子是否被拉长或压短',id);
      }
      for(const {id,side,t,ratio,over,sleeve} of reaches.values()){
        if(over)diagnoses.push({id,side,over:true});
        const msg=over?'超过手臂能伸到的范围，请调近站位或抓点':'手腕几乎贴住肩膀，请检查肘部是否折叠';
        const extra=sleeve?'。同一张袖子图长短相差 '+sleeve.toFixed(2)+' 倍，请一并检查弯肘处的拉伸':'';
        flag('review',over?'acting-overreach':'acting-folded',t,id+' · '+(side==='far'?'远侧':'近侧')+
          '肩腕距离约为臂长的 '+Math.round(100*ratio)+'%，'+msg+extra,id);
      }
      return diagnoses;
    }
    return {sample,finish};
  }
  return async function inspect(page,pool,{fps,frames,acting,number,moments=[]}){
    const {scene,track,id}=page,duration=track.duration;
    const out={id,duration,samples:0,holds:0,secondaryHolds:0,maxSecondaryGripError:0,plants:0,maxGripError:0,maxFootSlide:0,renderers:[],
      issues:[],frames:[]},seen=new Set();
    function flag(level,code,time,detail,actor){
      const key=code+'|'+detail;
      if(seen.has(key))return;
      seen.add(key);out.issues.push({level,code,ms:Math.round(time),detail,...(actor?{actor}:{})});
    }
    if(page.audio){
      const signal=await checkSignal(page,pool[page.audio]);
      if(signal===null)flag('review','audio-decode',0,'无法解码并核对音频采样，请检查音源与格式');
      if(signal===false)flag(track.words.length||scene.actions.some(c=>c.action==='speak')?'error':'review',
        'silent-audio',0,'录音未检测到声音，请检查音源。无声演示可用 duration_ms 和手写时间表');
    }
    if(scene.stillOnly)return out;
    // Both leaves are sampled on the full stage. Comparing the edge strips
    // of two cropped halves would compare different locations in the scene.
    const view=scene.view;
    const full=view?{...page,scene:{...scene,view:null}}:page;
    const cv=document.createElement('canvas'),tiny=document.createElement('canvas');
    // Repeated readback may switch Chromium's 2D backend mid-test. Keep its
    // rasterizer constant so antialiasing changes cannot look like pose drift.
    cv.getContext('2d',{willReadFrequently:true,alpha:false});
    tiny.width=tiny.height=1;
    const draw=await createScene(full,pool,cv,cache),score=compile(page);
    const at=t=>draw(t,[...score.history,...score.clips.filter(o=>o.scheduled<=t)]);
    const times=new Set([0,duration]),stills=[0,Math.round(duration*.25),Math.round(duration*.5),Math.round(duration*.75),duration];
    const gaits=new Map(),visibility=new Map();
    out.gaits=[];out.maxPlacementError=0;
    const count=Math.min(3600,Math.ceil(duration*fps/1000));
    for(let i=1;i<count;i++)times.add(Math.round(i*duration/count));
    for(const t of stills)times.add(t);
    for(const c of score.clips){
      times.add(c.start);times.add(c.end);times.add(Math.round((c.start+c.end)/2));
      if(page.version!==2)continue;
      const model=scene.actors.find(a=>a.id===c.actor);
      if(!model)continue;
      if(c.wasLinked&&(c.action==='place'||c.action==='give')){
        times.add(Math.max(c.start,c.end-1));
        if(c.action==='place'){
          const e=Math.hypot(c.landing[0]-c.to[0],c.landing[1]-c.to[1]);
          out.maxPlacementError=Math.max(out.maxPlacementError,e);
          if(e>1)flag('error','placement',c.end,c.target+' 与落点相差 '+e.toFixed(2)+'，核对 '+c.actor+' 的挂点轨迹和松手时刻');
        }
      }
      if(c.action==='give'&&c.toJoint){
        // Compare the declared handoff locations at the *same* instant. Looking
        // at the catcher's grip alone would miss an item teleporting at release.
        const state=Rig.sample(scene,[...score.history,...score.clips.filter(q=>q.start<=c.end)],c.end);
        const receiver=state.actors[c.toActor],p=state.props[c.target];
        const before=c.wasLinked?c.landing:Rig.local(receiver.root,Rig.point(...c.endRelative));
        const origin=Array.isArray(before)?Rig.point(...before):before;
        const grip=Rig.local({...p.root,x:origin.x,y:origin.y},Rig.point(...(p.model.grips?.[0]||[0,0])));
        const delta=diff(grip,receiver.nodes[c.toJoint]);
        if(delta>1)flag('error','handoff',c.end,c.target+' 交接时相距 '+delta.toFixed(2)+
          '，核对双方握持位置与接收挂点 '+c.toActor+' / '+c.toJoint);
      }
      if(legged(model)&&travel(c)){
        gaits.set(c,gait(c,model));
        // Fixed-rate sampling alone aliases short/fast steps. Always inspect
        // takeoff, midswing and touchdown, even at a low requested frame rate.
        if(strideClip(c)){
          const t=c.start+c.span/2;
          const w=Rig.sample(scene,[...score.history,...score.clips.filter(q=>q.start<=t)],t,false);
          const steps=Math.min(500,w.actors[c.actor].stepCount||0);
          for(let k=0;k<steps;k++)for(const phase of [.16,.5,.84])times.add(Math.round(c.start+(k+phase)*c.span/steps));
        }
      }
      if(view&&!['blink','glint','change'].includes(c.action)){
        visibility.set(c,{ms:0,hidden:0,first:null,last:null});
      }
    }
    const images=Object.create(null);
    for(const [key,item] of cache)images[key]=await item;
    const coverage=page.version===2?StageArt.stage(tiny,scene,images,true):null;
    const last=new Map(),seenPoses=new Map(),paths=new Map();
    const review=acting?ActingReview.schedule(score,stills,moments):null;
    const monitor=acting&&page.version===2?ActingReview.monitor(scene,flag,coverage):null;
    const art=monitor?artReview(scene,score,coverage,flag):null;
    if(monitor){
      out.continuity=ActingReview.continuity(scene,score,review.cuts,flag);
      out.focus=[];
      for(const mark of moments)times.add(mark.ms);
    }
    if(review){
      for(const t of review.extra)times.add(t);
      // A low --fps still needs enough samples to tell a sustained opacity
      // plateau from a deliberate fade. Bound this extra grid on long pages.
      if(monitor&&fps<6){
        const n=Math.min(300,Math.ceil(duration/180));
        for(let i=1;i<n;i++)times.add(Math.round(i*duration/n));
      }
    }
    // The reader also paints the opening pose once when it mounts a leaf.
    // Warm the GL-to-2D surface before comparing antialiased frame buffers.
    at(0);
    let first=null;
    for(const t of [...times].sort((x,y)=>x-y)){
      const world=at(t);
      out.samples++;
      if(t===0){
        first=picture(cv);
        if(page.spread?.side==='right'){
          const lead=edges.get(page.spread.partner);
          out.seamDifference=lead?difference(first,lead):1;
          edges.delete(page.spread.partner);
          if(out.seamDifference>.00001)flag('error','seam',0,'跨页首尾画面不一致，请核对姿态、挂点和场景状态');
        }
      }
      if(t===duration&&page.spread?.side==='left')edges.set(id,picture(cv));
      if(frames&&stills.includes(t)){
        const img=document.createElement('canvas');
        img.width=Math.min(720,cv.width);img.height=Math.round(cv.height*img.width/cv.width);
        img.getContext('2d').drawImage(cv,0,0,img.width,img.height);
        out.frames.push({ms:t,url:img.toDataURL('image/jpeg',.87)});
      }
      if(page.version!==2)continue;
      if(monitor)monitor(t,world);
      const props=Object.values(world.props);
      const left=view?StageArt.viewLeft(scene,world):0;
      const frame=StageArt.foregroundFrame(scene,left);
      if(monitor)for(const mark of moments){
        if(t===mark.ms)out.focus.push(ActingReview.focus(mark,scene,world,left,frame,flag));
      }
      for(const a of Object.values(world.actors)){
        const key=a.model.id,n=a.nodes,root=a.root;
        const active=score.clips.filter(c=>c.actor===key&&c.start<=t&&t<=c.end);
        if(art)art.sample(a,t,active,world.props);
        for(const c of active){
          // Check the original binding even if the renderer loses its link
          // or drops ownership prematurely. A missing hand is not a valid grip.
          if(c.wasLinked&&(c.action==='place'||c.action==='give')&&t<c.end){
            const p=world.props[c.target],source=c.attachment;
            if(p.owner!==key||p.link?.joint!==source.joint){
              flag('error','attachment',t,c.target+' 提前离开 '+key+' / '+source.joint);
            }
            const anchor=Rig.local(n[source.joint],Rig.point(...source.offset));
            const grip=Rig.local(p.root,Rig.point(...(p.model.grips?.[0]||[0,0])));
            const e=diff(anchor,grip);
            out.maxGripError=Math.max(out.maxGripError,e);
            if(e>1)flag('error','grip',t,c.target+' 与 '+key+' / '+source.joint+' 脱离');
          }
          if(gaits.has(c))measure(gaits.get(c),a);
          const item=visibility.get(c);
          if(!item)continue;
          const points=a.model.rig==='free'?Object.values(n):[n.head,n.chest,n.hand,n.farHand,n.hip];
          const visible=points.some(q=>{
            if(!q||q.opacity<=.01)return false;
            const x=q.x*frame.scale+frame.x,y=q.y*frame.scale+frame.y;
            return x>=left&&x<left+view[1]&&y>=0&&y<=scene.size[1];
          });
          if(!visible&&item.first===null)item.first=t;
          if(item.last!==null){
            const dt=t-item.last;
            item.ms+=dt;
            item.hidden+=dt*((visible?0:1)+(item.visible?0:1))/2;
          }
          item.last=t;item.visible=visible;
        }
        if(a.model.model3d){
          const mode=MeshStage.mode(a.model);
          for(const name of a.clippedSockets||[])
            flag('error','mesh-frame',t,key+' / '+name+' 被模型画框裁切，核对 frame 和 focusSocket',key);
          for(const foot of a.contactShadows||[]){
            if(foot.height<-.1*(a.model.model3d.shoeRadius??.14))
              flag('review','mesh-floor',t,key+' / '+foot.name+' 低于地面，核对鞋底位置和 groundY',key);
          }
          if(!out.renderers.includes(mode))out.renderers.push(mode);
        }
        for(const [part,node] of Object.entries(n)){
          if(![node.x,node.y,node.sx,node.sy,node.angle].every(Number.isFinite))
            flag('error','coordinates',t,key+' / '+part+' 坐标无效');
        }
        for(const name of ['eye','head','hand','farHand','foot','farFoot',...Object.keys(a.model.model3d?.sockets||{})]){
          const node=n[name];
          if(!node||!node.opacity)continue;
          if(node.x<0||node.x>scene.size[0]||node.y<0||node.y>scene.size[1])
            flag('review','bounds',t,key+' / '+name+' 出画，核对构图');
          if(!['eye','head','hand','farHand'].includes(name)&&!a.model.model3d)continue;
          const depth=(a.model.z||0)+(a.model.model3d?0:
            name==='hand'?75:name==='farHand'?(a.hands===2&&a.grip?45:-8):name==='eye'?28:20);
          let visible=1;
          for(const p of props)if(p.model.plane==='front'&&p.root.opacity>.01){
            visible*=1-coverage(p,node,depth);
            if(visible<.2){flag('review','occlusion',t,p.model.id+' 遮挡 '+key+' / '+name);break}
          }
        }
        // Compare joint positions relative to the root, so horizontal movement
        // and camera offsets cannot pass for articulated acting.
        if(!seenPoses.has(key)){seenPoses.set(key,new Set());paths.set(key,new Set())}
        const pose=Object.entries(n).filter(([name])=>!['eye','head','neck','tail','mouth','face','root'].includes(name))
          .map(([,q])=>[Math.round((q.x-root.x)/5),Math.round((q.y-root.y)/5),Math.round(q.angle/5)]);
        // A flat sequence of whole drawings has no articulated elbow or knee.
        // Count the displayed artwork, never its invisible sibling sockets.
        if(a.model.rig==='free'){
          for(const p of a.model.parts||[]){
            if(p.image&&p.on?.startsWith('pose.')&&n[p.on]?.opacity>.5&&p.opacity!==0)
              pose.push(['drawing',p.image]);
          }
        }
        seenPoses.get(key).add(JSON.stringify(pose));
        paths.get(key).add(Math.round(root.x/5)+','+Math.round(root.y/5));
        if(a.model.rig==='biped'&&!a.model.model3d){
          for(const [shoulder,hand] of [['shoulder','hand'],['farShoulder','farHand']]){
            const span=2*a.metrics.arm*Math.max(Math.abs(root.sx),Math.abs(root.sy));
            const stretch=diff(n[shoulder],n[hand])/span;
            out.maxReachRatio=Math.max(out.maxReachRatio||0,stretch);
            const diagnosed=art&&(a.driven||a.reachIssues?.some(issue=>issue.side===(hand==='hand'?'near':'far')));
            if(stretch>1.35&&!diagnosed)
              flag('review','reach',t,key+' / '+hand+' 伸展过长，检查站位、抓点和动作顺序');
          }
        }
        const walking=active.find(o=>strideClip(o)&&t>o.start&&t<o.end);
        for(const name of ['foot','farFoot','frontFoot','farFrontFoot']){
          const ref=key+'/'+name,foot=n[name],prior=last.get(ref);
          const side=name==='foot'||name==='farFrontFoot'?1:0;
          const plant=walking&&foot?a.contacts?.[side]:null;
          if(plant!=null&&prior?.clip===walking&&prior.strike===plant){
            const error=diff(foot,prior.point);
            out.maxFootSlide=Math.max(out.maxFootSlide,error);out.plants++;
            if(error>1.5)flag('review','slide',t,ref+' 支撑期移动，请检查步幅和地面');
          }
          last.set(ref,plant!=null?{clip:walking,strike:plant,point:foot}:null);
        }
      }
      for(const p of props){
        if(!Number.isFinite(p.root.x+p.root.y+p.root.angle+p.root.opacity))
          flag('error','coordinates',t,p.model.id+' 坐标无效');
        if(!p.owner)continue;
        const a=world.actors[p.owner];
        if(!a||a.grip!==p.model.id){flag('error','owner',t,p.model.id+' 持有关系失配');continue}
        if(a.weight<.999||(p.link&&p.link.u<.999))continue;
        inspectGrips(a,p,t,out,flag,Rig);
      }
      for(const area of scene.obstacles||[]){
        const [x,y,w,h]=area.rect;
        for(const key of area.targets){
          const v=world.actors[key]||world.props[key];
          const joints=area.joints.length?area.joints:Object.keys(v.nodes);
          for(const name of joints){
            const p=v.nodes[name];
            if(p?.opacity>.01&&p.x>x&&p.x<x+w&&p.y>y&&p.y<y+h)
              flag('error','obstacle',t,key+' / '+name+' 进入禁入区 '+area.id);
          }
        }
      }
    }
    if(art)monitor.finish(art.finish());
    for(const [c,item] of visibility){
      if(item.ms>0&&item.hidden>=.8*item.ms)
        flag('review','viewport',item.first,c.actor+' / '+c.id+' 大部分动作在单页可视范围外，核对跨页分镜');
    }
    for(const [c,g] of gaits){
      if(g.distance<Math.max(2,.2*g.leg*Math.abs(g.origin.sx)))continue;
      const lift=g.sides.map(v=>v.high-v.low);
      out.gaits.push({actor:g.actor,clip:c.id,action:c.action,distance:g.distance,lift,rendered:g.rendered,
        switches:g.switches,supports:g.supports,samples:g.samples});
      if(!g.rendered)
        flag('review','rigid',c.start,g.actor+' / '+c.id+' 没有随腿部关节绘制的部件，核对是否只有整图移动');
      else if(Math.min(...lift)<.08*g.leg||!g.switches||strideClip(c)&&!Math.min(...g.supports))
        flag('review','rigid',c.start,g.actor+' / '+c.id+' 位移期间缺少交替抬脚或落地支撑，核对步态');
    }
    for(const a of page.version===2?scene.actors:[]){
      const moving=paths.get(a.id).size>2;
      const needsMotion=score.clips.some(c=>c.actor===a.id&&travel(c));
      if(!legged(a)&&!a.model3d&&moving&&needsMotion&&seenPoses.get(a.id).size<3)
        flag('review','rigid',0,a.id+' 位置改变但关节动作不足');
      if(a.model3d&&moving&&needsMotion&&a.model3d.clip==null&&!score.clips.some(c=>c.actor===a.id&&
        (c.action==='motionClip'||c.action in a.model3d.actions)))flag('review','rigid',0,a.id+' 没有绑定模型动作');
    }
    at(0);out.rewindDifference=difference(picture(cv),first);
    if(out.rewindDifference>.00001)flag('error','rewind',0,'倒拖后同一时刻画面发生变化');
    if(review)out.acting=await ActingReview.comparisons(page,pool,cache,score,cv,at,review,number,out.issues,moments);
    if(page.version===2&&typeof MeshStage!=='undefined')MeshStage.release(scene);
    cache.clear();cv.width=cv.height=1;
    return out;
  };
})();
