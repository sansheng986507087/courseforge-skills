import {readFileSync as read,writeFileSync as write,mkdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import {execFileSync} from 'node:child_process';
mkdirSync('qa',{recursive:true});
if(!existsSync('qa/baked.json')||process.argv.includes('--all'))execFileSync(process.execPath,['pack.mjs'],{stdio:'inherit'});
const utf=f=>read(f,'utf8').replace(/\r\n/g,'\n');
const js=(await build({entryPoints:['src/app.js'],bundle:true,write:false,platform:'browser',format:'iife',target:'es2022',minify:true,legalComments:'none',loader:{'.glsl':'text'}})).outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
const sha256=createHash('sha256').update(js).digest('base64');
const scene=utf('qa/baked.json').replaceAll('<','\\u003c');
const html=utf('src/layout.html')
 .replace('<!--css-->',()=>utf('src/style.css'))
 .replace('<!--license-->',()=>'<!--\n'+utf('node_modules/three/LICENSE')+'\n-->')
 .replace('[[HASH]]',()=>sha256)
 .replace('<!--data-->',()=>scene)
 .replace('<!--app-->',()=>js);
write('index.html',html);
console.log('OK',Buffer.byteLength(html),'bytes');
