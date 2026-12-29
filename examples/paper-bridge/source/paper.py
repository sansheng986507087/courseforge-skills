"""A4 paper-bridge lab sheet. Native styles, lists and tables. Print and in-browser Word share the same model."""
from pathlib import Path
from io import BytesIO
from zipfile import ZipFile, ZipInfo, ZIP_STORED
import hashlib,json,re,sys
from docx import Document
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT, WD_ROW_HEIGHT_RULE
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT
from docx.oxml import OxmlElement as el
from docx.oxml.ns import qn
from docx.shared import Pt, Mm, RGBColor
S=Path(__file__).parent
sys.path.insert(0,str(S/'scripts'))
import build as engine
draft=json.loads((S/'work.json').read_text(encoding='utf-8'),object_pairs_hook=engine.unique)
PINE='164C42'; INK='243D38'; TEAL='25685A'; GREY='4A645F'; CLAY='9F431C'; LINE='9CB7AC'; LIGHT='E5EFE9'
W=174
def tag(name,**attrs):
    e=el('w:'+name)
    for k,v in attrs.items():e.set(qn('w:'+k),str(v))
    return e
def color(hex):return RGBColor.from_string(hex)
def style(doc,name,size,leading,bold=False,fg=INK,before=0,after=0,keep=False,face='Microsoft YaHei'):
    st=doc.styles[name] if name in doc.styles else doc.styles.add_style(name,WD_STYLE_TYPE.PARAGRAPH)
    if name!='Normal':st.base_style=doc.styles['Normal']
    st.font.name='Arial';st.font.size=Pt(size);st.font.bold=bold;st.font.color.rgb=color(fg)
    fonts=st.element.get_or_add_rPr().rFonts
    for attr in list(fonts.attrib):
        if "theme" in attr.lower():del fonts.attrib[attr]
    fonts.set(qn("w:eastAsia"),face)
    p=st.paragraph_format;p.line_spacing=Pt(leading);p.space_before=Pt(before);p.space_after=Pt(after);p.widow_control=True;p.keep_with_next=keep;p.keep_together=True
    for node in st.element.xpath('./w:pPr/w:pBdr|./w:rPr/w:spacing|./w:rPr/w:kern'):node.getparent().remove(node)
    return st
def add_run(p,t,c=None,b=None):
    run=p.add_run(t)
    if c:run.font.color.rgb=color(c)
    if b!=None:run.bold=b
    return run
def formatted(p,text):
    for s in re.split(r'((?:至少 )?\d+\s*(?:秒|厘米|枚|张|轮))',text):
        if s:add_run(p,s,TEAL if re.match(r'^(?:至少 )?\d+',s) else None,True if re.match(r'^(?:至少 )?\d+',s) else None)
def block(doc,text,st="Normal",before=None,after=None,keep=False):
    p=doc.add_paragraph(style=st);formatted(p,text)
    if before is not None:p.paragraph_format.space_before=Pt(before)
    if after is not None:p.paragraph_format.space_after=Pt(after)
    if keep:p.paragraph_format.keep_with_next=True
    return p
def heading(doc,text,n,new=False):
    p=doc.add_paragraph(style='Heading 1');add_run(p,f"{n:02d}  ",CLAY);add_run(p,text)
    if new:p.paragraph_format.page_break_before=True;p.paragraph_format.space_before=Pt(0)
    return p
def images(doc):
    p=doc.add_paragraph();p.paragraph_format.keep_with_next=True
    p.paragraph_format.line_spacing=1.0;p.paragraph_format.space_after=Pt(5)
    p.alignment=WD_ALIGN_PARAGRAPH.CENTER
    for i,name in enumerate(['flat','folded']):
        if i:p.add_run('  ').font.size=Pt(12)
        im=p.add_run().add_picture(str(S/'assets'/(name+'.png')),width=Mm(85))
        im._inline.docPr.set('descr',('乙桥两条长边各向上折 2 厘米，横截面呈凹形。' if i else '甲桥平放，横截面呈直线。')+'两摞书相距 14 厘米，杯底对准桥面正中。')
def table(doc,headers,rows,widths,height,kind='normal'):
    allrows=([headers] if headers else [])+rows
    t=doc.add_table(rows=len(allrows),cols=len(widths));t.autofit=False;t.alignment=WD_TABLE_ALIGNMENT.CENTER
    prop=t._tbl.tblPr;borders=tag('tblBorders')
    for name in ['top','left','bottom','right','insideH','insideV']:
        val='single';clr=LINE
        if kind=='id' and name!='bottom':val='nil'
        if kind=='response' and name!='bottom':val='nil'
        borders.append(tag(name,val=val,sz=7 if name=='bottom' else 5,color=clr))
    prop.append(borders)
    pad=tag("tblCellMar")
    for n in ['top','left','bottom','right']:pad.append(tag(n,w=(50 if n in ['top','bottom'] else 105),type='dxa'))
    prop.append(pad)
    for j,w in enumerate(widths):t.columns[j].width=Mm(W*w/sum(widths))
    for i,row in enumerate(allrows):
        head=bool(headers) and i==0
        rr=t.rows[i];rr.height=Pt(26 if head else height);rr.height_rule=WD_ROW_HEIGHT_RULE.AT_LEAST
        tr=rr._tr.get_or_add_trPr();tr.append(tag('cantSplit'))
        if head:tr.append(tag('tblHeader'))
        for j,x in enumerate(row):
            cell=rr.cells[j];cell.width=Mm(W*widths[j]/sum(widths));cell.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
            p=cell.paragraphs[0];p.style='Column labels' if head else 'Response'
            if kind=='id' and j%2==0:
                p.style='Field name'
            if kind=='response':p.style='Response'
            if kind in ('measures','teacher') and j==0 and not head:p.style='Field name'
            if head or (kind=='measures' and j<3) or (kind=='id' and j%2==0):
                p.alignment=WD_ALIGN_PARAGRAPH.CENTER
            if head or (kind=='measures' and j==0) or (kind=='teacher' and j==0):
                cell._tc.get_or_add_tcPr().append(tag('shd',fill=PINE if head else LIGHT))
            if isinstance(x,dict):
                p.add_run('FIELD_'+str(x['field'])+'_END')
            else:p.add_run(x)
    return t
def tab(doc,b,h,kind):return table(doc,b['headers'],b['rows'],b['widths'],h,kind)
def question(doc,q,h):
    p=doc.add_paragraph(style='Prompt');add_run(p,q['headers'][0]+'　',CLAY,True);add_run(p,q['rows'][0][0])
    table(doc,[],[[q['rows'][0][1]]],[100],h,'response')
def note(doc,b):
    p=doc.add_paragraph(style='Callout');add_run(p,b['title']+'  ',CLAY,True);formatted(p,b['text'])
def numlist(doc,b):
    numbering=doc.part.numbering_part.element
    abst=tag('abstractNum',abstractNumId=70);abst.append(tag('multiLevelType',val='singleLevel'))
    lev=tag('lvl',ilvl=0);abst.append(lev)
    for key,val in [('start',1),('numFmt','decimal'),('lvlText','%1.'),('lvlJc','left')]:lev.append(tag(key,val=val))
    ppr=tag('pPr');ppr.append(tag('ind',left=460,hanging=460));lev.append(ppr)
    rp=tag('rPr');rp.append(tag('color',val=CLAY));rp.append(tag('b'));lev.append(rp)
    numbering.insert(0,abst);num=tag('num',numId=70);num.append(tag('abstractNumId',val='70'));numbering.append(num)
    for t in b['items']:
        p=block(doc,t,'Step');np=p._p.get_or_add_pPr().get_or_add_numPr();np.get_or_add_ilvl().val=0;np.get_or_add_numId().val=70
def package(model,template=True):
    doc=Document();sec=doc.sections[0];sec.page_width=Mm(210);sec.page_height=Mm(297)
    sec.left_margin=sec.right_margin=Mm(18);sec.top_margin=Mm(19.5);sec.bottom_margin=Mm(18)
    sec.header_distance=Mm(8.4);sec.footer_distance=Mm(8.5)
    for grid in sec._sectPr.xpath('./w:docGrid'):sec._sectPr.remove(grid)
    doc.core_properties.title=model['title'];doc.core_properties.subject=model['audience'];doc.core_properties.author='';doc.core_properties.comments='';doc.core_properties.last_modified_by=''
    style(doc,'Normal',12,20,after=5)
    style(doc,'Title',25.5,38,True,PINE,after=3,keep=True,face='Noto Serif SC')
    style(doc,'Heading 1',16,26,True,PINE,11,5,True)
    style(doc,'Heading 2',13.5,23,True,PINE,11,4,True)
    style(doc,'Lead',13,21,False,TEAL,0,9,True)
    style(doc,'Running',10,15,True,TEAL)
    style(doc,'Fine',9.5,15,False,GREY)
    style(doc,'Caption Text',11.5,19,False,GREY,0,4)
    style(doc,'Step',12,20,False,INK,4,6)
    style(doc,'Prompt',11.5,19,False,INK,9,2,True)
    style(doc,'Callout',11.5,19,False,INK,8,7)
    style(doc,'Column labels',10.5,16,True,'FFFFFF',0,0,True)
    style(doc,'Field name',10.5,17,True,TEAL)
    style(doc,'Response',11.5,18,False,INK)
    hdr=sec.header.paragraphs[0];hdr.style='Running';hdr.paragraph_format.tab_stops.add_tab_stop(Mm(W),WD_TAB_ALIGNMENT.RIGHT)
    add_run(hdr,model['audience']);add_run(hdr,'\t结构与承重',GREY,False)
    f=sec.footer.paragraphs[0];f.style='Fine';f.paragraph_format.tab_stops.add_tab_stop(Mm(W),WD_TAB_ALIGNMENT.RIGHT)
    f.add_run('纸桥实验\t第 ');f._p.append(tag('fldSimple',instr='PAGE'));f.add_run(' 页')
    b=model['blocks']
    doc.add_paragraph(model['title'],style='Title');block(doc,model['goal'],'Lead')
    table(doc,[],[[item for pair in zip(b[0]['headers'],b[0]['rows'][0]) for item in pair]],[10,20,10,27,10,23],29,'id')
    heading(doc,b[1]['text'],1);images(doc);block(doc,b[2]['text'],'Caption Text')
    question(doc,b[3],68)
    heading(doc,b[4]['text'],2);block(doc,b[5]['text']);numlist(doc,b[6]);note(doc,b[7])
    heading(doc,b[8]['text'],3,True);block(doc,b[9]['text']);tab(doc,b[10],44,'measures');note(doc,b[11]);tab(doc,b[12],37,'anomalies')
    heading(doc,b[13]['text'],4)
    for idx in [14,15,16]:question(doc,b[idx],54)
    a=model['answers']
    if a:
        p=doc.add_paragraph('教师对照与追问',style='Title');p.paragraph_format.page_break_before=True
        p._p.addprevious(el('w:bookmarkStart'));prev=p._p.getprevious();prev.set(qn('w:id'),'81');prev.set(qn('w:name'),'TeacherSection')
        block(doc,'先请学生指出记录里的证据，再讨论他们怎样解释这些证据。','Lead')
        for i,ans in enumerate(a[:4],1):
            p=doc.add_paragraph(style='Heading 2');add_run(p,ans["title"]+'　',CLAY,True);add_run(p,['预测的理由','同轮的证据','事实与推测','下一次比较'][i-1]);block(doc,ans["text"])
        block(doc,a[4]['text'],'Heading 2');tab(doc,a[5],47,'teacher')
        block(doc,a[6]['text'],'Heading 2');p=block(doc,a[7]['text']);p._p.addnext(tag('bookmarkEnd',id=81))
    src=BytesIO();doc.save(src);out=BytesIO()
    with ZipFile(src) as old,ZipFile(out,'w') as new:
        for name in old.namelist():
            data=old.read(name)
            if name=='word/document.xml':
                data=re.sub(rb'FIELD_(\d+)_END',rb'<!--FIELD-\1-->' if template else b'',data)
                data=re.sub(rb'<w:bookmarkStart w:id="81" w:name="TeacherSection"/>',b'<!--ANSWERS-->' if template else b'',data)
                data=data.replace(b'<w:bookmarkEnd w:id="81"/>',b'<!--END-ANSWERS-->' if template else b'')
                if template:assert data.count(b'<!--FIELD-')==18 and data.count(b'<!--ANSWERS-->')==int(bool(a))
            item=ZipInfo(name,(2026,1,1,0,0,0));item.compress_type=ZIP_STORED;item.create_system=0
            new.writestr(item,data)
    return out.getvalue()
if __name__=='__main__':
    for variant in ['student','teacher']:
        m=engine.normalize(draft,student=variant=='student')
        output=S.parent/(variant+'.docx')
        output.write_bytes(package(m,False))
        print(output,engine.summary(m))
