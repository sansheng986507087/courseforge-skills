(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const fields = Array.from(document.querySelectorAll('textarea[data-field]'));
  const answers = !$('answers').hidden;
  const key = 'lesson:' + document.body.dataset.work;
  let state = {read:false, values:[]};
  let saved = true;
  try {
    const result = JSON.parse(localStorage.getItem(key) || '{}');
    if (typeof result.read === 'boolean') state.read = result.read;
    if (Array.isArray(result.values)) state.values = result.values;
  } catch {saved = false}
  function updateStatus() {
    $('progress').textContent = state.read ? '已读' : '阅读中';
    $('read').textContent = state.read ? '重新阅读' : '标记已读';
    $('read').setAttribute('aria-pressed', String(state.read));
    document.querySelector('.actions').classList.toggle('complete',state.read);
    $('saved').textContent = saved
      ? (fields.length ? '阅读进度和填写内容保存在本机浏览器。' : '阅读进度保存在本机浏览器。')
      : '浏览器无法保存进度，离开前请下载 Word。';
    $('tip').hidden = !fields.length && !answers;
    $('tip').textContent = (fields.length ? '填写内容会带入 Word。' : '') +
       (answers ? '展开参考答案后，打印时会附上答案。' : '');
  }
  function save() {
    state.values = fields.map(input=>input.value);
    try {localStorage.setItem(key, JSON.stringify(state)); saved = true}
    catch {saved = false}
    updateStatus();
  }
  $('read').addEventListener('click',()=>{
    state.read = !state.read;
    save();
    if (!state.read) {
      $('answers').open = false;
      document.querySelector('article').focus({preventScroll:true});
      window.scrollTo(0,0);
    }
  });
  $('print').addEventListener('click',()=>window.print());

  // A fold compares paired cells across the marked axis. A mismatch on this
  // axis does not rule out symmetry on a different axis.
  for (const grid of document.querySelectorAll('.grid')) {
    const cols = Number(grid.style.getPropertyValue('--cols'));
    const tiles = Array.from(grid.children);
    let differences=0;
    tiles.forEach((tile,i)=>{
      const x = i % cols;
      if (x < cols/2) tile.classList.add('left');
      else if (tile.classList.contains('t1') !== tiles[i+cols-1-2*x].classList.contains('t1')) {
        differences++;
        tile.classList.add('different');
      }
    });
    const button=document.createElement('button'), out=document.createElement('p');
    button.textContent='沿虚线对折';
    button.className='fold';
    button.type='button';
    button.setAttribute('aria-pressed','false');
    out.setAttribute('role','status');
    out.className='explain';
    button.addEventListener('click',()=>{
      const folded=grid.classList.toggle('folded');
      button.textContent = folded?'展开原图':'沿虚线对折';
      button.setAttribute('aria-pressed',String(folded));
      out.textContent=folded ? (differences ?
        '有 '+differences+' 对格子颜色不同。沿这条虚线对折，图案不能完全重合。' :
        '每对格子的颜色都相同，图案完全重合。这条虚线是对称轴。') : '';
    });
    grid.parentNode.append(button,out);
  }

  // The embedded DOCX uses uncompressed ZIP entries with ASCII file names.
  // Keep all immutable entries and replace only the native document XML.
  const original = $('teacher').getAttribute('href');
  const source = Uint8Array.from(atob(original.slice(original.indexOf(',')+1)),c=>c.charCodeAt(0));
  const binary = new DataView(source.buffer);
  const encode = new TextEncoder(), decode = new TextDecoder();
  const entries = [];
  for (let p=0;binary.getUint32(p,true)===0x04034b50;) {
    const size=binary.getUint32(p+18,true);
    const endName=p+30+binary.getUint16(p+26,true);
    const start=endName+binary.getUint16(p+28,true);
    entries.push({name:source.slice(p+30,endName),bytes:source.slice(start,start+size)});
    p=start+size;
  }
  const crcTable = Array.from({length:256},(_,i)=>{
    for (let j=0;j<8;j++) i=(i>>>1)^((i&1)?0xedb88320:0);
    return i>>>0;
  });
  function crc32(bytes) {
    let v=0xffffffff;
    for(const b of bytes) v=(v>>>8)^crcTable[(v^b)&255];
    return (v^0xffffffff)>>>0;
  }
  function safeText(s) {
    return s.replace(/[\u0000-\u0008\u000b-\u001f\ufffe\uffff]/g,'')
      .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
      .replace(/\n/g,'</w:t><w:br/><w:t xml:space="preserve">');
  }
  function writeWord(includeAnswers) {
    const chunks=[], central=[];
    let offset=0, centralSize=0;
    for (const entry of entries) {
      const name=entry.name;
      let bytes=entry.bytes;
      if (decode.decode(name)==='word/document.xml') {
        let xml=decode.decode(bytes);
        if (!includeAnswers) xml=xml.replace(/<!--ANSWERS-->[\s\S]*?<!--END-ANSWERS-->/,'');
        xml=xml.replace(/<!--FIELD-(\d+)-->/g,(_,n)=>safeText(fields[Number(n)].value));
        bytes=encode.encode(xml);
      }
      const local=new Uint8Array(30), l=new DataView(local.buffer);
      l.setUint32(0,0x04034b50,true);
      l.setUint16(4,20,true); l.setUint16(12,0x5821,true);
      l.setUint32(14,crc32(bytes),true);
      l.setUint32(18,bytes.length,true); l.setUint32(22,bytes.length,true);
      l.setUint16(26,name.length,true);
      const record=new Uint8Array(46), r=new DataView(record.buffer);
      r.setUint32(0,0x02014b50,true); r.setUint16(4,20,true);
      record.set(local.subarray(4),6);
      r.setUint32(42,offset,true);
      chunks.push(local,name,bytes);
      central.push(record,name);
      offset+=30+name.length+bytes.length;
      centralSize+=46+name.length;
    }
    const end=new Uint8Array(22), e=new DataView(end.buffer);
    e.setUint32(0,0x06054b50,true);
    e.setUint16(8,entries.length,true); e.setUint16(10,entries.length,true);
    e.setUint32(12,centralSize,true); e.setUint32(16,offset,true);
    return new Blob([...chunks,...central,end],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
  }
  function refresh(link,includeAnswers) {
    const last=link.getAttribute('href')||'';
    link.href=URL.createObjectURL(writeWord(includeAnswers));
    if (last.startsWith('blob:')) setTimeout(()=>URL.revokeObjectURL(last),30000);
  }
  function mirror(field) {field.nextElementSibling.textContent=field.value}
  fields.forEach((field,i)=>{
    const value=state.values[i];
    if (typeof value==='string') field.value=value.slice(0,field.maxLength);
    mirror(field);
    field.addEventListener('input',()=>{mirror(field);save()});
  });
  refresh($('download'),false);
  $('download').addEventListener('click',()=>refresh($('download'),false));
  $('teacher').addEventListener('click',()=>refresh($('teacher'),true));
  save();
})();
