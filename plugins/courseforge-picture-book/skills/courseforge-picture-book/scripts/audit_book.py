"""本地断网验收绘本，抽查真实画布、跨页衔接、字幕和阅读器操作。"""

import argparse
import base64
import json
import sys
import tempfile
from pathlib import Path

if __name__ == "__main__":
    sys.dont_write_bytecode = True

from build_book import read_book, render, stage_source, write_new
from storyboard import plan


def launch(pw, channel, cpu):
    for name in ([channel] if channel else ["chrome", "msedge", "chromium"]):
        try:
            options = {} if name == "chromium" else {"channel": name}
            flags = ["--disable-webgl"] if cpu else []
            return pw.chromium.launch(headless=True, args=flags, **options)
        except Exception:
            continue
    raise ValueError("未找到可用的本地 Chrome、Edge 或 Chromium")


def focus_points(manuscript, motion):
    """Author-only marks. Do not embed these notes in the distributed reader."""
    from storyboard import story_moments
    indexed = {page["id"]: page for page in motion.get("pages", [])}
    result = {}
    for entry in manuscript["pages"]:
        shot = entry.get("shot", {})
        if not isinstance(shot, dict) or "moments" not in shot:
            continue
        uid = entry["id"]
        items = story_moments(shot, uid)
        if not items:
            continue
        page = indexed.get(uid)
        if not page or page["version"] != 2 or page["scene"].get("stillOnly"):
            raise ValueError(f"{uid} 的 shot.moments 只适用于第 2 版有场景的动作页")
        if items[-1]["ms"] > page["track"]["duration"]:
            raise ValueError(f"{uid} 的 shot.moments 超出本页时长，请用本页内的毫秒数")
        result[uid] = items
    return result


def check_scene(browser, motion, args, book=None, moments=None):
    acting = getattr(args, "acting", None)
    if not motion.get("pages") and not acting:
        return []
    tab = browser.new_page(offline=True)
    script = "\n".join(Path(__file__).with_name(name).read_text(encoding="utf-8")
                       for name in ("inspect_grips.js", "inspect_frames.js"))
    dynamic = motion.get("pages", [])
    source = stage_source(motion, getattr(args, "canvas_art", None)) if dynamic else ""
    if acting:
        import acting_review
        source += "\n" + Path(__file__).with_name("acting.js").read_text(encoding="utf-8")
        script += "\nwindow.inspectStill=ActingReview.still;"
    tab.add_script_tag(content='(function(){\n"use strict";\n' + source + "\n" + script +
                       "\nwindow.inspectScene=inspectFrames;\n})();")
    tab.evaluate("pool=>{window.pool=pool}", motion.get("pool", {}))
    settings = {"fps": args.fps, "frames": bool(args.frames), "acting": bool(acting)}
    result = []
    # Keep --frames numbered by motion page as before, even in a mixed book.
    indexed = {page["id"]: (i, page) for i, page in enumerate(dynamic, 1)}
    pages = book["pages"] if acting and book else dynamic
    for number, art in enumerate(pages, 1):
        index, page = indexed.get(art["id"], (None, None))
        try:
            settings["number"] = number
            settings["moments"] = (moments or {}).get(art["id"], [])
            if page:
                row = tab.evaluate("([p,opt])=>inspectScene(p,window.pool,opt)", [page, settings])
            else:
                row = {"id": art["id"], "samples": 0, "issues": [], "frames": []}
            if acting:
                if "acting" not in row:
                    row["acting"] = tab.evaluate("spec=>inspectStill(spec)", dict(
                        image=art["image"], ratio=book["aspectRatio"], number=number))
                acting_review.save_sheets(acting, row)
            shots = row.pop("frames")
            for sample in shots:
                name = f"{index:03d}-{sample['ms']:07d}.jpg"
                data = base64.b64decode(sample["url"].split(",", 1)[1], validate=True)
                with (args.frames / name).open("xb") as stream:
                    stream.write(data)
                row.setdefault("frames", []).append(name)
        except Exception as exc:
            row = {"id": art["id"], "issues": [
                {"level": "error", "code": "draw", "ms": 0, "detail": str(exc)[:600]}]}
        result.append(row)
    tab.close()
    return result


def check_paper(tab, captions, error):
    """Probe the exported sheets, including a real, reversible corner drag."""
    protected = """node=>{
        const event=new Event('copy',{bubbles:true,cancelable:true});
        return node.width>1 && node.height>1 && !!node.getAttribute('aria-label')
            && !node.dispatchEvent(event) && getComputedStyle(node).userSelect==='none';
    }"""
    if captions == "line":
        cv = tab.locator(".book-frame > .sheet:not([hidden]) .caption canvas").first
        if not cv.count() or not cv.evaluate(protected):
            error("paper", "正文画布、读屏标签或复制限制不完整")
    if captions != "off":
        tab.locator(".open-text").click()
        try:
            rows = tab.locator(".story-row canvas")
            if not rows.count() or not rows.first.evaluate(protected):
                error("transcript", "全文画布、读屏标签或复制限制不完整")
        finally:
            tab.locator(".close-drawer").click()
    if tab.locator(".turn-button.next").is_disabled():
        return "single-spread"
    frame = tab.locator(".book-frame")
    first = tab.evaluate("CourseForgeBookReader.getState().pageId")
    box = frame.bounding_box()
    x, y, w, h = (box[k] for k in ("x", "y", "width", "height"))
    tab.mouse.move(x + .96*w, y + .95*h)
    tab.mouse.down()
    try:
        tab.mouse.move(x + .62*w, y + .64*h, steps=7)
        folded = frame.evaluate("""frame=>{
          const layer=frame.querySelector('.page-stack'),a=frame.getBoundingClientRect(),b=layer.getBoundingClientRect();
          const shadow=layer.querySelector('.stf__outerShadow');
          return frame.getAttribute('aria-busy')==='true' &&
            ['left','top','width','height'].every(k=>Math.abs(a[k]-b[k])<2) &&
            shadow?.getClientRects().length>0 && getComputedStyle(shadow).transform!=='none' &&
            [...layer.querySelectorAll('.paper-face')].some(n=>n.getClientRects().length &&
              getComputedStyle(n).clipPath.startsWith('polygon('));
        }""")
        if not folded:
            error("fold", "拖动页角时卷页、折痕阴影或翻页位置异常")
    finally:
        tab.keyboard.press("Escape")
        tab.mouse.up()
    if not frame.evaluate("""(frame,id)=>CourseForgeBookReader.getState().pageId===id &&
        frame.getAttribute('aria-busy')==='false' &&
        !frame.querySelector('.page-stack [data-print],.page-stack canvas,.paper-back')""", first):
        error("cancel-fold", "取消掀页后页码变化，或纸背、文字、角色仍有残留")
    return "drag-cancel" if folded else "missing"


def reader_check(browser, source, book, width, height, through, silent=()):
    issues, visited = [], []
    result = {"width": width, "height": height, "pages": visited, "issues": issues}
    tab = browser.new_page(viewport={"width": width, "height": height}, offline=True,
                           reduced_motion="no-preference", has_touch=width < 600)
    tab.set_default_timeout(12000)

    def error(code, detail):
        issues.append(dict(level="error", code=code, detail=str(detail)[:500]))

    tab.on("pageerror", lambda e: error("player", e))
    tab.on("request", lambda item: error("network", "书中出现外部请求")
           if item.url.startswith(("http:", "https:", "ws:", "wss:")) else None)
    tab.on("console", lambda event: error("console", event.text) if event.type == "error" else None)
    motion = book.get("motion", {})
    options = motion.get("playback", {})
    tracks = {p["id"]: ({**p["track"], "words": []} if p["id"] in silent else p["track"])
              for p in motion.get("pages", [])}
    captions = options.get("captions", book.get("captionMode", "line"))
    audio_pages = [p["id"] for p in motion.get("pages", []) if p["audio"]]
    try:
        tab.goto(source.as_uri())
        tab.wait_for_function("()=>!!window.CourseForgeBookReader")
        if tab.locator(".thumbnail").count() != len(book["pages"]) + 1:
            error("navigation", "缩略图数量与书稿不同")
        for number, page in enumerate(book["pages"], 1):
            tab.evaluate("key=>CourseForgeBookReader.goTo(key,false)", page["id"])
            tab.wait_for_function("""n=>document.querySelectorAll('.thumbnail')[n].getAttribute('aria-current')==='page'
                &&document.querySelector('.book-frame').getAttribute('aria-busy')!=='true'""", arg=number)
            if captions == "off" and tab.locator(".art-toggle").is_visible():
                error("captions", f"{page['id']} 关闭正文模式不应显示字幕按钮")
            if page["id"] in tracks:
                tab.wait_for_function("""n=>{const m=CourseForgeBookMotion.read();
                  return !m.folding&&(m.pages[n-1]?.loaded||m.errors.length)}""", arg=number)
                if tab.evaluate("CourseForgeBookMotion.read().active") != number:
                    tab.locator(f'.listen-page[data-slot="{number}"]').click()
                track = tracks[page["id"]]
                times = [round(track["duration"] * .63), round(track["duration"] * .19)]
                for t in times:
                    state = tab.evaluate("""async t=>{
                      const player=CourseForgeBookMotion;
                      player.pause();player.seek(t,false);
                      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
                      const m=player.read();
                      return [m.ms,m.playing,m.active,m.errors];
                    }""", t)
                    if abs(state[0] - t) > 50 or state[1] or state[2] != number or state[3]:
                        error("seek", f"{page['id']} 暂停或倒拖状态不符 {state}")
                if captions == "spoken":
                    eligible = [w for w in track["words"] if w["stop"] - w["ms"] >= 75]
                    if eligible:
                        word = eligible[0]
                        probe = tab.evaluate("""async word=>{
                          const player=CourseForgeBookMotion;
                          player.seek(word.ms+5,true);
                          const deadline=performance.now()+2400;
                          let match=false;
                          while(performance.now()<deadline){
                            await new Promise(r=>requestAnimationFrame(r));
                            const s=player.read();
                            if(s.ms>=word.stop)break;
                            if(s.waiting||s.resetting||!s.playing||s.ms<word.ms)continue;
                            const live=[...document.querySelectorAll('.caption.speaking .live-word')]
                              .filter(n=>n.getClientRects().length);
                            if(live.length===1&&live[0].dataset.word===word.text){
                              const c=live[0],pixels=c.getContext('2d').getImageData(0,0,c.width,c.height);
                              match=pixels.data.some((v,i)=>i%4===3&&v>0);
                              if(match)break;
                            }
                          }
                          player.pause();return match;
                        }""", word)
                        if not probe:
                            error("word", f"{page['id']} 未捕捉到对应发音字幕")
            if motion:
                tab.evaluate("CourseForgeBookMotion.pause()")
            if captions != "line" and tab.locator(".sheet .caption:visible").count():
                error("silence", f"{page['id']} 暂停后仍有可见正文")
            if number == 1:
                result["paper"] = check_paper(tab, captions, error)
            visited.append(page["id"])
        if motion:
            for item in tab.evaluate("CourseForgeBookMotion.read().errors"):
                error("motion", item)
        tab.reload()
        tab.wait_for_function("()=>window.CourseForgeBookReader?.getState().pageId==='cover'")
        result["reopened"] = True
        if through:
            budget = sum(tracks.get(p["id"], {}).get("duration", options["staticPageMs"]) + 3500
                         for p in book["pages"]) + 10000
            tab.locator(".start-series").click()
            visits = tab.evaluate("""async ({tracks,captions,budget,audioPages})=>{
              const active=[],sound=new Set(),bad=new Set(),until=performance.now()+budget;
              let hidden=0,spoken=0;
              while(performance.now()<until){
                await new Promise(r=>requestAnimationFrame(r));
                const state=CourseForgeBookMotion.read();
                if(state.errors.length){bad.add('播放中有错误');break}
                if(state.active&&state.active!==active.at(-1))active.push(state.active);
                if(state.playing&&!state.waiting&&!state.resetting&&audioPages.includes(state.page)){
                  if(state.wall)bad.add('第 '+state.active+' 页音频未启动，已转为无声计时');
                  else if(state.audioMs>0&&!state.mediaPaused)sound.add(state.page);
                }
                if(captions!=='line'){
                  const panels=[...document.querySelectorAll('.sheet .caption')].filter(n=>n.getClientRects().length);
                  const words=tracks[state.page]?.words||[];
                  const reading=state.playing&&!state.resetting&&!state.folding&&!state.waiting;
                  const current=reading&&captions==='spoken'?words.find(w=>w.ms<=state.ms&&state.ms<w.stop):null;
                  if(current){
                    spoken++;
                    const live=panels[0]?.querySelector('.live-word');
                    const visible=live?.getAttribute('aria-label')||'';
                    const spokenText=words.filter(w=>w.ms<=state.ms).map(w=>w.text).join('');
                    if(panels.length!==1||current.text!==live?.dataset.word||!visible||
                       !spokenText.replace(/\\s+/g,'').endsWith(visible.replace(/\\s+/g,'')))
                      bad.add('第 '+state.active+' 页字幕和发音不符');
                  }else{
                    hidden++;
                    if(panels.length)bad.add('第 '+state.active+' 页静默或翻页时仍显示正文');
                  }
                }
                if(!state.autoTurn&&!state.folding){
                  for(const id of audioPages)if(!sound.has(id))bad.add(id+' 未检测到音频时钟');
                  return {active,hidden,spoken,audio:[...sound],bad:[...bad]};
                }
              }
              return {active,hidden,spoken,bad:[...bad,'播放未正常结束']};
            }""", dict(tracks=tracks, captions=captions, budget=budget, audioPages=audio_pages))
            result["playthrough"] = visits
            if visits["active"] != list(range(1, len(book["pages"]) + 1)) or visits["bad"]:
                error("playthrough", visits)
    except Exception as exc:
        error("reader", f"已检查 {len(visited)} 页。{exc}")
    finally:
        tab.close()
    return result


def audit(args):
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        raise ValueError("验收需要 Python Playwright 和本地 Chromium、Chrome 或 Edge") from None
    if not 1 <= args.fps <= 60:
        raise ValueError("fps 应为 1 到 60 的整数")
    if args.report and args.report.exists():
        raise ValueError("报告已存在，请换新路径")
    book = read_book(args.source)
    if args.playthrough and not book.get("motion", {}).get("playback", {}).get("continuous"):
        raise ValueError("--playthrough 需要在书稿中启用 playback.continuous")
    doc = render(book, getattr(args, "canvas_art", None))
    if args.html and args.html.read_text(encoding="utf-8") != doc:
        raise ValueError("成书和当前书稿导出不一致，请复核版本或在新目录重建")
    acting = getattr(args, "acting", None)
    manuscript = json.loads(args.source.read_text(encoding="utf-8-sig"))
    moments = focus_points(manuscript, book.get("motion", {})) if acting else {}
    if acting:
        if acting.exists() or acting.is_symlink():
            raise ValueError("--acting 需要新目录，请换一个路径")
        if args.frames and acting.resolve() == args.frames.resolve():
            raise ValueError("--acting 与 --frames 需要不同的新目录")
        if args.report and args.report.resolve() in (acting.resolve(), (acting / "index.html").resolve()):
            raise ValueError("--report 不能与表演复查目录或索引重名")
    if args.frames:
        args.frames.mkdir(parents=True, exist_ok=False)
    if acting:
        acting.mkdir(parents=True, exist_ok=False)
    with tempfile.TemporaryDirectory(prefix="picture-book-check-") as folder, sync_playwright() as pw:
        source = Path(folder) / "offline.html"
        write_new(source, doc)
        browser = launch(pw, args.channel, args.cpu)
        try:
            rows = check_scene(browser, book.get("motion", {}), args, book, moments)
            silent = {row["id"] for row in rows if any(i["code"] == "silent-audio" for i in row["issues"])}
            layouts = [reader_check(browser, source, book, w, h, args.playthrough, silent)
                       for w, h in [(1280, 860), (375, 780)]]
        finally:
            browser.close()
    editorial = []
    if any("shot" in p for p in manuscript["pages"]):
        for frame in plan(args.source)[1]:
            for message in frame["warnings"]:
                editorial.append(dict(level="review", code="story", page=frame["id"], detail=message))
    notices = editorial + [issue for row in rows + layouts for issue in row["issues"]]
    result = dict(title=book["title"], pages=len(book["pages"]), scenes=rows, readers=layouts, editorial=editorial,
                  samples=sum(row.get("samples", 0) for row in rows),
                  errors=sum(w["level"] == "error" for w in notices),
                  review=sum(w["level"] == "review" for w in notices))
    if acting:
        import acting_review
        shots = {p["id"]: p["shot"] for p in manuscript["pages"] if isinstance(p.get("shot"), dict)}
        write_new(acting / "index.html", acting_review.overview(book, rows, shots))
        result["acting"] = dict(index="index.html", manualReview=True,
                                sheets=sum(len(row.get("acting", {}).get("sheets", [])) for row in rows))
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--canvas-art", type=Path, help="可选，仅使用作者已审阅的本地二维绘图 JS")
    parser.add_argument("--html", type=Path, help="已导出的 HTML，先核对是否与当前编译结果一致")
    parser.add_argument("--report", type=Path, help="新的 JSON 验收报告，默认打印到终端")
    parser.add_argument("--frames", type=Path, help="新目录，保存每个动作页的五个时间点")
    parser.add_argument("--acting", type=Path, help="新目录，生成全图与窄屏表演对照图及离线人工复查页")
    parser.add_argument("--fps", type=int, default=12, help="每秒抽样数，每页最多 3600 个等距点，另采动作边界")
    parser.add_argument("--channel", choices=["msedge", "chrome", "chromium"])
    parser.add_argument("--cpu", action="store_true", help="禁用 WebGL 验证降级播放")
    parser.add_argument("--playthrough", action="store_true", help="额外完整播放两种屏幕尺寸")
    parser.add_argument("--strict", action="store_true", help="有待复核项时也返回非零退出码")
    args = parser.parse_args()
    result = audit(args)
    data = json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False)
    if args.report:
        write_new(args.report, data + "\n")
        print(f"检查 {result['pages']} 页，采样 {result['samples']} 次，错误 {result['errors']}，待复核 {result['review']}")
        if args.acting:
            print(f"请人工复查表演和亲和力。打开 {args.acting / 'index.html'}")
    else:
        print(data)
    if result["errors"] or (args.strict and result["review"]):
        sys.exit(1)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, TypeError, KeyError) as exc:
        sys.exit(f"验收未完成。{exc}")
