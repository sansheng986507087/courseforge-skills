// Pure time sampling. Coordinates are in page units, +y down. A rig faces
// right in its own space. IDs and species never select a drawing routine.
const Rig=(()=>{
  const PI=Math.PI, rad=PI/180, {sin,cos,hypot,atan2,max,min,abs}=Math;
  const clamp=x=>max(0,min(1,x));
  const smooth=x=>(x=clamp(x),x*x*(3-2*x));
  const mix=(a,b,u)=>a+(b-a)*u;
  const lerp=(a,b,u)=>[mix(a[0],b[0],u),mix(a[1],b[1],u)];
  const point=(x=0,y=0,angle=0,sx=1,sy=1,opacity=1)=>({x,y,angle,sx,sy,opacity});
  const offset=(p,x,y,a=0)=>point(p.x+x,p.y+y,a);
  const pos=p=>[p.x,p.y];
  function local(parent,child){
    const a=parent.angle*rad,c=cos(a),s=sin(a),dx=child.x*parent.sx,dy=child.y*parent.sy;
    return point(parent.x+c*dx-s*dy,parent.y+s*dx+c*dy,
      parent.angle+child.angle*Math.sign(parent.sx*parent.sy),parent.sx*child.sx,parent.sy*child.sy,parent.opacity*child.opacity);
  }
  function inverse(parent,p){
    const a=parent.angle*rad,c=cos(a),s=sin(a),x=p.x-parent.x,y=p.y-parent.y;
    return point((c*x+s*y)/parent.sx,(c*y-s*x)/parent.sy);
  }
  const add=(a,b)=>[a[0]+b[0],a[1]+b[1]];
  // Analytic two-link IK. Keep a continuous bend direction near full extension.
  function elbow(a,b,length,sign){
    const dx=b.x-a.x,dy=b.y-a.y,d=max(.01,hypot(dx,dy));
    const h=Math.sqrt(max(0,length*length-d*d/4))*sign;
    return point(a.x+dx/2-h*dy/d,a.y+dy/2+h*dx/d);
  }
  function transform(entity){
    const k=(entity.model.scale??1)*entity.factor;
    const base=point(...entity.at,entity.angle,k*entity.dir,k,entity.alpha);
    return entity.keys.root?local(base,entity.keys.root):base;
  }
  function keyframe(clip,u){
    const keys=clip.keys;
    let i=1;while(i+1<keys.length&&keys[i].t<u)i++;
    const a=keys[i-1],b=keys[i];
    // Hold an illustrated pose until the exact next exposure. A seek, even
    // backwards or across a spread, must never blend two complete figures.
    const f=clip.interpolation==='step' ? Number(u>=b.t) : smooth((u-a.t)/(b.t-a.t));
    const value=(k,fallback)=>mix(a[k]??fallback,b[k]??fallback,f);
    return point(value('x',0),value('y',0),value('angle',0),value('sx',1),value('sy',1),value('opacity',1));
  }
  function entity(model){
    return {model,factor:model.initialScale??1,alpha:model.opacity??1,at:model.at.slice(),dir:model.facing==='left'?-1:1,angle:model.angle||0,
      keys:Object.create(null),glow:0,grip:null,owner:null,relative:null,weight:1,
      metrics:{hip:110,body:105,head:68,arm:67,leg:57,spread:25,...model.metrics},
      feet:null,jump:0,bob:0,swing:0,energy:0,lean:0,bend:0,sit:0,look:0,blink:0,nod:0,
      smile:0,effort:0,wave:0,mouth:0,flap:0,reach:null,turn:0,hands:2};
  }
  function walk(a,o,u){
    const from=o.from,to=o.dest,scale=a.model.scale||1;
    const hop=o.action==='hopTo'||o.gait==='hop',run=o.action==='runTo';
    const distance=hypot(to[0]-from[0],to[1]-from[1])/scale;
    const load=o.loaded?o.load||0:0;
    if(distance<.01&&o.action!=='hopTo'){a.at=to.slice();return}
    const stride=max(1,a.metrics.leg*(run?2.25:1.68)*(1-.22*load));
    // Start with the trailing leg, finish with both feet under the pelvis.
    // An even number of automatic steps keeps the final support from having
    // to reach a full stride PLUS the resting stance width.
    const steps=o.steps||Math.ceil(distance/(hop?stride*1.85:stride))+1;
    const n=max(hop?1:2,!hop&&!o.steps?steps+steps%2:steps);
    const z=n*u,j=min(n-1,Math.floor(z)),phase=z-j,amp=sin(PI*phase);
    const moving=smooth(z/.48)*smooth((n-z)/.48);
    const height=o.height??(hop?90:run?43:27);
    a.energy=moving;
    if(o.action==='flyTo'||o.action==='moveTo'){
      a.at=lerp(from,to,smooth(u));
      a.at[1]-=4*u*(1-u)*(o.arc??(o.action==='flyTo'?58:0));
      if(o.action==='flyTo'){a.flap=moving*sin(z*PI*2);a.bob=7*amp*moving}
      return;
    }
    if(hop){
      const p=clamp((phase-.15)/.72),air=4*p*(1-p);
      a.at=lerp(from,to,(j+p)/n);
      a.jump=height*air;
      a.bob=-17*(sin(PI*clamp(phase/.28))+sin(PI*clamp((phase-.74)/.26)));
      a.swing=air*cos(PI*p);a.lean=air*(11-16*p);
      return;
    }
    const progress=j===0?phase*phase*(2-phase):j===n-1?1-(1-phase)**2*(1+phase):phase;
    const easeZ=(j+mix(progress,smooth(phase),.29))/n;
    a.at=lerp(from,to,easeZ);
    const h=a.metrics.spread;
    const backwards=(to[0]-from[0])*a.dir<0;
    a.contacts=[];
    a.stepCount=n;
    // A swinging foot moves between two world-space plants. The other
    // stays put, even while the pelvis rises or traverses a slope.
    a.feet=[0,1].map(side=>{
      const step=j%2===(backwards?1-side:side)?j:j-1;
      function planted(index){
        const stance=(side?1:-1)*h;
        if(index<0)return [from[0]+stance*scale*a.dir,from[1]];
        if(index>=n-2)return [to[0]+stance*scale*a.dir,to[1]];
        return lerp(from,to,(index+1.5)/n);
      }
      const weight=j===step?clamp((phase-.025)/.95):1;
      const p=lerp(planted(step-2),planted(step),smooth(weight));
      // A support ID survives consecutive samples, including sloped ground.
      // Distinguish the next strike of that same foot after a short swing.
      a.contacts[side]=weight===1?step:weight===0?step-2:null;
      const lift=weight===1?0:sin(PI*weight)**2;
      return point((p[0]-a.at[0])*a.dir/scale,(p[1]-a.at[1])/scale-height*lift,
        (backwards?18:-18)*lift*cos(PI*weight));
    });
    a.swing=sin(PI*(z-.48))*moving;
    a.bob=amp*amp*(run?15:7)*(1-.6*load);
    a.lean=((run?14:4)*(backwards?-1:1)-8*load)*moving;
  }
  function targetPoint(a,p,other){
    if(other)return other.at.slice();
    return p?.at?.slice()||a.at.slice();
  }
  function link(p,a,joint,from,offset,u){
    p.link={joint,from,offset:offset||[0,0],u};a.driven=true;
  }
  function release(p,a){
    p.owner=null;p.relative=null;p.link=null;a.grip=null;a.driven=false;
  }
  function take(p,a,relative,hands){
    p.owner=a.model.id;p.relative=relative;p.link=null;a.driven=false;
    a.grip=p.model.id;a.hands=hands??2;
  }
  // Secondary motion is reconstructed from the authored path, not the last RAF.
  // A delayed joint can still move after a stop or a page turn. Reverse seeks
  // evaluate the same velocity and damped release at the requested instant.
  function followAngle(spec,obj,world){
    const delay=spec.lag_ms??90, settle=spec.settle_ms??420;
    const wind=spec.wind||0, limit=spec.swing??18;
    let impulse=0;
    for(const o of world.clips){
      const own=o.actor===obj.model.id||(!o.actor&&o.target===obj.model.id);
      if(!own)continue;
      const elapsed=world.time-o.start-delay;
      if(elapsed<0||elapsed>o.span+settle)continue;
      const u=clamp(elapsed/o.span),r=clamp((elapsed-o.span)/settle);
      const travel=['walkTo','runTo','moveTo','carry','flyTo','hopTo','fallBack'].includes(o.action);
      let speed=0;
      if(travel&&o.from&&o.dest){
        const dx=o.dest[0]-o.from[0],dy=o.dest[1]-o.from[1];
        speed=Math.tanh((dx*obj.dir-.46*dy)*2.4/o.span/(obj.model.scale||1));
      }else if(o.action==='jump'||o.action==='bendDown'||o.action==='stand'||o.action==='lift'){
        speed=(o.action==='bendDown'?-.45:.56)*(o.action==='jump'?1-2*u:1);
      }else if(o.action==='keyframes'&&(o.joint||'root')==='root'){
        const p=keyframe(o,clamp(u-32/o.span)),q=keyframe(o,clamp(u+32/o.span));
        speed=Math.tanh(((q.x-p.x)-.35*(q.y-p.y)+q.angle-p.angle)/30);
      }else continue;
      const envelope=smooth(u*6)*(1-.25*smooth((u-.8)*5));
      const flutter=.82+.18*sin(elapsed*.024);
      const release=cos(2.65*PI*r)*Math.exp(-2.4*r)*(1-smooth(r));
      impulse+=speed*envelope*flutter*release;
    }
    return limit*Math.tanh(impulse)+wind*(sin((world.ms-delay)*.0042)*.7+sin((world.ms-delay)*.0091)*.3);
  }
  function trace(world,o,p,a,u){
    // Approach the start, then cover equal arc length per unit time.
    const path=o.points, first=path[0], fraction=smooth((u-.16)/.84);
    let length=fraction*o.length,index=1;
    while(index<path.length-1&&o.distances[index]<length)index++;
    const t=(length-o.distances[index-1])/max(.000001,o.distances[index]-o.distances[index-1]);
    const tip=lerp(path[index-1],path[index],clamp(t));
    p.link=null;a.driven=false;
    // A path is in world coordinates. Resolve the nib after all overlapping
    // walking, jumping and rotation clips have contributed their transforms.
    if(u>=1&&o.endHold)p.relative=o.endHold;
    else p.stroke={from:o.from,tip,weight:smooth(u/.16)};
    if(u>.16)world.traces.push({clip:o,path:[...path.slice(0,index),tip]});
  }
  function apply(world,o,t){
    const {actors,props}=world;
    const a=actors[o.actor],p=props[o.target],other=actors[o.target];
    const u=clamp((t-o.start)/o.span),v=smooth(u),pulse=sin(u*PI),amp=o.amount??1;
    const delta=t-o.start;
    const target=p||other||a;
    switch(o.action){
      case 'change':
        p.alpha=mix(o.prevAlpha,o.opacity??o.prevAlpha,v);
        p.factor=mix(o.prevFactor,o.scale??o.prevFactor,v);
        break;
      case 'trace':trace(world,o,p,a,u);break;
      case 'keyframes':{
        const node=a||p;
        const q=o.cycles&&o.cycles>1&&u<1?(o.cycles*u)%1:u;
        const f=keyframe(o,q),k=o.joint||'root';
        node.keys[k]=o.additive&&node.keys[k]?local(node.keys[k],f):f;
        break;
      }
      case 'moveTo':
        if(!a){
          p.at=lerp(o.from,o.dest,v);p.at[1]-=4*u*(1-u)*(o.arc||0);
          p.angle=mix(o.fromAngle,o.angle??o.fromAngle,v);break;
        }
        // fall through
      case 'walkTo':case 'runTo':case 'hopTo':case 'carry':case 'flyTo':
        walk(a,o,u);break;
      case 'turn':
        if(u>=.5)a.dir=o.facing==='left'?-1:1;
        a.turn=pulse;a.bob-=9*pulse;break;
      case 'look':{
        if(o.aim){
          const dest=o.to||targetPoint(a,p,other);
          const dy=dest[1]-a.at[1]+(a.metrics.hip+a.metrics.body)*(a.model.scale||1);
          const aim=Math.atan2(dy,max(40,abs(dest[0]-a.at[0])));
          a.gaze=(a.gaze||0)+aim*pulse;
          a.look+=amp*pulse*Math.sign((dest[0]-a.at[0])*a.dir);
        }else a.look+=amp*pulse;
        break;
      }
      case 'blink':a.blink=max(a.blink,smooth(pulse*1.32));break;
      case 'smile':a.smile=mix(a.smile,amp,v);break;
      case 'nod':a.nod+=amp*pulse*sin(u*PI*2*(o.cycles||1));break;
      case 'speak':{
        if(!o.sounds)a.mouth=max(a.mouth,Math.pow(abs(sin(PI*u*(o.syllables||4))),1.4));
        else{
          const mark=o.sounds.find(([x,y])=>delta>=x&&delta<y);
          if(mark)a.mouth=max(a.mouth,sin(PI*(delta-mark[0])/(mark[1]-mark[0])));
        }
        break;
      }
      case 'wave':a.wave+=pulse*amp;a.waveAngle=sin(u*PI*2*(o.cycles||3));break;
      case 'reach':
        a.reach={to:o.to??targetPoint(a,p,other),prop:o.useGrips?p:null,weight:o.hold?v:pulse,hands:o.hands||1};break;
      case 'sit':a.sit=mix(a.sit,amp,v);break;
      case 'stand':a.bend*=1-v;a.sit*=1-v;break;
      case 'bendDown':a.bend=mix(a.bend,o.fitHeight?o.depth:amp,v);break;
      case 'jump':
        a.jump+=(o.height??108)*4*u*(1-u);a.swing+=pulse*.7;break;
      case 'fallBack':{
        a.at=lerp(o.from,o.dest,v);a.sit=smooth(u/.82);
        a.jump+=(o.height??64)*4*u*(1-u);
        a.lean-=34*pulse+10*v;
        break;
      }
      case 'grab':
        take(p,a,o.relative,o.hands);
        if(o.joint)link(p,a,o.joint,o.from,o.offset,v);
        a.weight=o.pregrasp?1:smooth(u/.88);a.reach=null;break;
      case 'hug':case 'lift':case 'pull':{
        const pull=o.action==='pull',strong=!pull||(o.strength??1)>=(p.model.resistance??1);
        const load=o.loaded?o.load:0;
        const rise=pull?smooth((u-.56)/.44):smooth((u-.16*load)/(1-.16*load));
        const effort=pull?Math.min(1,o.strength??1)*pulse:0;
        a.effort+=effort+load*pulse*.55;
        a.bend*=1-(strong?rise:0);
        if(o.action==='hug')a.lean+=10*v;
        const rel=lerp(o.relative,o.endRelative,strong?rise:0);
        rel[0]+=effort*(-8+3*sin(delta*.061));rel[1]-=10*effort+sin(PI*rise)*(o.arc??12);
        if(p.link)p.link.offset=rel;else p.relative=rel;
        p.angle=mix(o.fromAngle,o.angle??o.fromAngle,strong?rise:0);
        break;
      }
      case 'place':case 'give':{
        // A socket drives its load until release. A hand solved by IK works
        // in the opposite direction: the authored path drives the hand.
        p.angle=mix(o.fromAngle,o.angle??o.fromAngle,v);
        const receiver=actors[o.toActor];
        if(o.wasLinked){
          if(u>=1&&o.landing){
            p.at=o.landing.slice();release(p,a);
            if(receiver){
              const rel=lerp(o.receivedAt,o.endRelative,smooth((delta-o.span)/300));
              take(p,receiver,rel,o.hands);receiver.weight=1;receiver.reach=null;
              if(o.toJoint)link(p,receiver,o.toJoint,p.at,null,1);
            }
          }else if(receiver){
            receiver.reach={prop:p,weight:smooth((u-.13)/.77),hands:o.hands||2};
          }
          break;
        }
        const to=receiver?pos(local(transform(receiver),point(...o.endRelative))):o.to;
        const q=lerp(o.from,to,v);
        q[1]-=4*v*(1-v)*(o.arc??16);
        p.link=null;a.driven=false;
        if(u<1)p.worldPoint=q;
        if(receiver&&u<1)receiver.reach={to:q,prop:p,weight:smooth((u-.13)/.77),hands:o.hands||2};
        if(u>=1){
          p.at=q;release(p,a);
          if(receiver){
            take(p,receiver,o.endRelative,o.hands);receiver.weight=1;receiver.reach=null;
            if(o.toJoint)link(p,receiver,o.toJoint,p.at,null,1);
          }
          const k=1-smooth((delta-o.span)/300);
          if(k>0&&!o.wasLinked)a.reach={points:o.releasePoints,weight:k,hands:a.hands};
        }
        break;
      }
      case 'throw':case 'drop':case 'release':{
        release(p,a);
        const dest=o.to??o.from;
        p.at=lerp(o.from,dest,o.action==='drop'?u*u:u);
        p.at[1]-=4*u*(1-u)*(o.arc??(o.action==='throw'?124:0));
        p.angle=mix(o.fromAngle,o.angle??o.fromAngle,v);
        if(!o.wasLinked)a.reach={points:o.releasePoints,weight:1-smooth(u*2.5),hands:a.hands};break;
      }
      case 'push':
        p.at=lerp(o.from,o.to,v);
        a.reach={to:p.at,prop:p,weight:smooth(min(u,1-u)*7),hands:o.hands||2};break;
      case 'glint':target.glow=max(target.glow,pulse);break;
    }
  }
  function joints(a,world){
    const m=a.metrics,t=world.ms*.001,root=a.root,q=a.model.rig==='quadruped';
    const bird=a.model.rig==='flyer',bend=a.bend*(1-.44*a.effort);
    const sockets=Object.create(null),joint=a.keys;
    sockets.root=root;
    const add=(id,p,parent=root)=>{
      const x=joint[id]?local(p,joint[id]):p;
      sockets[id]=local(parent,x);return sockets[id];
    };
    if(a.model.rig!=='free'){
      const breath=sin(t*3.72)*1.6;
      const tilt=(q?0:6)+(q?16:47)*bend-17*a.effort+a.lean+4*a.look;
      const hip=point((q?-68:0)-25*bend-(q?0:14*a.sit),
        -m.hip+.36*m.hip*bend+.54*m.hip*a.sit-a.bob+breath,tilt);
      const hipWorld=add('hip',hip);
      const chest=add('chest',q?point(m.body,0):point(0,-m.body),hipWorld);
      const neck=add('neck',q?point(m.head*.5,-m.head*.27):point(0,-m.head*.17),chest);
      const head=add('head',point((q?.47:.17)*m.head+6*a.look,
        -(q?.41:.74)*m.head+3*a.nod, -tilt*.7-11*a.look+16*a.nod+2.1*a.swing+(a.gaze||0)*23),neck);
      add('face',point(m.head*.18,0),head);
      add('eye',point(m.head*.33,-.05*m.head,0,1,max(.03,1-a.blink)),head);
      add('mouth',point(m.head*.42,.32*m.head,0,1,1+a.mouth*1.2),head);
      add('tail',point(-m.spread,-6,10*sin(t*4.2)+14*a.swing-16*bend),hipWorld);
      const hp=inverse(root,hipWorld),sh=inverse(root,chest);
      for(const side of [0,1]){
        const far=!side,sign=far?-1:1;
        const foot=a.feet?.[side]??point(sign*m.spread,0);
        const f=offset(foot,(q?-68:0)+a.sit*46+12*a.energy*a.jump/(a.jump+1),0,foot.angle);
        const leg=offset(hp,sign*m.spread*.50,3);
        const knee=elbow(leg,offset(f,0,-10),m.leg,q?1:-1);
        if(far)add('farHip',leg);
        add(far?'farKnee':'knee',knee);
        add(far?'farFoot':'foot',f);
        add(far?'farAnkle':'ankle',offset(f,0,-10,f.angle));
        if(q){
          const front=a.feet?.[1-side]??point(-sign*m.spread,0);
          const plant=offset(front,m.body-68,0,front.angle);
          const base=offset(sh,0,-2);
          add(far?'farFrontHip':'frontHip',base);
          add(far?'farFrontFoot':'frontFoot',plant);
          add(far?'farFrontKnee':'frontKnee',elbow(base,plant,m.leg,-1));
        }
        const shoulder=offset(sh,-sign*m.spread*.74,10+side*3);
        const swing=sign*a.swing;
        let hand=offset(shoulder,24+70*swing+18*bend,1.38*m.arm-26*abs(swing)-13*bend);
        if(a.wave&&!far)hand=point(mix(hand.x,shoulder.x+40+40*a.waveAngle,a.wave),
          mix(hand.y,shoulder.y-1.5*m.arm,a.wave),32*a.waveAngle);
        const p=world.props[a.grip]||a.reach?.prop;
        const weight=a.grip?a.weight:a.reach?.weight||0;
        const hands=a.grip?a.hands:a.reach?.hands;
        if(!a.driven&&weight>0&&(!far||hands===2)){
          let dest;
          if(p){
            const grips=p.model.grips||[];
            const grip=grips[far?1:0]||grips[0]||[0,0];
            dest=local(p.root,point(...grip));
          }else if(a.reach.points)dest=a.reach.points[far?1:0];
          else dest=point(...a.reach.to);
          const hold=inverse(root,dest);
          hand=point(mix(hand.x,hold.x,weight),mix(hand.y,hold.y,weight),weight*12);
        }
        add(far?'farShoulder':'shoulder',shoulder);
        add(far?'farElbow':'elbow',elbow(shoulder,hand,m.arm,1));
        add(far?'farHand':'hand',hand);
        add(far?'farWing':'wing',point(-10,0,(far?18:-15)+
          (bird?33:15)*(a.flap||.32*sin(t*7))+a.wave*40),chest);
      }
    }
    a.nodes=sockets;
    if(a.model.model3d&&typeof MeshStage!=='undefined')MeshStage.project(a,world);
    custom(a);
  }
  function custom(obj,world=obj.world){
    for(const j of obj.model.joints||[]){
      const parent=obj.nodes[j.parent||'root'],d=point(...(j.at||[0,0]),j.angle||0);
      if(j.follow)d.angle+=followAngle(j.follow,obj,world);
      obj.nodes[j.id]=local(parent,obj.keys[j.id]?local(d,obj.keys[j.id]):d);
    }
  }
  function sample(scene,clips,ms,bones=true){
    const actors=Object.create(null),props=Object.create(null);
    const state={ms,actors,props};
    state.ms=ms+(scene.elapsed||0);
    state.time=ms;state.clips=clips;state.traces=[];
    for(const spec of scene.actors)actors[spec.id]=entity(spec);
    for(const spec of scene.props)props[spec.id]=entity(spec);
    for(const v of [...Object.values(actors),...Object.values(props)]){
      if(v.model.joints?.some(j=>j.follow))v.world={time:ms,ms:state.ms,clips};
    }
    for(const p of Object.values(props))if(p.model.heldBy){
      const a=actors[p.model.heldBy];
      take(p,a,pos(inverse(transform(a),point(...p.at))),p.model.hands);
      if(p.model.joint)link(p,a,p.model.joint,p.at,p.model.offset,1);
    }
    for(const o of clips)if(ms>=o.start)apply(state,o,ms);
    for(const a of Object.values(actors)){
      a.at[1]-=a.jump;
      a.root=transform(a);
      a.root.sx*=1-.42*a.turn;
      const cycle=(state.ms+a.model.id.length*313)%3560;
      a.blink=clamp(max(a.blink,1-abs(cycle-3280)/91));
    }
    for(const p of Object.values(props)){
      if(p.link){
        const actor=actors[p.owner],bind=p.link;
        // This joint drives the item. Its grip is aligned after rotation,
        // so a hook, beak or custom tool can carry a non-centred load.
        joints(actor,state);
        const joint=actor.nodes[bind.joint];
        const contact=local(joint,point(...bind.offset));
        const grip=local(transform(p),point(...(p.model.grips?.[0]||[0,0])));
        p.at=lerp(bind.from,[contact.x-grip.x+p.at[0],contact.y-grip.y+p.at[1]],bind.u);
      }else if(p.stroke){
        const {tip,from,weight}=p.stroke;
        const nib=local(transform(p),point(...(p.model.tip||[0,0])));
        p.at=lerp(from,[tip[0]-nib.x+p.at[0],tip[1]-nib.y+p.at[1]],weight);
      }else if(p.worldPoint)p.at=p.worldPoint;
      else if(p.owner)p.at=pos(local(actors[p.owner].root,point(...p.relative)));
      p.root=transform(p);p.nodes={root:p.root};custom(p);
    }
    if(bones)for(const a of Object.values(actors))joints(a,state);
    return state;
  }
  function prepare(scene,clips){
    // Capture each action's starting transform from the preceding prefix.
    // No previous rendered frame, timers or mutable global character state.
    const prepared=[],pending=new Set();
    function settle(t){
      for(const clip of pending){
        const end=clip.start+clip.span;
        if(end>t)continue;
        // Sample the exact boundary with every overlapping motion included.
        // Once detached the item stays there, even on a reverse seek. QA
        // compares the physical landing with the requested target.
        const w=sample(scene,prepared,end,false),p=w.props[clip.target];
        if(clip.action==='trace')clip.endHold=pos(inverse(w.actors[clip.actor].root,point(...p.at)));
        else{
          clip.landing=p.at.slice();
          if(clip.action==='give')clip.receivedAt=pos(inverse(w.actors[clip.toActor].root,point(...p.at)));
        }
        pending.delete(clip);
      }
    }
    for(const o of clips){
      settle(o.start);
      const w=sample(scene,prepared,o.start,false);
      const a=w.actors[o.actor],p=w.props[o.target],other=w.actors[o.target];
      if(o.action==='change'){o.prevAlpha=p.alpha;o.prevFactor=p.factor}
      if(o.action==='trace'){
        delete o.endHold;pending.add(o);
        o.distances=[0];o.length=0;
        for(let i=1;i<o.points.length;i++){
          const [x,y]=o.points[i-1],q=o.points[i];
          o.length+=hypot(q[0]-x,q[1]-y);o.distances.push(o.length);
        }
      }
      if(o.fitHeight){
        const target=o.to||p.at;
        const h=(a.at[1]-target[1])/(a.model.scale||1),m=a.metrics;
        o.depth=clamp((m.hip+m.body-m.arm*1.12-h)/max(1,m.hip*.72));
      }
      if(o.loaded)o.load=clamp(((p?.model.mass||1)-.5)/3);
      if(['walkTo','hopTo','runTo','carry','flyTo','moveTo','fallBack'].includes(o.action)){
        const who=a||p;
        o.from=who.at.slice();o.fromAngle=who.angle;
        o.dest=o.to?.slice();
        if(o.action==='fallBack')o.dest=add(o.from,[-(o.distance??118)*a.dir,0]);
        if(o.alignLoad)o.dest=[o.dest[0]-a.dir*a.metrics.arm*1.48*(a.model.scale||1),o.from[1]];
        if(!o.dest){
          const goal=targetPoint(a,p,other);
          const gap=o.approach?a.metrics.arm*1.48:(other?224:146);
          o.dest=[goal[0]-(o.stop??gap)*a.dir*(a.model.scale||1),o.from[1]];
        }
      }
      if(p&&a&&!['walkTo','hopTo','runTo','carry','flyTo','moveTo','fallBack'].includes(o.action)){
        o.from=p.at.slice();o.fromAngle=p.angle;
        o.wasLinked=!!p.link;
        o.relative=p.link?.offset??pos(inverse(a.root,p.root));
        const r=w.actors[o.toActor]||a;
        const up=r.metrics.hip+r.metrics.body;
        const carry=[r.metrics.arm*1.55,-up+35];
        o.endRelative=o.offset??(o.action==='hug'?[52,-up+35]:o.wasLinked&&o.action!=='give'?[0,-80]:carry);
        if(o.action==='give')o.dest=pos(local(r.root,point(...o.endRelative)));
        if(o.action==='place')o.dest=o.to;
      }else if(p&&!a){o.from=p.at.slice();o.fromAngle=p.angle}
      // A handle can be far from an object's pivot. Preserve each fingertip
      // in world coordinates when ownership changes, even for rotating props.
      if((o.action==='place'||o.action==='give')&&o.wasLinked){
        delete o.landing;
        o.attachment={joint:p.link.joint,offset:p.link.offset.slice()};
        pending.add(o);
      }else if(['place','give','release','throw','drop'].includes(o.action)){
        const end=o.action==='give'||o.action==='place';
        const atRelease=end?sample(scene,[...prepared,o],o.start+o.span-0.0001,false).props[o.target]:p;
        const grips=atRelease.model.grips||[];
        o.releasePoints=[0,1].map(i=>local(atRelease.root,point(...(grips[i]||grips[0]||[0,0]))));
      }
      prepared.push(o);
    }
    settle(Infinity);
  }
  return {prepare,sample,local,point};
})();
