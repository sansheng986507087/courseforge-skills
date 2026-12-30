"""Check lever states and timeline independently of the page."""
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import wave
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
SKILL = ROOT / "plugins/courseforge-courseware/skills/courseforge-courseware"
STORY = dict(model="leverlab", id="t", title="T", grade="G", lead="L",
             baseCount=2, baseDistance=2, addCount=1)
spec = importlib.util.spec_from_file_location("leverlab", SKILL / "scripts/leverlab.py")
lever = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lever)


class LeverContract(unittest.TestCase):
    def test_preflight_and_new_question(self):
        sample = dict(STORY, baseCount=1, baseDistance=2)
        with patch.object(Path, "read_text", side_effect=AssertionError("template loaded")):
            self.assertIn("第 4 格", lever.summary(sample))
            score = lever.plan(sample)
        self.assertEqual([step["state"] for step in score["play"]],
                         [[1, 2, 1, 2], [2, 2, 1, 2], [2, 2, 1, 4], [2, 2, 1, 4]])
        self.assertNotIn("audio", score)
        for step in score["play"]:
            self.assertTrue(set(step["targets"]) <= score["doc"].keys())

    def test_mirrored_states_and_annotations(self):
        for count in range(1, 5):
            for distance in range(1, 6):
                for delta in range(1, 6-count):
                    target, rem = divmod((count+delta)*distance, count)
                    if rem or target > 5:
                        continue
                    spec = dict(STORY, baseCount=count, baseDistance=distance, addCount=delta)
                    left = lever.plan(spec)["play"]
                    right = lever.plan(dict(spec, addSide="right"))["play"]
                    for a, b in zip(left, right):
                        self.assertEqual(a["state"][2:] + a["state"][:2], b["state"])
                    self.assertEqual(right[2]["state"][1], target)
                    self.assertEqual(right[1]["targets"], ["right", "beam"])
                    self.assertEqual(right[2]["targets"], ["left", "beam"])

    def test_limits_and_unsolvable_cases(self):
        for change in [dict(baseCount=True), dict(baseDistance=0), dict(baseCount=5),
                       dict(addCount=0), dict(baseDistance=3), dict(baseDistance=4),
                       dict(narration=[{}]), dict(grade=""), dict(units="kg"), dict(addSide="A")]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                lever.validate({**STORY, **change})

    def test_local_tracks_and_word_cues(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)
            text = "🌿请看。"
            with wave.open(str(path / "sample.wav"), "wb") as wav:
                wav.setparams((1, 2, 8000, 0, "NONE", "not compressed"))
                wav.writeframes(bytes(32000))
            track = dict(text=text, duration=2000, words=[dict(ms=100, text="请"), dict(ms=780, text="看")])
            (path / "sample.json").write_text(json.dumps(track), encoding="utf-8")
            clips = [dict(step=k, text=text, source="sample", cue="看")
                     for k in ["pivot", "add", "slide", "compare"]]
            book = dict(STORY, narration=clips)
            score = lever.plan(book, path)
            self.assertTrue(score["audio"].startswith("data:audio/wav;base64,"))
            self.assertEqual(score["play"][2]["cue"], 780)
            self.assertEqual(score["play"][2]["marks"], [[100, 2], [780, 3]])
            self.assertEqual(score["total"], 4 * 2260)
            for change in [dict(source="../x"), dict(text="请看这边。"), dict(cue="动"), dict(source="a")]:
                with self.subTest(change=change), self.assertRaises(ValueError):
                    lever.plan(dict(book, narration=[{**clips[0], **change}, *clips[1:]]), path)
            track["words"][1]["ms"] = 90
            (path / "sample.json").write_text(json.dumps(track), encoding="utf-8")
            with self.assertRaises(ValueError):
                lever.plan(book, path)

    def test_cli_and_offline_packaging(self):
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder) / "lesson.html"
            source = output.with_suffix(".json")
            source.write_text(json.dumps(STORY), encoding="utf-8")
            subprocess.run([sys.executable, "-B", str(SKILL / "scripts/build.py"),
                            str(source), str(output)], check=True, capture_output=True)
            self.assertEqual(output.read_text(encoding="utf-8"), lever.render(STORY))
        doc = lever.render(dict(STORY, title="</title><script>1"))
        self.assertNotIn("</title><script>1", doc)
        self.assertIn("script-src 'sha256-", doc)
        self.assertNotIn("<script src=", doc)


@unittest.skipUnless(os.getenv("TEST_COURSEFORGE") == "1", "需要 Playwright 和 Chrome")
class LeverBrowser(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from playwright.sync_api import sync_playwright
        pw = sync_playwright().start()
        cls.addClassCleanup(pw.stop)
        cls.browser = pw.chromium.launch(channel="chrome")
        cls.addClassCleanup(cls.browser.close)

    def load(self, width, **opts):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        path = Path(work.name) / "lab.html"
        path.write_text(lever.render({**STORY, **opts}), encoding="utf-8")
        p = self.browser.new_page(offline=True, viewport=dict(width=width, height=820), has_touch=width < 560)
        self.addCleanup(p.close)
        p.set_default_timeout(3000)
        p.on("pageerror", lambda e: self.errors.append(str(e)))
        p.on("console", lambda m: self.errors.append(m.text) if m.type == "error" else None)
        p.on("request", lambda r: self.errors.append(r.url) if r.url.startswith(("https:", "http:")) else None)
        p.goto(path.as_uri())
        self.assertLessEqual(p.evaluate("document.documentElement.scrollWidth"), width)
        return p

    def setUp(self):
        self.errors = []

    def tearDown(self):
        self.assertEqual(self.errors, [])

    def test_clock_drag_compare_and_resume(self):
        p = self.load(1280)
        p.click("#choices button:last-child")
        self.assertIn("猜对", p.inner_text("#feedback"))
        p.click("#play")
        p.wait_for_timeout(380)
        p.click("#play")
        stamp = p.evaluate("at")
        p.wait_for_timeout(100)
        self.assertEqual(stamp, p.evaluate("at"))
        p.press("#seek", "End")
        self.assertEqual(p.evaluate("current"), [3, 2, 2, 3])
        p.press("#seek", "Home")
        self.assertEqual(p.evaluate("current"), [2, 2, 2, 2])
        p.click("#free")
        p.click("#save")
        point = p.evaluate("()=>{const p=by('right').getScreenCTM();return [p.e,p.f+48*p.d]}")
        p.mouse.move(*point)
        p.mouse.down()
        p.mouse.move(point[0] + 65, point[1], steps=8)
        p.mouse.up()
        self.assertEqual(p.inner_text("#state"), "达到平衡")
        self.assertIn("只改变了右挂点", p.inner_text("#contrast"))
        p.click("#save")
        p.click("#guide")
        p.click("#free")
        self.assertEqual(p.evaluate("current"), [3, 2, 2, 3])
        p.click("#restore")
        self.assertEqual(p.evaluate("current"), [3, 2, 2, 2])
        p.press("#right", "ArrowRight")
        p.click("#plus0")
        self.assertIn("同时改变", p.inner_text("#contrast"))
        with p.expect_download() as download:
            p.click("#csv")
        rows = download.value.path().read_text(encoding="utf-8-sig").splitlines()
        self.assertEqual(rows[-1], "2,3,2,6,2,3,6,达到平衡")

    def test_mirrored_prediction_and_live_controls(self):
        p = self.load(390, addSide="right", baseCount=1, baseDistance=1, addCount=2)
        p.tap("#choices button:first-child")
        self.assertIn("猜对", p.inner_text("#feedback"))
        p.evaluate("jump(clips[1].start+3300,false)")
        self.assertTrue(p.get_attribute("#inkR", "d"))
        self.assertFalse(p.get_attribute("#inkL", "d"))
        self.assertEqual(p.inner_text("#state"), "右边下沉")
        p.tap("#free")
        self.assertIn("左", p.inner_text("#hint"))
        p.tap("#plus1")
        p.tap("#plus1")
        self.assertIn("挑战成功", p.inner_text("#hint"))
        p.tap("#plus1")
        self.assertIn("移近", p.inner_text("#hint"))
        p.tap("#guide")
        p.press("#seek", "End")
        self.assertEqual(p.evaluate("current"), [1, 3, 3, 1])

    def test_mobile_touch_and_reversible_cues(self):
        p = self.load(320)
        p.tap("#free")
        p.tap("#plus3")
        self.assertIn("挑战成功", p.inner_text("#hint"))
        p.tap("#guide")
        p.evaluate("jump(clips[1].start+3300,false)")
        self.assertTrue(p.get_attribute("#inkL", "d"))
        left = p.evaluate("stage.innerHTML")
        p.evaluate("jump(0,false)")
        self.assertFalse(p.get_attribute("#inkL", "d"))
        p.evaluate("jump(clips[1].start+3300,false)")
        self.assertEqual(left, p.evaluate("stage.innerHTML"))
        self.assertEqual(p.inner_text("#state"), "左边下沉")
