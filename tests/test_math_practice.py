"""Use generated linear expressions to exercise the optional practice and review UI."""
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

SKILL = Path(__file__).resolve().parents[1] / "plugins/courseforge-math-tutor/skills/courseforge-math-tutor"
spec = importlib.util.spec_from_file_location("practice_build", SKILL / "scripts/build.py")
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)


class GuidedEquations(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.source = Path(root.name) / "source.json"

    def render(self, *items):
        cases = [dict(id=f"r{i}", kind="linear", tab=str(i), a=a, b=b, c=c, practice=flag)
                 for i, (a, b, c, flag) in enumerate(items)]
        self.source.write_text(json.dumps(dict(id="w", title="T", lessons=cases)), encoding="utf8")
        model = build.compile_work(self.source, check=True)
        self.assertEqual(model, build.compile_work(self.source))
        return build.render(model)

    def test_practice_is_optional_and_only_relevant_code_is_bound(self):
        ordinary = self.render((1, 0, 2, False))
        self.assertNotIn('id="drill"', ordinary)
        self.assertNotIn("function parseStep", ordinary)
        self.assertIn('id="drill"', self.render((-2, 0, 1, True)))
        for item in [(1, 0, 0, True), (2, 4, 3, None), (1, 1, 2, 1), (2, 0, 1, "true")]:
            with self.subTest(item=item), self.assertRaisesRegex(ValueError, "分步练习|practice"):
                self.render(item)

    @unittest.skipUnless(shutil.which("node"), "Node.js required")
    def test_readable_exact_notation_and_bounded_grammar(self):
        js = (SKILL / "assets/practice.js").read_text(encoding="utf8").split("const drill=")[0]
        script = js + r"""
const assert=require("node:assert/strict");
for (const [input,coef,num,den] of [
  ["－２Ｘ＝５", -2, 5, 1], ["ｘ＝４／（－０．５）", 1, -8, 1], ["−x = .3", -1, 3, 10],
  [" +.25 ", 1, 1, 4], ["x = 0.1 + 0.2", 1, 3, 10],
  ["-2 ÷ (-3) = x", 1, 2, 3], ["2*x = -2 - 4", 2, -6, 1],
  ["x = (-8) / 4", 1, 4, -2], ["x = 2 × 4", 1, 8, 1]
]){
  const parsed=parseStep(input,coef);
  assert.equal(parsed.coefficient,coef,input);
  assert.equal(parsed.compare(num,den),0,input);
}
assert.equal(parseStep('x=0.333333',1).compare(1,3),-1);
for (const input of ['','x=1 5','x=1/0','x=3/0.0','x=2=2','x=x','x=2**3','x=2/3/4',
   'x=2²','x=2⁺³','x=3₀',
   '0x=0','x=Infinity','x=1e2','x=9999999','x=(2+3)','x='+'0'.repeat(44),'x=1,2','x=1+2+3']){
  assert.ok(parseStep(input,1).invalid,input);
}
"""
        subprocess.run(["node", "-"], input=script, text=True, check=True, timeout=7)

    @unittest.skipUnless(os.getenv("TEST_COURSEFORGE") == "1", "Chrome and Playwright required")
    def test_first_equation_layout_after_leaving_practice(self):
        from playwright.sync_api import sync_playwright
        html = self.source.with_suffix(".html")
        html.write_text(self.render((2, 0, 44, True), (9, -123, 456, True),
                                    (23, 444, 999, False)), encoding="utf8")
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chrome")
            page = browser.new_page(offline=True, viewport={"width": 360, "height": 760})
            page.goto(html.as_uri())

            def check_equation():
                boxes = page.locator("#canvas [data-piece]").evaluate_all(
                    "nodes => nodes.map(node => node.getBoundingClientRect().toJSON())")
                self.assertEqual(len(boxes), 4)
                for left, right in zip(boxes, boxes[1:]):
                    self.assertGreater(left["width"], 0)
                    self.assertLess(left["right"], right["left"])

            tabs = page.locator("#switch button")
            tabs.nth(2).click()
            check_equation()
            tabs.nth(0).click()
            tabs.nth(1).click()
            page.click("#watchLesson")
            check_equation()
            browser.close()

    @unittest.skipUnless(os.getenv("TEST_COURSEFORGE") == "1", "Chrome and Playwright required")
    def test_signed_variations_first_error_replay_retry_and_mixed_lessons(self):
        from playwright.sync_api import sync_playwright
        html = self.source.with_suffix(".html")
        html.write_text(self.render((2, -1, 9, True), (-4, 0, 2, True),
                                    (1, 4, 3, True), (1, 0, 6, False)), encoding="utf8")
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chrome")
            page = browser.new_page(offline=True, viewport={"width": 360, "height": 760})
            page.set_default_timeout(4400)
            errors = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.goto(html.as_uri())

            def submit(value):
                page.fill("#entry", value)
                page.press("#entry", "Enter")
                return page.inner_text("#reply")

            page.click("#tryError")
            self.assertIn("符号", page.inner_text("#reply"))
            self.assertIn("0", page.inner_text("#mistakes"))
            self.assertIn("等式成立", submit("x=5"))
            self.assertIn("除数", submit("x=1/0"))
            self.assertIn("写法", submit("x=2²"))
            self.assertIn("0", page.inner_text("#mistakes"))
            self.assertIn("符号", submit("2x=8"))
            self.assertIn("1", page.inner_text("#mistakes"))
            self.assertIn(">", page.text_content("#expression"))
            page.click("#watchStep")
            page.wait_for_function("()=>playing&&step===1")
            # Pausing and moving the playhead within the reviewed step must keep its stop point.
            page.click("#play")
            page.press("#seek", "ArrowRight")
            page.click("#play")
            end = page.evaluate("lesson.play[1].start + lesson.play[1].dur")
            seek = page.locator("#seek")
            box = seek.bounding_box()
            position = (end - .75) / float(seek.get_attribute("max"))
            seek.click(position={"x": 8.5 + position * (box["width"] - 17), "y": box["height"] / 2})
            page.wait_for_function("()=>!playing")
            self.assertEqual(page.evaluate("step"), 1)
            self.assertAlmostEqual(page.evaluate("at"), end)
            page.click("#returnPractice")
            page.click("#watchStep")
            self.assertIn("本步讲完会暂停", page.inner_text("#returnPractice"))
            page.locator("#chapters button").last.click()
            self.assertNotIn("本步讲完会暂停", page.inner_text("#returnPractice"))
            page.click("#returnPractice")
            self.assertFalse(page.evaluate("playing"))
            self.assertEqual(page.input_value("#entry"), "2x=8")
            self.assertIn("10", submit("2x=9+1"))
            self.assertEqual(page.locator("#panLeft text").all_text_contents(), ["x", "x"])
            self.assertEqual(page.locator("#panRight text").all_text_contents(), ["10"])
            self.assertIn("x 的值", page.inner_text("#instruction"))
            self.assertIn("忘记", submit("x=10"))
            self.assertIn("5", submit("x=10/2"))
            page.click("#verify")
            page.click("#nextTask")
            self.assertIn("符号", submit("x=1/2"))
            self.assertIn("1/2", submit("x=-0.5"))
            page.click("#verify")
            page.click("#nextTask")
            submit("x=-1")
            page.click("#verify")
            page.locator("#switch button").last.click()
            self.assertTrue(page.is_visible("#answers"))
            self.assertFalse(page.is_visible("#returnPractice"))
            page.reload()
            page.click("#mistakes")
            self.assertEqual(page.locator("#retries button").count(), 2)
            self.assertIn("2x=8", page.inner_text("#retries"))
            self.assertNotIn("x=10", page.inner_text("#retries"))
            page.locator("#retries button").first.click()
            submit("10")
            submit("5")
            page.click("#verify")
            self.assertIn("1", page.inner_text("#mistakes"))
            self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"), 360)
            self.assertEqual(errors, [])
            browser.close()
