"""Compose self-contained student and instructor readers from CourseForge Document 0.2.0."""
from base64 import b64encode
from html import escape as esc
import hashlib,json,re
from paper import S, engine, draft, package
assets=S/'assets'
def emphasis(t):
    return re.sub(r'((?:至少 )?\d+\s*(?:秒|厘米|枚|张|轮))',r'<strong>\1</strong>',esc(t))
def field(cell,label,rows=2):
    idx=cell['field'];ident='answer-'+str(idx)
    return f'<textarea id="{ident}" data-field="{idx}" rows="{rows}" maxlength="300" aria-label="{esc(label)}" spellcheck="false"></textarea><span class="printed"></span>'
def inputs(block):
    return '<div class="identity">'+''.join('<label><b>'+esc(h)+'</b>'+field(x,h,1)+'</label>' for h,x in zip(block['headers'],block['rows'][0]))+'</div>'
def heading(block,n):
    return f'<h2><i>{n:02d}</i>{esc(block["text"])}</h2>'
def diagrams():
    result=[]
    for name,alt in [('flat','甲桥平放，横截面呈直线。'),('folded','乙桥两条长边各向上折 2 厘米，横截面呈凹形。')]:
        svg=(assets/(name+'.svg')).read_text(encoding='utf-8')
        result.append(svg.replace('<svg ',f'<svg role="img" aria-label="{alt}两摞书相距 14 厘米，杯底对准桥面正中。" ',1))
    return '<div class="art">'+''.join(result)+'</div>'
def question(block):
    label=block['headers'][0];text,cell=block['rows'][0]
    return '<label class="question"><span><b>'+esc(label)+'</b>'+esc(text)+'</span>'+field(cell,label+'，'+text,3)+'</label>'
def table(block,kind):
    heads=block['headers'];widths=block['widths']
    out=['<table class="'+kind+'"><colgroup>']
    for width in widths:out.append(f'<col style="width:{100*width/sum(widths):g}%">')
    out.append('</colgroup><thead><tr>'+''.join('<th scope="col">'+esc(h)+'</th>' for h in heads)+'</tr></thead><tbody>')
    for i,row in enumerate(block['rows']):
        out.append('<tr>')
        for j,(v,h) in enumerate(zip(row,heads)):
            if isinstance(v,dict):
                label=(row[0] if isinstance(row[0],str) else '第 '+str(i+1)+' 行')+'，'+h
                out.append('<td>'+field(v,label,2)+'</td>')
            elif j==0:out.append('<th scope="row">'+esc(v)+'</th>')
            else:out.append('<td>'+esc(v)+'</td>')
        out.append('</tr>')
    return ''.join(out)+'</tbody></table>'
def note(block):
    return '<aside><b>'+esc(block['title'])+'</b>'+emphasis(block['text'])+'</aside>'
def para(block):return '<p>'+emphasis(block['text'])+'</p>'
def running(a,n):
    return '<div class="running"><span>'+esc(a)+'</span><span>结构与承重</span></div>'
def ending(n):return '<div class="bottom"><span>纸桥实验</span><span>第 '+str(n)+' 页</span></div>'
def html(model):
    a=model['answers'];b=model['blocks']
    fingerprint=hashlib.sha256(json.dumps(model,sort_keys=True).encode()).hexdigest()[:16]
    t=esc(model['title']);aud=esc(model['audience'])
    edition='教师对照版' if a else '学生版'
    timer='<div class="watch"><button type="button" id="timer"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="14" r="8"/><path d="M10 2h4M12 2v4M12 9v5l3 2M18 8l2-2"/></svg><span>计时 3 秒</span></button><span role="status" id="elapsed"></span></div>'
    header='<header>'+running(aud,1)+'<h1>'+t+'</h1><p class="lead">'+esc(model['goal']).replace('。','。<span class="sentence"></span>',1)+'</p>'+inputs(b[0])+'</header>'
    first=['<section class="sheet" id="prepare">',header,heading(b[1],1),'<figure>',diagrams(),'<figcaption>',emphasis(b[2]['text']),'</figcaption></figure>',question(b[3]),heading(b[4],2),para(b[5]),'<ol>']
    first.extend('<li>'+emphasis(t)+'</li>' for t in b[6]['items'])
    first.extend(['</ol>',note(b[7]),ending(1),'</section>'])
    second=['<section class="sheet" id="record">',running(aud,2),heading(b[8],3),para(b[9]),timer,table(b[10],'measurements'),note(b[11]),table(b[12],'incidents'),heading(b[13],4)]
    second.extend(question(q) for q in b[14:17]);second.extend([ending(2),'</section>'])
    third=[]
    if a:
        third=['<details open id="answers" class="sheet"><summary>教师对照与追问</summary><p class="lead">先请学生指出记录里的证据，再讨论他们怎样解释这些证据。</p>']
        for ans,title in zip(a[:4],['预测的理由','同轮的证据','事实与推测','下一次比较']):
            third.append('<h3><i>'+esc(ans['title'])+'</i>'+title+'</h3>'+para(ans))
        third.extend(['<h3>',esc(a[4]['text']),'</h3>',table(a[5],'criteria'),'<h3>',esc(a[6]['text']),'</h3>',para(a[7]),ending(3),'</details>'])
    extra='<a id="teacher" class="primary" download="teacher.docx" href="#">教师 Word</a>' if a else ''
    if a:extra+='<button type="button" aria-controls="answers" id="toAnswers">教师对照</button>'
    fragments={'TITLE':t,'AUDIENCE':aud,'EDITION':edition,'KEY':model['id']+'-'+fingerprint,'EXTRA':extra,
            'LINKCLASS':'' if a else 'primary','LINKTEXT':'学生 Word' if a else '下载 Word',
            'CONTENT':''.join(first+second+third),'WORD':b64encode(package(model,True)).decode('ascii'),
            'NOTE':'教师 Word 始终包含对照页。打印时展开对照页即可附上。' if a else '',
            'STYLE':(assets/'lesson.css').read_text(encoding='utf-8')}
    # Retain the original 0.2.0 client-side Word writer. The custom source is embedded in both editions.
    skill_js=(assets/'reader.js').read_text(encoding='utf-8')
    writer=skill_js[skill_js.index('  const source = Uint8Array'):skill_js.index('  function mirror(field)')]
    if not a:writer=writer.replace("        if (!includeAnswers) xml=xml.replace(/<!--ANSWERS-->[\\s\\S]*?<!--END-ANSWERS-->/,'');","")
    script=(assets/'lesson.js').read_text(encoding='utf-8').replace('/*WORD_WRITER*/',writer)
    fragments['SCRIPT']=script
    return re.sub(r'@@([A-Z]+)@@',lambda m:fragments[m[1]],(assets/'paper.html').read_text(encoding='utf-8'))
if __name__=='__main__':
    for name in ['student','teacher']:
        model=engine.normalize(draft,student=name=='student')
        out=S.parent/('index.html' if name=='student' else 'teacher.html')
        out.write_text(html(model),encoding='utf-8')
        print(out,engine.summary(model))
