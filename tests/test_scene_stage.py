"""Cross-check the editable 3D grammar, packaged studio, renderer and export."""
import base64
from hashlib import sha256
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
SKILL = ROOT / "plugins/courseforge-scene-3d/skills/courseforge-scene-3d"
BUILDER = SKILL / "scripts/build.py"
STUDIO = ROOT / "tools/scene-studio.html"
spec = importlib.util.spec_from_file_location("stage_builder", BUILDER)
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


def fixture():
    return {
        "id": "fixture", "title": "分组检查", "unit": "格", "note": "示意",
        "task": "换一个方向看。", "view": {"yaw": -12, "pitch": 14},
        "parts": [
            {"id": "front", "name": "外件", "description": "外层",
             "center": [0, 0, 1], "explode": [2, 0, 0],
             "pieces": [{"shape": "box", "size": [2, 2, 1], "bevel": .08,
                         "finish": "ceramic", "color": "#1585af"}]},
            {"id": "back", "name": "内件", "description": "内层",
             "center": [0, 0, -1], "explode": [0, 0, 0],
             "motion": {"kind": "spin", "period": 6, "axis": [0, 1, 0]},
             "pieces": [{"shape": "ellipsoid", "size": [1, .75, .48],
                         "color": "#de7128"}]},
        ],
        "stage": {"play": False, "surface": "mirror", "tourStart": 0,
                  "alternate": {"name": "暗光", "sky": "#123470", "glow": 1.7},
                  "tour": [{"label": "看背面", "yaw": 180, "pitch": 10, "move": 1,
                            "hold": 2, "part": "back", "light": 1, "span": 2.8}]},
        "questions": [{"prompt": "点外件", "answer": "front", "hint": "从正面看",
                       "explanation": "它在前面。"}],
        "observations": [{"from": "front", "to": "back", "view": "front",
                          "kind": "alignment", "expected": True, "explanation": "侧面再看。"}],
    }


def forms():
    return [
        {"shape": "loft", "rings": [[0, 2, 1, 0, 0, 0], [2, 1, .1, .34, .15, 15]]},
        {"shape": "torus", "size": [.7, .1], "finish": "lamp"},
        {"shape": "lathe", "profile": [[0, 0], [2, 0], [1, 1], [0, 1]]},
        {"shape": "extrude", "size": [.5], "bevel": .015,
         "outline": [[0, 0], [0, 3], [3, 3], [3, 0]],
         "holes": [[[1, 1], [1, 2], [2, 2], [2, 1]]]},
        {"shape": "tube", "path": [[0, 0, 0], [1, 1, 0], [1, 0, 1]], "size": [.05], "closed": True},
        {"shape": "mesh", "points": [[0, 0, 0], [1, 1, 0], [0, 1, 0]], "faces": [[0, 1, 2]]},
    ]


def mutate(key, value):
    obj = fixture()
    cursor = obj
    path = key.split(".")
    for name in path[:-1]:
        cursor = cursor[int(name) if name.isdigit() else name]
    cursor[path[-1]] = value
    return obj


def validate_in_studio(cases):
    program = (SKILL / "assets/studio/validate.js").read_text(encoding="utf8") + """
const cases = JSON.parse(require('fs').readFileSync(0,'utf8'));
console.log(JSON.stringify(cases.map(s=>{
  try {return readScene(s).count}
  catch(e) {return String(e.message)}
})));
"""
    raw = [w if isinstance(w, str) else json.dumps(w, ensure_ascii=False) for w in cases]
    result = subprocess.run(["node", "-e", program], capture_output=True, encoding="utf8",
                            input=json.dumps(raw), timeout=20, check=True)
    return json.loads(result.stdout)


def check_hash(case, html):
    scripts = re.findall("<script>(.*?)</script>", html, re.S)
    case.assertEqual(len(scripts), 1)
    digest = base64.b64encode(sha256(scripts[0].encode()).digest()).decode("ascii")
    case.assertIn("'sha256-" + digest + "'", html)
    case.assertIn("connect-src 'none'", html)
    case.assertNotRegex(html, r"<(?:script|link|img)\s+(?:src|href)=")


class StageContracts(unittest.TestCase):
    def test_numerical_properties(self):
        subprocess.run(["node", str(ROOT / "tests/stage_numeric.mjs"), str(SKILL)],
                       check=True, timeout=25)

    def test_valid_in_both_paths(self):
        cases = [fixture()]
        for shape in forms():
            item = {**shape, "color": "#1e4139", "motion": {"kind": "slide", "offset": [0, 1, 0], "period": 4}}
            multi = {"shape": "group", "repeat": {"count": 4, "step": [0, 2, 0],
                     "axis": [0, 1, 0], "angle": 60}, "pieces": [item]}
            cases.append(mutate("parts.0.pieces", [multi]))
        simple = fixture()
        simple.pop("questions")
        simple.pop("observations")
        simple["parts"] = simple["parts"][:1]
        simple["parts"][0].pop("explode")
        simple["stage"] = {"surface": "none", "backdrop": "stars"}
        cases.append(simple)
        for work, result in zip(cases, validate_in_studio(cases), strict=True):
            builder.validate(work)
            self.assertIsInstance(result, dict, result)
            self.assertGreater(result["triangles"], 0)
            self.assertIn("精细场景", builder.summary(work))

    def test_invalid_in_both_paths(self):
        bad = [
            ("stage.surface", "docks"), ("stage.backdrop", "unknown"),
            ("stage.tourStart", -3), ("stage.tour.0.part", "missing"),
            ("stage.tour.0.move", 0), ("stage.tour.0.span", 0),
            ("stage.tour.0.yaw", False), ("stage.tour.0.light", 3),
            ("stage.alternate", {"name": "天色"}), ("stage.light", [1, 0, 0]),
            ("stage.play", "yes"), ("theme", "sea"), ("stage.unknown", 0),
            ("parts.0.pieces.0.bevel", .51), ("parts.1.motion.axis", [0, 0, 0]),
            ("parts.0.pieces.0.segments", 80), ("parts.1.pieces.0.segments", 7.2),
            ("parts.0.pieces.0.shape", "script"), ("parts.0.explode", [0, 0, 0]),
            ("parts.1.name", " 外件 "), ("observations.0.expected", False),
            ("parts.1.motion", dict(kind="route", period=2, follow=True,
                                    path=[[0, 0, 0], [0, 1, 0], [1, 2, 3]])),
            ("parts.1.motion", dict(kind="route", period=2,
                                    path=[[1, 0, 0], [0, 1, 0], [1, 2, 3]])),
        ]
        cases = [mutate(k, v) for k, v in bad]
        invalid = [
            {**forms()[0], "rings": [[0, 1, 2, 3, 4, 5]] * 2},
            {**forms()[1], "size": [.1, .12]}, {**forms()[2], "profile": [[0, 1], [0, 2]]},
            {**forms()[3], "outline": [[1, 1], [2, 2], [3, 3]]},
            {**forms()[4], "path": [[0, 0, 0], [1, 0, 0], [0, 0, 0]]},
            {**forms()[5], "faces": [[0, 1, 3]]},
            {**forms()[5], "points": [[0, 0, 0], [1, 1, 0], [2, 2, 0]]},
        ]
        for shape in invalid:
            cases.append(mutate("parts.0.pieces", [{**shape, "color": "#4455ff"}]))
        copy = fixture()["parts"][0]["pieces"]
        group = {"shape": "group", "repeat": {"count": 200, "angle": 1.8, "axis": [1, 0, 0]},
                 "pieces": copy}
        cases.append(mutate("parts.0.pieces", [{**group, "pieces": [group]}]))
        cases.append(mutate("parts.0.pieces", [{**group, "repeat": {"count": 10}}]))
        for index, (work, result) in enumerate(zip(cases, validate_in_studio(cases), strict=True)):
            with self.subTest(i=index):
                with self.assertRaises(ValueError):
                    builder.validate(work)
                self.assertIsInstance(result, str)
        nested = mutate("parts.1.pieces", [{**group, "pieces": [{"shape": "bad"}]}])
        with self.assertRaisesRegex(ValueError, r"parts\[1\].pieces\[0\].pieces\[0\]"):
            builder.validate(nested)
        self.assertIn("重复", validate_in_studio(['{"aa":0,"\\u0061a":1}'])[0])

    def test_distribution_is_reproducible_and_escaped(self):
        title = "</title><script>throw 1</script> @@DATA@@"
        work = mutate("title", title)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source = root / "work.json"
            source.write_text(json.dumps(work), encoding="utf8")
            result = root / "scene.html"
            builder.build(source, result)
            with self.assertRaises(FileExistsError):
                builder.build(source, result)
            page = result.read_text(encoding="utf8")
            check_hash(self, page)
            self.assertNotIn(title, page)
            self.assertIn("The MIT License", page)
            self.assertIn("three.js authors", page)
            self.assertNotIn("node_modules", page)
            studio = root / "studio.html"
            subprocess.run([sys.executable, "-B", "-X", "utf8", str(SKILL / "scripts/package_studio.py"),
                            str(studio)], capture_output=True, check=True, timeout=15)
            self.assertEqual(studio.read_bytes(), STUDIO.read_bytes())
            check_hash(self, studio.read_text(encoding="utf8"))


@unittest.skipUnless(os.getenv("TEST_COURSEFORGE") == "1", "离线试读需安装 Playwright、Chrome 和 WebKit")
class StageBrowser(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from playwright.sync_api import sync_playwright
        pw = sync_playwright().start()
        cls.addClassCleanup(pw.stop)
        cls.chrome = pw.chromium.launch(channel="chrome")
        cls.addClassCleanup(cls.chrome.close)
        cls.webkit = pw.webkit.launch()
        cls.addClassCleanup(cls.webkit.close)

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.errors = []

    def page(self, browser, file, size, force=False):
        page = browser.new_page(viewport=dict(zip(["width", "height"], size)), offline=True,
                                reduced_motion="reduce", has_touch=True)
        self.addCleanup(page.close)
        page.set_default_timeout(7000)
        page.on("pageerror", lambda event: self.errors.append(str(event)))
        page.on("console", lambda m: self.errors.append(m.text) if m.type == "error" else None)
        page.on("request", lambda r: self.errors.append(r.url) if r.url.startswith("http") else None)
        if force:
            page.add_init_script("""
              const old=HTMLCanvasElement.prototype.getContext;
              HTMLCanvasElement.prototype.getContext=function(k,...args){
                return k==='webgl2'?null:old.call(this,k,...args);
              };
            """)
        page.goto(file.as_uri())
        return page

    def build(self, work):
        src = self.root / "work.json"
        dest = self.root / "index.html"
        src.write_text(json.dumps(work), encoding="utf8")
        builder.build(src, dest)
        return dest

    @staticmethod
    def settle(page):
        page.evaluate("() => new Promise(done => requestAnimationFrame(()=>requestAnimationFrame(()=>done(1))))")

    def test_observation_gate_questions_and_exploded_restore(self):
        dest = self.build(fixture())
        for browser, force in ((self.chrome, False), (self.webkit, True)):
            with self.subTest(browser=browser.browser_type.name):
                p = self.page(browser, dest, [1180, 740], force)
                p.wait_for_selector("#viewport[data-renderer]")
                self.settle(p)
                if force:
                    self.assertEqual(p.get_attribute("#viewport", "data-renderer"), "canvas2d")
                p.click("#front")
                self.settle(p)
                p.touchscreen.tap(590, 370)
                self.assertEqual(p.inner_text("#headline"), "外件")
                p.click("#dismiss")
                p.click("#back")
                self.settle(p)
                p.touchscreen.tap(590, 370)
                self.assertEqual(p.inner_text("#headline"), "内件")
                p.click("#find")
                p.click("#catalog")
                p.locator("#parts button").nth(1).click()
                self.assertIn("再找找", p.inner_text("#answer"))
                p.click("#catalog")
                p.locator("#parts button").first.click()
                self.assertIn("答对", p.inner_text("#answer"))
                p.click("#explode")
                p.click("#home")
                self.assertEqual(p.inner_text("#explode"), "合起来")
                p.click("#tour")
                p.locator("#seek").evaluate("e=>{e.value=1.75;e.dispatchEvent(new Event('input'))}")
                self.settle(p)
                p.click("#leave")
                self.assertIn("答对", p.inner_text("#answer"))
                self.assertEqual(p.inner_text("#explode"), "合起来")
                p.click("#reset")
                self.assertIn("答对", p.inner_text("#answer"))
                p.click("#measure")
                self.assertTrue(p.is_disabled("#verify"))
                p.click("#choices button:first-child")
                self.assertTrue(p.is_disabled("#verify"))
                p.click("#align")
                p.click("#verify")
                self.assertIn("投影重合", p.inner_text("#answer"))
                p.click("#top")
                self.assertNotIn("投影重合", p.inner_text("#answer"))
                self.assertTrue(p.is_disabled("#verify"))
                p.click("#align")
                p.click("#explode")
                self.assertNotIn("投影重合", p.inner_text("#answer"))
                self.assertEqual(self.errors, [])
                p.close()

    def test_animated_reassembly_waits_for_the_actual_pose(self):
        p = self.page(self.chrome, self.build(fixture()), [1024, 700], force=True)
        p.emulate_media(reduced_motion="no-preference")
        p.click("#measure")
        p.click("#choices button:first-child")
        p.click("#align")
        p.click("#verify")
        self.assertIn("投影重合", p.inner_text("#answer"))
        p.click("#explode")
        self.assertTrue(p.is_disabled("#verify"))
        p.wait_for_timeout(1050)
        p.click("#explode")
        self.assertTrue(p.is_disabled("#verify"))
        self.assertNotIn("投影重合", p.inner_text("#answer"))
        p.locator("#verify:enabled").wait_for()
        self.assertIn("投影重合", p.inner_text("#answer"))
        self.assertEqual(self.errors, [])

    def test_single_part_without_untaught_actions(self):
        work = fixture()
        del work["observations"], work["questions"]
        work["stage"] = {"surface": "none", "backdrop": "stars"}
        work["parts"] = work["parts"][:1]
        del work["parts"][0]["explode"]
        work["title"] = "观察重复结构的表面"
        work["parts"][0]["pieces"] = [{"shape": "group", "repeat": {"count": 2, "step": [2.2, 0, 0]},
                                      "pieces": work["parts"][0]["pieces"]}]
        p = self.page(self.chrome, self.build(work), [320, 568])
        self.settle(p)
        for key in ["modes", "explode", "motion", "alternate", "tour"]:
            self.assertTrue(p.is_hidden("#" + key))
        p.click("#front")
        self.settle(p)
        p.touchscreen.tap(198, 264)
        p.wait_for_selector("#tag")
        self.settle(p)
        self.assertGreater(float(p.get_attribute("#pin", "cx")), 160)
        p.click("#focus")
        self.settle(p)
        self.assertLess(float(p.get_attribute("#pin", "cx")), 158)
        p.locator("#dismiss").tap()
        self.assertTrue(p.is_hidden("#card"))
        self.assertEqual(self.errors, [])

    def test_tour_navigation_and_restore_on_short_screen(self):
        work = fixture()
        work["stage"]["surface"] = "water"
        work["stage"]["backdrop"] = "clouds"
        work["stage"]["scenery"] = [dict(item, color="#ffa032", center=[0, -4, 0]) for item in forms()]
        p = self.page(self.chrome, self.build(work), [375, 667])
        p.click("#tour")
        self.assertTrue(p.is_visible("#inspect"))
        p.locator("#seek").evaluate("e=>{e.value=1.48;e.dispatchEvent(new Event('input'))}")
        self.settle(p)
        self.assertIn("背面", p.inner_text("#caption"))
        p.click("#inspect")
        self.settle(p)
        self.assertEqual(p.get_attribute("#motion", "aria-label"), "继续运动")
        p.locator("#viewport").focus()
        p.keyboard.press("ArrowRight")
        p.keyboard.press("+")
        p.click("#home")
        p.click("#catalog")
        p.locator("#parts button").first.tap()
        p.locator("#dismiss").tap()
        self.assertTrue(p.is_hidden("#card"))
        self.assertEqual(self.errors, [])

    def test_empty_studio_preflight_preview_download_and_reopen(self):
        raw = fixture()
        raw["title"] = "<b>🌛</b> @@DATA@@ "
        raw["task"] = "</script><script>window.foo=1</script>"
        for browser in (self.chrome, self.webkit):
            with self.subTest(browser=browser.browser_type.name):
                p = self.page(browser, STUDIO, [1100, 700])
                p.fill("#topic", "示意模型")
                p.click("#read")
                self.assertIn("示意模型", p.input_value("#spec"))
                self.assertIn("rings", p.input_value("#spec"))
                p.click("#close")
                p.fill("#draft", '{"id":"a","id":"b"}')
                p.click("#preview")
                self.assertIn("重复", p.inner_text("#status"))
                self.assertTrue(p.is_disabled("#export"))
                p.fill("#draft", json.dumps(raw, ensure_ascii=False))
                p.click("#preview")
                self.assertIn("数据检查通过", p.inner_text("#status"))
                p.frame_locator("#frame").locator("#viewport[data-renderer]").wait_for()
                p.click("#wide")
                p.click("#wide")
                for button in ("save", "export"):
                    with p.expect_download() as download:
                        p.click("#" + button)
                    result = self.root / download.value.suggested_filename
                    download.value.save_as(result)
                self.assertEqual(json.loads((self.root / "work.json").read_text(encoding="utf8")), raw)
                p.fill("#draft", "[]")
                self.assertTrue(p.is_disabled("#export"))
                saved = self.root / "index.html"
                check_hash(self, saved.read_text(encoding="utf8"))
                p.goto(saved.as_uri())
                self.settle(p)
                self.assertEqual(p.text_content("#title"), raw["title"])
                self.assertEqual(p.text_content("#task"), raw["task"])
                self.assertIsNone(p.evaluate("() => window.foo"))
                self.assertEqual(self.errors, [])
                p.close()


if __name__ == "__main__":
    unittest.main()
