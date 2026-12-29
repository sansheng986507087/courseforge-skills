// Validate untrusted data before rendering it. This mirrors the stage grammar
// in scripts/build.py. Shared valid and invalid fixtures exercise both paths.
function readScene(raw){
  const check=(ok,key,message)=>{if(!ok)throw Error(key+' · '+message)};
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const count={triangles:0,objects:0,joints:0,lamps:0,vertices:0};
  function parse(text){
    const cleaned=text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i,'$1');
    let obj;
    check(cleaned.startsWith('{'),'原稿','请只粘贴从左花括号到右花括号的完整 JSON，去掉前后说明文字');
    check(cleaned.endsWith('}'),'原稿','结尾不完整或附有说明。请让 AI 补齐全部内容，保留最后的右花括号');
    try{obj=JSON.parse(cleaned)}catch(e){
      const at=e.message.match(/position (\d+)/);
      throw Error('JSON 格式有误。'+(at?'请检查第 '+(Number(at[1])+1)+' 个字符附近的逗号、引号和括号。':'请核对引号、逗号、括号以及原稿是否完整。'));
    }
    // JSON.parse silently keeps the final occurrence of a duplicate key.
    const stack=[];
    for(const m of cleaned.matchAll(/"(?:\\[\s\S]|[^"\\])*"\s*:?|[{}]/g)){
      const token=m[0];
      if(token==='{')stack.push(new Set());
      else if(token==='}')stack.pop();
      else if(token.endsWith(':')){
        const key=JSON.parse(token.slice(0,-1)),keys=stack[stack.length-1];
        check(keys&&!keys.has(key),key,'字段重复');
        keys.add(key);
      }
    }
    return obj;
  }
  const text=(s,k,max=120)=>check(typeof s==='string'&&s.trim()&&[...s].length<=max&&
    !/[\x00-\x08\x0b-\x1f\ud800-\udfff]/u.test(s),k,'请填 1 到 '+max+' 字的文字');
  const num=(v,k,a=-1000,b=1000)=>check(Number.isFinite(v)&&v>=a&&v<=b,k,'请填 '+a+' 到 '+b+' 的数');
  const int=(v,k,a,b)=>{num(v,k,a,b);check(Number.isInteger(v),k,'请使用整数')};
  const bool=(v,k)=>check(typeof v==='boolean',k,'请使用 true 或 false');
  const id=(v,k)=>{text(v,k,64);check(/^[a-zA-Z0-9_-]+$/.test(v),k,'仅限英文、数字、短横线和下划线')};
  const color=(v,k)=>check(typeof v==='string'&&/^#[a-fA-F0-9]{6}$/.test(v),k,'使用 #RRGGBB 颜色');
  const list=(v,k,a,b=a)=>check(Array.isArray(v)&&v.length>=a&&v.length<=b,k,'数组长度应为 '+(a===b?a:a+' 到 '+b));
  const vec=(v,k,n=3,a=-1000,b=1000)=>{list(v,k,n);v.forEach(x=>num(x,k,a,b))};
  const direction=(v,k)=>{vec(v,k);check(Math.hypot(...v)>1e-7,k,'方向不能为零')};
  const choose=(v,k,values)=>check(values.includes(v),k,'应为 '+values.join(' / '));
  const object=(o,k,keys)=>{
    check(o&&typeof o==='object'&&!Array.isArray(o),k,'需要 JSON 对象');
    const allowed=keys.trim().split(/\s+/);
    for(const field of Object.keys(o))check(allowed.includes(field),k+'.'+field,'不支持此字段');
  };
  function path(v,k,n,min=3,closed=true,max=128){
    list(v,k,min,max);
    v.forEach(p=>vec(p,k,n));
    for(let i=closed?0:1;i<v.length;i++){
      const prev=v[(i+v.length-1)%v.length];
      check(Math.hypot(...v[i].map((x,j)=>x-prev[j]))>1e-7,k,'相邻点不可重复，闭合时不要再写起点');
    }
    if(n===2&&closed){
      const area=v.reduce((sum,[x,y],i)=>{
        const [u,w]=v[(i+1)%v.length];return sum+x*w-y*u;
      },0);
      check(Math.abs(area)>1e-9,k,'轮廓面积为零');
    }
  }
  function motion(m,k){
    const keys={spin:'axis pivot',swing:'axis pivot angle',slide:'offset',route:'path follow'};
    choose(m?.kind,k+'.kind',Object.keys(keys));
    object(m,k,'kind period reverse '+keys[m.kind]);
    count.joints++;
    num(m.period,k+'.period',.25,3600);
    if('reverse' in m){
      check(m.kind!=='slide',k,'slide 用 offset 控制方向');bool(m.reverse,k+'.reverse');
    }
    if(m.kind==='route'){
      path(m.path,k+'.path',3);
      check(m.path[0].every(x=>x===0),k+'.path','相对路径从 [0,0,0] 出发');
      if('follow' in m)bool(m.follow,k+'.follow');
      if(m.follow)m.path.forEach(([x,,z],i)=>{
        const [a,,c]=m.path[(i+1)%m.path.length];
        check(Math.hypot(x-a,z-c)>1e-7,k+'.path','跟随需要连续的水平前进方向');
      });
    }else if(m.kind==='slide')direction(m.offset,k+'.offset');
    else{
      direction(m.axis,k+'.axis');
      if('pivot' in m)vec(m.pivot,k+'.pivot');
      if(m.kind==='swing')num(m.angle,k+'.angle',.01,180);
    }
  }
  function pieces(rows,k,depth=0,empty=1){
    list(rows,k,empty,2000);
    check(depth<8,k,'层级超过 8 层');
    rows.forEach((p,i)=>piece(p,k+'['+i+']',depth));
  }
  function piece(p,k,depth){
    const options={box:'bevel',sphere:'segments',ellipsoid:'segments',cylinder:'segments',
      cone:'segments',frustum:'segments',torus:'segments',tube:'segments path closed',
      lathe:'segments profile',loft:'segments rings',extrude:'outline holes bevel',
      mesh:'points faces flat',group:'pieces repeat'};
    const lengths={box:3,sphere:1,ellipsoid:3,cylinder:2,cone:2,frustum:3,torus:2,tube:1,extrude:1};
    const shape=p?.shape;
    choose(shape,k+'.shape',Object.keys(options));
    object(p,k,'shape center rotate motion '+(shape==='group'?'':'color finish ')+
      (own(lengths,shape)?'size ':'')+options[shape]);
    if('center' in p)vec(p.center,k+'.center');
    if('rotate' in p)vec(p.rotate,k+'.rotate',3,-360,360);
    if('motion' in p)motion(p.motion,k+'.motion');
    count.objects++;
    if(shape==='group'){
      let copies=1;
      if('repeat' in p){
        const r=p.repeat,f=k+'.repeat';
        object(r,f,'count step angle axis');
        int(r.count,f+'.count',2,256);copies=r.count;
        if('step' in r){direction(r.step,f+'.step');vec(r.step.map(v=>v*(copies-1)),f+'.step')}
        if('angle' in r||'axis' in r){
          direction(r.axis,f+'.axis');num(r.angle,f+'.angle',-359.99999,359.99999);
          check(Math.abs(r.angle)>1e-7,f+'.angle','不能为零');
        }
        check('step' in r||'angle' in r,f,'需要 step 或 axis 与 angle');
      }
      const old={...count};
      pieces(p.pieces,k+'.pieces',depth+1);
      for(const field of Object.keys(count))count[field]+=(count[field]-old[field])*(copies-1);
      return;
    }
    color(p.color,k+'.color');
    if('finish' in p)choose(p.finish,k+'.finish',['matte','metal','ceramic','grain','enamel','lamp','leaf']);
    if(p.finish==='lamp')count.lamps++;
    if(own(lengths,shape))vec(p.size,k+'.size',lengths[shape],.001,1000);
    if('segments' in p)int(p.segments,k+'.segments',6,128);
    if('bevel' in p){
      num(p.bevel,k+'.bevel',0,500);
      check(p.bevel*2<Math.min(...p.size),k+'.bevel','倒角需小于最短边的一半');
    }
    const n=p.segments||24;
    let cost=n*4;
    if(shape==='box')cost=p.bevel?300:12;
    if(shape==='sphere'||shape==='ellipsoid')cost=2*n*Math.max(4,n>>1);
    if(shape==='torus'){
      check(p.size[0]>p.size[1],k+'.size','主半径需更大');cost=n*24;
    }
    if(shape==='tube'){
      if('closed' in p)bool(p.closed,k+'.closed');
      path(p.path,k+'.path',3,p.closed?3:2,!!p.closed);
      cost=20*Math.max(n,p.path.length*4);
    }
    if(shape==='lathe'){
      path(p.profile,k+'.profile',2,2,false);
      check(p.profile.every(a=>a[0]>=0)&&p.profile.some(a=>a[0]>0),k+'.profile','检查截面半径');
      cost=2*n*(p.profile.length-1);
    }
    if(shape==='loft'){
      list(p.rings,k+'.rings',2,128);
      p.rings.forEach((ring,i)=>{
        vec(ring,k+'.rings',6);
        check(ring[1]>=.001&&ring[2]>=.001&&(!i||p.rings[i-1][0]<ring[0]),k+'.rings','高度应递增，半径至少 0.001');
      });
      cost=2*n*p.rings.length;
    }
    if(shape==='extrude'){
      path(p.outline,k+'.outline',2,3,true,256);
      let points=p.outline.length;
      if('holes' in p){
        list(p.holes,k+'.holes',0,16);
        for(const hole of p.holes){path(hole,k+'.holes',2,3,true,256);points+=hole.length}
      }
      cost=(p.bevel?14:6)*points;
    }
    if(shape==='mesh'){
      list(p.points,k+'.points',3,24000);list(p.faces,k+'.faces',1,36000);
      p.points.forEach(v=>vec(v,k+'.points'));
      if('flat' in p)bool(p.flat,k+'.flat');
      for(const face of p.faces){
        list(face,k+'.faces',3);
        face.forEach(v=>int(v,k+'.faces',0,p.points.length-1));
        const [a,b,c]=face.map(i=>p.points[i]);
        const [x,y,z]=b.map((n,i)=>n-a[i]),[u,v,w]=c.map((n,i)=>n-a[i]);
        check(Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u)>1e-12,k+'.faces','含退化三角形');
      }
      cost=p.faces.length;count.vertices+=p.points.length;
    }
    count.triangles+=cost;
  }
  const work=parse(raw);
  object(work,'原稿','id title grade task note unit view parts questions observations stage');
  id(work.id,'id');
  for(const [key,size] of Object.entries({title:48,task:180,note:160,unit:15}))text(work[key],key,size);
  if('grade' in work)text(work.grade,'grade',40);
  if('view' in work){
    object(work.view,'view','yaw pitch');
    if('yaw' in work.view)num(work.view.yaw,'view.yaw',-360,360);
    if('pitch' in work.view)num(work.view.pitch,'view.pitch',-90,90);
  }
  const s=work.stage;
  object(s,'stage','surface backdrop height palette light alternate scenery tour tourStart play');
  if('backdrop' in s)choose(s.backdrop,'backdrop',['gradient','clouds','stars']);
  if('surface' in s)choose(s.surface,'surface',['matte','mirror','water','none']);
  if('height' in s){
    check(s.surface!=='none','height','无地面时省略');num(s.height,'height',-10000,10000);
  }
  if('play' in s)bool(s.play,'play');
  if('light' in s){
    direction(s.light,'light');check(s.light[1]>0,'light','主光需从上方照来');
  }
  for(const key of ['palette','alternate'])if(key in s){
    const palette=s[key];
    object(palette,key,'sky horizon floor fill sun accent glow'+(key==='alternate'?' name':''));
    for(const [k,v] of Object.entries(palette)){
      if(k==='glow')num(v,key+'.glow',0,2);
      else if(k!=='name')color(v,key+'.'+k);
    }
    if(key==='alternate'){
      text(palette.name,'alternate.name',12);
      check(Object.keys(palette).some(k=>k!=='name'&&palette[k]!==s.palette?.[k]),key,'至少改变一个光色设置');
    }
  }
  const ids=new Map(),names=new Set(),offsets=new Set();
  function shot(v,k,tour=false){
    object(v,k,'yaw pitch span offset'+(tour?' label part move hold light arc':''));
    num(v.yaw,k+'.yaw',-360,360);num(v.pitch,k+'.pitch',-90,90);
    if('span' in v)num(v.span,k+'.span',.001,10000);
    if('offset' in v)vec(v.offset,k+'.offset');
    if(!tour)return;
    text(v.label,k+'.label',54);
    if('part' in v)check(ids.has(v.part),k+'.part','部件不存在');
    num(v.move,k+'.move',.5,60);num(v.hold,k+'.hold',0,120);
    if('arc' in v)num(v.arc,k+'.arc',0,45);
    if('light' in v){
      check(s.alternate,k+'.light','需要 alternate');
      num(v.light,k+'.light',0,1);
    }
  }
  list(work.parts,'parts',1,24);
  work.parts.forEach((p,i)=>{
    const k='parts['+i+']';
    object(p,k,'id name description center explode pieces focus motion');
    id(p.id,k+'.id');text(p.name,k+'.name',24);text(p.description,k+'.description',240);
    const norm=p.name.trim().replace(/\s+/g,' ');
    check(!names.has(norm)&&!ids.has(p.id),k,'部件 id 和名称须各自唯一');names.add(norm);
    vec(p.center,k+'.center');
    if('explode' in p){vec(p.explode,k+'.explode');offsets.add(p.explode.join(','))}
    if('focus' in p)shot(p.focus,k+'.focus');
    if('motion' in p)motion(p.motion,k+'.motion');
    pieces(p.pieces,k+'.pieces');
    ids.set(p.id,p.center.map((x,i)=>x+(p.pieces[0].center?.[i]??0)));
  });
  check(!offsets.size||offsets.size>1&&work.parts.every(p=>p.explode),'explode','每件都要有位移，且至少两组位移不同');
  if('scenery' in s)pieces(s.scenery,'scenery',0,0);
  if('tour' in s){
    list(s.tour,'tour',1,24);
    s.tour.forEach((v,i)=>shot(v,'tour['+i+']',true));
  }
  if('tourStart' in s){
    check(s.tour,'tourStart','需要导览镜头');num(s.tourStart,'tourStart',0,3600);
  }
  for(const [key,max] of Object.entries({triangles:480000,objects:5000,joints:150,lamps:400,vertices:560000})){
    check(count[key]<=max,key,'估算 '+count[key]+'，请简化至 '+max+' 以内');
  }
  if('questions' in work){
    list(work.questions,'questions',1,24);
    work.questions.forEach((q,i)=>{
      const k='questions['+i+']';
      object(q,k,'prompt answer hint explanation');
      for(const name of ['prompt','hint','explanation'])text(q[name],k+'.'+name,name==='explanation'?240:180);
      check(ids.has(q.answer),k+'.answer','部件不存在');
    });
  }
  if('observations' in work){
    list(work.observations,'observations',1,24);
    work.observations.forEach((o,i)=>{
      const k='observations['+i+']';
      object(o,k,'from to view kind expected explanation');
      check(ids.has(o.from)&&ids.has(o.to)&&o.from!==o.to,k,'请指定两个不同部件');
      choose(o.view,k+'.view',['front','right','top']);
      choose(o.kind,k+'.kind',['alignment','depth','distance']);
      text(o.explanation,k+'.explanation',240);
      if(!('expected' in o))return;
      const axis={front:2,right:0,top:1}[o.view];
      const d=ids.get(o.to).map((n,i)=>n-ids.get(o.from)[i]);
      const result={alignment:Math.hypot(...d.filter((_,i)=>i!==axis))<=1e-9,
        depth:Math.abs(d[axis])<=1e-9?'same':d[axis]>0?'to':'from',distance:Math.hypot(...d)}[o.kind];
      if(o.kind==='distance')num(o.expected,k+'.expected',0,7000);
      check(o.kind==='distance'?Math.abs(o.expected-result)<=Math.max(1e-9,Math.max(o.expected,result)*1e-6):
        result===o.expected,k+'.expected','按组装定位点应为 '+JSON.stringify(result));
    });
  }
  return {work,count};
}
