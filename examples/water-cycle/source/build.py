"""Pack this extended courseforge-animation lesson. No runtime dependencies."""
from pathlib import Path
import base64, hashlib, json, sys, html
src=Path(__file__).resolve().parent
work=src/'work.json'
skill=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else None
if skill is not None:
    if not (skill/'scripts/build.py').is_file():
        raise SystemExit('Missing scripts/build.py in the specified CourseForge skill.')
    import runpy
    api=runpy.run_path(str(skill/'scripts/build.py'),run_name='courseforge_validation')
    doc=api['read_work'](work)
    print(api['summary'](doc))
else:
    doc=json.loads(work.read_text('utf-8-sig'))
    print('Standalone packaging. Supply the skill folder to validate the source.')
read=lambda file:(src/file).read_text(encoding='utf-8-sig')
data=json.dumps(doc, ensure_ascii=False,allow_nan=False,separators=(',',':')).replace('<','\\u003c')
js="'use strict';\n(()=>{\n"+read('clock.js')+'\n'+'\n\n'.join(read(x) for x in ('landscape.js','motion.js','player.js'))+'\n'+"\n})();"
digest=base64.b64encode(hashlib.sha256(js.encode()).digest()).decode('ascii')
page=read('template.html').replace('@@css@@',read('style.css')).replace('@@title@@',html.escape(doc['title'])).replace('@@data@@',data).replace('@@hash@@',digest).replace('@@code@@',js)
target=src.parent/'index.html'
target.write_bytes(page.encode('utf-8'))
print(target,target.stat().st_size)
