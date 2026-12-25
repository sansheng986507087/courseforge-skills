// Local inspector only. The caller has checked ownership and completed contact.
// Both projected sockets and transformed grip points are in stage coordinates.
function inspectGrips(a,p,t,out,flag,Rig){
  const actor=a.model.id,item=p.model.id,link=p.link,grips=p.model.grips;
  const model=a.model.model3d,pair=model?.hands;
  const projectedPair=pair!=null&&a.hands===2;
  const problem=detail=>flag('error','grip-pair',t,actor+' 持有 '+item+' 时，'+detail,actor);
  const worldGrip=pos=>Rig.local(p.root,Rig.point(...pos));
  const primaryGrip=worldGrip(grips?.[0]||[0,0]);

  function measure(name,grip,offset,secondary=false){
    const node=a.nodes[name];
    if(!node){
      flag(projectedPair?'error':'review','socket',t,actor+' 缺少挂点 '+name,actor);
      return;
    }
    // Only the hand driving the object has a local attachment offset.
    const contact=offset?Rig.local(node,Rig.point(...offset)):node;
    const error=Math.hypot(contact.x-grip.x,contact.y-grip.y);
    if(!Number.isFinite(error)){
      flag('error','coordinates',t,item+' 与 '+actor+' / '+name+' 抓点坐标无效',actor);
      return;
    }
    out.holds++;
    out.maxGripError=Math.max(out.maxGripError,error);
    if(!secondary){
      if(error>1)flag('error','grip',t,item+' 与 '+actor+' / '+name+' 脱离');
      return;
    }
    out.secondaryHolds=(out.secondaryHolds??0)+1;
    out.maxSecondaryGripError=Math.max(out.maxSecondaryGripError??0,error);
    // A palm marker may move a little as fingers close. Scale the review
    // band with the actual on-stage handle span, including mirroring/scale.
    const span=Math.hypot(grip.x-primaryGrip.x,grip.y-primaryGrip.y);
    const label=item+' 与 '+actor+' 的副手 '+name;
    // Stable, distinct details let the inspector promote a later separation
    // even when it has already de-duplicated an earlier near miss.
    if(error>Math.max(6,.10*span))
      flag('error','grip-secondary',t,label+' 明显脱离第二抓点',actor);
    else if(error>Math.max(2,.02*span))
      flag('review','grip-secondary',t,label+' 有偏差，请核对手指与第二抓点',actor);
  }

  if(!link){
    if(projectedPair){
      problem('请用 joint 指定主手挂点');
      return;
    }
    // Ordinary IK may intentionally put both hands on one shared grip.
    measure('hand',primaryGrip);
    if(a.hands===2)measure('farHand',grips?.[1]?worldGrip(grips[1]):primaryGrip);
    return;
  }
  measure(link.joint,primaryGrip,link.offset);
  if(!projectedPair)return;
  if(!Array.isArray(pair)||pair.length!==2||!pair.includes(link.joint)||
      !pair.every(name=>Object.prototype.hasOwnProperty.call(model.sockets||{},name))||
      model.sockets[pair[0]]===model.sockets[pair[1]]){
    problem('主手 '+link.joint+' 应为 model3d.hands 中两个独立挂点之一');
    return;
  }
  if(!grips?.[1]){
    problem('请补上副手抓点 grips[1]。若只用一只手，请将 hands 设为 1');
    return;
  }
  const other=pair[0]===link.joint?pair[1]:pair[0];
  measure(other,worldGrip(grips[1]),null,true);
}
