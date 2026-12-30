"""Render an authored pose with the same Canvas code used by the book."""
import argparse
import base64
import json
import sys
import tempfile
from pathlib import Path

if __name__ == "__main__":
    sys.dont_write_bytecode = True

from build_book import field, load_image, stage_source
from book_options import playback
from compile_motion import MotionBook, check


def plan(args):
    src = args.source.resolve()
    book = json.loads(src.read_text(encoding="utf-8-sig"))
    compiler = MotionBook(src.parent, book.get("motionLibrary", {}), load_image)
    options = playback(book.get("playback", {}))
    targets = {}
    seen = set()
    ratio = book.get("aspectRatio")
    for index, entry in enumerate(book["pages"]):
        key = field(entry, "id", "页面")
        if "motion" not in entry:
            continue
        if key in seen or key in ("cover", "__proto__"):
            raise ValueError(f"无效或重复页 ID {key}")
        seen.add(key)
        item = compiler.object(entry["motion"], "motion")
        if ratio is None:
            if "size" in item:
                w, h = item["size"]
                ratio = w / h / (2 if item.get("spread") is True else 1)
            else:
                ratio = 1440 / 1080
        try:
            # 跨页右页需要左页的舞台和末尾姿态，所以总是按顺序编译全部动画页。
            compiler.add(entry, item, ratio, index)
        except (KeyError, TypeError, ValueError) as exc:
            raise ValueError(f"{key} 的动画无效，{exc}") from exc
        if args.page and key not in args.page:
            continue
        out = (src.parent / field(entry, "image", key)).resolve()
        if out in targets or not out.is_relative_to(src.parent) or out.suffix.lower() not in (".png", ".webp"):
            raise ValueError(f"{key} 请指定作品内独立的 PNG 或 WebP 输出路径")
        if out.exists() and not args.replace:
            raise ValueError(f"{out} 已存在，请使用新路径或指定 --replace")
        check(not compiler.pages[-1]["scene"].get("stillOnly"), f"{key} 只设置了朗读，请保留原有插画")
        if options["quality"] == "lite" and compiler.pages[-1]["version"] == 2:
            compiler.pages[-1]["scene"]["quality"] = "lite"
        targets[out] = compiler.pages[-1]
    compiler.payload()
    check(targets and (not args.page or set(args.page) <= seen), "未找到指定的动画页")
    # Both (path, audio) and (path, "performance", clip) cache keys start with the asset path.
    if any(p in targets for p, *_ in compiler.files) or (src.parent / book["cover"]).resolve() in targets:
        raise ValueError("输出不能覆盖封面、分层素材或背景")
    for entry in book["pages"]:
        activity = entry.get("activity", {})
        for item in (activity, *activity.get("items", [])):
            for key in ("image", "after", "board"):
                if item.get(key) and (src.parent / item[key]).resolve() in targets:
                    raise ValueError("输出不能覆盖互动插图")
    return compiler, targets


def run(args):
    compiler, targets = plan(args)
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        raise ValueError("生成首帧需要 Python Playwright 和本地 Chromium、Edge 或 Chrome") from None
    source = stage_source({"pool": compiler.pool, "pages": compiler.pages},
                          getattr(args, "canvas_art", None))
    code = '(function(){\n"use strict";\n' + source + '\nwindow.makeFrame=posterFor;\n})();'
    outputs = {}
    with sync_playwright() as pw:
        browser = None
        for channel in ([args.channel] if args.channel else ["msedge", "chrome", "chromium"]):
            try:
                options = {} if channel == "chromium" else {"channel": channel}
                browser = pw.chromium.launch(headless=True, **options)
                break
            except Exception:
                continue
        if not browser:
            raise ValueError("未找到可用的本地 Chromium 浏览器")
        try:
            tab = browser.new_page(offline=True)
            tab.add_script_tag(content=code)
            tab.evaluate("pool=>{window.art=pool}", compiler.pool)
            for out, page in targets.items():
                mime = "image/" + out.suffix[1:].lower()
                data = tab.evaluate("([p,fmt])=>makeFrame(p,window.art,p.poster_ms,fmt)", [page, mime])
                check(data.startswith("data:" + mime + ";base64,"), "浏览器不支持该图片格式")
                outputs[out] = base64.b64decode(data.split(",", 1)[1], validate=True)
        finally:
            browser.close()
    for out, data in outputs.items():
        out.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=out.parent, delete=False) as f:
            tmp = Path(f.name)
        try:
            tmp.write_bytes(data)
            tmp.replace(out)
        finally:
            tmp.unlink(missing_ok=True)
        print(out)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--canvas-art", type=Path, help="可选，仅使用作者已审阅的本地二维绘图 JS")
    parser.add_argument("--page", action="append", help="只生成指定页，可重复")
    parser.add_argument("--channel", choices=["msedge", "chrome", "chromium"])
    parser.add_argument("--replace", action="store_true", help="重新生成指定的首帧文件")
    try:
        run(parser.parse_args())
    except (OSError, KeyError, ValueError, TypeError, ZeroDivisionError) as error:
        sys.exit(str(error))


if __name__ == "__main__":
    main()
