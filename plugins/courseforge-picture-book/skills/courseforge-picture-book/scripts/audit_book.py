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


def check_scene(browser, motion, args):
    if not motion.get("pages"):
        return []
    tab = browser.new_page(offline=True)
    script = Path(__file__).with_name("inspect_frames.js").read_text(encoding="utf-8")
    source = stage_source(motion)
    tab.add_script_tag(content='(function(){\n"use strict";\n' + source + "\n" + script +
                       "\nwindow.inspectScene=inspectFrames;\n})();")
    tab.evaluate("pool=>{window.pool=pool}", motion["pool"])
    settings = {"fps": args.fps, "frames": bool(args.frames)}
    result = []
    for index, page in enumerate(motion["pages"], 1):
        try:
            row = tab.evaluate("([p,opt])=>inspectScene(p,window.pool,opt)", [page, settings])
            shots = row.pop("frames")
            for sample in shots:
                name = f"{index:03d}-{sample['ms']:07d}.jpg"
                data = base64.b64decode(sample["url"].split(",", 1)[1], validate=True)
                with (args.frames / name).open("xb") as stream:
                    stream.write(data)
                row.setdefault("frames", []).append(name)
        except Exception as exc:
            row = {"id": page["id"], "issues": [
                {"level": "error", "code": "draw", "ms": 0, "detail": str(exc)[:600]}]}
        result.append(row)
    tab.close()
    return result


def reader_check(browser, source, book, width, height, through, silent=()):
    issues, visited = [], []
    result = {"width": width, "height": height, "pages": visited, "issues": issues}
    tab = browser.new_page(viewport={"width": width, "height": height}, offline=True, has_touch=width < 600)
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
                    tab.locator(f'.listen-page[aria-label="播放第 {number} 页"]').click()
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
                            if(live.length===1&&live[0].textContent===word.text){match=true;break}
                          }
                          player.pause();return match;
                        }""", word)
                        if not probe:
                            error("word", f"{page['id']} 未捕捉到对应发音字幕")
            if motion:
                tab.evaluate("CourseForgeBookMotion.pause()")
            if captions != "line" and tab.locator(".sheet .caption:visible").count():
                error("silence", f"{page['id']} 暂停后仍有可见正文")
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
                    const visible=panels[0]?.innerText||'';
                    const spokenText=words.filter(w=>w.ms<=state.ms).map(w=>w.text).join('');
                    if(panels.length!==1||current.text!==live?.textContent||!spokenText.endsWith(visible))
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
    doc = render(book)
    if args.html and args.html.read_text(encoding="utf-8") != doc:
        raise ValueError("成书和当前书稿导出不一致，请复核版本或在新目录重建")
    if args.frames:
        args.frames.mkdir(parents=True, exist_ok=False)
    with tempfile.TemporaryDirectory(prefix="picture-book-check-") as folder, sync_playwright() as pw:
        source = Path(folder) / "offline.html"
        write_new(source, doc)
        browser = launch(pw, args.channel, args.cpu)
        try:
            rows = check_scene(browser, book.get("motion", {}), args)
            silent = {row["id"] for row in rows if any(i["code"] == "silent-audio" for i in row["issues"])}
            layouts = [reader_check(browser, source, book, w, h, args.playthrough, silent)
                       for w, h in [(1280, 860), (375, 780)]]
        finally:
            browser.close()
    manuscript = json.loads(args.source.read_text(encoding="utf-8-sig"))
    editorial = []
    if any("shot" in p for p in manuscript["pages"]):
        for frame in plan(args.source)[1]:
            for message in frame["warnings"]:
                editorial.append(dict(level="review", code="story", page=frame["id"], detail=message))
    notices = editorial + [issue for row in rows + layouts for issue in row["issues"]]
    return dict(title=book["title"], pages=len(book["pages"]), scenes=rows, readers=layouts, editorial=editorial,
                samples=sum(row.get("samples", 0) for row in rows),
                errors=sum(w["level"] == "error" for w in notices),
                review=sum(w["level"] == "review" for w in notices))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--html", type=Path, help="已导出的 HTML，先核对是否与当前编译结果一致")
    parser.add_argument("--report", type=Path, help="新的 JSON 验收报告，默认打印到终端")
    parser.add_argument("--frames", type=Path, help="新目录，保存每个动作页的五个时间点")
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
    else:
        print(data)
    if result["errors"] or (args.strict and result["review"]):
        sys.exit(1)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, TypeError, KeyError) as exc:
        sys.exit(f"验收未完成。{exc}")
