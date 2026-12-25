"""Write an offline visual comparison for people reviewing the performance."""
import base64
from html import escape


def save_sheets(folder, row):
    acting = row["acting"]
    files = [(f"{index:02d}", sheet) for index, sheet in enumerate(acting["sheets"], 1)]
    if "strip" in acting:
        files.append(("overview", acting["strip"]))
    for suffix, sheet in files:
        name = f"{acting['number']:03d}-{suffix}.jpg"
        data = base64.b64decode(sheet.pop("url").split(",", 1)[1], validate=True)
        with (folder / name).open("xb") as file:
            file.write(data)
        sheet["file"] = name


def stamp(ms):
    return f"{ms // 60000:02d}:{ms // 1000 % 60:02d}.{ms % 1000:03d}"


def overview(book, rows, shots=None):
    """No JS, embedded manuscript, network fonts, absolute paths or audio."""
    title = escape(book["title"])
    content = [f"""<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>{title} · 表演复查</title><style>
*{{box-sizing:border-box}}body{{margin:auto;padding:clamp(14px,4vw,48px);max-width:1290px;
background:#f7f5ee;color:#193d3b;font:17px/1.65 system-ui,sans-serif;overflow-wrap:anywhere}}
h1,h2{{line-height:1.35}}h1{{font-size:clamp(1.5rem,4vw,2.75rem)}}h2{{margin-bottom:8px}}
header{{max-width:54em}}nav{{display:flex;gap:.55em;flex-wrap:wrap}}
a{{color:#11564b;text-underline-offset:.23em}}
nav a{{background:#e2eee7;border-radius:8px;padding:.45em 1em;text-decoration:none}}
section{{border-top:1px solid #b6c9c2;margin-top:2em;padding-top:1em}}
figure{{margin:1em 0;padding:.3em;background:#fff;border:1px solid #cdd9d3;border-radius:12px}}
img{{display:block;width:100%;height:auto;border-radius:8px}}figcaption{{font-size:.92em;padding:.6em .45em}}
.note{{color:#743b0e;background:#ffedd3;border-left:4px solid #b76b26;padding:.6em 1em}}
li+li{{margin-top:.35em}}ol{{padding-left:1.5em}}
</style></head><body id="top"><header><h1>{title} · 表演复查</h1>
<p class="note"><strong>零报错也需要人工看完全书。</strong>抽样只能指出值得慢看的时刻，不能判断角色是否亲切、动作是否自然，或孩子会不会害怕。</p>
<ol><li>先静音。画面中谁想做什么，遇到了什么变化？孩子能从眼神、动作和后果看出来吗？</li>
<li>打开声音正常播放。听到关键名词时能在两种屏幕上指到它吗？结果有没有停留，下一页接住了什么线索？</li>
<li>在成书里慢放或拖动到标出的时刻。看相邻画面中的转身、关节、手和道具是否连贯，检查脸、书脊和字幕之间有没有遮挡。</li></ol>
<p>每行是同一时刻。左边看全图，跨页时金色短线标出书脊。右边看播放器的单页取景。这里仅重绘插画层，字幕、翻页和控件请在成书中复核。点图可看原尺寸。</p>
</header><nav aria-label="按页查看">"""]
    content.extend(f'<a href="#p{i}">第 {i} 页</a>' for i in range(1, len(book["pages"]) + 1))
    content.append("</nav>")
    lookup = {row["id"]: row for row in rows}
    if any(r.get("acting", {}).get("strip") for r in rows):
        content.append('<section><h2>逐页看动作怎么接上</h2>'
                       '<p>每行从左到右是开场、关键时刻和结束。中间优先展示靠近本页中点的指定线索，没有标记时取中点。'
                       '看每行的最后一幅和下一行的第一幅。换过景别后，孩子还知道那件东西去了哪里吗？</p>')
        for number, page in enumerate(book["pages"], 1):
            strip = lookup.get(page["id"], {}).get("acting", {}).get("strip")
            if not strip:
                content.append(f'<p>第 {number} 页 · <a href="#p{number}">查看单页画面</a></p>')
                continue
            times = " / ".join(stamp(t) for t in strip["times"])
            title = escape(page["title"])
            name = escape(strip["file"], quote=True)
            content.append(f'<figure><figcaption>第 {number} 页 · <a href="#p{number}">{title}</a> · {times}</figcaption>'
                           f'<a href="#p{number}"><img loading="lazy" src="{name}" alt="{title} · 开场、转折、结果"></a></figure>')
        content.append("</section>")
    for number, page in enumerate(book["pages"], 1):
        row = lookup.get(page["id"], {})
        detail = row.get("acting")
        content.append(f'<section id="p{number}"><h2>第 {number} 页 · {escape(page["title"])}</h2>'
                       f'<p>{escape(page["text"])}</p>')
        shot = (shots or {}).get(page["id"], {})
        for field, label in (("focus", "先看哪里"), ("reaction", "如何回应"), ("bridge", "留给下一页或结尾")):
            if isinstance(shot.get(field), str) and shot[field].strip():
                content.append(f'<p><b>{label}</b>　{escape(shot[field])}</p>')
        if row.get("focus"):
            content.append("<p>下列挂点按实际单页镜头换算。即使位置在画内，也要亲眼核对笔触、大小与遮挡。</p><ul>")
            for mark in row["focus"]:
                note = escape(mark["note"] or mark["subject"])
                name = escape(mark["subject"] + " / " + mark["joint"])
                result = {"inside": "指定范围在画内", "review": "请核对取景或显隐", "missing": "找不到挂点"}[mark["status"]]
                content.append(f'<li>{stamp(mark["ms"])} · {note}（{name}） · {result}</li>')
            content.append("</ul>")
        for issue in row.get("issues", []):
            label = "错误" if issue["level"] == "error" else "待复核"
            content.append(f'<p class="note">{label} · {stamp(issue["ms"])} · {escape(issue["detail"])}</p>')
        if not detail:
            content.append('<p class="note">没有生成画面，请检查本页的绘制错误。</p>')
        elif detail.get("static"):
            content.append('<p>本页使用静态插画，仅展示开场。</p>')
        else:
            content.append(f'<p>数值检查 {row["samples"]} 次。共选出 {detail["candidates"]} 个候选时刻，'
                           f'下图展示 {len(detail["shots"])} 个。</p>')
            notes = []
            if detail["omitted"]:
                notes.append(f'每页最多展示 30 个时刻，本页省略 {detail["omitted"]} 个候选时刻')
            if detail["probeCandidates"] > detail["probeSelected"]:
                notes.append(f'补采样仅选了 {detail["probeSelected"]} / {detail["probeCandidates"]} 个时刻')
            if detail["skippedEvents"]:
                notes.append(f'另有 {detail["skippedEvents"]} 个密集动作节点未列入候选')
            if notes:
                content.append('<p class="note">抽样已截断。' + '。'.join(notes) + '。请回到成书核对完整动作。</p>')
        for sheet in (detail or {}).get("sheets", []):
            times = sheet["times"]
            desc = f'第 {number} 页 · ' + ' / '.join(stamp(t) for t in times)
            name = escape(sheet["file"], quote=True)
            content.append(f'<figure><figcaption>{desc}</figcaption><a href="{name}">'
                           f'<img loading="lazy" src="{name}" alt="{desc} · 全图与单页对照"></a></figure>')
        content.append('<a href="#top">返回页首</a></section>')
    content.append("</body></html>")
    return "\n".join(content) + "\n"
