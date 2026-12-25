// Author original jointed volumes in a browser. No npm, DCC, or remote service.
// Rest offsets are local, lengths are in one consistent unit, +Y up, +Z toward the reader.
const ActorRig=(()=>{
  'use strict';
  const fail=(ok,msg)=>{if(!ok)throw Error(msg)};
  const obj=a=>a!==null&&typeof a==='object'&&!Array.isArray(a);
  const keys=(a,allowed,where)=>{
    fail(obj(a),where+' 应为对象');
    for(const k of Object.keys(a))fail(allowed.split(' ').includes(k),where+' 不支持 '+k);
  };
  const ok=x=>Number.isFinite(x)&&Math.abs(x)<=1e5;
  const id=x=>typeof x==='string'&&x.length>0&&x.length<=100&&x.trim()===x&&
    !['constructor','__proto__','prototype'].includes(x);
  const vec=(v,where)=>{
    fail(Array.isArray(v)&&v.length===3&&v.every(ok),where+' 需要三个有限数值');
    return v;
  };
  const origin=[0,0,0], identity=[0,0,0,1],unit=[1,1,1],PI=Math.PI;
  const add=(a,b)=>a.map((x,j)=>x+b[j]),sub=(a,b)=>a.map((x,j)=>x-b[j]);
  const mul=(a,s)=>a.map(x=>x*s),dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
  const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
  const length=v=>Math.hypot(...v);
  const normal=(v,why='方向重合')=>{
    const d=length(v);fail(d>1e-8,why);return mul(v,1/d);
  };
  const mix=(a,b,t)=>add(mul(a,1-t),mul(b,t));
  const qmul=([x,y,z,w],[a,b,c,d])=>[
    w*a+x*d+y*c-z*b,w*b+y*d+z*a-x*c,w*c+z*d+x*b-y*a,w*d-x*a-y*b-z*c];
  const inv=([x,y,z,w])=>[-x,-y,-z,w];
  const rotate=(q,v)=>qmul(qmul(q,[...v,0]),inv(q)).slice(0,3);
  const turn=v=>{
    const [x,y,z]=v.map(a=>a*PI/360);
    return qmul(qmul([Math.sin(x),0,0,Math.cos(x)],[0,Math.sin(y),0,Math.cos(y)]),[0,0,Math.sin(z),Math.cos(z)]);
  };
  const perpendicular=v=>normal(cross(v,Math.abs(v[1])<.8?[0,1,0]:[1,0,0]));
  function fromTo(a,b){
    a=normal(a);b=normal(b);
    const s=1+dot(a,b);
    return s<1e-7?[...perpendicular(a),0]:normal([...cross(a,b),s]);
  }
  function curve(rows,ms,where,times){
    fail(Array.isArray(rows)&&rows.length&&rows.length<=10000,where+' 需要关键帧');
    for(let i=0;i<rows.length;i++){
      const r=rows[i];
      fail(Array.isArray(r)&&r.length===4&&Number.isFinite(r[0])&&r[0]>=0&&r[0]<=ms&&
        (!i||r[0]>rows[i-1][0]),where+' 应按毫秒递增，格式为 [ms,x,y,z]');
      vec(r.slice(1),where);
      times.add(r[0]);
    }
    // Monotone cubic Hermite curves. A held coordinate stays exactly fixed.
    const slopes=rows.map((r,i)=>{
      if(i===0||i===rows.length-1)return origin;
      const a=rows[i-1],b=rows[i+1];
      return [1,2,3].map(j=>{
        const left=(r[j]-a[j])/(r[0]-a[0]),right=(b[j]-r[j])/(b[0]-r[0]);
        return left*right>0?2*left*right/(left+right):0;
      });
    });
    return t=>{
      if(t<=rows[0][0])return rows[0].slice(1);
      if(t>=rows[rows.length-1][0])return rows[rows.length-1].slice(1);
      let lo=0,hi=rows.length-1;
      while(lo+1<hi){const mid=(lo+hi)>>1;if(t<rows[mid][0])hi=mid;else lo=mid}
      const a=rows[lo],b=rows[hi],d=b[0]-a[0],s=(t-a[0])/d;
      const f=s*s*(3-2*s),l=s*(1-s)*(1-s)*d,r=-s*s*(1-s)*d;
      return [0,1,2].map(i=>(1-f)*a[i+1]+f*b[i+1]+l*slopes[lo][i]+r*slopes[hi][i]);
    };
  }
  function prepare(data){
    keys(data,'duration_ms fps bones surfaces tracks chains sockets focusSocket feet hands groundY shoeRadius units frame origin yaw pitch resolution timeline','角色稿');
    const ms=data.duration_ms,fps=data.fps??30,bones=[],ids=new Map();
    fail(Number.isInteger(ms)&&ms>=50&&ms<=600000,'duration_ms 需要 50 到 600000 之间的整数');
    fail(Number.isInteger(fps)&&fps>=12&&fps<=60,'fps 范围为 12 至 60');
    fail(Array.isArray(data.bones)&&data.bones.length>=2&&data.bones.length<=256,'请给出 2 至 256 个骨骼节点');
    const index=name=>{fail(ids.has(name),'找不到节点 '+name+'，父节点要先定义');return ids.get(name)};
    const times=new Set([0,ms]);
    // Add uniform samples after recording all authored instants.
    for(const row of data.bones){
      keys(row,'id parent at','骨骼');
      fail(id(row.id)&&!ids.has(row.id),'骨名无效或重复 '+row.id);
      fail(bones.length?typeof row.parent==='string':row.parent==null,'首个节点是唯一根节点，其他节点需要 parent');
      const parent=bones.length?index(row.parent):-1,at=vec(row.at,row.id+'.at');
      const bone={id:row.id,parent,at,rest:add(parent<0?origin:bones[parent].rest,at),children:[],curves:{}};
      if(parent>=0)bones[parent].children.push(bones.length);
      ids.set(row.id,bones.length);bones.push(bone);
    }
    fail(obj(data.tracks??{}),'tracks 需要按骨名分组');
    for(const [name,tracks] of Object.entries(data.tracks??{})){
      const bone=bones[index(name)];
      keys(tracks,'move turn scale',name);
      for(const [key,rows] of Object.entries(tracks)){
        bone.curves[key]=curve(rows,ms,name+'.'+key,times);
        if(key==='scale')fail(!bone.children.length&&rows.every(r=>r.slice(1).every(n=>n>=.01&&n<=5)),
          name+' 只可缩放末端节点，范围 0.01 到 5');
      }
    }
    const locks=new Set(),chains=[];
    fail(Array.isArray(data.chains??[]),'chains 应为数组');
    for(const c of data.chains??[]){
      keys(c,'joints pole targets level','两段关节链');
      fail(Array.isArray(c.joints)&&c.joints.length===3,'joints 依次填近端、中间和末端节点');
      const [a,b,e]=c.joints.map(index),name=c.joints.join(' / ');
      fail(bones[b].parent===a&&bones[e].parent===b,name+' 必须按父子关系直接相连');
      fail(c.level==null||typeof c.level==='boolean',name+' level 应为布尔值');
      for(const j of (c.level?[a,b,e]:[a,b])){
        fail(!locks.has(j)&&!bones[j].curves.turn,bones[j].id+' 已由关节链控制旋转');locks.add(j);
      }
      fail(!bones[b].curves.move&&!bones[e].curves.move,name+' 不能改变骨段长度');
      const L=length(bones[b].at),R=length(bones[e].at);
      fail(Math.min(L,R)>1e-5,name+' 骨段长度不足');
      const pole=normal(vec(c.pole,name+'.pole'),name+' 需要弯曲方向');
      chains.push({a,b,e,L,R,pole,level:c.level,name,read:curve(c.targets,ms,name+'.targets',times)});
    }
    chains.sort((a,b)=>a.a-b.a);
    const keysMs=[...times].sort((a,b)=>a-b);
    for(let i=1;i*1000<ms*fps;i++)times.add(i*1000/fps);
    const clock=[...times].sort((a,b)=>a-b).filter((t,i,x)=>!i||Math.fround(t/1000)>Math.fround(x[i-1]/1000));
    fail(clock.length*bones.length<=1600000,'单片骨骼采样太多，请按镜头拆分');
    function sample(t){
      const pose=bones.map(b=>({
        p:b.curves.move?add(b.at,b.curves.move(t)):b.at,q:b.curves.turn?turn(b.curves.turn(t)):identity,
        scale:b.curves.scale?b.curves.scale(t):unit}));
      const solve=i=>{
        const u=pose[i],parent=pose[bones[i].parent];
        u.pos=parent?add(parent.pos,rotate(parent.rot,u.p)):u.p;
        u.rot=parent?qmul(parent.rot,u.q):u.q;
      };
      for(let i=0;i<bones.length;i++)solve(i);
      for(const {a,b,e,L,R,pole,level,name,read} of chains){
        const goal=read(t),v=sub(goal,pose[a].pos),d=length(v),at=name+' @ '+Math.round(t)+' ms';
        fail(d>Math.abs(L-R)+1e-6&&d<L+R-1e-6,
          at+' 目标距离 '+d.toFixed(4)+' 超出自然弯曲范围 ('+Math.abs(L-R).toFixed(4)+', '+(L+R).toFixed(4)+')，请调整重心或落点');
        const axis=mul(v,1/d);
        const side=normal(sub(pole,mul(axis,dot(pole,axis))),at+' pole 与目标平行，换一个弯曲方向');
        const x=(L*L-R*R+d*d)/(2*d),y=Math.sqrt(Math.max(0,L*L-x*x));
        const joint=add(pose[a].pos,add(mul(axis,x),mul(side,y)));
        function aim(i,link,delta){
          const parent=pose[bones[i].parent]?.rot??identity;
          pose[i].q=fromTo(link,rotate(inv(parent),delta));solve(i);
        }
        aim(a,bones[b].at,sub(joint,pose[a].pos));solve(b);
        aim(b,bones[e].at,sub(goal,joint));
        if(level)pose[e].q=inv(pose[b].rot);
        for(let i=a+1;i<bones.length;i++)solve(i);
      }
      return pose;
    }
    return {bones,index,clock,ms,fps,sample,chains,keysMs};
  }
  // Sweep one continuous surface across a joint, blending the two adjacent
  // weights over a short interval. Independent lobes can be shaped by profiles.
  function surface(row,rig){
    const {bones,index}=rig;
    keys(row,'bone at turn radii profile path color sides','外形');
    const sides=row.sides??16;
    fail(Number.isInteger(sides)&&sides>=6&&sides<=48,'sides 应为 6 到 48');
    fail(/^#[0-9a-f]{6}$/i.test(row.color),'color 需要六位十六进制颜色');
    const rgb=[1,3,5].map(i=>parseInt(row.color.slice(i,i+2),16)/255)
      .map(v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4));
    const positions=[],joints=[],weights=[],indices=[],normals=[];
    const tau=2*PI;
    function ring(c,u,v,a,b=a,w=0){
      for(let i=0;i<sides;i++){
        const r=tau*i/sides;
        const p=add(c,add(mul(u,Math.cos(r)),mul(v,Math.sin(r))));
        positions.push(...p);joints.push(a,b,0,0);weights.push(1-w,w,0,0);
      }
    }
    if(row.path){
      fail(['at','bone','turn','profile'].every(k=>!(k in row)),'path 已确定位置和弯曲方向，不再指定单体骨骼或轮廓');
      fail(Array.isArray(row.path)&&row.path.length>=2&&row.path.length<=32,'path 需要至少两个连续节点');
      const path=row.path.map(index),radii=row.radii;
      fail(Array.isArray(radii)&&radii.length===path.length&&radii.every(r=>ok(r)&&r>0),'path 每个节点需要一个正半径');
      let u=null;
      const points=path.map(j=>bones[j].rest);
      const directions=path.slice(1).map((j,i)=>{
        fail(bones[j].parent===path[i],'path 节点应按直接父子关系排列');
        return normal(sub(points[i+1],points[i]),'同一段的两个端点不能重合');
      });
      function layer(c,d,r,a,b,w){
        u=u?normal(sub(u,mul(d,dot(u,d))),'静止姿态弯折过大，请调整骨段方向'):perpendicular(d);
        ring(c,mul(u,r),mul(cross(d,u),r),a,b,w);
      }
      const n=path.length-1;
      for(let i=0;i<=n;i++){
        const c=points[i],r=radii[i],d=directions[Math.min(i,n-1)],j=path[i];
        if(!i){
          layer(sub(c,mul(d,.51*r)),d,.12*r,j);
          layer(sub(c,mul(d,.36*r)),d,.72*r,j);layer(c,d,r,j);
        }else if(i===n){
          layer(mix(c,points[i-1],.12),d,r,path[i-1]);
          layer(c,d,r,path[i-1]);layer(add(c,mul(d,.36*r)),d,.72*r,path[i-1]);
          layer(add(c,mul(d,.51*r)),d,.12*r,path[i-1]);
        }else{
          const prev=directions[i-1],k=path[i-1];
          layer(mix(c,points[i-1],.22),prev,.85*r+.15*radii[i-1],k);
          layer(mix(c,points[i-1],.09),prev,r,k,j,.15);
          layer(c,normal(add(d,prev),'请勿将关节原地对折'),r*1.03,k,j,.5);
          layer(mix(c,points[i+1],.09),d,r,k,j,.85);
          layer(mix(c,points[i+1],.22),d,.85*r+.15*radii[i+1],j);
        }
      }
    }else{
      const bone=index(row.bone),c=add(bones[bone].rest,vec(row.at??origin,'at')),q=turn(vec(row.turn??origin,'turn'));
      let rows=row.profile;
      if(rows!=null){
        fail(!row.radii&&Array.isArray(rows)&&rows.length>=2&&rows.length<=64,'profile 需要 2 到 64 层，不同时使用 radii');
      }else{
        const [x,y,z]=vec(row.radii,'radii');
        fail(Math.min(x,y,z)>0,'椭球半径要大于零');
        const count=Math.max(6,Math.ceil(sides*.625));
        rows=Array.from({length:count+1},(_,j)=>{
          const t=(j/count-.5)*(PI-.04);
          return [y*Math.sin(t),x*Math.cos(t),z*Math.cos(t)];
        });
      }
      for(let i=0;i<rows.length;i++){
        const row=rows[i];
        fail(Array.isArray(row)&&(row.length===3||row.length===5)&&row.every(ok)&&row[1]>0&&row[2]>0&&
          (!i||row[0]>rows[i-1][0]),'profile 每层为 [高度,横半径,深半径,可选横移,可选深移]，高度从低到高');
        const [y,x,z,dx=0,dz=0]=row;
        ring(add(c,rotate(q,[dx,y,dz])),rotate(q,[x,0,0]),rotate(q,[0,0,-z]),bone);
      }
    }
    const n=positions.length/3;
    for(let i=0;i<n-sides;i++){
      const j=i%sides===sides-1?i-sides+1:i+1;
      indices.push(i,j,i+sides,j,j+sides,i+sides);
    }
    for(let j=1;j<sides-1;j++)indices.push(0,j+1,j,n-sides,n-sides+j,n-sides+j+1);
    const sums=Array.from({length:n},()=>[0,0,0]),pos=i=>positions.slice(3*i,3*i+3);
    for(let i=0;i<indices.length;i+=3){
      const [a,b,c]=indices.slice(i,i+3);
      const v=cross(sub(pos(b),pos(a)),sub(pos(c),pos(a)));
      for(const j of [a,b,c])sums[j]=add(sums[j],v);
    }
    for(const v of sums)normals.push(...normal(v,'表面退化，请调整半径或层距'));
    return {positions,joints,weights,indices,normals,rgb};
  }
  function binding(data,rig,filename){
    const sockets=data.sockets;
    fail(obj(sockets)&&Object.keys(sockets).length,'请指定 sockets 挂点');
    for(const [key,name] of Object.entries(sockets)){
      fail(id(key)&&key!=='root'&&id(name),'无效挂点 '+key);
      rig.index(name);
    }
    const config={file:filename,clip:0,loop:false,sockets,timeline:data.timeline??{p1:0}};
    fail(obj(config.timeline)&&Object.keys(config.timeline).length&&Object.entries(config.timeline)
      .every(([k,t])=>id(k)&&Number.isFinite(t)&&t>=0&&t<rig.ms),'timeline 需要页名和片内起点毫秒');
    if(data.focusSocket!=null){
      fail(Object.hasOwn(sockets,data.focusSocket),'focusSocket 应是挂点别名');
      config.focusSocket=data.focusSocket;
    }
    for(const k of ['feet','hands'])if(data[k]!=null){
      const pair=data[k];
      fail(Array.isArray(pair)&&pair.length===2&&pair.every(j=>id(j)&&Object.hasOwn(sockets,j))
        &&sockets[pair[0]]!==sockets[pair[1]],k+' 需要两个不同的挂点别名');
      config[k]=pair;
    }
    for(const [k,value,lo,hi] of [['units',160,.001,1e6],['frame',3,.001,1e6],['pitch',0,-89.9,89.9],
      ['yaw',0,-360,360],['resolution',640,64,2048],['groundY',0,-1e6,1e6],['shoeRadius',.14,.00001,1e6]]){
      if(['groundY','shoeRadius'].includes(k)&&!data.feet){
        fail(data[k]==null,k+' 需要指定 feet');continue;
      }
      const n=data[k]??value;
      fail(Number.isFinite(n)&&n>=lo&&n<=hi&&(k!=='resolution'||Number.isInteger(n)),k+' 超出范围');
      config[k]=n;
    }
    config.origin=vec(data.origin??origin,'origin');
    return config;
  }
  function build(data,filename='actor.glb'){
    const rig=prepare(data),config=binding(data,rig,filename);
    const {bones,clock,ms}=rig;
    fail(Array.isArray(data.surfaces)&&data.surfaces.length&&data.surfaces.length<=240,'surfaces 需要 1 到 240 个外形');
    // Use stable transport names. Importers can sanitize dots and punctuation,
    // so exported socket bindings use original glTF node indices.
    const nodes=bones.map((b,i)=>({name:'joint_'+i,translation:b.at,...(b.children.length?{children:b.children}:{})}));
    config.sockets=Object.fromEntries(Object.entries(config.sockets).map(([k,v])=>[k,rig.index(v)]));
    const anim={name:'performance',samplers:[],channels:[]};
    const doc={asset:{version:'2.0',generator:'CourseForge Actor'},scene:0,
      scenes:[{nodes:[0,nodes.length]}],nodes,skins:[],meshes:[],materials:[],
      buffers:[],bufferViews:[],accessors:[],animations:[anim]};
    const chunks=[];let size=0;
    function array(values,type,n,bounds=false,integer=false){
      const bytes=integer?new Uint16Array(values):new Float32Array(values);
      const accessor={bufferView:doc.bufferViews.length,componentType:integer?5123:5126,count:values.length/n,type};
      if(bounds){
        accessor.min=Array(n).fill(Infinity);accessor.max=Array(n).fill(-Infinity);
        for(let i=0;i<bytes.length;i++){
          const j=i%n;accessor.min[j]=Math.min(accessor.min[j],bytes[i]);accessor.max[j]=Math.max(accessor.max[j],bytes[i]);
        }
      }
      doc.bufferViews.push({buffer:0,byteOffset:size,byteLength:bytes.byteLength});
      chunks.push([size,new Uint8Array(bytes.buffer)]);size+=bytes.byteLength+(4-bytes.byteLength%4)%4;
      return doc.accessors.push(accessor)-1;
    }
    const inverse=[];
    for(const {rest:[x,y,z]} of bones)inverse.push(1,0,0,0,0,1,0,0,0,0,1,0,-x,-y,-z,1);
    doc.skins.push({joints:bones.map((_,i)=>i),skeleton:0,inverseBindMatrices:array(inverse,'MAT4',16)});
    const primitives=[],visible=new Set();let vertices=0;
    for(const row of data.surfaces){
      const part=surface(row,rig);
      vertices+=part.positions.length/3;
      fail(vertices<=120000,'外形过密，请减少截面和 sides');
      for(let j=0;j<part.joints.length;j++)if(part.weights[j]>0){
        for(let i=part.joints[j];i>=0&&!visible.has(i);i=bones[i].parent)visible.add(i);
      }
      const attributes={POSITION:array(part.positions,'VEC3',3,true),NORMAL:array(part.normals,'VEC3',3),
        JOINTS_0:array(part.joints,'VEC4',4,false,true),WEIGHTS_0:array(part.weights,'VEC4',4)};
      primitives.push({attributes,indices:array(part.indices,'SCALAR',1,false,true),material:doc.materials.length});
      doc.materials.push({pbrMetallicRoughness:{baseColorFactor:[...part.rgb,1],roughnessFactor:.86,metallicFactor:0}});
    }
    doc.meshes.push({primitives});nodes.push({mesh:0,skin:0,name:'skin'});
    const frames=bones.map(()=>({translation:[],rotation:[],scale:[]}));
    const input=array(clock.map(t=>t*.001),'SCALAR',1,true);
    const last=new Map();
    for(const t of clock){
      const pose=rig.sample(t);
      // The pole can be crossed BETWEEN samples. Detect the discontinuity in
      // the actual bending plane, independently of the chosen sampling rate.
      for(const chain of rig.chains){
        const {a,b,e,name}=chain;
        const direction=normal(sub(pose[e].pos,pose[a].pos));
        const first=sub(pose[b].pos,pose[a].pos);
        const bend=normal(sub(first,mul(direction,dot(first,direction))));
        const before=last.get(chain);
        if(before&&dot(before.direction,direction)>.7&&dot(before.bend,bend)<-.7){
          throw Error(name+' @ '+Math.round(before.t)+'–'+Math.round(t)+' ms 屈伸方向突然翻转，请调整 pole 或目标路线');
        }
        last.set(chain,{t,direction,bend});
      }
      for(let i=0;i<pose.length;i++){
        const f=frames[i],v=pose[i],q=f.rotation;
        if(q.length&&dot(q.slice(-4),v.q)<0)v.q=mul(v.q,-1);
        f.translation.push(...v.p);f.rotation.push(...v.q);f.scale.push(...v.scale);
      }
    }
    let active=0;
    for(let i=0;i<frames.length;i++){
      let moves=false;
      for(const [path,v] of Object.entries(frames[i])){
        const n=path==='rotation'?4:3;
        if(!v.some((x,j)=>Math.abs(x-v[j%n])>1e-7)){
          nodes[i][path]=v.slice(0,n);
          continue;
        }
        moves=true;
        const output=array(v,'VEC'+n,n);
        anim.channels.push({sampler:anim.samplers.length,target:{node:i,path}});
        anim.samplers.push({input,output,interpolation:'LINEAR'});
      }
      if(moves&&i>0&&visible.has(i))active++;
    }
    fail(active,'只有整体平移或不可见挂点在动。请给有可见外形的身体关节编排动作');
    doc.buffers.push({byteLength:size});
    const json=new TextEncoder().encode(JSON.stringify(doc)),extent=json.length+(4-json.length%4)%4;
    const raw=new Uint8Array(28+extent+size),header=new DataView(raw.buffer);
    [0x46546c67,2,raw.length,extent,0x4e4f534a].forEach((x,i)=>header.setUint32(4*i,x,true));
    raw.fill(32,20,20+extent);raw.set(json,20);
    header.setUint32(20+extent,size,true);header.setUint32(24+extent,0x004e4942,true);
    for(const [offset,bytes] of chunks)raw.set(bytes,28+extent+offset);
    return {raw,config,clock,keysMs:rig.keysMs,
      meta:{duration_ms:ms,joints:bones.length,active,vertices,frames:clock.length}};
  }
  return {prepare,build};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=ActorRig;
