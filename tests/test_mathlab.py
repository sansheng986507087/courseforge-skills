"""Exercise the optional maths lab from the public compiler and an offline browser."""
import base64
from copy import deepcopy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

SKILL = Path(__file__).resolve().parents[1] / "plugins/courseforge-courseware/skills/courseforge-courseware"
SCRIPT = SKILL / "scripts/build.py"
spec = importlib.util.spec_from_file_location("math_board", SCRIPT)
compiler = importlib.util.module_from_spec(spec)
spec.loader.exec_module(compiler)


def manuscript():
    return dict(model="mathlab", id="t", title="T", grade="G", lead="L",
                labs=dict(linear=dict(slope=1, intercept=1, targetSlope=-1.5),
                          bisector=dict(a=[-3, -1], b=[2, 0], offset=0),
                          numberline=dict(start=-3, delta=5)))


class MathValidation(unittest.TestCase):
    def test_public_compiler_and_hash(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "数学 试讲.html"
            source = path.with_suffix(".json")
            source.write_text(json.dumps(manuscript()), encoding="utf-8")
            subprocess.run([sys.executable, "-IB", SCRIPT, source, path], check=True, capture_output=True)
            html = path.read_text(encoding="utf-8")
        script, = re.findall("<script>(.*?)</script>", html, re.S)
        digest = base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
        self.assertIn("script-src 'sha256-" + digest + "'", html)
        self.assertNotIn("unsafe-eval", html)
        self.assertIn("JSXGraph 1.14.4", html)
        self.assertIn("Permission is hereby granted", html)
        self.assertNotRegex(html, r"<(?:script|iframe|img)\b[^>]*\bsrc=")
        self.assertIn("connect-src 'none'", html)

    def test_each_lab_alone_and_escaped_titles(self):
        for name, lab in manuscript()["labs"].items():
            data = manuscript()
            data.update(title="</title><script>", lead="</script>{{CODE}}", labs={name: lab})
            html = compiler.render(data)
            self.assertIn("&lt;/title&gt;&lt;script&gt;", html)
            self.assertEqual(html.count("<script>"), 1)
            self.assertEqual(json.loads(re.search(r'id="work">(.*?)</script>', html)[1]), data)

    def test_check_can_skip_templates_and_rejects_invalid_parameters(self):
        correct = manuscript()
        with patch.object(Path, "read_text", side_effect=AssertionError("unexpected template read")):
            compiler.validate(correct)
            self.assertIn("一次函数", compiler.summary(correct))
        for lab, key, value in [
            ("linear", "slope", False), ("linear", "slope", 1.2), ("linear", "targetSlope", 1),
            ("linear", "intercept", 3), ("bisector", "b", [-3, -1]), ("bisector", "offset", 3.5),
            ("bisector", "a", [1, -3]), ("bisector", "a", [2]), ("numberline", "start", 1.5),
            ("numberline", "delta", 6), ("numberline", "url", "library.js")
        ]:
            with self.subTest(lab=lab, key=key, value=value), self.assertRaises(ValueError):
                data = deepcopy(correct)
                data["labs"][lab][key] = value
                compiler.validate(data)
        for labs in [{}, [], {"custom": {}}, {"linear": None}]:
            with self.assertRaises(ValueError):
                compiler.validate(dict(correct, labs=labs))


@unittest.skipUnless(os.getenv("TEST_COURSEFORGE") == "1", "需要 Playwright 和 Chrome")
class MathBoard(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from playwright.sync_api import sync_playwright
        pw = sync_playwright().start()
        cls.addClassCleanup(pw.stop)
        cls.browser = pw.chromium.launch(channel="chrome")
        cls.addClassCleanup(cls.browser.close)
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.path = Path(tmp.name) / "数学画板.html"
        cls.path.write_text(compiler.render(manuscript()), encoding="utf-8")

    def open_lesson(self, width):
        tab = self.browser.new_page(offline=True, has_touch=width < 680, viewport=dict(width=width, height=900))
        self.addCleanup(tab.close)
        tab.set_default_timeout(4500)
        issues = []
        tab.on("pageerror", lambda e: issues.append(str(e)))
        tab.on("request", lambda r: issues.append(r.url) if r.url.startswith("http") else None)
        tab.on("console", lambda m: issues.append(m.text) if m.type == "error" else None)
        self.addCleanup(self.assertEqual, issues, [])
        tab.goto(self.path.as_uri())
        tab.wait_for_selector("#handleB")
        return tab

    def test_drag_real_line_save_and_verify(self):
        tab = self.open_lesson(1280)
        live = tab.locator('#graph svg line[stroke="#007565"]')
        tab.click("#save")
        rect = tab.locator("#handleB").bounding_box()
        tab.mouse.move(rect["x"] + 21, rect["y"] + 21)
        tab.mouse.down()
        tab.mouse.move(rect["x"] + 21, rect["y"] + 390, steps=6)
        tab.mouse.up()
        self.assertEqual(tab.input_value("#slope"), "-2")
        self.assertIn("B (2, −3)", tab.inner_text("#coordinates"))
        self.assertGreater(float(live.get_attribute("y2")), float(live.get_attribute("y1")))
        self.assertTrue(tab.locator('#graph svg line[stroke="#8189a9"]').is_visible())
        tab.click("#restore")
        self.assertEqual(tab.input_value("#slope"), "1")
        tab.click("#options button:nth-child(2)")
        tab.click("#verify")
        self.assertIn("猜对了", tab.inner_text("#answer"))
        self.assertEqual(tab.input_value("#slope"), "-1.5")
        tab.click("#reset")
        self.assertTrue(tab.locator("#record").is_hidden())
        tab.locator("#handleA").press("ArrowDown")
        self.assertEqual(tab.input_value("#intercept"), "0.5")

    def test_touch_sized_geometry_numberline_and_tabs(self):
        tab = self.open_lesson(360)
        tap = lambda selector: tab.locator(selector).tap()
        tap('[data-key="bisector"]')
        self.assertIn("PA = PB", tab.inner_text("#formula"))
        tap("#plus-shift")
        self.assertIn("PA > PB", tab.inner_text("#formula"))
        tap("#action")
        self.assertIn("PA = PB", tab.inner_text("#formula"))
        tap("#options button:nth-child(3)")
        tap("#verify")
        self.assertIn("猜对了", tab.inner_text("#answer"))
        tap('[data-key="numberline"]')
        self.assertIn("−3 + 5 = 2", tab.inner_text("#formula"))
        tap("#minus-start")
        self.assertIn("终点 1", tab.inner_text("#coordinates"))
        tap("#action")
        tap('[data-key="linear"]')
        self.assertEqual(tab.input_value("#slope"), "1")
        tap('[data-key="numberline"]')
        self.assertEqual(tab.input_value("#start"), "-4")
        self.assertIn("逐格演示", tab.inner_text("#action"))
        self.assertLessEqual(tab.evaluate("document.body.scrollWidth"), 360)


if __name__ == "__main__":
    unittest.main()
