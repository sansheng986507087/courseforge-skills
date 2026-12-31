"""将绘本书稿和本地插画装订为单文件 HTML。"""

import argparse
import base64
import html
import io
import importlib.util
import json
import re
import sys
from pathlib import Path
from functools import lru_cache

from PIL import Image


ASSETS = Path(__file__).resolve().parents[1] / "assets"
MIME = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}


def field(record, key, location, *, optional=False):
    if not isinstance(record, dict):
        raise ValueError(f"{location} 应为对象")
    value = record.get(key, "" if optional else None)
    if not isinstance(value, str) or (not optional and not value.strip()):
        raise ValueError(f"{location}.{key} 需要文本")
    return value


def load_image(directory, name):
    path = directory / name
    data = path.read_bytes()
    try:
        with Image.open(io.BytesIO(data)) as image:
            if image.format not in MIME:
                raise ValueError("只支持 PNG、JPEG、WebP")
            image.load()
            width, height = image.size
            if image.getexif().get(274) in (5, 6, 7, 8):
                width, height = height, width
            mime = MIME[image.format]
    except (OSError, ValueError) as exc:
        raise ValueError(f"无法使用插画 {path}（{exc}）") from exc
    return f"data:{mime};base64," + base64.b64encode(data).decode("ascii"), width / height


@lru_cache(maxsize=None)
def companion(name):
    path = Path(__file__).with_name(name + ".py")
    spec = importlib.util.spec_from_file_location("_cf_" + name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def has_mesh(motion):
    return any(value.startswith("data:model/gltf-binary;") for value in motion["pool"].values())


def canvas_source(motion, path):
    # The manuscript is data only. An author may separately supply a trusted
    # drawing module on the command line. Never resolve a path from book JSON.
    requested = any(p["version"] == 2 and p["scene"].get("canvasArt") is True
                    for p in motion["pages"])
    if not requested:
        if path is not None:
            raise ValueError("指定了 --canvas-art，但未在动作稿中设置 canvasArt: true")
        return ""
    if path is None:
        raise ValueError("自绘动画需要显式指定 --canvas-art 绘图.js")
    code = Path(path).read_text(encoding="utf-8-sig")
    if "</script" in code.lower() or "<!--" in code:
        raise ValueError("绘图代码不能含 HTML 脚本结束标签或注释标记")
    if not re.search(r"\bfunction\s+drawPage\s*\(", code):
        raise ValueError("绘图代码需要定义 function drawPage(ctx, world, scene)")
    return ("const CanvasArt=(()=>{\n" + code +
            "\nreturn {draw:drawPage,focus:typeof focusX==='function'?focusX:null};\n})();\n")


def stage_source(motion, canvas_art=None):
    """Share the offline stage, exact scheduler and dependencies with preview and QA."""
    names = []
    if any(p["version"] == 1 for p in motion["pages"]):
        names.append("classic")
    if any(p["version"] == 2 for p in motion["pages"]) or motion.get("playback", {}).get("continuous"):
        names += ["pose", "limb", "paint"]
    if has_mesh(motion):
        names += ["three.min", "mesh"]
    names += ["transport", "stage"]
    return canvas_source(motion, canvas_art) + "\n".join(
        (ASSETS / "motion" / (name + ".js")).read_text(encoding="utf-8") for name in names)


def motion_compiler():
    return companion("compile_motion").MotionBook


def activity_image(root, name):
    path = (root / name).resolve()
    if ":" in name or Path(name).is_absolute() or not path.is_relative_to(root.resolve()):
        raise ValueError("互动插图需要作品内的相对路径")
    return load_image(path.parent, path.name)[0]


def read_book(path):
    source = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(source, dict):
        raise ValueError("书稿应为对象")
    book = {key: field(source, key, "书稿") for key in ("id", "title")}
    # Only explicit publication fields reach the jacket. Never expose author notes.
    for key in ("intro", "subtitle"):
        value = field(source, key, "书稿", optional=True).strip()
        if value:
            book[key] = value
    if "lang" in source:
        language = field(source, "lang", "书稿")
        if not re.fullmatch(r"[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*", language):
            raise ValueError("lang 请填写语言标签，如 zh-CN 或 en")
        book["lang"] = language
    book["cover"], book["coverAspectRatio"] = load_image(path.parent, field(source, "cover", "书稿"))
    if "coverHasTitle" in source:
        if type(source["coverHasTitle"]) is not bool:
            raise ValueError("coverHasTitle 需要布尔值")
        book["coverHasTitle"] = source["coverHasTitle"]
    pages = source.get("pages")
    if not isinstance(pages, list) or not pages:
        raise ValueError("pages 至少要有一页正文")
    book["pages"] = []
    compiler = None
    options = companion("book_options").playback(source.get("playback", {}))
    if options["captions"] != "line":
        book["captionMode"] = options["captions"]
    if options["continuous"] or any(isinstance(p, dict) and "motion" in p for p in pages):
        compiler = motion_compiler()(path.parent, source.get("motionLibrary", {}), load_image)
    used_ids = {"cover", "__proto__"}
    for index, entry in enumerate(pages, start=1):
        location = f"第 {index} 页"
        page = {key: field(entry, key, location) for key in ("id", "title", "text", "alt")}
        if page["id"] in used_ids:
            raise ValueError(f"{location} 使用了重复或保留的页 ID {page['id']}")
        used_ids.add(page["id"])
        page["image"], ratio = load_image(path.parent, field(entry, "image", location))
        if index == 1:
            book["aspectRatio"] = source.get("aspectRatio", ratio)
            aspect = book["aspectRatio"]
            if type(aspect) not in (int, float) or not 0.5 <= aspect <= 2:
                raise ValueError("请指定 0.5 至 2 之间的 aspectRatio")
        placement = entry.get("placement", "bottom")
        if placement not in ("top", "bottom", "left", "right"):
            raise ValueError(f"{location} 的 placement 无效")
        page["textLayout"] = {"placement": placement}
        for key in ("observationLabel", "notes"):
            page[key] = field(entry, key, location, optional=True)
        alternatives = entry.get("alternatives", [])
        if not isinstance(alternatives, list) or len(alternatives) == 1:
            raise ValueError(f"{location} 的 alternatives 应为空或包含至少两幅图")
        page["alternatives"] = []
        for variant in alternatives:
            alt = {key: field(variant, key, location) for key in ("label", "alt")}
            alt["image"], _ = load_image(path.parent, field(variant, "image", location))
            page["alternatives"].append(alt)
        if "activity" in entry:
            page["activity"] = companion("book_options").activity(
                entry["activity"], lambda name: activity_image(path.parent, name), location)
        if "motion" in entry:
            try:
                compiler.add(page, entry["motion"], book["aspectRatio"], index - 1)
            except (ValueError, KeyError, TypeError, OSError, OverflowError) as exc:
                raise ValueError(f"{location}（{page['id']}）动画无效，{exc}") from exc
        book["pages"].append(page)
    if compiler:
        book["motion"] = compiler.payload()
        if options["quality"] == "lite":
            for record in compiler.pages:
                if record["version"] == 2:
                    record["scene"]["quality"] = "lite"
        if "playback" in source:
            book["motion"]["playback"] = options
    if "trail" in source:
        trail = companion("trail").compile_trail(source["trail"], book, companion("compile_motion").locate)
        book["motion"]["trail"] = trail
    if "literacy" in source:
        book["literacy"] = companion("literacy").compile_lesson(source["literacy"], book)
    return book


def render(book, canvas_art=None):
    def asset(name):
        return (ASSETS / name).read_text(encoding="utf-8")

    # Preserve the static export path. No animation code or media in
    # an ordinary book. Treat the motion JSON strictly as data, never as JS.
    motion = book.get("motion")
    if not motion and canvas_art is not None:
        raise ValueError("--canvas-art 需要动画页")
    extension = styles = media = blobs = ""
    helpers = ""
    if any("activity" in page for page in book["pages"]):
        helpers = "<script>" + asset("activities.js") + "</script>"
        styles += "\n" + asset("activities.css")
    if "literacy" in book:
        lesson_code, lesson_styles = companion("literacy").player_assets()
        helpers += lesson_code
        styles += "\n" + lesson_styles
    if motion:
        book = {k: v for k, v in book.items() if k != "motion"}
        motion = {**motion, "ids": [page["id"] for page in book["pages"]]}
        extra = json.dumps(motion, ensure_ascii=False, separators=(",", ":"), allow_nan=False).replace("<", r"\u003c")
        if has_mesh(motion):
            blobs = " blob:"
        code = "/* " + asset("motion/NOTICE.txt") + " */\n"
        if blobs:
            code += "/* " + asset("motion/THREE-LICENSE.txt") + " */\n"
        if "trail" in motion:
            code += asset("motion/trail.js") + "\n"
            styles += "\n" + asset("motion/trail.css")
        code += stage_source(motion, canvas_art) + "\n" + asset("motion/reader-motion.js")
        if "</script" in code.lower():
            raise ValueError("动画运行库不应含脚本结束标签")
        styles += "\n" + asset("motion/motion.css")
        media = "media-src data:; " if any(p["audio"] for p in motion["pages"]) else ""
        extension = ('\n<script type="application/json" id="motion-data">' + extra +
                     '</script>\n<script>\n(function(){\n"use strict";\n' + code + '\n})();\n</script>')
    payload = json.dumps(book, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    policy = ("default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
              f"img-src data:{blobs}; {media}connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'")
    return f"""<!doctype html>
<html lang="{html.escape(book.get('lang', 'zh-CN'), quote=True)}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="{policy}">
<title>{html.escape(book['title'])}</title><style>{asset('reader.css')}{styles}</style></head>
<body><div id="book-root"></div>{helpers}
<script>/* {asset('THIRD_PARTY_NOTICES.txt')} */
{asset('page-flip.browser.js')}</script>
<script>{asset('reader-turn.js')}
{asset('reader-text.js')}
{asset('reader.js')}
window.CourseForgeBook.mount(document.getElementById('book-root'),{payload},{{offline:true}});
</script>{extension}</body></html>"""


def write_new(path: Path, document: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    # 独占创建，防止并行导出或软链接覆盖旧稿。写入失败时只清理本次新建的文件。
    try:
        output = path.open("x", encoding="utf-8")
    except FileExistsError as exc:
        raise ValueError(f"成品已存在，请换新文件名：{path}") from exc
    try:
        with output:
            output.write(document)
    except BaseException:
        path.unlink(missing_ok=True)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--canvas-art", type=Path, help="可选，仅使用作者已审阅的本地二维绘图 JS")
    parser.add_argument("output", type=Path)
    parser.add_argument("--deck-json", type=Path, help="同时生成用于记忆卡 Skill 的识字卡组原稿")
    args = parser.parse_args()
    if args.output.suffix.lower() != ".html" or args.output.resolve() == args.source.resolve():
        parser.error("成品路径应为独立的 .html 文件")
    book = read_book(args.source)
    deck = args.deck_json
    if deck:
        if "literacy" not in book or deck.suffix.lower() != ".json":
            parser.error("--deck-json 需要含 literacy 的书稿和新的 .json 文件路径")
        if deck.exists() or deck.is_symlink():
            parser.error("卡组原稿已存在，请指定新路径")
        cards = companion("literacy").deck_from_lesson(book["literacy"])
    document = render(book, args.canvas_art)
    write_new(args.output, document)
    if deck:
        try:
            write_new(deck, json.dumps(cards, ensure_ascii=False, indent=2) + "\n")
        except BaseException:
            args.output.unlink(missing_ok=True)
            raise
        print(deck.resolve())
    print(args.output.resolve())


if __name__ == "__main__":
    sys.dont_write_bytecode = True
    try:
        main()
    except (OSError, ValueError) as error:
        sys.exit(str(error))
