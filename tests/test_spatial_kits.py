"""Exercise public field fragments with synthetic inputs. No external assets required."""
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1] / "plugins"


def skill(kind):
    slug = "courseforge-" + kind
    return ROOT / slug / "skills" / slug


def samples(kind):
    markdown = (skill(kind) / "references/authoring.md").read_text(encoding="utf-8")
    blocks = re.findall(r"\x60{3}json\n(.*?)\n\x60{3}", markdown, re.S)
    first, second = (json.loads(block) for block in blocks)
    if kind == "animation":
        def steps(*times):
            return [dict(at=t, label=str(i), caption=str(t)) for i, t in enumerate(times)]

        layers = [
            dict(shape="path", d="M140 240H520", fill="none", stroke="#808080",
                 strokeWidth=2, keys=[dict(at=0, x=0, y=0)]),
            first,
            dict(first, keys=[dict(at=0, x=180, y=310), dict(at=5, x=480, y=310)]),
        ]
        return [
            dict(id="a", title="A", grade="G", duration=8, steps=steps(0, 2, 4, 6),
                 scene=dict(type="timeline", background="#ffffff", layers=layers),
                 question=dict(prompt="Q", choices=["A", "B"], correct=0, explanation="A")),
            dict(id="b", title="B", duration=14, steps=steps(0, 3, 6, 9, 12),
                 scene=dict(type="paper", paper="#cc5544", **second)),
        ]
    if kind != "scene-3d":
        raise ValueError(kind)

    def part(key, y, shift, shape, size):
        return dict(id=key, name="部件 " + key.upper(), description=shape,
                    center=[0, y, 0], explode=[0, shift, 0],
                    pieces=[dict(shape=shape, size=size, color="#dd8855")])

    common = dict(title="T", task="Q", unit="u", note="N")
    base = part("c", -2, -1, "box", [4, 2, 4])
    base["pieces"].append(dict(shape="box", size=[1, 1, .1], center=[0, 0, 2],
                               rotate=[0, 0, 45], color="#ffffff"))
    return [
        dict(common, id="view", theme="studio", grade="G", view=dict(yaw=24, pitch=15),
             parts=[first, part("b", 0, 0, "cylinder", [2, 2]), base]),
        dict(common, id="pick", parts=[part("a", 1, 1, "cone", [2, 2]),
                                      part("b", -1, -1, "cylinder", [1, 2])],
             questions=[second, dict(prompt="Q", answer="a", hint="H", explanation="A")]),
    ]


class Builder(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)

    def build(self, kind, recipe, name="作品.html", error=None):
        source = self.folder / "作品.json"
        target = self.folder / name
        raw = recipe if isinstance(recipe, str) else json.dumps(recipe, ensure_ascii=False)
        source.write_text(raw, encoding="utf-8-sig")
        result = subprocess.run(
            [sys.executable, "-B", "-X", "utf8", str(skill(kind) / "scripts/build.py"),
             str(source), str(target)], cwd=self.folder, encoding="utf-8",
            capture_output=True, timeout=15)
        if error is None:
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertTrue(target.is_file())
        else:
            self.assertNotEqual(result.returncode, 0)
            self.assertIn(error, result.stderr)
            self.assertNotIn("Traceback", result.stderr)
        return target


class SpatialBuildTests(Builder):
    def test_guide_fragments_compile_offline_and_deterministically(self):
        for kind, minimum in (("animation", 2), ("scene-3d", 2)):
            works = samples(kind)
            self.assertGreaterEqual(len(works), minimum)
            for index, work in enumerate(works):
                with self.subTest(kind=kind, index=index):
                    name = f"{kind}{index}.html"
                    page = self.build(kind, work, name)
                    copy = self.build(kind, work, "nested/" + name)
                    self.assertEqual(page.read_bytes(), copy.read_bytes())
                    markup = page.read_text(encoding="utf-8")
                    self.assertIn("default-src 'none'", markup)
                    self.assertIn("connect-src 'none'", markup)
                    self.assertNotRegex(markup, r'<(?:iframe|script|img)\b[^>]*\bsrc=')
                    script, = re.findall(r"<script>(.*?)</script>", markup, re.S)
                    digest = base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
                    self.assertIn(f"script-src 'sha256-{digest}'", markup)
                    self.build(kind, {**work, "title": "改稿"}, name, error="拒绝覆盖")
                    self.assertEqual(page.read_bytes(), copy.read_bytes())

    def test_titles_and_captions_are_not_executable(self):
        for kind in ("animation", "scene-3d"):
            work = samples(kind)[0]
            work["title"] = '</title><script>alert(1)</script>'
            attack = '</script><script>void(0)</script>{script}'
            if kind == "animation":
                work["steps"][0]["caption"] = attack
            else:
                work["parts"][0]["name"] = "<img onerror=alert(1)>"
                work["parts"][0]["description"] = attack
                work["questions"] = [dict(prompt=attack, answer=work["parts"][0]["id"],
                                          hint=attack, explanation=attack)]
            markup = self.build(kind, work, kind + ".html").read_text(encoding="utf-8")
            self.assertNotIn(attack, markup)
            self.assertIn('&lt;/title&gt;&lt;script&gt;', markup)
            data = re.search(r'<script type="application/json"[^>]*>(.*?)</script>', markup, re.S)
            self.assertEqual(json.loads(data[1]), work)

    def test_questions_validate_part_ids_and_feedback_before_writing(self):
        model = samples("scene-3d")[1]
        item = model["questions"][0]
        for questions, error in [
            (None, "questions"), ([], "questions"), ([item] * 25, "questions"),
            ([False], "questions[0]"), ([{**item, "other": "?"}], "无法识别字段"),
            ([{**item, "answer": item["answer"].upper()}], "已有部件"),
            ([{**item, "answer": model["parts"][0]["name"]}], "已有部件"),
            ([{**item, "answer": [item["answer"]]}], "answer"),
            ([{**item, "prompt": " "}], "prompt"), ([{**item, "hint": None}], "hint"),
            ([item, {**item, "explanation": "太" * 241}], "questions[1].explanation"),
        ]:
            with self.subTest(error=error):
                source = {**model, "questions": questions}
                self.assertFalse(self.build("scene-3d", source, error=error).exists())
        for key in item:
            with self.subTest(missing=key):
                incomplete = {k: v for k, v in item.items() if k != key}
                source = {**model, "questions": [incomplete]}
                self.assertFalse(self.build("scene-3d", source, error=key).exists())

    def test_invalid_work_cannot_create_a_partial_file(self):
        timeline, paper = samples("animation")[:2]
        model = samples("scene-3d")[0]
        bad_paper = {**paper["scene"], "curve": [[100, 30, 100, 250, 1, 300]]}
        bad_choices = {**timeline["question"], "correct": True}
        bad_shape = {"shape": "box", "size": [2, 0, 1], "color": "#aaaaaa"}
        first, second = model["parts"][:2]
        for kind, data, reason in [
            ("animation", '{"id":"one","id":"two"}', "重复"),
            # Non-finite JSON is rejected by the parser before field-level checks.
            ("animation", {**timeline, "duration": float("nan")}, "NaN"),
            ("animation", {**timeline, "duration": 0}, "duration"),
            ("scene-3d", {**model, "view": {"yaw": float("nan")}}, "NaN"),
            ("scene-3d", {**model, "view": {"yaw": 361}}, "yaw"),
            ("animation", {**timeline, "steps": timeline["steps"][::-1]}, "第一步"),
            ("animation", {**timeline, "question": bad_choices}, "correct"),
            ("animation", {**paper, "scene": bad_paper}, "轮廓终点"),
            ("animation", {**paper, "steps": paper["steps"][:-1]}, "5 步"),
            ("scene-3d", {**model, "parts": [first, first]}, "唯一"),
            ("scene-3d", {**model, "view": {"pitch": 95}}, "pitch"),
            ("scene-3d", {**model, "parts": [{**first, "pieces": [bad_shape]}, second]}, "size"),
            ("scene-3d", {**model, "parts": [first, {**second, "explode": first["explode"]}]}, "拆开"),
            ("scene-3d", {**model, "parts": [first, {**second, "center": [0, 1]}]}, "center"),
            ("scene-3d", {**model, "theme": "external"}, "theme"),
        ]:
            with self.subTest(kind=kind, reason=reason):
                self.assertFalse(self.build(kind, data, error=reason).exists())


@unittest.skipUnless(os.getenv("TEST_COURSEFORGE") == "1",
                     "浏览器试读需 Playwright、Chrome 和 WebKit")
class SpatialBrowserTests(Builder):
    @classmethod
    def setUpClass(cls):
        from playwright.sync_api import sync_playwright
        pw = sync_playwright().start()
        cls.addClassCleanup(pw.stop)
        chrome = pw.chromium.launch(channel="chrome")
        cls.addClassCleanup(chrome.close)
        webkit = pw.webkit.launch()
        cls.addClassCleanup(webkit.close)
        cls.engines = (chrome, webkit)

    def visit(self, kind, work, exercise, force_2d=False):
        source = self.build(kind, work, work["id"] + ("-flat" if force_2d else "") + ".html")
        for engine in self.engines:
            for width, height in ((1150, 740), (320, 600)):
                with self.subTest(engine=engine.browser_type.name, width=width,
                                  work=work["id"], force_2d=force_2d):
                    errors = []
                    page = engine.new_page(
                        offline=True, has_touch=True, reduced_motion="reduce",
                        viewport={"width": width, "height": height})
                    try:
                        page.set_default_timeout(5000)
                        page.on("pageerror", lambda error: errors.append(str(error)))
                        page.on("console", lambda msg: errors.append(msg.text)
                                if msg.type == "error" else None)
                        page.on("request", lambda req: errors.append(req.url)
                                if req.url.startswith(("http:", "https:")) else None)
                        if force_2d:
                            page.add_init_script("""
                            const get = HTMLCanvasElement.prototype.getContext;
                            HTMLCanvasElement.prototype.getContext = function(type,...args) {
                                return type.startsWith('webgl') ? null : get.call(this,type,...args);
                            };
                            """)
                        page.goto(source.as_uri())
                        exercise(page, page.tap if width == 320 else page.click)
                        self.assertFalse(page.evaluate("document.documentElement.scrollWidth > innerWidth"))
                        self.assertEqual(errors, [])
                    finally:
                        page.close()

    def test_motion_rebuilds_from_absolute_time(self):
        def exercise(page, choose):
            seek = page.locator("#seek")

            def frame(time):
                seek.evaluate("(el,t)=>{el.value=t;el.dispatchEvent(new Event('input'));}", time)
                return page.inner_html("#art"), page.inner_text("#caption")

            start = frame(0)
            middle = frame(3)
            self.assertNotEqual(start, middle)
            seek.press("End")
            self.assertEqual(page.inner_text("#state"), "重播")
            choose("#play")
            # Poll the playback control; wait_for_function would need unsafe-eval.
            for _ in range(40):
                if float(seek.input_value()) > .04:
                    break
                page.wait_for_timeout(25)
            self.assertGreater(float(seek.input_value()), .04)
            choose("#play")
            self.assertEqual(page.inner_text("#state"), "播放")
            held = seek.input_value()
            page.wait_for_timeout(90)
            self.assertEqual(held, seek.input_value())
            self.assertLess(float(held), 3)
            self.assertEqual(frame(3), middle)
            frame(6)
            self.assertEqual(frame(3), middle)
            choose("#home")
            choose("#next")
            self.assertNotEqual(page.inner_text("#caption"), start[1])
            choose("#prev")
            self.assertEqual((page.inner_html("#art"), page.inner_text("#caption")), start)
            if page.is_visible("#quiz"):
                choose("#answers button:last-child")
                self.assertIn("再想", page.inner_text("#feedback"))
                choose("#answers button:first-child")
                self.assertIn("答对", page.inner_text("#feedback"))
            else:
                cut = frame(7)
                frame(13)
                self.assertEqual(cut, frame(7))
                self.assertIn('id="seam"', cut[0])
            choose("#play")
            page.evaluate("window.dispatchEvent(new Event('pagehide'))")
            self.assertEqual(page.inner_text("#state"), "播放")

        for work in samples("animation"):
            self.visit("animation", work, exercise)

    def test_model_keeps_dimensions_and_selection_across_views(self):
        def exercise(page, choose):
            self.assertFalse(page.is_visible("#quiz"))
            self.assertEqual(page.inner_text("#task"), model["task"])
            self.assertEqual(page.inner_text("#num"), "1 / 3")
            def marker():
                return page.locator("#anchor").evaluate(
                    "n=>[Number(n.getAttribute('cx')),Number(n.getAttribute('cy'))]")

            stage = page.locator("#stage")
            start = marker()
            box = stage.bounding_box()
            stage.click(position={"x": box["width"] / 2, "y": box["height"] / 2})
            self.assertEqual(page.inner_text("#current"), model["parts"][1]["name"])
            size = page.inner_text("#dimensions")
            self.assertIn("半径 2", size)
            choose("#right")
            stage.press("ArrowUp")
            self.assertEqual(size, page.inner_text("#dimensions"))
            choose("#parts button:last-child")
            base = marker()
            choose("#explode")
            self.assertEqual(page.inner_text("#verb"), "合起来")
            self.assertNotEqual(marker(), base)
            choose("#plus")
            self.assertEqual(page.inner_text("#zoom"), "115%")
            split = marker()
            if page.is_visible("#gl"):
                choose("#mode")
                self.assertEqual(split, marker())
            self.assertTrue(page.is_visible("#flat"))
            self.assertEqual(page.inner_text("#current"), model["parts"][2]["name"])
            self.assertEqual(page.inner_text("#verb"), "合起来")
            choose("#reset")
            self.assertEqual(marker(), start)
            self.assertEqual(page.inner_text("#verb"), "拆开看")
            self.assertEqual(page.inner_text("#zoom"), "100%")
            self.assertEqual(page.inner_text("#current"), model["parts"][0]["name"])

        model = samples("scene-3d")[0]
        self.visit("scene-3d", model, exercise)
        self.visit("scene-3d", model, exercise, force_2d=True)

    def test_questions_accept_only_deliberate_model_or_list_picks(self):
        model = samples("scene-3d")[1]
        first, second = model["questions"]

        def exercise(page, choose):
            advance = page.locator("#advance")
            stage = page.locator("#stage")
            self.assertTrue(page.is_visible("#quiz"))
            self.assertEqual(page.inner_text("#task"), model["task"])
            self.assertEqual(page.inner_text("#question"), first["prompt"])
            self.assertTrue(advance.is_disabled())
            choose("#explode")
            self.assertEqual(page.get_attribute("#feedback", "data-mark"), "idle")
            choose("#parts button:first-child")
            self.assertIn(first["hint"], page.inner_text("#feedback"))
            self.assertTrue(advance.is_disabled())
            # Pick the lower cylinder on the drawing, using the same projection
            # a learner sees. Switch renderers before answering if available.
            box = stage.bounding_box()
            pos = {"x": box["width"] / 2, "y": box["height"] * .70}
            if page.viewport_size["width"] == 320:
                stage.tap(position=pos)
            else:
                stage.click(position=pos)
            self.assertTrue(advance.is_enabled())
            self.assertIn(first["explanation"], page.inner_text("#feedback"))
            if page.is_visible("#gl"):
                choose("#mode")
            self.assertTrue(page.is_visible("#flat"))
            choose("#reset")
            self.assertTrue(advance.is_enabled())
            self.assertEqual(page.inner_text("#current"), model["parts"][0]["name"])
            choose("#advance")
            self.assertEqual(page.inner_text("#question"), second["prompt"])
            self.assertTrue(advance.is_disabled())
            stage.press("Home")
            self.assertEqual(page.get_attribute("#feedback", "data-mark"), "idle")
            choose("#parts button:last-child")
            self.assertIn(second["hint"], page.inner_text("#feedback"))
            page.locator("#parts button:first-child").press("Enter")
            self.assertIn(second["explanation"], page.inner_text("#feedback"))
            self.assertEqual(page.locator("#track .solved").count(), 2)
            self.assertEqual(advance.inner_text(), "再来一次")
            choose("#parts button:last-child")
            self.assertIn(second["explanation"], page.inner_text("#feedback"))
            choose("#explode")
            choose("#advance")
            self.assertEqual(page.inner_text("#verb"), "拆开看")
            self.assertEqual(page.inner_text("#question"), first["prompt"])
            self.assertEqual(page.locator("#track .solved").count(), 0)
            self.assertTrue(advance.is_disabled())

        self.visit("scene-3d", model, exercise)
        self.visit("scene-3d", model, exercise, force_2d=True)


if __name__ == "__main__":
    unittest.main()
