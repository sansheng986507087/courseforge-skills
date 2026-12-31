"""Exercise the real fold, including its transient portrait copy, offline."""
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest

from PIL import Image

SKILL = Path(__file__).resolve().parents[1] / "plugins/courseforge-picture-book/skills/courseforge-picture-book"
spec = importlib.util.spec_from_file_location("fold_builder", SKILL / "scripts/build_book.py")
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


def story(folder):
    # The pink posters intentionally disagree with the two halves of the panorama.
    Image.new("RGB", (480, 360), "#fd39bd").save(folder / "poster.png")
    panorama = Image.new("RGB", (960, 360), "#204564")
    panorama.paste("#176948", (480, 0, 960, 360))
    panorama.save(folder / "sky.png")

    def leaf(name, **other):
        return dict(id=name, title=name, image="poster.png", text="走吧。", alt=name, **other)

    def move(x):
        return dict(action="moveTo", target="ball", to=[x, 200], cue=0, duration_ms=1200)

    def opening():
        return dict(size=[960, 360], duration_ms=2000, props=[dict(id="ball", at=[190, 200], size=[64, 64], fill="#fab727")],
                    actions=[move(740)], spread=True, background="sky.png", narrowFocus=["ball"])

    def pair(name):
        return [leaf(name, motion=opening()),
                leaf(name + "end", motion=dict(duration_ms=2000, continues=name, actions=[move(210)]))]

    solo = opening()
    del solo["spread"], solo["narrowFocus"]
    solo["size"] = [480, 360]
    solo["actions"] = [move(400)]
    plain = pair("plain")
    del plain[0]["motion"]["background"]
    pages = [*pair("early"), *pair("late"), leaf("still"), leaf("solo", motion=solo), *plain]
    pages[0]["alternatives"] = [dict(image=image, label=label, alt=label)
                               for image, label in [("poster.png", "原图"), ("sky.png", "比较图")]]
    src = folder / "story.json"
    src.write_text(json.dumps(dict(id="walk", title="散步", cover="poster.png", pages=pages,
                                   playback=dict(continuous=True, captions="off"))), encoding="utf-8")
    return builder.read_book(src)


@unittest.skipUnless(os.environ.get("TEST_COURSEFORGE") == "1", "需要离线 Chrome 和 Playwright")
class FlipBackdrop(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from playwright.sync_api import sync_playwright
        pw = sync_playwright().start()
        cls.addClassCleanup(pw.stop)
        cls.browser = pw.chromium.launch(channel="chrome")
        cls.addClassCleanup(cls.browser.close)

    def reader(self, width=1240, damaged=False):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        folder = Path(tmp.name)
        book = story(folder)
        if damaged:
            bundle = book["motion"]
            bundle["pool"][bundle["pages"][0]["scene"]["background"]] = "data:image/png;base64,AA=="
        html = folder / "book.html"
        html.write_text(builder.render(book), encoding="utf-8")
        page = self.browser.new_page(offline=True, reduced_motion="no-preference",
                                     viewport=dict(width=width, height=800))
        self.addCleanup(page.close)
        page.set_default_timeout(5500)
        page.goto(html.as_uri())
        return page

    def active(self, page, number):
        page.wait_for_function("""n=>{const s=CourseForgeBookMotion.read();
            return !s.folding && s.active===n && s.pages[n-1].loaded}""", arg=number)

    def test_turning_spreads_hide_their_future_posters_then_reveal_both_halves(self):
        tab = self.reader()
        tab.click(".open-pages")
        self.assertEqual(tab.locator(".thumbnail img:visible").count(), 9)
        tab.click(".close-drawer")
        tab.click(".listen-start")
        tab.wait_for_function("()=>CourseForgeBookMotion.read().folding")
        self.assertTrue(tab.is_visible(".page-stack .cover-sheet"))
        self.assertEqual(tab.evaluate("""()=>[...document.querySelectorAll('.sheet[data-slot] .picture')]
            .map(p=>getComputedStyle(p.querySelector('img')).visibility)"""),
                         ["hidden"]*4 + ["visible"]*4)
        self.active(tab, 1)
        tab.click(".turn-button.next")
        tab.wait_for_function("()=>CourseForgeBookMotion.read().folding")
        crops = tab.evaluate("""()=>[3,4].map(i=>{
          const p=document.querySelector('.sheet[data-slot="'+i+'"] .picture'),s=getComputedStyle(p);
          return [s.backgroundImage.startsWith('url("data:image/'),s.backgroundSize,
                  s.backgroundPositionX,!!p.querySelector('canvas')];
        })""")
        self.assertEqual(crops, [[True, "200% 100%", "0%", False], [True, "200% 100%", "100%", False]])
        self.active(tab, 3)
        self.assertEqual(tab.locator(".sheet .leaf-canvas").count(), 2)
        tab.click(".turn-button.previous")
        self.active(tab, 1)
        tab.click(".extras-toggle")
        tab.click(".compare-controls button:text('比较图')")
        tab.wait_for_function("()=>!CourseForgeBookMotion.read().pages[0].loaded")
        self.assertTrue(tab.locator('.sheet[data-slot="1"] .picture img').is_visible())
        tab.click(".compare-controls button:text('原图')")
        tab.wait_for_function("()=>CourseForgeBookMotion.read().pages[0].loaded")
        self.assertFalse(tab.locator('.sheet[data-slot="1"] .picture img').is_visible())
        self.assertEqual(tab.evaluate("CourseForgeBookMotion.read().errors"), [])

    def test_portrait_reverse_is_clean_and_uses_the_current_crop(self):
        tab = self.reader(390)
        tab.click(".listen-start")
        self.active(tab, 1)
        tab.evaluate("CourseForgeBookMotion.seek(1320,false)")
        tab.click(".turn-button.next")
        reverse = tab.locator('.page-stack .paper-back[data-print="1"][aria-hidden=true] .picture')
        reverse.wait_for(state="attached")
        self.assertEqual(reverse.locator("canvas").count(), 0)
        self.assertEqual(reverse.evaluate("p=>getComputedStyle(p).backgroundPositionX"), "100%")
        self.active(tab, 2)
        # Widen while paused on the second page. The newly exposed left
        # canvas must use the right page's time, not its own opening pose.
        tab.evaluate("CourseForgeBookMotion.seek(0,false)")
        tab.set_viewport_size(dict(width=1240, height=800))
        tab.wait_for_function("()=>document.querySelectorAll('.sheet .leaf-canvas').length===2")
        pixels = tab.evaluate("""()=>[190,260].map((x,j)=>{
          const c=document.querySelector('.sheet[data-slot="'+(j+1)+'"] canvas');
          return [...c.getContext('2d').getImageData(x,200,1,1).data].slice(0,3)
        })""")
        self.assertEqual(pixels, [[32, 69, 100], [250, 183, 39]])
        self.assertEqual(tab.evaluate("CourseForgeBookMotion.read().errors"), [])

    def test_corner_tracks_pointer_and_cancels_without_a_second_print(self):
        for width in (390, 1240):
            with self.subTest(width=width):
                tab = self.reader(width)
                tab.click(".listen-start")
                self.active(tab, 1)
                tab.evaluate("CourseForgeBookMotion.seek(420,false)")
                frame = tab.locator(".book-frame")
                rect = frame.bounding_box()
                x, y, w, h = (rect[key] for key in ("x", "y", "width", "height"))
                tab.mouse.move(x + .97*w, y + .94*h)
                tab.mouse.down()
                tab.mouse.move(x + .79*w, y + .77*h, steps=5)
                stack = tab.locator(".page-stack")
                self.assertEqual(stack.bounding_box(), rect)
                shadow = stack.locator(".stf__outerShadow")
                start = shadow.evaluate("e=>getComputedStyle(e).transform")
                self.assertNotEqual(start, "none")
                tab.mouse.move(x + .62*w, y + .61*h, steps=6)
                self.assertNotEqual(start, shadow.evaluate("e=>getComputedStyle(e).transform"))
                self.assertTrue(tab.evaluate("CourseForgeBookMotion.read().folding"))
                self.assertGreater(stack.locator("canvas").count(), 0)
                tab.keyboard.press("Escape")
                tab.mouse.up()
                self.active(tab, 1)
                self.assertFalse(stack.is_visible())
                self.assertEqual(stack.locator("[data-print],.paper-back,canvas").count(), 0)
                self.assertEqual(tab.evaluate("CourseForgeBookMotion.read().ms"), 420)
                tab.click(".turn-button.next")
                self.active(tab, 2 if width == 390 else 3)
                self.assertEqual(stack.locator("[data-print],.paper-back,canvas").count(), 0)
                self.assertEqual(tab.evaluate("CourseForgeBookMotion.read().errors"), [])

    def test_auto_turn_reuses_the_native_fold_at_the_end_of_a_spread(self):
        tab = self.reader()
        tab.click(".start-series")
        self.active(tab, 1)
        tab.evaluate("CourseForgeBookMotion.seek(1790,true)")
        self.active(tab, 2)
        self.assertFalse(tab.locator(".page-stack").is_visible())
        tab.evaluate("CourseForgeBookMotion.seek(1790,true)")
        tab.wait_for_function("""()=>CourseForgeBookMotion.read().folding &&
            document.querySelector('.page-stack .stf__innerShadow')?.getClientRects().length""")
        self.assertEqual(tab.locator(".page-stack [data-print]").count(), 4)
        self.active(tab, 3)
        self.assertTrue(tab.evaluate("CourseForgeBookMotion.read().autoTurn"))
        self.assertEqual(tab.locator(".page-stack canvas").count(), 0)

    def test_failed_decoder_restores_original_posters(self):
        tab = self.reader(damaged=True)
        tab.click(".listen-start")
        tab.wait_for_function("()=>CourseForgeBookMotion.read().pages.slice(0,2).every(p=>p.failed)")
        for i in (1, 2):
            self.assertTrue(tab.locator(f'.sheet[data-slot="{i}"] .picture img').is_visible())
        self.assertTrue(tab.locator(".listen-note").is_visible())
