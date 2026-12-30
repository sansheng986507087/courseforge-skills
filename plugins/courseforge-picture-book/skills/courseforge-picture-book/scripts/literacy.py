"""Prepare a self-contained handwriting lesson and its optional review deck."""

from datetime import date
import json
from pathlib import Path
import re
import shutil
import subprocess
from zipfile import ZipFile

ASSETS = Path(__file__).resolve().parents[1] / "assets" / "literacy"
HAN = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff\U00020000-\U000323af]")
SYLLABLE = re.compile(r"[a-züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜńňǹḿê]{1,12}", re.I)


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


def text(value, limit, label):
    require(isinstance(value, str) and value.strip() and len(value) <= limit
            and not re.search(r"[\ud800-\udfff]", value), f"{label} 请填写 1 至 {limit} 个字符")
    return value.strip()


def pronounce(sentences):
    if not sentences:
        return []
    node = shutil.which("node")
    require(node, "自动注音需要 Node.js。也可在每个识字条目中提供逐字 ruby 数组")
    runner = """
const {pinyin}=require('./pinyin-pro.cjs');
const lines=JSON.parse(require('fs').readFileSync(0,'utf8'));
process.stdout.write(JSON.stringify(lines.map(line=>pinyin(line,{type:'array',nonZh:'spaced'}))));
"""
    try:
        run = subprocess.run([node, "-e", runner], cwd=ASSETS, text=True, encoding="utf-8",
                             input=json.dumps(sentences, ensure_ascii=False), capture_output=True,
                             timeout=20, check=True)
        return json.loads(run.stdout)
    except (subprocess.SubprocessError, json.JSONDecodeError) as exc:
        raise ValueError("自动注音失败，请检查 Node.js 和内置 pinyin-pro，或提供逐字 ruby") from exc


def compile_lesson(spec, book):
    require(isinstance(spec, dict) and not set(spec) - {"title", "id", "items"},
            "literacy 只接受 title、id 和 items")
    entries = spec.get("items")
    require(isinstance(entries, list) and 1 <= len(entries) <= 20, "请选 1 至 20 个生字")
    lesson_id = text(spec.get("id", book["id"]), 120, "识字课 ID")
    title = text(spec.get("title", "读一读，写一写"), 32, "识字课标题")
    pages = book["pages"]
    items, glyphs, pending = [], {}, []
    with ZipFile(ASSETS / "glyphs.zip") as data:
        for i, row in enumerate(entries, 1):
            label = f"识字第 {i} 项"
            if isinstance(row, str):
                row = {"char": row}
            require(isinstance(row, dict) and not set(row) -
                    {"char", "word", "page", "example", "ruby", "pinyin", "index"},
                    label + " 包含未知字段")
            ch = text(row.get("char"), 1, label + " char")
            require(HAN.fullmatch(ch) and ch not in glyphs, label + " 应为一个不重复的汉字")
            require(ch + ".json" in data.namelist(), f"内置笔画库未收录“{ch}”，请另选生字")
            page = row.get("page", next((j for j, p in enumerate(pages, 1) if ch in p["text"]), 0))
            require(type(page) is int and 1 <= page <= len(pages) and ch in pages[page-1]["text"],
                    f"{label} 请指定正文含“{ch}”的页码，第一页为 1")
            example = text(row.get("example", pages[page-1]["text"]), 180, label + " example")
            word = text(row.get("word", ch), 16, label + " word")
            index = row.get("index", example.find(ch))
            require(ch in word and type(index) is int and 0 <= index < len(example)
                    and example[index] == ch, f"{label} 词语和例句的目标位置须含“{ch}”")
            ruby = row.get("ruby")
            if ruby is None:
                pending.append(example)
            else:
                require(isinstance(ruby, list) and all(isinstance(s, str) for s in ruby),
                        label + " 的 ruby 应是逐字拼音数组")
            items.append(dict(char=ch, word=word, page=page, example=example, ruby=ruby,
                              index=index, pinyin=row.get("pinyin")))
            glyphs[ch] = json.loads(data.read(ch + ".json"))
    generated = iter(pronounce(pending))
    for item in items:
        row = item["ruby"] if item["ruby"] is not None else next(generated)
        example, idx, ch = item["example"], item["index"], item["char"]
        require(len(row) == len(example), f"“{ch}”的例句与 ruby 长度不符，标点也要占一位")
        ruby = [syllable.strip() if HAN.fullmatch(c) else "" for c, syllable in zip(example, row)]
        if item["pinyin"] is not None:
            ruby[idx] = text(item["pinyin"], 12, "pinyin")
        require(all(SYLLABLE.fullmatch(s) for c, s in zip(example, ruby) if HAN.fullmatch(c)),
                f"请用 ruby 补全“{ch}”的例句读音，使用带声调的拼音")
        item.update(pinyin=ruby[idx], ruby=ruby)
    return dict(id=lesson_id, title=title, items=items, glyphs=glyphs)


def deck_from_lesson(lesson):
    """Only pass study prompts and stable character IDs to the card builder."""
    import hashlib
    deck_id = "read-" + hashlib.sha256(lesson["id"].encode()).hexdigest()[:20]
    cards = []
    for item in lesson["items"]:
        c, word = item["char"], item["word"]
        prompt = item["example"].replace(c, "□") + "\n方框里填哪个字？"
        require(len(prompt.encode("utf-16-le")) // 2 <= 220,
                f"“{c}”的复习卡题面超过 220 个 UTF-16 单位，请缩短 example")
        answer = c + "　" + item["pinyin"]
        n = len(lesson["glyphs"][c]["strokes"])
        cards.append(dict(id=f"hanzi-{ord(c):x}", type="flip", prompt=prompt,
                          answer=answer, explanation=f"{word}　·　{c}字共 {n} 画。", hanzi=c))
    return dict(id=deck_id, title=lesson["title"] + " · 生字复习", literacyId=lesson["id"], cards=cards)


def player_assets():
    def read(path):
        return path.read_text(encoding="utf-8")
    notices = "\n\n".join(read(ASSETS / name) for name in
                         ("hanzi-writer.LICENSE", "COPYING.md", "ARPHICPL.TXT", "pinyin-pro.LICENSE"))
    notices = (f"{date.today().isoformat()} 由 CourseForge 按本课选字，将单字数据合并到本书，笔画数据保持原样。\n"
               "字形按文鼎公共授权书提供，可再分发，不提供保证。字形数据见本文件中的 literacy.glyphs。\n"
               "Hanzi Writer 3.7.3, hanzi-writer-data 2.0.1, pinyin-pro 3.29.5 (build only)\n" + notices)
    lib = read(ASSETS / "hanzi-writer.min.js")
    script = read(ASSETS.parent / "literacy.js")
    require("</script" not in (notices + lib + script).lower(), "识字组件不能包含脚本结束标签")
    helpers = ('<script type="text/plain" id="literacy-licenses">' + notices + '</script>\n'
               '<script>' + lib + '\n</script>\n<script>' + script + '\n</script>')
    return helpers, read(ASSETS.parent / "literacy.css")
