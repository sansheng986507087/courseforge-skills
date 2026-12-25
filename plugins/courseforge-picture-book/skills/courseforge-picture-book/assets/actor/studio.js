// Local-only character workshop. Pasted content is JSON, never markup or JS.
(()=>{
  'use strict';
  const $=id=>document.getElementById(id),cv=$('preview'),ctx=cv.getContext('2d');
  const pad=54,encoder=new TextEncoder(),ms=()=>performance.now();
  let job=null,frame=0,playing=false,start=0,position=0,notice='',revision=0;
  const report=(text,bad=false)=>{
    $('status').textContent=text;$('status').classList.toggle('warn',bad);
    if(bad){notice=text;$('diagnose').disabled=false}
  };
  function controls(ready){
    for(const id of ['play','reset','rate','overlay','save','seek'])$(id).disabled=!ready;
    $('empty').hidden=ready;
  }
  function stop(){
    cancelAnimationFrame(frame);playing=false;$('play').textContent='播放';
  }
  function clear(){
    revision++;stop();controls(false);
    if(job)MeshStage.release(job.scene);
    job=null;position=0;notice='';$('seek').value=0;$('time').value='0.00 / 0.00 s';
    $('info').textContent='导出的角色 ZIP 可交给 AI 接入绘本。';
    ctx.clearRect(0,0,cv.width,cv.height);$('diagnose').disabled=true;
    report('修改后请重新检查并预览。');
  }
  function show(t){
    if(!job)return;
    const {draw,meta,config}=job;
    position=Math.min(meta.duration_ms,Math.max(0,t));
    const world=draw(position,[]),a=world.actors.subject;
    if($('overlay').checked){
      ctx.save();ctx.resetTransform();ctx.font='bold 16px system-ui,sans-serif';
      for(const name of Object.keys(config.sockets)){
        const {x,y}=a.nodes[name];
        ctx.beginPath();ctx.arc(x,y,6,0,Math.PI*2);ctx.lineWidth=3;ctx.strokeStyle='#fff';
        ctx.fillStyle='#ae3f2d';ctx.fill();ctx.stroke();
        const left=Math.max(8,Math.min(cv.width-ctx.measureText(name).width-8,x+9));
        ctx.strokeText(name,left,y-8);ctx.fillText(name,left,y-8);
      }
      ctx.restore();
    }
    $('seek').value=position;
    $('time').value=(position/1000).toFixed(2)+' / '+(meta.duration_ms/1000).toFixed(2)+' s';
  }
  function tick(){
    if(!playing||!job)return;
    show((ms()-start)*Number($('rate').value));
    if(position>=job.meta.duration_ms)stop();else frame=requestAnimationFrame(tick);
  }
  function sync(){start=ms()-position/Number($('rate').value)}
  function asData(bytes){
    let s='';
    for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384));
    return 'data:model/gltf-binary;base64,'+btoa(s);
  }
  async function preview(){
    clear();const seq=revision;let scene;
    try{
      const rawText=$('source').value.trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\s*\x60{3}$/,'');
      if(!rawText)throw Error('先粘贴 JSON 或打开本地动作稿。');
      if(rawText.length>4000000)throw Error('动作稿超过 4 MB，请按镜头拆分。');
      const draft=JSON.parse(rawText);
      const {raw,config,meta,clock,keysMs}=ActorRig.build(draft);
      const model3d={...config,key:'data',actions:{},offset_ms:0,rate:1,blend_ms:0};
      const spec={id:'subject',rig:'free',at:[0,0],model3d};
      scene={size:[cv.width,cv.height],actors:[spec],props:[],paper:'#f4f6ef'};
      await MeshStage.prepare(scene,{data:asData(raw)});
      if(seq!==revision){MeshStage.release(scene);return}
      let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity,cut=null,below=null;
      const inspect=new Set(),limit=Math.min(180,Math.max(16,Math.floor(2400000/meta.vertices)));
      const marks=[...new Set([...keysMs,...Object.values(config.timeline)])].sort((a,b)=>a-b);
      function select(list,count){
        const n=Math.min(count,list.length);
        if(n===1)inspect.add(list[0]);
        else for(let i=0;i<n;i++)inspect.add(list[Math.round(i*(list.length-1)/(n-1))]);
      }
      select(marks,limit);
      select(clock,limit-inspect.size);
      let yieldAt=ms()+50;
      const samples=[...new Set([...clock,...marks])].sort((a,b)=>a-b);
      for(const t of samples){
        if(ms()>yieldAt){
          await new Promise(resolve=>setTimeout(resolve,0));
          if(seq!==revision){MeshStage.release(scene);return}
          yieldAt=ms()+50;
        }
        const a=Rig.sample(scene,[],t).actors.subject;
        if(inspect.has(t)){
          const b=MeshStage.extent(spec);
          x0=Math.min(x0,b.x0);y0=Math.min(y0,b.y0);x1=Math.max(x1,b.x1);y1=Math.max(y1,b.y1);
          if(b.cut&&cut==null)cut=Math.round(t);
        }
        if(a.clippedSockets.length&&cut==null)cut=Math.round(t);
        const low=a.contactShadows.find(s=>s.height<-.1*config.shoeRadius);
        if(low&&below==null)below=low.name+' @ '+Math.round(t)+' ms';
      }
      if(!Number.isFinite(x0+y0+x1+y1)||x1<=x0||y1<=y0)throw Error('没有可见的外形，请检查初始姿势。');
      spec.scale=Math.min((cv.width-2*pad)/(x1-x0),(cv.height-2*pad)/(y1-y0));
      spec.at=[(cv.width-(x0+x1)*spec.scale)/2,(cv.height-(y0+y1)*spec.scale)/2];
      job={scene,spec,raw,config,draft,meta,draw:StageArt.stage(cv,scene,{})};
      $('seek').max=meta.duration_ms;controls(true);show(0);
      $('info').textContent=meta.joints+' 个节点 · '+meta.active+' 个活动关节 · '+meta.frames+' 帧 · '+
        (MeshStage.mode(spec)==='cpu'?'软件绘制':'WebGL 2');
      const issues=[];
      if(cut!=null)issues.push(cut+' ms 存在裁切，请放大 frame 或调整 focusSocket。');
      if(below)issues.push(below+' 鞋底低于地面，请检查 groundY 和脚底挂点。');
      const probe='已逐帧检查挂点，抽查 '+inspect.size+' 个时刻的外形。';
      if(issues.length)report(issues.join(' ')+probe,true);
      else report(probe+'预览已自动缩放，请核对变向、接触和停步。');
      $('diagnose').disabled=false;
    }catch(err){
      if(scene)MeshStage.release(scene);
      if(seq!==revision)return;
      job=null;controls(false);report(err.message||String(err),true);
    }
  }
  async function copy(text,button){
    try{
      await navigator.clipboard.writeText(text);
      const before=button.textContent;button.textContent='已复制';
      setTimeout(()=>{button.textContent=before},1600);
    }catch{
      const field=$('instructions');
      $('details').open=true;field.value=text;field.focus();field.select();field.scrollIntoView({block:'center'});
      report('浏览器限制了剪贴板。已选中下方文字，请手动复制。');
    }
  }
  const prompt=$('instructions').value;
  report('等待动作稿。这里只读取数据，不执行粘贴的代码。');
  $('copy').onclick=()=>{ $('instructions').value=prompt;copy(prompt,$('copy')) };
  $('diagnose').onclick=()=>copy(
    '请在原角色稿上修正以下问题，保持其他设定不变，返回完整合法的 JSON。\n'+
    (notice||'请复核 '+Math.round(position)+' ms 附近的表情、重心和触点。我的具体意见是：')+
    '\n\n'+$('source').value,$('diagnose'));
  $('source').oninput=clear;
  $('open').onclick=()=>$('file').click();
  $('file').onchange=async()=>{
    const f=$('file').files[0];$('file').value='';
    if(!f)return;
    if(f.size>4000000){report('文件超过 4 MB，请按镜头拆分。',true);return}
    try{$('source').value=await f.text();await preview()}catch{report('文件读取失败，请改用粘贴。',true)}
  };
  $('build').onclick=preview;
  $('seek').oninput=()=>{stop();show(Number($('seek').value))};
  $('play').onclick=()=>{
    if(playing){stop();return}
    if(!job)return;
    if(position>=job.meta.duration_ms)position=0;
    playing=true;$('play').textContent='暂停';sync();tick();
  };
  $('rate').onchange=sync;$('reset').onclick=()=>{stop();show(0)};
  $('overlay').onchange=()=>show(position);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});

  // Stored ZIP entries keep authoring offline and avoid extra libraries.
  function archive(files){
    const entries=[],directory=[];let offset=0,total=0;
    function header(size,pairs){
      const view=new DataView(new ArrayBuffer(size));
      for(const [index,n,bytes] of pairs)bytes===4?view.setUint32(index,n,true):view.setUint16(index,n,true);
      return view;
    }
    const table=Uint32Array.from({length:256},(_,i)=>{
      for(let j=0;j<8;j++)i=(i>>>1)^(i&1?0xedb88320:0);
      return i;
    });
    for(const [label,item] of files){
      const name=encoder.encode(label),data=item instanceof Uint8Array?item:encoder.encode(item);
      let crc=-1;
      for(const byte of data)crc=table[(crc^byte)&255]^(crc>>>8);
      crc=(crc^-1)>>>0;
      const n=data.length,m=name.length;
      const info=[[4,20],[6,0x800],[12,33],[14,crc,4],[18,n,4],[22,n,4],[26,m]];
      const local=header(30,[[0,0x04034b50,4],...info]);
      const central=header(46,[[0,0x02014b50,4],[4,20],...info.map(([i,v,b])=>[i+2,v,b]),[42,offset,4]]);
      entries.push(local,name,data);directory.push(central,name);
      offset+=30+m+n;total+=46+m;
    }
    const end=header(22,[[0,0x06054b50,4],[8,files.length],[10,files.length],[12,total,4],[16,offset,4]]);
    return new Blob([...entries,...directory,end],{type:'application/zip'});
  }
  $('save').onclick=()=>{
    if(!job)return;
    const json=o=>JSON.stringify(o,null,2)+'\n';
    const notes='actor.source.json 是可修改的动作稿，请用人物动作台打开它。请勿直接修改二进制文件。\n'+
      'actor.glb 和 actor.model3d.json 放在同一目录。把配置文件相对书稿的路径写入角色的 model3d。'+
      '按目标页码调整 timeline，右页沿用左页时间。勿再给角色叠加走路或位移动作。\n'+
      '请在绘本真实构图中复核手脚、持物、表情和跨页，预览已自动调整了显示比例。\n'+notice;
    const zip=archive([['actor.glb',job.raw],['actor.model3d.json',json(job.config)],
      ['actor.source.json',json(job.draft)],['readme.txt',notes]]);
    const link=document.createElement('a');link.href=URL.createObjectURL(zip);link.download='actor.zip';
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),10000);
  };
})();
