'use strict';
const $=id=>document.getElementById(id);
const pack=JSON.parse($('package').textContent);
const html=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'",'&#x27;');
let ready=null,previewURL='';
function prompt(){
  const topic=$('topic').value.trim();
  return '我的题目是“'+(topic||'请在这里填写主题、对象和观察重点')+'”。\n\n请根据我给的主题，按下方规则设计可旋转的精细 3D 场景。仅在正式制作时输出一份完整、严格的 JSON 对象。它将直接放进离线制作工具。不要代码围栏、解释、注释、截断、占位符、路径或外部资源。\n\n'+pack.guide;
}
function brief(){
  $('spec').value=prompt();$('brief').showModal();
  $('spec').focus();$('spec').select();
}
$('copy').onclick=async()=>{
  try{
    await navigator.clipboard.writeText(prompt());
    $('hint').textContent=$('topic').value.trim()?'已复制主题和制作说明。把它发给你的 AI。':'已复制制作说明。发送前请在开头填入题目。';
  }catch{brief()}
};
$('read').onclick=brief;
$('close').onclick=()=>$('brief').close();
$('select').onclick=()=>{$('spec').focus();$('spec').select()};
function status(text,error=false){
  $('status').textContent=text;
  $('status').dataset.error=String(error);
}
function invalidate(){
  ready=null;
  $('save').disabled=$('export').disabled=true;
  if(previewURL){
    status('原稿已更改，右侧仍是上次预览。请重新检查。');
  }else status('点“检查并预览”核对原稿。');
}
$('draft').addEventListener('input',invalidate);
$('import').onclick=()=>$('file').click();
$('file').onchange=async()=>{
  const file=$('file').files[0];
  if(!file)return;
  try{
    $('draft').value=await file.text();
    invalidate();status('已打开 '+file.name+'。请检查并预览。');
  }catch{status('文件读取失败，可以直接粘贴 JSON。',true)}
  $('file').value='';
};
$('preview').onclick=()=>{
  invalidate();
  try{
    const {work,count}=readScene($('draft').value);
    // One pass so a literal marker inside the user's title is never substituted.
    const data=JSON.stringify(work).replaceAll('<','\\u003c');
    const output=pack.template.replace(/@@(TITLE|DATA)@@/g,(_,key)=>key==='DATA'?data:html(work.title));
    const next=URL.createObjectURL(new Blob([output],{type:'text/html;charset=utf-8'}));
    $('frame').src=next;
    if(previewURL)URL.revokeObjectURL(previewURL);
    previewURL=next;ready={work,output};
    $('empty').hidden=true;
    $('frame').hidden=false;$('wide').hidden=false;
    $('name').textContent=work.title;
    $('info').textContent=work.parts.length+' 个部件 · '+count.joints+' 个运动节点 · '+
      (work.stage.tour?.length||0)+' 个导览镜头';
    $('save').disabled=$('export').disabled=false;
    status('数据检查通过。请再看实际画面，核对遮挡和运动。');
    if(innerWidth<831)$('stage').scrollIntoView({block:'start'});
  }catch(e){status(e.message,true)}
};
$('wide').onclick=()=>{
  const wide=$('stage').classList.toggle('wide');
  $('wide').textContent=wide?'返回编辑':'放大预览';
};
function save(contents,name,type){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([contents],{type:type+';charset=utf-8'}));
  a.download=name;
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
$('export').onclick=()=>{if(ready)save(ready.output,'index.html','text/html')};
$('save').onclick=()=>{if(ready)save(JSON.stringify(ready.work,null,2)+'\n','work.json','application/json')};
window.addEventListener('beforeunload',()=>{if(previewURL)URL.revokeObjectURL(previewURL)});
