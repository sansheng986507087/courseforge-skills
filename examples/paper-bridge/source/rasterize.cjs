// Raster fallback for editable Word. Browsers receive original inline SVGs.
const {chromium}=require('playwright'), path=require('path'), {pathToFileURL}=require('url');
(async()=>{const br=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
try{const p=await br.newPage({viewport:{width:558,height:288},deviceScaleFactor:3});for(const name of ['flat','folded']){
const file=path.join(__dirname,'assets',name); await p.goto(pathToFileURL(file+'.svg').href); await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:file+'.png',omitBackground:true});}}finally{await br.close()}})().catch(e=>{console.error(e);process.exitCode=1})
