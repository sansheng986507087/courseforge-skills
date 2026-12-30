"""Build temporary inputs from public field fragments. Set TEST_COURSEFORGE=1 for Playwright."""
import base64
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

PLUGINS = Path(__file__).resolve().parents[1] / "plugins"


def kit(name):
    slug = "courseforge-" + name
    return PLUGINS / slug / "skills" / slug


def examples(name):
    source = (kit(name) / "references/authoring.md").read_text(encoding="utf-8")
    parts = [json.loads(s) for s in re.findall(r"\x60{3}json\n(.*?)\n\x60{3}", source, re.S)]
    if name == "courseware":
        return [dict(part, id=part["model"], title="T", lead="Q") for part in parts]
    if name == "game":
        row, settings = parts
        return [
            dict(id="a", title="T", lead="Q", theme="mosaic", win="W",
                 levels=[row, dict(target=8, pieces=[3, 2, 5, 4])]),
            dict(settings, id="b", title="T", grade="G", levels=[[1, 2, 3, 3], [4, 4, 1, 2]]),
        ]
    raise ValueError(name)


class KitCase(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.temp = Path(temp.name)

    def compile(self, name, data, output="实验.html", error=None):
        source = self.temp / "原稿.json"
        source.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        page = self.temp / output
        outcome = subprocess.run(
            [sys.executable, "-B", "-X", "utf8", str(kit(name) / "scripts/build.py"),
             str(source), str(page)],
            cwd=self.temp, capture_output=True, encoding="utf-8", timeout=15,
        )
        if error is None:
            self.assertEqual(outcome.returncode, 0, outcome.stderr)
            self.assertTrue(page.exists())
        else:
            self.assertNotEqual(outcome.returncode, 0)
            self.assertIn(error, outcome.stderr)
            self.assertNotIn("Traceback", outcome.stderr)
        return page


class BuildCase(KitCase):
    def test_reproducible_offline_docs(self):
        for name, count in [("game", 2), ("courseware", 2)]:
            samples = examples(name)
            self.assertGreaterEqual(len(samples), count)
            for i, data in enumerate(samples):
                with self.subTest(name=name, example=i):
                    page = self.compile(name, data, f"{name}-{i}.html")
                    copy = self.compile(name, data, f"copy-{name}-{i}.html")
                    self.assertEqual(page.read_bytes(), copy.read_bytes())
                    source = page.read_text(encoding="utf-8")
                    self.assertIn("default-src 'none'", source)
                    self.assertIn("connect-src 'none'", source)
                    self.assertNotRegex(source, r'<(?:script|iframe|img)\b[^>]*\bsrc=')
                    script, = re.findall(r"<script>(.*?)</script>", source, re.S)
                    digest = base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
                    self.assertIn("script-src 'sha256-" + digest + "'", source)
                    self.compile(name, {**data, "title": "新版"}, page.name, error="目标已存在")
                    self.assertEqual(page.read_bytes(), copy.read_bytes())

    def test_content_is_data(self):
        for name in ("game", "courseware"):
            data = examples(name)[0]
            data["title"] = "</title><script>"
            data["lead"] = "</script><script>alert(1)</script>{{CODE}}"
            source = self.compile(name, data, name + ".html").read_text(encoding="utf-8")
            self.assertIn("&lt;/title&gt;&lt;script&gt;", source)
            self.assertNotIn(data["lead"], source)
            payload = re.search(r'application/json">(.*?)</script>', source)[1]
            self.assertEqual(json.loads(payload)["lead"], data["lead"])

    def test_calculation_guardrails(self):
        hand = examples("game")[1]
        for patch, why in ((dict(levels=[[1, 1, 1, 1]]), "无解"),
                           (dict(levels=[[True, 2, 3, 3]]), "四个"),
                           (dict(levels=[[1, 2, 3]]), "四个"), (dict(target=0), "target"),
                           (dict(target=2.5), "target"), (dict(practice="false"), "practice")):
            with self.subTest(patch=patch):
                self.assertFalse(self.compile("game", {**hand, **patch}, error=why).exists())

    def test_invalid_manuscripts_leave_no_output(self):
        walk, shape = examples("courseware")[:2]
        game = examples("game")[0]
        for data, patch, error in [
            (shape, {"model": "../x"}, "model"),
            (shape, {"ranges": {**shape["ranges"], "shift": [0, 2, 4]}}, "最大偏移"),
            (walk, {"ranges": {**walk["ranges"], "stride": [1, 3, False]}}, "stride"),
            (walk, {"ranges": {**walk["ranges"], "count": [2, 6, 4]}}, "count"),
            (game, {"levels": [{"target": 6, "pieces": [4, 3]}]}, "无解"),
            (game, {"levels": [{"target": 6, "pieces": [True, 5]}]}, "pieces"),
            (game, {"theme": "../x"}, "theme"),
            (game, {"levels": []}, "levels"),
            (game, {"id": "x x"}, "id"),
        ]:
            with self.subTest(patch=patch):
                name = "game" if data is game else "courseware"
                page = self.compile(name, {**data, **patch}, error=error)
                self.assertFalse(page.exists())


@unittest.skipUnless(os.getenv("TEST_COURSEFORGE") == "1", "按需启用浏览器实测")
class InteractionTest(KitCase):
    def setUp(self):
        from playwright.sync_api import sync_playwright

        super().setUp()
        playwright = sync_playwright().start()
        self.addCleanup(playwright.stop)
        self.engines = [
            playwright.chromium.launch(channel="chrome"),
            playwright.webkit.launch(),
        ]
        for engine in self.engines:
            self.addCleanup(engine.close)

    def check_work(self, name, data, exercise, sizes=((False, 1200, 760), (True, 360, 700))):
        page_path = self.compile(name, data, data["id"] + ".html")
        for engine in self.engines:
            for mobile, width, height in sizes:
                with self.subTest(engine=engine.browser_type.name, width=width, topic=data["id"]):
                    errors = []
                    page = engine.new_page(
                        offline=True, reduced_motion="reduce", has_touch=mobile, is_mobile=mobile,
                        viewport={"width": width, "height": height},
                    )
                    try:
                        page.set_default_timeout(4000)
                        page.on("pageerror", lambda error: errors.append(str(error)))
                        page.on("console", lambda item: errors.append(item.text) if item.type == "error" else None)
                        page.on("request", lambda request: errors.append(request.url)
                                if request.url.startswith(("http:", "https:")) else None)
                        page.goto(page_path.as_uri())
                        exercise(page, page.tap if mobile else page.click)
                        self.assertFalse(page.evaluate("document.documentElement.scrollWidth > innerWidth"))
                        self.assertFalse(errors, errors)
                    finally:
                        page.close()

    def test_calculation_uses_the_configured_target(self):
        def play(page, tap):
            self.assertEqual(page.inner_text("h1 b"), "18")
            tap("#hint")
            self.assertIn("试", page.inner_text("#msg"))
            def take(op):
                tap("#cards button:nth-child(1)")
                tap(f'#ops [data-op="{op}"]')
                tap("#cards button:nth-child(2)")
            take("+")
            tap("#undo")
            self.assertEqual(page.locator("#cards button").count(), 4)
            take("+")
            take("+")
            take("×")
            self.assertEqual(page.inner_text("#count"), "已拼成 1 题")
            self.assertEqual(page.inner_text("#cards button"), "18")
            tap("#undo")
            take("×")
            self.assertEqual(page.inner_text("#count"), "已拼成 1 题")
            tap("#next")
            self.assertEqual(page.inner_text("#round"), "第 2 题")
        self.check_work("game", examples("game")[1], play)

    def test_models_and_game(self):
        walk, shape = examples("courseware")[:2]
        game = examples("game")[0]

        def path(page, tap):
            self.assertEqual(page.inner_text("#value"), "12")
            tap("#save")
            page.press("#count", "End")
            self.assertEqual(page.inner_text("#value"), "24")
            self.assertIn("12 m", page.inner_text("#previous"))
            tap("#run")
            self.assertIn("走完 8 段", page.inner_text("#explanation"))
            tap("#reset")
            self.assertEqual(page.inner_text("#value"), "12")
            self.assertFalse(page.is_visible(".compare"))

        def lab(page, tap):
            self.assertEqual(page.inner_text("#value"), "18")
            tap("#save")
            page.press("#shift", "End")
            self.assertEqual(page.inner_text("#diff"), "面积不变")
            tap("#run")
            self.assertIn("平移 6 cm", page.inner_text("#explanation"))
            page.press("#height", "End")
            self.assertIn("增加 12", page.inner_text("#diff"))
            self.assertIn("18 cm²", page.inner_text("#previous"))
            page.press("#shift", "Home")
            self.assertTrue(page.is_disabled("#run"))
            tap("#clear")
            self.assertFalse(page.is_visible(".compare"))
            tap("#reset")
            self.assertEqual(page.input_value("#shift"), "2")

        def challenge(page, tap):
            piece = ".piece:nth-child"
            page.drag_and_drop(piece + "(2)", "h1")
            self.assertEqual(page.locator("#joined .tile").count(), 0)
            page.drag_and_drop(piece + "(2)", "#goal")
            self.assertEqual(page.locator("#joined .tile").count(), 1)
            tap("#undo")
            for i in (1, 3, 4):
                page.press(piece + f"({i})", "Enter")
            self.assertEqual(page.inner_text("#sum"), "2 + 2 + 2 = 6")
            tap("#reset")
            tap(piece + "(1)")
            tap(piece + "(2)")
            self.assertEqual(page.inner_text("#sum"), "2 + 4 = 6")
            tap("#next")
            tap(piece + "(3)")
            tap(piece + "(4)")
            self.assertIn("长了 1 格", page.inner_text("#feedback"))
            tap(piece + "(1)")
            self.assertEqual(page.locator("#record span").count(), 2)
            tap("#next")
            self.assertEqual(page.inner_text("#target"), "6")
            self.assertFalse(page.is_visible("#record"))

        self.check_work("courseware", walk, path)
        self.check_work("courseware", shape, lab)
        self.check_work("game", game, challenge)

        # On a short phone the result rows move the replay button under
        # the finger. A compatibility click must not replay automatically.
        def short_phone(page, tap):
            for index in range(3):
                if index:
                    tap("#next")
                for piece in (1, 2, 4):
                    tap(f".piece:nth-child({piece})")
                self.assertEqual(page.inner_text("#sum"), "3 + 2 + 1 = 6")
            self.assertTrue(page.is_visible("#record"))
            tap("#next")
            self.assertFalse(page.is_visible("#record"))

        river = {**game, "id": "river-test", "theme": "river",
                 "levels": [{"target": 6, "pieces": [3, 2, 2, 1]}] * 3}
        self.check_work("game", river, short_phone, ((True, 320, 568),))


if __name__ == "__main__":
    unittest.main()
