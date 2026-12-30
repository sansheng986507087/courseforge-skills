"""A local art module may draw on a page but manuscript data cannot load code."""
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest

from PIL import Image

SKILL = Path(__file__).resolve().parents[1] / "plugins/courseforge-picture-book/skills/courseforge-picture-book"
spec = importlib.util.spec_from_file_location("canvas_builder", SKILL / "scripts/build_book.py")
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


class CanvasArt(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        folder = Path(tmp.name)
        Image.new("RGB", (480, 360), "#e8eeff").save(folder / "page.png")
        Image.new("RGB", (960, 360), "#9ab9c5").save(folder / "sea.png")
        self.file = folder / "book.json"
        self.art = folder / "draw.js"
        self.art.write_text("""
function focusX(world) {return 230 + world.ms / 4}
function drawPage(ctx, world, scene) {
    ctx.fillStyle='#cb5148';
    ctx.fillRect(focusX(world)-5, 75, 10, 10);
    ctx.translate(200, 50);
}
""", encoding="utf-8")
        self.left = dict(version=2, size=[960, 360], duration_ms=1000, spread=True,
                         background="sea.png", canvasArt=True)
        self.right = dict(version=2, continues="first", duration_ms=1000)

    def book(self):
        pages = [dict(id=name, title=name, image="page.png", text="走。", alt=name, motion=m)
                 for name, m in [("first", self.left), ("next", self.right)]]
        self.file.write_text(json.dumps(dict(id="beach", title="海边", cover="page.png", pages=pages)),
                             encoding="utf-8")
        return builder.read_book(self.file)

    def test_only_explicit_art_is_embedded(self):
        book = self.book()
        self.assertTrue(book["motion"]["pages"][1]["scene"]["canvasArt"])
        with self.assertRaisesRegex(ValueError, "--canvas-art"):
            builder.render(book)
        html = builder.render(book, self.art)
        self.assertEqual(html.count("function drawPage("), 1)
        self.assertNotIn(str(self.art), html)
        self.assertIn("connect-src 'none'", html)
        self.assertNotIn("unsafe-eval", html)
        for script in ["function drawPage(){} // </ScRiPt>", "<!-- function drawPage() {}", "void 0"]:
            self.art.write_text(script, encoding="utf-8")
            with self.assertRaises(ValueError):
                builder.render(book, self.art)

    def test_spread_posters_match_unless_explicit(self):
        def times():
            return [p["poster_ms"] for p in self.book()["motion"]["pages"]]
        self.assertEqual(times(), [1000, 0])
        self.left.update(poster_ms=0)
        self.right.update(poster_ms=475)
        self.assertEqual(times(), [0, 475])

    def test_reject_script_path_and_override(self):
        for value in [1, str(self.art), {"file": "draw.js"}, "function drawPage(){}"]:
            self.left["canvasArt"] = value
            with self.assertRaisesRegex(ValueError, "canvasArt"):
                self.book()
        self.left.update(canvasArt=True, version=1)
        with self.assertRaisesRegex(ValueError, "canvasArt"):
            self.book()
        self.left.update(version=2)
        self.right.update(canvasArt=False)
        with self.assertRaisesRegex(ValueError, "canvasArt"):
            self.book()

    @unittest.skipUnless(os.getenv("TEST_COURSEFORGE") == "1", "需要离线 Chrome 和 Playwright")
    def test_world_time_seek_spine_and_phone(self):
        from playwright.sync_api import sync_playwright

        motion = self.book()["motion"]
        code = builder.stage_source(motion, self.art)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="chrome")
            tab = browser.new_page(offline=True)
            tab.add_script_tag(content=code + "\nwindow.makeScene = createScene;")
            result = tab.evaluate("""async ({pages, pool})=>{
              const canvases=pages.map(()=>document.createElement('canvas'));
              const paint=await Promise.all(pages.map((p,i)=>makeScene(p,pool,canvases[i],new Map())));
              const pixel=(index,x)=>[...canvases[index].getContext('2d').getImageData(x,80,1,1).data];
              const right=pages[1].scene;
              paint[0](0,[],right);
              paint[1](0,[],right);
              const halves=[pixel(0,478),pixel(1,2)];
              paint[1](920,[],right,true);
              const focus=pixel(1,240);
              paint[1](0,[],right);
              const rewind=pixel(1,2);
              paint[0](1000,[],pages[0].scene);
              return [...halves,focus,rewind,pixel(0,478)];
            }""", motion)
            browser.close()
        self.assertEqual(result, [[203, 81, 72, 255]] * 5)


if __name__ == "__main__":
    unittest.main()
