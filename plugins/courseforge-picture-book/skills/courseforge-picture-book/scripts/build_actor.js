// Optional, for assistants that already have Node. The browser tool uses the
// identical builder and needs no installation. No script or module from input.
'use strict';
const fs=require('node:fs'),path=require('node:path');
const ActorRig=require('../assets/actor/rig.js');
function main(){
  const [from,to]=process.argv.slice(2);
  if(!from||!to||process.argv.length!==4)throw Error('用法  node scripts/build_actor.js 角色稿.json 新目录');
  if(fs.statSync(from).size>4000000)throw Error('动作稿超过 4 MB，请按镜头拆分');
  const data=JSON.parse(fs.readFileSync(from,'utf8').replace(/^\uFEFF/,''));
  const {raw,config,meta}=ActorRig.build(data);
  fs.mkdirSync(path.dirname(path.resolve(to)),{recursive:true});
  fs.mkdirSync(to);
  const save=(file,bytes)=>fs.writeFileSync(path.join(to,file),bytes,{flag:'wx'});
  save('actor.glb',raw);
  save('actor.model3d.json',JSON.stringify(config,null,2)+'\n');
  save('actor.source.json',JSON.stringify(data,null,2)+'\n');
  console.log(JSON.stringify(meta));
}
try{main()}catch(e){console.error(e.message);process.exitCode=1}
