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




from itertools import product


def all_paths(level):
    # The build-time check enumerates the Cartesian product independently of play-time DFS.
    cols,edges = level['cols'],level['edges']
    for route in product(*(range(len(c)) for c in cols)):
        if all(route[c+1] in routes[route[c]] for c,routes in enumerate(edges)):
            yield route, [col[r] for col,r in zip(cols,route)]


def validate(spec):
    fields(spec,['id','title','mode','levels'])
    if not re.fullmatch('[a-zA-Z0-9-]{1,64}',spec['id']) or spec['mode']!='pond-routes':
        raise ValueError('无效编号或模式')
    if not re.fullmatch(r'[\w一-龥]{1,8}',spec['title']) or len(spec['levels'])!=3:
        raise ValueError('标题过长或关卡数量不匹配')
    notes=[]
    prev=set()
    for i,level in enumerate(spec['levels']):
        fields(level,['name','target','cols','edges'])
        name,target,cols,edges=(level[k] for k in ('name','target','cols','edges'))
        if not re.fullmatch(r'[\w一-龥]{1,5}',name) or type(target) is not int or not 5<=target<=40:
            raise ValueError('关卡名或目标不适合')
        if not 3<=len(cols)<=4 or len(edges)+1!=len(cols):
            raise ValueError('每关 3 或 4 列，相邻列须定义路线')
        for c in cols:
            if not 2<=len(c)<=3 or not all(type(v) is int and 1<=v<=9 for v in c):
                raise ValueError('每列 2 或 3 片荷叶，数字为 1 至 9')
        for c,entries in enumerate(edges):
            if len(entries)!=len(cols[c]):
                raise ValueError('缺少连线定义')
            touched=set()
            for dst in entries:
                if not dst or len(set(dst))!=len(dst) or not all(type(r) is int and 0<=r<len(cols[c+1]) for r in dst):
                    raise ValueError('目的荷叶不存在或重复')
                touched.update(dst)
            if len(touched)!=len(cols[c+1]):
                raise ValueError('存在不可达的荷叶')
        routes=list(all_paths(level))
        wins=[(r,v) for r,v in routes if sum(v)==target]
        if len(wins)<2 or len(wins)==len(routes) or len(set(r[0] for r,v in wins))<2:
            raise ValueError('每关至少两条首跳不同的解，且有近似错误可辨认')
        if prev.intersection({r for r,v in wins}):
            raise ValueError('请调整相邻关卡，避免照搬同一路线')
        prev={r for r,v in wins}
        notes.append(f'{name} 有 {len(routes)} 条路线，{len(wins)} 条成功，合计 {target}：'+ ' / '.join('+'.join(map(str,v)) for r,v in wins))
    return '\n'.join(notes)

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
