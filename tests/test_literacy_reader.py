"""A handwriting appendix must not take ownership of the page or the clock."""
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest

from PIL import Image

SKILL = Path(__file__).resolve().parents[1] / "plugins/courseforge-picture-book/skills/courseforge-picture-book"
spec = importlib.util.spec_from_file_location("writing_builder", SKILL / "scripts/build_book.py")
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


@unittest.skipUnless(os.getenv("TEST_COURSEFORGE") == "1", "需要离线 Chrome 和 Playwright")
class LiteracyReader(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from playwright.sync_api import sync_playwright

        pw = sync_playwright().start()
        cls.addClassCleanup(pw.stop)
        cls.browser = pw.chromium.launch(channel="chrome")
        cls.addClassCleanup(cls.browser.close)

    def reader(self, width):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        folder = Path(tmp.name)
        Image.new("RGB", (400, 300), "#d4eded").save(folder / "cover.png")
        source = dict(id="example", title="笔画", cover="cover.png", coverHasTitle=True,
                      pages=[dict(id=str(n), title=txt, text=txt, image="cover.png", alt=txt)
                             for n, txt in enumerate(["山上有石头。", "大树长高。"])],
                      literacy=dict(id="fixture", items=[
                          dict(char="山", word="山上", ruby=["shān", "shàng", "yǒu", "shí", "tou", ""]),
                          dict(char="树", word="大树", page=2, ruby=["dà", "shù", "zhǎng", "gāo", ""])]),
                      playback=dict(continuous=True, staticPageMs=20000))
        path = folder / "book.json"
        path.write_text(json.dumps(source, ensure_ascii=False), encoding="utf-8")
        compiled = builder.read_book(path)
        html = folder / "书.html"
        html.write_text(builder.render(compiled), encoding="utf-8")
        tab = self.browser.new_page(offline=True, has_touch=width < 500, viewport=dict(width=width, height=820))
        self.addCleanup(tab.close)
        tab.set_default_timeout(5500)
        self.errors = []
        tab.on("pageerror", lambda err: self.errors.append(str(err)))
        tab.on("request", lambda r: self.errors.append(r.url) if r.url.startswith("http") else None)
        tab.goto(html.as_uri())
        return tab, compiled["literacy"]["glyphs"]["山"]["medians"]

    def test_series_pauses_and_stays_on_the_same_leaf(self):
        tab, _ = self.reader(1160)
        self.assertEqual(tab.locator("h1.cover-title").first.text_content(), "笔画")
        self.assertLessEqual(tab.locator("h1.cover-title").first.bounding_box()["width"], 1)
        self.assertEqual(tab.locator(".thumbnail h1").count(), 0)
        tab.click(".start-series")
        tab.wait_for_function("()=>CourseForgeBookMotion.read().playing && CourseForgeBookMotion.read().ms>100")
        tab.click(".lit-open.lit-final")
        tab.wait_for_selector(".lit-pad canvas")
        state = tab.evaluate("CourseForgeBookMotion.read()")
        self.assertFalse(state["playing"])
        self.assertTrue(state["autoTurn"])
        tab.click(".lit-license summary")
        notices = tab.inner_text(".lit-license pre")
        for label in ["ARPHIC PUBLIC LICENSE", "Shaunak Kishore", "MIT License"]:
            self.assertIn(label, notices)
        tab.click(".lit-license summary")
        tab.keyboard.press("ArrowLeft")
        self.assertEqual(tab.locator(".lit-example rt").count(), 5)
        tab.click(".lit-ruby")
        self.assertFalse(tab.locator(".lit-example rt").count())
        tab.click(".lit-demo")
        tab.keyboard.press("Escape")
        tab.wait_for_selector("dialog.literacy", state="hidden")
        self.assertEqual(tab.evaluate("CourseForgeBookMotion.read().visible"), [1, 2])
        self.assertEqual(state["ms"], tab.evaluate("CourseForgeBookMotion.read().ms"))
        tab.click(".listen-main")
        tab.wait_for_function("()=>CourseForgeBookMotion.read().playing")
        tab.click(".extras-toggle")
        tab.click(".literacy-end")
        tab.wait_for_selector(".lit-pad canvas")
        self.assertFalse(tab.evaluate("CourseForgeBookMotion.read().playing"))
        self.assertFalse(self.errors)

    def test_mistake_download_reload_and_mastery(self):
        tab, paths = self.reader(375)
        tab.click(".lit-open")
        tab.click(".lit-write")
        tab.wait_for_timeout(240)
        box = tab.locator(".lit-pad canvas").bounding_box()
        tab.mouse.move(box["x"] + 32, box["y"] + 50)
        tab.mouse.down()
        tab.mouse.move(box["x"] + 186, box["y"] + 56, steps=10)
        tab.mouse.up()
        tab.wait_for_selector(".lit-card")
        with tab.expect_download() as dl:
            tab.click(".lit-export")
        saved = json.loads(dl.value.path().read_text(encoding="utf-8"))
        self.assertEqual(saved, dict(version=1, id="fixture", review=["山"], mastered=[], mistakes={"山": 1}))
        tab.reload()
        tab.click(".lit-open")
        tab.click(".lit-card")
        self.assertIn("□", tab.inner_text(".lit-example"))
        tab.click(".lit-write")
        tab.wait_for_timeout(240)
        box = tab.locator(".lit-pad canvas").bounding_box()
        # The stored medians use Hanzi Writer's 1024-unit upward-positive coordinate system.
        pad = int(box["width"] * .075 + .5)
        scale = (box["width"] - 2 * pad) / 1024
        for points in paths:
            for i, (x, y) in enumerate(points):
                tab.mouse.move(box["x"] + pad + scale * x, box["y"] + pad + scale * (900 - y),
                               steps=1 if not i else 2)
                if not i:
                    tab.mouse.down()
            tab.mouse.up()
        self.assertEqual(tab.inner_text(".lit-total"), "已掌握 1 / 2")
        self.assertFalse(tab.locator(".lit-card").count())
        self.assertTrue(tab.locator(".lit-export").is_disabled())
        record = tab.evaluate("JSON.parse(localStorage.getItem('courseforge-literacy:fixture'))")
        self.assertEqual(record["mastered"], ["山"])
        self.assertFalse(record["review"])
        self.assertFalse(self.errors)


if __name__ == "__main__":
    unittest.main()
