// One coordinate system. Author in model units, bake static transforms once,
// and retain a transform only at each independently moving node.
const V=T.Vector3, M=T.Matrix4, D=Math.PI/180, TAU=2*Math.PI;
const vector=a=>new V(...(a||[0,0,0]));
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=t=>clamp(t)**2*(3-2*clamp(t));
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const finishes=['matte','metal','ceramic','grain','enamel','lamp','leaf'];
function curve(points,closed){
  const path=new T.CatmullRomCurve3(points.map(vector),closed,'centripetal');
  path.arcLengthDivisions=Math.max(300,points.length*40);
  return path;
}

function indexedSurface(vertices,indices,flat=false){
  let g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(new Float32Array(vertices),3));
  g.setIndex(indices);
  if(flat)g=g.toNonIndexed();
  g.computeVertexNormals();
  return g;
}

// A stack of elliptical sections with independent centres and twists. Useful
// for organic cross-sections as well as rigid fairings and fluted housings.
function loft(rings,n){
  const xyz=[],indices=[];
  function section([y,rx,rz,x,z,angle]){
    const co=Math.cos(angle*D),si=Math.sin(angle*D);
    for(let i=0;i<n;i++){
      const a=TAU*i/n,u=rx*Math.cos(a),v=rz*Math.sin(a);
      xyz.push(x+co*u+si*v,y,z+co*v-si*u);
    }
  }
  rings.forEach(section);
  for(let j=1;j<rings.length;j++)for(let i=0;i<n;i++){
    const a=(j-1)*n+i,b=(j-1)*n+(i+1)%n;
    indices.push(a,a+n,b,b,a+n,b+n);
  }
  for(const end of [0,1]){
    const row=rings[end?rings.length-1:0],c=xyz.length/3;
    xyz.push(row[3],row[0],row[4]);
    section(row);
    for(let i=0;i<n;i++){
      const a=c+1+i,b=c+1+(i+1)%n;
      indices.push(c,end?b:a,end?a:b);
    }
  }
  return indexedSurface(xyz,indices);
}

function solid(p){
  const [a,b,c]=p.size||[], n=p.segments||24, edge=p.bevel||0;
  const outline=points=>points.map(([x,y])=>new T.Vector2(x,y));
  switch(p.shape){
    case 'box': return edge ? new T.RoundedBoxGeometry(a,b,c,2,edge) : new T.BoxGeometry(a,b,c);
    case 'sphere': return new T.SphereGeometry(a,n,Math.max(4,n>>1));
    case 'ellipsoid': return new T.SphereGeometry(1,n,Math.max(4,n>>1)).scale(a,b,c);
    case 'cylinder': return new T.CylinderGeometry(a,a,b,n);
    case 'cone': return new T.CylinderGeometry(0,a,b,n);
    case 'frustum': return new T.CylinderGeometry(b,a,c,n);
    case 'torus': return new T.TorusGeometry(a,b,12,n);
    case 'loft': return loft(p.rings,n);
    case 'mesh': return indexedSurface(p.points.flat(),p.faces.flat(),p.flat);
    case 'lathe': return new T.LatheGeometry(outline(p.profile),n);
    case 'extrude': {
      const face=new T.Shape(outline(p.outline));
      face.holes=(p.holes||[]).map(loop=>new T.Path(outline(loop)));
      const depth=a-2*edge;
      return new T.ExtrudeGeometry(face,{depth,steps:1,bevelEnabled:edge>0,
        bevelThickness:edge,bevelSize:edge,bevelSegments:2}).translate(0,0,-depth/2);
    }
    case 'tube': return new T.TubeGeometry(curve(p.path,!!p.closed),Math.max(4*p.path.length,n),a,10,!!p.closed);
    default: throw Error('未知几何体 '+p.shape);
  }
}

function localMatrix(item){
  const [x,y,z]=(item.rotate||[0,0,0]).map(a=>a*D);
  return new M().makeRotationFromEuler(new T.Euler(x,y,z,'ZYX')).setPosition(vector(item.center));
}

// Each joint returns to its exact rest pose at phase zero. No per-frame
// integration. The same timestamp can be visited in either direction.
function joint(node,spec){
  node.matrixAutoUpdate=false;
  const rest=node.matrix.clone(),axis=vector(spec.axis).normalize(),pivot=vector(spec.pivot);
  const offset=vector(spec.offset),path=spec.path&&curve(spec.path,true);
  const heading=f=>{ const d=path.getTangentAt(f);return Math.atan2(d.x,d.z) };
  const zero=spec.follow?heading(0):0, m=new M(),v=new V();
  function setPhase(f){
    const a=f*TAU;
    if(f===0)m.identity();
    else if(spec.kind==='route'){
      m.makeRotationY(spec.follow?heading(f)-zero:0).setPosition(path.getPointAt(f,v));
    }else if(spec.kind==='slide'){
      m.identity().setPosition(v.copy(offset).multiplyScalar((1-Math.cos(a))*.5));
    }else{
      const angle=spec.kind==='spin'?a:Math.sin(a)*spec.angle*D;
      m.makeRotationAxis(axis,angle);
      m.setPosition(v.copy(pivot).applyMatrix4(m).negate().add(pivot));
    }
    node.matrix.multiplyMatrices(rest,m);
    node.matrixWorldNeedsUpdate=true;
  }
  return {node,period:spec.period,setPhase,sample(t){
    const u=(t%spec.period)/spec.period;
    setPhase(spec.reverse&&u>0?1-u:u);
  }};
}

// Combine rigid pieces even if their finishes differ. Per-vertex pigment and
// finish keep the number of draw calls proportional to the number of joints.
function combine(entries,mat){
  const total=entries.reduce((n,{g})=>n+g.attributes.position.count,0);
  const count=entries.reduce((n,{g})=>n+(g.index||g.attributes.position).count,0);
  const pos=new Float32Array(3*total),norm=new Float32Array(3*total);
  const kind=new Uint8Array(total),ink=new Uint8Array(4*total);
  const idx=total>65535?new Uint32Array(count):new Uint16Array(count);
  let v=0,k=0;
  for(const {g,p} of entries){
    const n=g.attributes.position.count, [red,green,blue]=rgb(p.color);
    pos.set(g.attributes.position.array,v*3);
    norm.set(g.attributes.normal.array,v*3);
    kind.fill(finishes.indexOf(p.finish||'matte'),v,v+n);
    for(let i=v*4;i<(v+n)*4;i+=4){
      ink[i]=red;ink[i+1]=green;ink[i+2]=blue;ink[i+3]=255;
    }
    if(g.index)for(const i of g.index.array)idx[k++]=v+i;
    else for(let i=0;i<n;i++)idx[k++]=v+i;
    v+=n;g.dispose();
  }
  const geo=new T.BufferGeometry();
  for(const [name,data,size] of [['position',pos,3],['normal',norm,3],['kind',kind,1],['ink',ink,4]]){
    geo.setAttribute(name,new T.BufferAttribute(data,size,name==='ink'));
  }
  geo.setIndex(new T.BufferAttribute(idx,1));
  geo.computeBoundingBox();geo.computeBoundingSphere();
  return new T.Mesh(geo,mat);
}

function buildModel(work){
  const world=new T.Scene(),mat=new T.MeshBasicMaterial();
  const layers=new Map(),pick=[],joints=[],lamps=[];
  const stage=work.stage;
  function block(part){
    // Keep the exploded offset outside the motion hierarchy.
    const base=new T.Group(),origin=vector(part.center),delta=vector(part.explode);
    base.position.copy(origin);world.add(base);
    const bins=new Map();
    let datum;
    function movingNode(parent,local,spec){
      const node=new T.Group();parent.add(node);
      node.matrix.copy(local);joints.push(joint(node,spec));return node;
    }
    const start=part.motion?movingNode(base,new M(),part.motion):base;
    function emit(item,node,parent,first=false){
      let local=parent.clone().multiply(localMatrix(item));
      if(item.motion){
        node=movingNode(node,local,item.motion);local=new M();
      }
      if(first)datum={node,point:new V().setFromMatrixPosition(local)};
      if(item.shape==='group'){
        const repeat=item.repeat;
        if(!repeat){
          for(const child of item.pieces)emit(child,node,local);
          return;
        }
        const axis=vector(repeat.axis||[0,1,0]).normalize(),step=vector(repeat.step);
        for(let i=0;i<repeat.count;i++){
          const m=new M().makeRotationAxis(axis,(repeat.angle||0)*D*i);
          m.setPosition(step.clone().multiplyScalar(i));
          m.premultiply(local);
          for(const child of item.pieces)emit(child,node,m);
        }
        return;
      }
      const g=solid(item).applyMatrix4(local);
      if(item.finish==='lamp'){
        g.computeBoundingSphere();
        const {center,radius}=g.boundingSphere;
        lamps.push({node,local:center.clone(),rad:[radius*1.015,radius*3.9,.86],
          hue:rgb(item.color).map(v=>v/255)});
      }
      if(!bins.has(node))bins.set(node,[]);
      bins.get(node).push({g,p:item});
    }
    part.pieces.forEach((p,i)=>emit(p,start,new M(),i===0));
    for(const [node,list] of bins){
      const mesh=combine(list,mat);
      mesh.userData={id:part.id,moving:node!==base};
      node.add(mesh);pick.push(mesh);
    }
    if(part.id)layers.set(part.id,{part,base,origin,delta,datum});
  }
  work.parts.forEach(block);
  if(stage.scenery?.length)block({pieces:stage.scenery});
  function move(t,explode){
    for(const b of layers.values())b.base.position.copy(b.origin).addScaledVector(b.delta,explode);
    for(const j of joints)j.sample(t);
    world.updateMatrixWorld(true);
  }
  const anchor=id=>{
    const {node,point}=layers.get(id).datum;
    return point.clone().applyMatrix4(node.matrixWorld);
  };
  move(0,0);
  const fit=new T.Box3(),all=new T.Box3(),open=new T.Box3();
  for(const b of layers.values()){
    b.bounds=new T.Box3().setFromObject(b.base,true);
    fit.union(b.bounds);open.union(b.bounds.clone().translate(b.delta));
  }
  all.setFromObject(world,true);
  const center=fit.getCenter(new V()),unit=Math.max(.001,fit.getSize(new V()).length()*.5);
  const floor=stage.height??all.min.y;
  // Use a motion envelope for the home shot. Sample individual joints in
  // phase space, not at fixed seconds that can alias very fast cycles.
  const envelope=fit.clone(),trajectory=[],moving=[];
  for(const obj of pick){
    if(!obj.userData.id||!obj.userData.moving)continue;
    moving.push(obj);
  }
  if(moving.length){
    const phases=48,longest=Math.max(...joints.map(j=>j.period));
    const count=moving.reduce((n,m)=>n+m.geometry.attributes.position.count,0);
    const step=Math.max(1,Math.ceil(count*phases/120000));
    const v=new V();
    for(let i=0;i<phases;i++){
      // Alternate phase coverage and real clock samples for compound motion.
      for(const j of joints){
        if(i%2)j.sample(i*longest/phases);
        else j.setPhase(i/phases);
      }
      world.updateMatrixWorld(true);
      for(const obj of moving){
        const attr=obj.geometry.attributes.position;
        for(let k=0;k<attr.count;k+=Math.min(step,Math.max(1,Math.floor(attr.count/20)))){
          v.fromBufferAttribute(attr,k).applyMatrix4(obj.matrixWorld);
          envelope.expandByPoint(v);trajectory.push(v.x,v.y,v.z);
        }
      }
    }
    move(0,0);
  }
  const bounds=fit.clone().union(open).union(envelope);
  const radius=Math.max(unit,bounds.min.distanceTo(center),bounds.max.distanceTo(center),
    bounds.getSize(new V()).length()*.65);
  const stats={triangles:pick.reduce((n,p)=>n+p.geometry.index.count/3,0),batches:pick.length,
               joints:joints.length,lamps:lamps.length};
  return {world,pick,layers,joints,lamps,move,anchor,fit,open,all,envelope,trajectory:new Float32Array(trajectory),center,unit,floor,radius,stats,stage};
}
