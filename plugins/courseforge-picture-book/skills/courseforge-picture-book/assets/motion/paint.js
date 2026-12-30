// A part is authored in its socket's local coordinates. Two-ended parts
// stretch between sockets (e.g. an illustrated sleeve between shoulder and elbow).
const StageArt=(()=>{
  const {point,local}=Rig, PI=Math.PI, circle=2*PI;
  const tones={body:'#c67643',belly:'#ffe6bf',head:'#d88c54',limb:'#b86836',far:'#98522f',
    paw:'#efaf77',foot:'#733f2c',eye:'#30252b',ink:'#513329',cheek:'#ef8877',shine:'#fff7dc',
    accent:'#386c70',wing:'#367e88',mouth:'#833b35',shadow:'#482e26'};
  const paths=new WeakMap();
  function assets(s){
    const keys=new Set();
    if(s.background)keys.add(s.background);
    for(const m of [...s.actors,...s.props]){
      if(m.image)keys.add(m.image);
      for(const p of m.parts||[])if(p.image)keys.add(p.image);
    }
    return keys;
  }
  // A narrow, linked scene may follow a group of subjects across the spine.
  // Use world coordinates only so both pages agree at the handoff, and
  // direct seeks yield the same crop without a previous camera position.
  function viewLeft(scene,world){
    const [left,width]=scene.view;
    if(scene.canvasArt&&CanvasArt.focus){
      const x=CanvasArt.focus(world,scene);
      if(Number.isFinite(x))return Math.min(scene.size[0]-width,Math.max(0,x-width/2));
    }
    if(!scene.narrowFocus)return left;
    let near=Infinity,far=-Infinity;
    for(const id of scene.narrowFocus){
      const obj=world.actors[id]||world.props[id],socket=obj.model?.model3d?.focusSocket;
      const {x}=(socket&&obj.nodes?.[socket])||obj.root;
      near=Math.min(near,x);far=Math.max(far,x);
    }
    const pan=scene.narrowFrame?.panX??0;
    return Math.min(scene.size[0]-width,Math.max(0,(near+far)/2+pan-width/2));
  }
  // Map foreground points in world units. The crop is applied separately, so
  // both pages, all attachments and the inspector share the same projection.
  function foregroundFrame(scene,left){
    const frame=scene.view&&scene.narrowFrame;
    if(!frame)return {scale:1,x:0,y:0};
    const {scale,anchorY}=frame;
    return {scale,x:(left+scene.view[1]/2)*(1-scale),y:anchorY*(1-scale)};
  }
  function stage(canvas,scene,art,probe=false){
    const c=canvas.getContext('2d',{alpha:probe,willReadFrequently:probe});
    const [W,H]=scene.size;
    // A spread page shows one half of a two-page stage: view=[left edge, width].
    const [X0,VW]=scene.view||[0,W];
    const ellipse=(x,y,w,h,color,angle=0)=>{
      c.beginPath();c.ellipse(x,y,Math.abs(w),Math.abs(h),angle,0,circle);c.fillStyle=color;c.fill();
    };
    function fill(shape,color){
      c.fillStyle=color;c.fill(shape);
    }
    function capsule(nodes,width,color,shine){
      c.lineCap=c.lineJoin='round';c.beginPath();c.moveTo(nodes[0].x,nodes[0].y);
      for(const p of nodes.slice(1))c.lineTo(p.x,p.y);
      c.lineWidth=width;c.strokeStyle=color;c.stroke();
      if(shine){
        c.save();c.translate(0,-width*.12);c.globalAlpha*=.22;
        c.lineWidth=width*.44;c.strokeStyle=shine;c.stroke();c.restore();
      }
    }
    function scope(node,render){
      c.save();
      c.translate(node.x,node.y);
      c.rotate(node.angle*PI/180);c.scale(node.sx,node.sy);
      c.globalAlpha*=Math.max(0,Math.min(1,node.opacity));
      render();c.restore();
    }
    function pieces(v,add){
      const spec=v.model,N=v.nodes,palette=spec.palette||{};
      const solid=s=>s?.startsWith?.('$')?palette[s.slice(1)]||tones[s.slice(1)]||'#58321d':s;
      const color=value=>{
        const s=solid(value);
        if(!s||typeof s==='string')return s;
        const g=s.radial?c.createRadialGradient(s.radial[0],s.radial[1],0,...s.radial):
          c.createLinearGradient(...s.linear);
        for(const [v,col] of s.stops)g.addColorStop(v,solid(col));
        return g;
      };
      for(const p of spec.parts||[]){
        add(p.z??40,()=>{
          if(p.shape==='limb'){LimbArt.draw(c,p,N,color);return}
          const n=N[p.on||'root'];
          let anchor=n;
          const key=p.image&&art[p.image];
          const [w,h]=p.size||[key?.naturalWidth||50,key?.naturalHeight||50];
          if(p.end){
            const b=N[p.end],dx=b.x-n.x,dy=b.y-n.y;
            anchor=point(n.x,n.y,Math.atan2(dy,dx)*180/PI,Math.hypot(dx,dy)/w,
              n.sy*Math.sign(n.sx),n.opacity);
          }
          const [px,py]=p.pivot||[p.end?0:.5,.5];
          const node=local(anchor,point(...(p.at||[0,0]),p.angle||0,p.scale??1,p.scale??1,p.opacity??1));
          scope(node,()=>{
            if(key){
              c.drawImage(key,-px*w,-py*h,w,h);return;
            }
            let path=paths.get(p);
            if(!path){
              path=p.shape==='path'?new Path2D(p.path):new Path2D();
              if(p.shape==='rect')path.roundRect(-px*w,-py*h,w,h,Math.max(0,p.radius||0));
              else if(p.shape!=='path')path.ellipse(w*(.5-px),h*(.5-py),w/2,h/2,0,0,circle);
              paths.set(p,path);
            }
            if(p.fill!=='none')fill(path,color(p.fill)||'#845336');
            if(p.stroke){c.strokeStyle=color(p.stroke);c.lineWidth=p.strokeWidth||2;c.lineJoin=c.lineCap='round';c.stroke(path)}
          });
        });
      }
    }
    function figure(a,add){
      const spec=a.model, N=a.nodes, k=spec.scale||1;
      if(spec.model3d&&typeof MeshStage!=='undefined'&&MeshStage.ready(spec)){
        if(spec.shadow!==false&&!spec.hide?.includes('shadow')&&a.contactShadows?.length){
          add(-90,()=>{
            for(const {base,radius,strength} of a.contactShadows){
              if(strength<.01||!radius)continue;
              c.save();c.globalAlpha*=.25*strength*base.opacity;
              c.translate(base.x,base.y);c.rotate(a.root.angle*Math.PI/180);c.scale(radius*1.4,radius*.36);
              const shade=c.createRadialGradient(0,0,0,0,0,1);
              shade.addColorStop(0,spec.palette?.shadow||tones.shadow);shade.addColorStop(1,'transparent');
              ellipse(0,0,1,1,shade);c.restore();
            }
          });
        }
        add(0,()=>scope(a.root,()=>MeshStage.draw(c,a)));
        pieces(a,add);
        return;
      }
      const colors={...tones,...spec.palette},m=a.metrics;
      const hidden=new Set(spec.hide||[]);
      const four=spec.rig==='quadruped',bird=spec.rig==='flyer';
      const accent=colors.accent;
      const standard=!spec.custom&&spec.rig!=='free';
      const layer=(part,z,paint)=>{if(standard&&!hidden.has(part))add(z,paint)};
      if(!hidden.has('shadow')&&spec.shadow!==false&&(!bird||spec.shadow)){
        add(-90,()=>{
          c.save();c.globalAlpha*=.16*Math.max(.15,1-a.jump/235);
          ellipse(a.at[0],a.at[1]+a.jump,(four?142:75)*k,13*k,colors.shadow);c.restore();
          // Contact shadows follow the shoes, not the moving centre.
          if(a.striding)for(const name of ['farFoot','foot']){
            if(standard?hidden.has(name==='foot'?'leg':'farLeg'):
              !spec.parts?.some(p=>p.on===name||p.end===name))continue;
            const shoe=N[name],ground=a.at[1]+a.jump,size=m.leg*k;
            const height=Math.max(0,ground-shoe.y);
            c.save();c.globalAlpha*=.18*shoe.opacity*a.striding*Math.exp(-height/(.22*size));
            ellipse(shoe.x+.1*size*a.dir,ground,.48*size,.075*size,colors.shadow);
            c.restore();
          }
        });
      }
      if(four)layer('tail',-45,()=>scope(N.tail,()=>{
        ellipse(-44,-25,59,22,colors.limb,.57);ellipse(-80,-49,20,17,colors.belly,.7);
      }));
      function limb(side){
        const far=side==='far',legColor=far?colors.far:colors.limb;
        const base=far?'farHip':'hip', knee=far?'farKnee':'knee',foot=far?'farFoot':'foot';
        if(!bird){
          layer(far?'farLeg':'leg',far?-30:4,()=>{
            const ankle=local(N[foot],point(0,-18));
            const pants=(far?colors.farLeg:colors.leg)||legColor;
            capsule([N[base],N[knee],ankle],m.leg*.61*k,pants,!far&&colors.legShine);
            scope(N[foot],()=>{
              const size=m.leg/54;
              ellipse(7,-8,25*size,10*size,colors.sole||colors.foot);
              ellipse(7,-14,24*size,12*size,colors.foot);
              if(!far)ellipse(15,-19,8*size,2*size,'#ffffff36');
            });
          });
        }
        if(four){
          const ids=far?['farFrontHip','farFrontKnee','farFrontFoot']:['frontHip','frontKnee','frontFoot'];
          layer(far?'farFrontLeg':'frontLeg',far?-29:6,()=>{
            capsule([N[ids[0]],N[ids[1]],local(N[ids[2]],point(0,-15))],m.leg*.56*k,legColor,colors.body);
            scope(N[ids[2]],()=>ellipse(8,-11,24,13,colors.foot));
          });
        }
        if(!four&&!bird){
          const ids=far?['farShoulder','farElbow','farHand']:['shoulder','elbow','hand'];
          layer(far?'farArm':'arm',far?-16:38,()=>{
            capsule(ids.map(i=>N[i]),m.arm*.46*k,legColor,!far&&colors.body);
          });
          layer(far?'farHand':'hand',far?((a.grip&&a.hands===2)||a.reach?.hands===2?45:-8):75,()=>{
            scope(N[ids[2]],()=>{
              const paw=far?(colors.farPaw||colors.limb):colors.paw;
              ellipse(0,0,m.arm*.27,m.arm*.245,paw);
              ellipse(6,-10,m.arm*.156,m.arm*.115,paw);
              ellipse(-2,-9,m.arm*.117,m.arm*.03,'#ffffff38');
            });
          });
        }
        if(bird)layer(far?'farWing':'wing',far?-12:35,()=>{
          scope(N[far?'farWing':'wing'],()=>{
            const w=m.body*.55;
            ellipse(-.76*w,0,w,.46*w,far?colors.far:colors.wing,-.2);
            ellipse(-1.19*w,w*.21,w*.64,w*.17,colors.accent,-.16);
          });
        });
      }
      limb('far');limb('near');
      layer('body',8,()=>scope(N.hip,()=>{
        const b=m.body,wd=b*(four?.5:.54);
        if(four){
          ellipse(b*.5,0,b*.82,wd,colors.body);ellipse(b*.51,wd*.32,b*.54,wd*.52,colors.belly);
        }else{
          ellipse(0,-.43*b,wd,.78*b,colors.body);
          ellipse(wd*.27,-.36*b,wd*.65,.52*b,colors.belly);
        }
      }));
      if(!four&&!bird)layer('collar',12,()=>scope(N.chest,()=>{
        ellipse(0,-6,m.body*.48,m.body*.15,accent,-.03);
        ellipse(-34,8,25,11,accent,-.44);
      }));
      layer('head',20,()=>scope(N.head,()=>{
        const h=m.head;
        ellipse(0,0,h*1.02,h,colors.head);
        ellipse(.32*h,.30*h,h*.64,h*.44,colors.belly);
        if(bird){
          const bill=new Path2D();bill.moveTo(h*.69,-h*.04);bill.lineTo(1.38*h,.21*h);
          bill.lineTo(h*.74,.40*h);bill.closePath();fill(bill,colors.paw);
        }
      }));
      layer('face',28,()=>{
        const h=m.head;
        scope(N.head,()=>{
          c.globalAlpha*=.65;ellipse(-h*.09,h*.22,h*.16,h*.084,colors.cheek,.1);
        });
        for(const [dx,r] of [[-.27,.112],[.36,.094]]){
          scope(N.eye,()=>{
            ellipse(h*dx,0,h*r,h*(r+.032),colors.eye);
            if(a.blink<.6)ellipse(h*dx+h*.034,-.043*h,h*.032,h*.04,colors.shine);
          });
        }
        scope(N.mouth,()=>{
          if(a.mouth>.05)ellipse(0,0,h*.13,h*(.04+.061*a.mouth),colors.mouth);
          else{
            c.lineWidth=3.7;c.strokeStyle=colors.ink;c.lineCap='round';c.beginPath();
            c.moveTo(-h*.14,0);c.quadraticCurveTo(0,h*(.08+.17*a.smile),h*.15,-2);c.stroke();
          }
        });
      });
      pieces(a,add);
    }
    function object(p,add){
      const s=p.model;
      if(s.image||s.fill)add(50,()=>scope(p.root,()=>{
        const image=art[s.image], [w,h]=s.size||[image?.naturalWidth||96,image?.naturalHeight||96];
        const [x,y]=s.pivot||[.5,.5];
        if(image)c.drawImage(image,-x*w,-y*h,w,h);
        else{
          c.beginPath();c.roundRect(-x*w,-y*h,w,h,s.radius||0);
          c.fillStyle=s.fill;c.fill();
        }
      }));
      pieces(p,add);
    }
    function spark(node,glow){
      if(glow<.001)return;
      c.save();c.translate(node.x,node.y);c.fillStyle='#fff4ac';
      c.globalAlpha=.93*glow;
      for(let j=0;j<5;j++){
        c.rotate(circle/5);c.save();c.translate(0,90+glow*21);
        c.scale(glow,glow);c.beginPath();c.moveTo(0,-17);
        for(let i=0;i<4;i++){c.quadraticCurveTo(.6,-.6,11,0);c.rotate(PI/2)}
        c.fill();c.restore();
      }
      c.restore();
    }
    // QA reuses the *same* object and part painters on a transparent pixel.
    // This includes paths, image alpha, gradients, local sockets and pivots.
    if(probe)return (p,node,above)=>{
      c.resetTransform();c.clearRect(0,0,1,1);
      c.translate(.5-node.x,.5-node.y);
      object(p,(z,paint)=>{if((p.model.z||0)+z>above)paint()});
      return c.getImageData(0,0,1,1).data[3]/255;
    };
    return (ms,clips,source=scene,single=false,trail=null)=>{
      const world=Rig.sample(source,clips,ms),list=[];
      if(trail?.guided())world.guided=true;
      const left=single&&scene.view?viewLeft(scene,world):X0;
      // A sought frame and a newly opened spread must start with the same
      // drawing state. Deferred canvas paths otherwise leave subpixel seams.
      if(c.reset)c.reset();
      else{c.resetTransform();c.clearRect(0,0,canvas.width,canvas.height)}
      c.setTransform(canvas.width/VW,0,0,canvas.height/H,-left*canvas.width/VW,0);
      c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
      c.fillStyle=scene.paper;c.fillRect(0,0,W,H);
      if(art[scene.background])c.drawImage(art[scene.background],0,0,W,H);
      if(single&&scene.view&&scene.narrowFrame){
        const {scale,x,y}=foregroundFrame(scene,left);
        c.transform(scale,0,0,scale,x,y);
      }
      const draw=(v,fn)=>{
        const add=(z,paint)=>list.push({z:z+(v.model.z||0),paint});
        fn(v,add);
        if(v.glow>.001)add(110,()=>spark(v.nodes.chest||v.root,v.glow));
      };
      for(const {clip,path} of world.traces)list.push({z:clip.z??-60,paint:()=>{
        c.save();c.strokeStyle=clip.color||'#263d49';c.lineWidth=clip.width||6;
        c.lineCap=c.lineJoin='round';c.beginPath();c.moveTo(...path[0]);
        for(let j=1;j<path.length;j++)c.lineTo(...path[j]);
        c.stroke();c.restore();
      }});
      for(const p of Object.values(world.props))draw(p,object);
      for(const a of Object.values(world.actors))draw(a,figure);
      list.sort((a,b)=>a.z-b.z);
      for(const item of list)item.paint();
      if(source.canvasArt){
        c.save();
        try{CanvasArt.draw(c,world,source)}finally{c.restore()}
      }
      if(world.guided)trail?.ink(c,source.id,ms);
      return world;
    };
  }
  return {assets,stage,viewLeft,foregroundFrame};
})();
