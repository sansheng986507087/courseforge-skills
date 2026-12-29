"""Standalone builder adapted from CourseForge 0.2.0. Input is pure JSON."""
import argparse, base64, hashlib, html, json, re
from pathlib import Path

ROOT = Path(__file__).resolve().parent

def unique_fields(pairs):
    record = {}
    for key, value in pairs:
        if key in record:
            raise ValueError(f"重复字段 {key}")
        record[key] = value
    return record


def reject_constant(token):
    raise ValueError(f"不支持非有限数值 {token}")


def fields(record, required, optional=()):
    if not isinstance(record, dict):
        raise ValueError("需要 JSON 对象")
    missing = set(required) - record.keys()
    extra = record.keys() - set(required) - set(optional)
    if missing:
        raise ValueError("缺少字段 " + ", ".join(sorted(missing)))
    if extra:
        raise ValueError("不支持的字段 " + ", ".join(sorted(extra)))



from fractions import Fraction


def measure(spec, pair):
    return Fraction(spec['height'] * pair['screen'], pair['cat'])


def validate(spec):
    fields(spec, ['id','title','grade','model','ranges','height','investigations'])
    if spec['model'] != 'point-source' or spec['height'] != 10:
        raise ValueError('本画板按 10 cm 纸猫和点光源设计')
    if not re.fullmatch('[a-zA-Z0-9-]{1,64}', spec['id']):
        raise ValueError('无效编号')
    fields(spec['ranges'], ['cat','screen'])
    for key, low, high in [('cat',30,50),('screen',72,88)]:
        a,b,c = spec['ranges'][key]
        if not all(type(n) is int for n in [a,b,c]) or not low<=a<b<c<=high:
            raise ValueError('范围非法 '+key)
    init = {k:v[1] for k,v in spec['ranges'].items()}
    if len(spec['investigations']) != 2:
        raise ValueError('需要两组探究')
    notes=[f"影高初始 {measure(spec,init)} cm"]
    for p,key in zip(spec['investigations'], ['cat','screen']):
        fields(p, ['lead','change','to','expect','reflect'])
        a,b,c = spec['ranges'][key]
        if p['change']!=key or type(p['to']) is not int or not a<=p['to']<=c or p['to']==b:
            raise ValueError('预设不符合范围')
        new = measure(spec, {**init,key:p['to']})
        if p['expect'] != ('more' if new>measure(spec,init) else 'less'):
            raise ValueError('请核对结果')
        notes.append(f"{key}={p['to']} 时影高 {new} cm")
        for x in (p['lead'],p['reflect'],spec['title'],spec['grade']):
            if not isinstance(x,str) or not 0<len(x)<=65 or '<' in x or '\n' in x:
                raise ValueError('文本格式不合规')
    return '，'.join(notes)

def digest(content):
    return "'sha256-" + base64.b64encode(hashlib.sha256(content.encode()).digest()).decode() + "'"


def build(spec):
    data = json.dumps(spec, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')
    js = "'use strict';\nconst WORK=" + data + ";\n" + '\n'.join(
        (ROOT / p).read_text('utf-8-sig') for p in ('scene.js', 'runtime.js'))
    css = (ROOT / 'style.css').read_text('utf-8-sig')
    csp = f"default-src 'none'; style-src 'unsafe-inline'; script-src {digest(js)}; img-src data:; object-src 'none'; base-uri 'none'; form-action 'none'"
    doc = (ROOT / 'template.html').read_text('utf-8-sig')
    return doc.replace('{{CSP}}',csp).replace('{{TITLE}}',html.escape(spec['title'])).replace('{{CSS}}',css).replace('{{JS}}',js)


def main():
    args = argparse.ArgumentParser()
    args.add_argument('source',type=Path)
    args.add_argument('dest',nargs='?',type=Path)
    args.add_argument('--check',action='store_true')
    a = args.parse_args()
    if a.check == bool(a.dest):
        args.error('只检查时勿给出输出路径，正式构建请指定新输出文件')
    try:
        spec = json.loads(a.source.read_text('utf-8-sig'), object_pairs_hook=unique_fields, parse_constant=reject_constant)
        print(validate(spec))
        if not a.check:
            out = build(spec)
            with a.dest.open('x',encoding='utf-8',newline='\n') as f:
                f.write(out)
            print(a.dest, len(out.encode()), 'bytes')
    except (ValueError, OSError, TypeError) as err:
        args.error(str(err))


if __name__ == '__main__':
    main()
