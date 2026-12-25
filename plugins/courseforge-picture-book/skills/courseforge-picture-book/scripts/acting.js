// Only loaded by audit_book.py --acting. The book itself never includes this code.
const ActingReview=(()=>{
  const MAX_SHOTS=30, MAX_EXTRA=480, MAX_GROUPS=4096, MAX_CUTS=160;
  const point=(x,y)=>({x,y});
  const connector=new Set(['grab','place','give','lift','release','throw','drop','pull','push','hug','reach']);
  const energetic=new Set(['walkTo','runTo','carry','jump','hopTo','bendDown','wave','fallBack','flyTo']);
  const round=ms=>Math.round(ms);
  const pad=(v,n=2)=>String(v).padStart(n,'0');
  const clock=t=>pad(Math.floor(t/60000))+':'+pad(Math.floor(t/1000)%60)+'.'+pad(t%1000,3);

  // Keep neighbouring instants together. When a tier does not fit, spread its
  // remaining slots across the whole page rather than keeping only the intro.
  function select(groups,limit){
    const picked=new Map();
    for(const tier of [...new Set(groups.map(g=>g.rank))].sort((a,b)=>a-b)){
      const rows=groups.filter(g=>g.rank===tier).sort((a,b)=>a.times[0]-b.times[0]);
      const visit=(lo,hi,queue)=>{
        if(lo>=hi)return;
        const middle=(lo+hi)>>1;
        queue.push([lo,middle],[middle+1,hi]);
        const g=rows[middle],fresh=g.times.filter(t=>!picked.has(t));
        if(picked.size+fresh.length>limit)return;
        for(const t of g.times){
          if(!picked.has(t))picked.set(t,new Set());
          picked.get(t).add(g.tags.get(t));
        }
      };
      const queue=[[0,rows.length]];
      for(let i=0;i<queue.length;i++)visit(...queue[i],queue);
    }
    return [...picked].sort(([a],[b])=>a-b).map(([ms,tags])=>({ms,labels:[...tags]}));
  }
  function schedule(score,stills,moments=[]){
    const duration=score.duration,groups=new Map(),cuts=new Set();
    let skippedEvents=0;
    function boundary(t){
      if(t<=0||t>duration)return;
      // Independent pose, socket and root tracks often use the same instant.
      // Keep fractional positions, including boundaries of repeated cycles.
      const key=round(t*1e6)/1e6;
      if(cuts.size<MAX_GROUPS||cuts.has(key))cuts.add(key);
    }
    function offer(rank,ms,label,neighbours=false){
      const t=Math.min(duration,Math.max(0,round(ms)));
      const times=neighbours?[t-1,t,t+1].filter(s=>s>=0&&s<=duration):[t];
      const key=times.join('/');
      if(groups.has(key)&&groups.get(key).rank<=rank)return;
      if(!groups.has(key)&&groups.size>=MAX_GROUPS&&rank>1){skippedEvents++;return}
      const tags=new Map(times.map(s=>[s,label+(s===t?'':s<t?'前 1 ms':'后 1 ms')]));
      groups.set(key,{rank,times,tags});
    }
    for(const mark of moments)offer(-1,mark.ms,'线索 · '+mark.subject);
    offer(0,0,'开场');offer(0,duration,'收尾');
    for(const t of stills.slice(1,4))offer(5,t,'节奏');
    for(const c of score.clips){
      const middle=(c.start+c.end)/2;
      const model=score.scene?.actors?.find(a=>a.id===c.actor)?.model3d;
      if(model?.focusSocket&&(c.action==='motionClip'||Object.hasOwn(model.actions||{},c.action))){
        boundary(c.start);boundary(c.end);
      }
      if(c.action==='turn'){
        boundary(middle);
        offer(1,middle,'转身',true);
      }else if(c.action==='keyframes'){
        const n=c.keys.length-1,cycles=c.cycles||1,total=cycles*n;
        const step=c.interpolation==='step',budget=Math.min(total,MAX_EXTRA);
        boundary(c.start);
        skippedEvents+=total-budget;
        for(let i=0;i<budget;i++){
          const k=budget===1?0:round(i*(total-1)/(budget-1));
          const phase=Math.floor(k/n)+c.keys[1+k%n].t;
          // A final duplicate key closes a hold. It is not a pose change.
          const a=c.keys[k%n],b=(k%n===n-1&&k+1<total)?c.keys[0]:c.keys[1+k%n];
          if(step&&['x','y','angle','sx','sy','opacity'].every(key=>a[key]===b[key]))continue;
          if(step||k%n===n-1&&k+1<total)boundary(c.start+phase*c.span/cycles);
          offer(step?3:5,c.start+phase*c.span/cycles,step?'换姿':'关键帧',step);
        }
        if(step&&c.start>0)offer(3,c.start,'切入',true);
      }else if(connector.has(c.action)){
        offer(2,c.start,['throw','drop','release'].includes(c.action)?'松手':'起手');
        offer(2,c.end,'接触或落点');
        if(c.action==='throw'&&(c.arc??124)>0&&c.from&&c.to){
          const phase=.5-(c.to[1]-c.from[1])/(8*(c.arc??124));
          if(phase>0&&phase<1)offer(2,c.start+phase*c.span,'抛物最高点');
        }
        offer(3,middle,'动作中段');
      }else if(energetic.has(c.action)||c.action==='moveTo'){
        offer(3,middle,'动作中段');offer(4,c.end,'落点');
        if(c.action==='moveTo'&&c.arc>0&&c.from&&c.dest){
          // moveTo uses smoothstep for displacement and a parabola for the arc.
          const slope=u=>6*u*(1-u)*(c.dest[1]-c.from[1])-4*c.arc*(1-2*u);
          let a=0,b=1;
          for(let i=0;i<20;i++){const u=(a+b)/2;if(slope(u)>0)b=u;else a=u}
          offer(2,c.start+(a+b)*c.span/2,'弧线最高点');
        }
      }else offer(6,middle,'动作中段');
    }
    const candidates=new Set([...groups.values()].flatMap(g=>g.times));
    const extra=select([...groups.values()],MAX_EXTRA).map(sample=>sample.ms);
    return {
      extra,cuts:[...cuts].sort((a,b)=>a-b),
      choose(issues){
        for(const item of issues)if(item.code.startsWith('acting-')){
          const discontinuity=item.code.endsWith('-jump');
          offer(0,item.ms,discontinuity?'位移突变':'待复核',discontinuity);
        }
        const all=[...groups.values()];
        const count=new Set(all.flatMap(g=>g.times)).size;
        const shots=select(all,MAX_SHOTS);
        return {shots,candidates:count,omitted:count-shots.length,skippedEvents,
          probeCandidates:candidates.size,probeSelected:extra.length};
      }
    };
  }

  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  function crosses(p,q,face,radius,painted,joint){
    const dx=q.x-p.x,dy=q.y-p.y;
    const u=((face.x-p.x)*dx+(face.y-p.y)*dy)/(dx*dx+dy*dy||1);
    // A bent sleeve's shared elbow is inside its outline. Exclude only the
    // outer endpoints, where a hand near the mouth may be intentional.
    if((u<=.04&&p!==joint)||(u>=.96&&q!==joint))return false;
    const f=Math.max(0,Math.min(1,u));
    const onArm=point(p.x+f*dx,p.y+f*dy);
    if(distance(onArm,face)>=radius)return false;
    // Test the actual illustration when available. A joint can cross the
    // face even when the corresponding area of the sleeve is transparent.
    return !painted||painted(face)||painted(point(.3*face.x+.7*onArm.x,.3*face.y+.7*onArm.y));
  }
  function visiblePart(p,nodes){
    const alpha=(nodes[p.on||'root']?.opacity??0)*(p.opacity??1);
    if(alpha<.08||p.scale===0)return false;
    if(p.image||p.stroke&&p.stroke!=='none')return true;
    if(typeof p.fill==='string')return !/^(none|transparent|#[\da-f]{6}00)$/i.test(p.fill);
    return true;
  }
  // Ignore a reposition while the subject is absent. The last visible
  // drawing can disappear independently of its root (e.g. a prop becomes
  // part of a new painted pose). A shadow alone is not a visible character.
  function tracked(v){
    const joint=v.model.model3d?.focusSocket;
    return joint&&v.nodes[joint]||v.root;
  }
  function present(v,scene,actor){
    if(!v)return false;
    const r=tracked(v),m=v.model;
    if(r.opacity<.4||Math.min(Math.abs(r.sx),Math.abs(r.sy))<.02||
       r.x<0||r.y<0||r.x>scene.size[0]||r.y>scene.size[1])return false;
    if(actor&&(m.model3d||m.rig!=='free'&&!m.custom))return true;
    if(!actor&&(m.image||m.fill&&visiblePart(m,v.nodes)))return true;
    const parts=m.parts||[],illustrated=parts.some(p=>p.image);
    return parts.some(p=>{
      const n=v.nodes[p.on||'root'];
      return (!illustrated||p.image)&&visiblePart(p,v.nodes)&&n.opacity*(p.opacity??1)>=.4&&
        Math.min(Math.abs(n.sx),Math.abs(n.sy))>.01;
    });
  }
  // A grip check at a single frame cannot see a hand and its load teleport
  // together. Sample the two limits of a transition, without rasterizing.
  // This is independent of --fps and of frame rate on the reader's machine.
  function continuity(scene,score,cuts,flag){
    const width=scene.view?.[1]||scene.size[0],unit=Math.min(width,scene.size[1]);
    const count=Math.min(MAX_CUTS,cuts.length),tracks=new Map();
    const sample=t=>Rig.sample(scene,[...score.history,...score.clips.filter(c=>c.scheduled<=t)],t);
    const grip=p=>Rig.local(p.root,Rig.point(...(p.model.grips?.[0]||[0,0])));
    const rel=(p,r)=>point(p.x-r.x,p.y-r.y);
    const report={candidates:cuts.length,sampled:count,omitted:cuts.length-count,jumps:[]};
    function record(code,id,ms,value,small,large,target){
      if(!Number.isFinite(value)||value<small)return;
      const key=JSON.stringify([code,id,target]);
      if(!tracks.has(key))tracks.set(key,{code,id,target,events:[],large});
      tracks.get(key).events.push({ms,value});
    }
    for(let i=0;i<count;i++){
      const cut=cuts[count===1?0:round(i*(cuts.length-1)/(count-1))];
      const before=sample(Math.max(0,cut-.001)),after=sample(Math.min(score.duration,cut+.001));
      const visible=id=>[before,after].every(w=>present(w.actors[id]||w.props[id],scene,!!w.actors[id]));
      for(const [id,a] of Object.entries(after.actors)){
        if(!visible(id))continue;
        const b=before.actors[id],delta=distance(tracked(b),tracked(a));
        record('acting-root-jump',id,cut,delta,.025*unit,.06*unit);
        if(!a.grip||b.grip!==a.grip||!visible(a.grip))continue;
        const x=before.props[a.grip],y=after.props[a.grip];
        // Pick-up, release and ownership changes have their own contact tests.
        if(x.owner!==id||y.owner!==id||Math.min(a.weight,b.weight,x.link?.u??1,y.link?.u??1)<.999)continue;
        const from=grip(x),to=grip(y);
        // Do not count a rigid translation of the pair twice. Compare the
        // world and actor-relative displacement of the actual grip point.
        const jump=Math.min(distance(from,to),distance(rel(from,tracked(b)),rel(to,tracked(a))));
        const span=Math.max(...(y.model.size||[0]))*Math.max(Math.abs(y.root.sx),Math.abs(y.root.sy));
        // One clear change of pose may move a small item a few hand widths.
        // Require a bigger isolated shift than for the body or camera.
        record('acting-hold-jump',id,cut,jump,Math.max(.03*unit,.25*span),Math.max(.1*unit,.45*span),a.grip);
      }
      if(scene.view&&scene.narrowFocus?.length){
        const change=Math.abs(StageArt.viewLeft(scene,after)-StageArt.viewLeft(scene,before));
        const x=(w,id)=>tracked(w.actors[id]||w.props[id]).x;
        const dx=id=>Math.abs(x(after,id)-x(before,id));
        const id=scene.narrowFocus.filter(visible).sort((a,b)=>dx(b)-dx(a))[0];
        if(id&&dx(id)+.001>=change)
          record('acting-pan-jump',after.props[id]?.owner||id,cut,change,.02*width,.05*width);
      }
    }
    for(const {code,id,target,events,large} of tracks.values()){
      const peak=events.reduce((a,b)=>a.value>=b.value?a:b);
      // A small, isolated accent can be intentional. Repeated jumps in a
      // short interval or even one large discontinuity merit a closer look.
      if(peak.value<large&&!events.some((e,i)=>i>=2&&e.ms-events[i-2].ms<=1000))continue;
      const ms=round(peak.ms),delta=round(peak.value*10)/10;
      report.jumps.push({code,actor:id,...(target?{target}:{}),ms,delta,count:events.length});
      const joint=scene.actors.find(a=>a.id===id)?.model3d?.focusSocket;
      const location=joint?'角色跟随点 '+joint:'角色位置';
      const what=code==='acting-root-jump'?location:code==='acting-hold-jump'?'手中 '+target+' 的抓点':'窄屏取景';
      const hint=code==='acting-root-jump'?'检查落脚点和角色位移':
        code==='acting-hold-jump'?'检查手和道具是否缺少过渡姿势':'检查跟随目标，避免背景跟着换姿抖动';
      flag('review',code,ms,id+' · '+what+'瞬间跳变 '+delta+' 个舞台单位，共 '+events.length+' 处。'+hint,id);
    }
    return report;
  }
  // Only the author can tell which clue the reader needs at a given word.
  // Check the requested anchor with the same camera transform as paint.js.
  // This is a positional test. It cannot prove the artwork is legible.
  function focus(mark,scene,world,left,frame,flag){
    const {ms,subject,joint,radius}=mark;
    const entity=world.actors[subject]||world.props[subject];
    const node=joint==='root'?entity?.root:entity?.nodes?.[joint];
    const label=subject+' / '+joint+' · '+ms+' ms';
    if(!node||!Number.isFinite(node.x)||!Number.isFinite(node.y)){
      flag('error','acting-anchor',ms,label+' 找不到指定对象或挂点',subject);
      return {...mark,status:'missing'};
    }
    const [w,h]=scene.size,vw=scene.view?.[1]||w;
    const check=(x,y,width,r)=>{
      if(x<0||x>=width||y<0||y>=h)return 'outside';
      return Math.min(x,width-x,y,h-y)<r?'clipped':'inside';
    };
    const x=node.x*frame.scale+frame.x-left,y=node.y*frame.scale+frame.y;
    const wide=check(node.x,node.y,w,radius);
    const narrow=check(x,y,vw,radius*frame.scale);
    const hidden=node.opacity<=.01||node.sx===0||node.sy===0;
    const problems=[];
    if(hidden)problems.push('挂点透明或缩为零');
    for(const [name,state] of [['全图',wide],['窄屏',narrow]]){
      if(name==='窄屏'&&!scene.view)continue;
      if(state==='outside')problems.push(name+'看不到指定点');
      if(state==='clipped')problems.push(name+'裁掉了指定范围的一部分');
    }
    if(problems.length)flag('review','acting-focus',ms,label+' '+problems.join('，')+'。检查叙事线索与取景',subject);
    return {...mark,wide,narrow,hidden,status:problems.length?'review':'inside',
      widePoint:[node.x,node.y],narrowPoint:[x,y],narrowWidth:vw};
  }

  // A pose name alone does not animate a flattened face. Only flag explicitly
  // requested gestures with no rendering path. Idle blinks are not commands.
  function expressions(scene,score,flag){
    for(const m of scene.actors){
      const drawn=m.rig==='free'&&m.parts?.some(p=>p.image&&p.on?.startsWith('pose.'));
      if(m.model3d||(!drawn&&(m.rig!=='biped'||(!m.custom&&!m.hide?.includes('face')))))continue;
      const draws=joint=>{
        const chain=new Set([joint]);
        for(const j of m.joints||[])if(chain.has(j.parent))chain.add(j.id);
        return (m.parts||[]).some(p=>p.opacity!==0&&p.scale!==0&&(chain.has(p.on)||chain.has(p.end)));
      };
      const paintable={blink:!drawn&&draws('eye'),speak:!drawn&&draws('mouth'),smile:false};
      const seen=new Set();
      for(const c of score.clips){
        const verb=c.action;
        if(c.actor!==m.id||!Object.hasOwn(paintable,verb)||paintable[verb]||seen.has(verb))continue;
        if(verb==='speak'&&c.sounds?.length===0)continue;
        seen.add(verb);
        const reason=verb==='smile'?'smile 只驱动内置脸的嘴角':
          verb==='blink'?'blink 没有连到可画的眼部部件':'speak 没有连到可画的嘴部部件';
        flag('review','acting-expression',c.start,m.id+' · '+reason+'，请核实是否另画了对应表情',m.id);
      }
    }
  }

  const armKeys=[['shoulder','elbow','hand'],['farShoulder','farElbow','farHand']];
  const segments=armKeys.flatMap(([a,b,c])=>[[a,b],[b,c]]);
  const connectors=segments.concat(armKeys.map(([a,,c])=>[a,c,true]));
  function monitor(scene,flag,coverage){
    const previous=new Map(),plateau=new Map(),reported=new Set(),pending=new Map();
    const stretched=(id,t)=>warn('acting-stretch',t,id,'手臂一段超过设定长度的 1.65 倍，检查袖子和关节是否脱开');
    function warn(code,t,id,message){
      const key=code+'|'+id;
      if(reported.has(key))return;
      reported.add(key);flag('review',code,t,id+' · '+message,id);
    }
    function sample(t,world){
      for(const a of Object.values(world.actors)){
        const m=a.model,id=m.id,r=a.root,n=a.nodes,base=m.scale||1;
        const visible=(m.parts||[]).filter(p=>visiblePart(p,n));
        const custom=m.custom||m.rig==='free';
        const extent=custom?visible.reduce((h,p)=>Math.max(h,Math.max(...(p.size||[64]))*base*Math.abs(p.scale??1)),0):2*a.metrics.head*base;
        const shown=r.opacity>=.12&&(!custom||m.model3d||visible.length)&&extent>=scene.size[1]*.04;
        const before=previous.get(id);
        if(shown&&before&&t-before.t<=3&&before.sx*r.sx<0&&
           Math.min(Math.abs(before.sx),Math.abs(r.sx))>.34*base&&Math.min(r.opacity,before.alpha)>.65){
          warn('acting-turn',t,id,'横向朝向在几毫秒内翻转，慢放检查脸和身体是否突然镜像');
        }
        if(shown)previous.set(id,{t,sx:r.sx,alpha:r.opacity});else previous.delete(id);
        // Only the composited actor's own root counts here. A translucent
        // accessory, fading pose or smooth entrance does not mean a duplicate.
        const alpha=r.opacity;
        if(shown&&alpha>=.16&&alpha<=.83){
          const rec=plateau.get(id);
          if(!rec||Math.abs(rec.alpha-alpha)>.004||t-rec.last>260)
            plateau.set(id,{start:t,last:t,alpha});
          else{
            rec.last=t;
            if(t-rec.start>=700)warn('acting-opacity',t,id,
              '角色整体从 '+rec.start+' ms 起持续半透明，检查脸和轮廓是否发虚');
          }
        }else plateau.delete(id);
        if(!shown)continue;
        const distorted=p=>Math.max(Math.abs(p.sx),Math.abs(p.sy))>
          Math.max(.0001,2.35*Math.min(Math.abs(p.sx),Math.abs(p.sy)));
        if(distorted(r))warn('acting-stretch',t,id,'角色整体横纵缩放相差超过 2.35 倍，检查压扁或拉长');
        if(m.model3d||m.rig!=='biped')continue;
        const hidden=new Set(m.hide||[]),head=n.head;
        const faceParts=visible.filter(p=>['head','face','eye','mouth'].includes(p.on));
        const faceLayer=custom?Math.max(-Infinity,...faceParts.map(p=>p.z??40)):hidden.has('head')?-Infinity:20;
        if(head?.opacity>.15&&faceLayer!==-Infinity&&distorted(head))
          warn('acting-stretch',t,id,'头部横纵缩放相差超过 2.35 倍，检查脸是否被拉长');
        const scale=Math.max(Math.abs(r.sx),Math.abs(r.sy));
        const zones=[n.eye,n.face,n.mouth].filter(p=>p?.opacity>.15);
        const ink=(parts,at,z)=>coverage({nodes:n,model:{parts,palette:m.palette}},at,z)>.45;
        function checkFace(p,q,painted,joint){
          if(!p||!q||!head||head.opacity<.2||reported.has('acting-face|'+id))return;
          const size=Math.min(Math.abs(head.sx),Math.abs(head.sy))*a.metrics.head;
          if(zones.some(face=>crosses(p,q,face,.32*size,painted,joint)))
            warn('acting-face',t,id,'前景手臂经过眼睛、嘴或脸部中心附近，检查遮挡和动作意图');
        }
        // Straight connectors follow their two sockets, even when the rig
        // also exposes an elbow. Never test the chord of a bent sleeve.
        for(const [first,last,direct] of custom?connectors:segments){
          const far=first.startsWith('far'),p=n[first],q=n[last];
          const drawn=visible.filter(v=>v.shape!=='limb'&&v.on===first&&v.end===last);
          const front=custom?Math.max(-Infinity,...drawn.map(v=>v.z??40)):
            hidden.has(far?'farArm':'arm')?-Infinity:far?-16:38;
          if(front===-Infinity||!p||!q)continue;
          if(distance(p,q)>a.metrics.arm*scale*1.65*(direct?2:1)&&(!custom||!coverage||
             [.5,.3,.7].some(u=>ink(drawn,point(p.x+(q.x-p.x)*u,p.y+(q.y-p.y)*u),-Infinity)))){
            const side=far?'far':'near';
            const over=a.reachIssues?.some(v=>v.side===side&&v.code==='overreach'&&v.distance>1.65*v.reach);
            const sleeve=direct&&drawn.some(v=>v.image);
            if(!over&&!sleeve)stretched(id,t);
            else{
              const key=JSON.stringify([id,side,!!over,!!sleeve]);
              if(!pending.has(key))pending.set(key,{id,side,over,sleeve,t});
            }
          }
          if(front<faceLayer||faceLayer===-Infinity)continue;
          const painted=custom&&coverage?at=>ink(drawn,at,faceLayer-.001)&&ink(faceParts,at,-Infinity):null;
          checkFace(p,q,painted);
        }
        for(const part of visible){
          if(part.shape!=='limb')continue;
          // Two known arm sockets identify the sleeve even with a custom
          // third joint. A trouser leg should never count as an arm.
          const keys=[part.on,part.via,part.end];
          if(!armKeys.some(side=>side.filter(k=>keys.includes(k)).length>=2))continue;
          const joint=n[part.via],front=part.z??40,builtin=!custom&&!hidden.has('face');
          if(builtin?front<28:!faceParts.length)continue;
          // Parts at equal depth paint in array order. A higher eyebrow or
          // the clear margin of a face cutout cannot hide the entire sleeve.
          const i=visible.indexOf(part);
          const above=faceParts.filter(v=>(v.z??40)>front||((v.z??40)===front&&visible.indexOf(v)>i));
          if(!coverage&&above.length)continue;
          const painted=coverage?at=>ink([part],at,-Infinity)&&(builtin||ink(faceParts,at,-Infinity))&&
            (!above.length||!ink(above,at,-Infinity)):null;
          checkFace(n[part.on],joint,painted,joint);
          checkFace(joint,n[part.end],painted,joint);
        }
      }
    }
    // The first stretched frame may precede the peak by several samples.
    // Yield only to a more specific diagnosis actually issued for this arm.
    sample.finish=(diagnoses=[])=>{
      for(const v of pending.values()){
        if(diagnoses.some(d=>v.id===d.id&&v.side===d.side&&((v.over&&d.over)||(v.sleeve&&d.sleeve))))continue;
        stretched(v.id,v.t);
      }
    };
    return sample;
  }

  function sheet(wide,narrow,spread,number,shots,paint,still){
    const ratio=wide.width/wide.height,small=narrow.width/narrow.height;
    const h=Math.max(1,Math.min(460,Math.round(1170/(ratio+small))));
    const w=Math.round(h*ratio),s=Math.round(h*small),gap=18,top=48,bar=40;
    const frame=document.createElement('canvas');
    frame.width=w+s+3*gap;frame.height=top+shots.length*(h+bar+gap);
    const ctx=frame.getContext('2d');
    ctx.fillStyle='#f6f2e9';ctx.fillRect(0,0,frame.width,frame.height);
    ctx.imageSmoothingQuality='high';
    ctx.font='bold 21px sans-serif';ctx.fillStyle='#223735';
    ctx.fillText('第 '+number+' 页  ·  '+(spread?'左右跨页':'单页全图'),gap,32);
    ctx.fillText('窄屏单页',w+2*gap,32);
    shots.forEach(({ms,labels},row)=>{
      paint(ms);
      const y=top+row*(h+bar+gap);
      ctx.fillStyle='#193e3b';ctx.fillRect(gap,y,w+s+gap,bar);
      ctx.fillStyle='#ffffff';ctx.font='bold 19px monospace';
      ctx.fillText(clock(ms),gap+10,y+27);
      ctx.font='18px sans-serif';
      ctx.fillText(still?'静态插画':labels.slice(0,3).join(' · '),gap+170,y+27,w+s-175);
      ctx.drawImage(wide,gap,y+bar,w,h);
      ctx.drawImage(narrow,2*gap+w,y+bar,s,h);
      if(spread){
        ctx.fillStyle='#f3b860';ctx.fillRect(gap+Math.round(w/2)-2,y+bar-6,4,6);
        ctx.fillRect(gap+Math.round(w/2)-2,y+bar+h,4,6);
      }
    });
    const data=frame.toDataURL('image/jpeg',.88);
    frame.width=frame.height=1;
    return {times:shots.map(s=>s.ms),url:data};
  }
  // One small, comparable strip per leaf makes repeated compositions,
  // disappearing props and emotional discontinuities easy to inspect.
  function overview(wide,at,ms){
    const w=374,h=Math.round(w*wide.height/wide.width);
    const strip=document.createElement('canvas');
    strip.width=3*w+8;strip.height=h;
    const c=strip.getContext('2d');
    c.fillStyle='#fff';c.fillRect(0,0,strip.width,h);c.imageSmoothingQuality='high';
    ms.forEach((t,i)=>{at(t);c.drawImage(wide,i*(w+4),0,w,h)});
    const url=strip.toDataURL('image/jpeg',.87);
    strip.width=strip.height=1;
    return {times:ms,url};
  }
  async function comparisons(page,pool,cache,score,wide,at,review,number,issues,marks=[]){
    const result=review.choose(issues),spread=!!page.scene.view;
    const narrow=spread?document.createElement('canvas'):wide;
    // Just like the reader, repaint the same spread with single=true. Cropping
    // the wide canvas would omit camera tracking and narrowFrame projection.
    const raw=spread?await createScene(page,pool,narrow,cache):null;
    const paint=t=>{
      at(t);
      if(raw)raw(t,[...score.history,...score.clips.filter(c=>c.scheduled<=t)],page.scene,true);
    };
    const sheets=[];
    for(let i=0;i<result.shots.length;i+=4)
      sheets.push(sheet(wide,narrow,spread,number,result.shots.slice(i,i+4),paint,false));
    if(spread)narrow.width=narrow.height=1;
    const midpoint=round(score.duration/2);
    const key=marks.map(m=>m.ms).filter(t=>t>0&&t<score.duration)
      .sort((a,b)=>Math.abs(a-midpoint)-Math.abs(b-midpoint))[0]??midpoint;
    const strip=overview(wide,at,[0,key,score.duration]);
    return {...result,spread,number,sheets,strip};
  }
  async function still({image,ratio,number}){
    const img=new Image();img.src=image;await img.decode();
    const cv=document.createElement('canvas');
    cv.height=540;cv.width=round(540*ratio);
    const k=Math.max(cv.width/img.width,cv.height/img.height);
    const w=img.width*k,h=img.height*k;
    cv.getContext('2d').drawImage(img,(cv.width-w)/2,(cv.height-h)/2,w,h);
    const shots=[{ms:0,labels:['静态插画']}];
    return {number,shots,static:true,candidates:1,omitted:0,skippedEvents:0,probeCandidates:0,probeSelected:0,
      spread:false,sheets:[sheet(cv,cv,false,number,shots,()=>{},true)]};
  }
  return {schedule,monitor,comparisons,still,focus,expressions,continuity};
})();
