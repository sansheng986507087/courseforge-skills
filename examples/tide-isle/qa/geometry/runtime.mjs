// Run against the *actual* baked byte stream and the current unmodified runtime.
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const base=fileURLToPath(new URL('../../',import.meta.url));
const payload=readFileSync(base+'qa/baked.json','utf8');
const bundled=await build({absWorkingDir:base,stdin:{contents:"export * as T from 'three';export * from './src/load.js';export * as shots from './src/camera.js';export {trainPose} from './src/rail.js'",resolveDir:base},bundle:true,platform:'node',format:'esm',write:false,minify:true});
const mod=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].contents).toString('base64'));
const {T,unpack,spec,shots,trainPose}=mod;
globalThis.document={getElementById:id=>id==='data'?{textContent:payload,remove(){}}:null};
const model=await unpack(new T.MeshBasicMaterial());delete globalThis.document;
const entries=model.nodes,cam=new T.Camera(),v=(...xyz)=>new T.Vector3(...xyz);
// The app may compose horizon offsets after model.move. Mirror its exact block.
const app=readFileSync(base+'src/app.js','utf8');
const match=app.match(/model\.move\(s\.t,s\.explode\);\s*?(const narrow=[\s\S]*?model\.world\.updateMatrixWorld\(true\);)/);
const adjust=match?Function('ar','model','clamp',match[1]):null;
const frame=(time,exp=0,ar=null)=>{model.move(time,exp);if(adjust&&ar!==null)adjust(ar,model,shots.clamp)};
const hash=str=>createHash('sha256').update(str).digest('hex').slice(0,16);
const source={'qa/baked.json':hash(payload),responsiveHorizon:!!adjust};
for(const name of ['load.js','camera.js','rail.js','landmarks.js','marine.js','work.json','mini.frag.glsl','app.js'])source[name]=hash(readFileSync(base+'src/'+name));
const output=(file,obj)=>writeFileSync(new URL(file,import.meta.url),JSON.stringify({source,...obj},null,2));
const rnd=(v,n=7)=>Number(v.toFixed(n));
const at=(obj)=>v().setFromMatrixPosition(obj.matrixWorld);
const dir=(obj,x=0,y=0,z=1)=>v(x,y,z).transformDirection(obj.matrixWorld);
const id=(obj)=>entries.indexOf(obj);
const box=(ar,card=false)=>({ar,sx:0,sy:ar<.82?(card?.205:.045):0,mobile:ar<.82,safeH:ar<.82?(844-(card?444:243))/844:1});
frame(0);
export {app,T,model,spec,entries,cam,v,shots,at,dir,id,trainPose,frame,output,rnd,box};
