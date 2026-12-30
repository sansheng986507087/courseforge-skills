"""The story and its motion clock own the optional clues, never the reverse."""
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest

from PIL import Image

SKILL = Path(__file__).resolve().parents[1] / "plugins/courseforge-picture-book/skills/courseforge-picture-book"
spec = importlib.util.spec_from_file_location("trail_builder", SKILL / "scripts/build_book.py")
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


class PageTrail(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        folder = Path(tmp.name)
        Image.new("RGB", (480, 360), "#cfdff3").save(folder / "sheet.png")
        self.path = folder / "book.json"
        self.art = folder / "art.js"
        self.art.write_text("""
function drawPage(ctx, world, scene) {
  ctx.fillStyle='#ee8844';
  ctx.fillRect(115, 115, 70, 70);
}
""", encoding="utf-8")
        scene = dict(version=2, size=[480, 360], canvasArt=True, duration_ms=1650,
                     track=dict(words=[dict(text="灯", ms=80), dict(text="灯", ms=620)]))
        self.pages = [dict(id=key, title=key, image="sheet.png", text="灯，灯！", alt=key, motion=scene)
                      for key in ["room", "street"]]
        self.first = dict(id="near", page="room", object="light", target="灯罩", point=[150, 150, 45, 45],
                          pause=dict(word="灯", nth=2, offset_ms=50), cue="灯",
                          ask="哪里亮了？", hint="看看窗户。", win="灯亮啦！",
                          lens=dict(label="窗前", box=[150, 150, 98]))
        self.last = dict(self.first, page="street", id="far", pause=440, compare="near")
        self.data = dict(id="lights", title="灯", cover="sheet.png", pages=self.pages,
                         playback=dict(continuous=True, captions="spoken"))

    def book(self, *stops):
        data = dict(self.data)
        if stops:
            data["trail"] = dict(title="找亮光", stops=stops)
        self.path.write_text(json.dumps(data), encoding="utf-8")
        return builder.read_book(self.path)

    def test_old_export_has_no_trail_module(self):
        plain = builder.render(self.book(), self.art)
        self.assertNotIn("function installTrail", plain)
        self.assertNotIn(".trail-line", plain)

    def test_uses_current_word_track_and_page_ids(self):
        self.last["ask"] = "</script><img>"
        data = self.book(self.first, self.last)
        near, far = data["motion"]["trail"]["stops"]
        self.assertEqual((near["start"], near["time"], far["page"]), (80, 670, 2))
        self.assertEqual(far["compare"], near["id"])
        self.assertEqual(near["mark"], near["point"])
        html = builder.render(data, self.art)
        self.assertNotIn(self.last["ask"], html)
        self.assertIn("function installTrail", html)
        self.assertIn(data["motion"]["trail"]["labels"]["title"], html)
        self.assertIn("connect-src 'none'", html)

    def test_reject_invalid_timing_position_or_mismatched_detail(self):
        for patch in [dict(cue="雪"), dict(page="missing"), dict(point=[487, 150, 34, 45]),
                      dict(pause=1650), dict(pause={"word": "灯", "offset_ms": -200}),
                      dict(pause=True), dict(lens={"label": "越界", "box": [110, 100, 226]}),
                      dict(object="different"), dict(id="near"), dict(compare="unknown"),
                      dict(ask="\ud800"), dict(unknown="bad")]:
            with self.subTest(patch=patch), self.assertRaisesRegex(ValueError, "trail"):
                self.book(self.first, dict(self.last, **patch))
        with self.assertRaisesRegex(ValueError, "递增"):
            self.book(self.first, dict(self.last, page="room"))
        self.data["playback"]["continuous"] = False
        with self.assertRaisesRegex(ValueError, "continuous"):
            self.book(self.first)

    @unittest.skipUnless(os.getenv("TEST_COURSEFORGE") == "1", "需要 Chrome 和 Playwright")
    def test_rewind_compare_and_normal_reading(self):
        from playwright.sync_api import sync_playwright

        # Independent pages on a different size stage. Two clues share a frame.
        middle = dict(self.first, id="middle", ask="窗里还有什么？")
        page = self.path.with_suffix(".html")
        page.write_text(builder.render(self.book(self.first, middle, self.last), self.art), encoding="utf-8")
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="chrome")
            tab = browser.new_page(viewport={"width": 1220, "height": 840}, offline=True)
            tab.set_default_timeout(8000)
            errors = []
            tab.on("pageerror", lambda error: errors.append(str(error)))
            tab.goto(page.as_uri())
            tab.click(".trail-toggle")
            tab.wait_for_selector(".trail-hit")
            self.assertEqual(tab.evaluate("CourseForgeBookMotion.read().ms"), 670)
            tab.evaluate("CourseForgeBookMotion.seek(120,false)")
            self.assertFalse(tab.is_visible(".trail-hit"))
            tab.click(".listen-main")
            tab.click(".trail-hit")
            tab.wait_for_selector(".trail-lens")
            tab.click(".trail-go")
            self.assertEqual(tab.inner_text(".trail-question"), middle["ask"])
            tab.click(".trail-go")
            tab.click(".trail-hit")
            tab.wait_for_function("()=>document.querySelectorAll('.trail-lens').length===2")
            tab.click(".trail-toggle")
            self.assertFalse(tab.is_visible(".trail-hit"))
            self.assertFalse(tab.is_visible(".trail-line"))
            tab.wait_for_function("()=>CourseForgeBookMotion.read().playing")
            tab.reload()
            tab.click(".start-series")
            tab.wait_for_function("()=>CourseForgeBookMotion.read().active===2")
            self.assertFalse(tab.is_visible(".trail-line"))
            self.assertEqual(errors, [])
            self.assertEqual(tab.evaluate("CourseForgeBookMotion.read().errors"), [])
            browser.close()
