"""CourseForge math tutoring compiler, from variable parameters to portable HTML."""
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import wave

SKILL = Path(__file__).resolve().parents[1] / "plugins/courseforge-math-tutor/skills/courseforge-math-tutor"
SPEC = importlib.util.spec_from_file_location("tutor_build", SKILL / "scripts/build.py")
BUILD = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(BUILD)


def linear(a=2, b=1, c=7):
    return {"kind": "linear", "id": "solve", "a": a, "b": b, "c": c}


def components(kind):
    item = dict(kind=kind, id="test", tab="t", title="t", lead="t", question="q",
                choices=[[str(i), f"label {i}"] for i in range(5)], correct=0)
    if kind == "steps":
        item.update(doc={"u": "u", "v": "v"},
                    play=[dict(title="t", note="n", ids=[k]) for k in "uv"])
    else:
        item.update(doc={k: k for k in "ABMP"}, distance=64, angle=12,
                    play=[dict(title="t", note="n", point=[u, 40],
                               ids=["base", "midpoint", "normal", "radii"]) for u in [30, 0]])
    return item


class Tutor(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.source = self.root / "work.json"

    def compile(self, *lessons, check=False):
        self.source.write_text(json.dumps({"id": "m", "title": "算一算", "lessons": lessons}), encoding="utf-8")
        return BUILD.compile_work(self.source, check)

    @unittest.skipUnless(os.environ.get("TEST_COURSEFORGE") == "1", "需要 Chrome 和 Playwright")
    def test_five_answer_labels_and_stable_seek_width(self):
        from playwright.sync_api import sync_playwright
        lesson = components("steps")
        html = self.root / "test.html"
        html.write_text(BUILD.render(self.compile(lesson)), encoding="utf-8")
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="chrome")
            page = browser.new_page(viewport={"width": 320, "height": 720})
            page.goto(html.as_uri())
            self.assertEqual(page.locator("#answers span").all_inner_texts(), list("ABCDE"))
            page.locator("#answers button").last.click()
            self.assertIn("label 4", page.locator("#feedback").inner_text())
            self.assertTrue(page.locator("#sound").is_hidden())
            widths = page.evaluate("""() => [0,1,3,7,9].map(t=>{
                go(t,false);
                return document.getElementById('seek').getBoundingClientRect().width;
            })""")
            self.assertLess(max(widths)-min(widths), .1)
            self.assertGreater(min(widths), 50)
            browser.close()

    def test_equivalent_equations(self):
        for args, expected in [((5, -1, 14), "3"), ((-4, -2, 4), "−3/2"),
                               ((1, 8, 8), "0"), ((1, 0, -2), "−2"), ((6, 4, 5), "1/6")]:
            with self.subTest(args=args):
                model = self.compile(linear(*args))["lessons"][0]
                self.assertEqual(model["doc"]["answer"], expected)
                self.assertEqual(model["choices"][model["correct"]][0], "x = "+expected)
                self.assertTrue(all(step["target"] in step["ids"] for step in model["play"]))
                self.assertEqual(model["play"][-1]["title"], "验算")
                self.assertFalse(model["audio"])
                self.assertAlmostEqual(sum(c["dur"]+.32 for c in model["play"]), model["total"])
        for invalid in [linear(0), linear(True), linear(c=1.5), linear(1000), {"kind": "other"}]:
            with self.assertRaises(ValueError):
                self.compile(invalid)

    def test_no_prebuilt_lessons_and_read_only_check(self):
        self.assertEqual(list((SKILL / "references").glob("*.json")), [])
        with patch.object(BUILD, "render", side_effect=AssertionError):
            model = self.compile(components("steps"), linear(), check=True)
        self.assertEqual(BUILD.compile_work(self.source), model)
        self.assertEqual(list(self.root.iterdir()), [self.source])
        self.assertNotIn("function drawBisector", BUILD.render(model))
        self.assertNotIn("function quantityBars", BUILD.render(model))

    def test_parametric_bars(self):
        model = self.compile(dict(linear(), visual="bars"))
        self.assertEqual(model["lessons"][0]["bars"], [2, 1, 7])
        self.assertIn("function quantityBars", BUILD.render(model))
        for args in [(1, -1, 8), (2, 1, 2), (3, 0, 0), (7, 0, 49)]:
            with self.assertRaises(ValueError):
                self.compile(dict(linear(*args), visual="bars"))

    @unittest.skipUnless(os.environ.get("TEST_COURSEFORGE") == "1", "需要 Chrome 和 Playwright")
    def test_interpolation_rewind_and_probe(self):
        from playwright.sync_api import sync_playwright
        geometry = components("bisector")
        html = self.root / "plot.html"
        html.write_text(BUILD.render(self.compile(geometry, dict(linear(), visual="bars"))), encoding="utf8")
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="chrome")
            page = browser.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(html.as_uri())
            point = page.locator("#moving-point")
            self.assertEqual(point.get_attribute("data-equal"), "false")
            page.evaluate("go(lesson.total,false)")
            self.assertEqual(point.get_attribute("data-equal"), "true")
            page.locator("#canvas").press("ArrowLeft")
            self.assertEqual(point.get_attribute("data-equal"), "false")
            page.locator("#snap").click()
            self.assertEqual(point.get_attribute("data-equal"), "true")
            page.evaluate("go(.1,false)")
            frame = page.locator("#canvas").inner_html()
            page.evaluate("go(lesson.total,false);go(.1,false)")
            self.assertEqual(page.locator("#canvas").inner_html(), frame)
            page.locator("#switch button").last.click()
            self.assertEqual(point.count(), 0)
            self.assertTrue(page.locator("[data-part=constant]").is_visible())
            page.locator("#play").click()
            page.wait_for_function("()=>playing&&at>.05")
            page.locator("#play").click()
            self.assertFalse(page.evaluate("playing"))
            page.locator("#switch button").first.click()
            self.assertEqual(point.count(), 1)
            self.assertEqual(errors, [])
            browser.close()

    def test_stable_targets_and_measurement_bounds(self):
        step = components("steps")
        for changes in [{"target": "missing"}, {"effect": "unlisted"}, {"ids": ["u", "u"]},
                        {"ids": ["missing"]}, {"duration_ms": 0}]:
            clip = dict(step["play"][0], **changes)
            with self.assertRaises(ValueError):
                self.compile(dict(step, play=[clip, *step["play"][1:]]))
        diagram = components("bisector")
        model = self.compile(dict(diagram, distance=97, angle=-14))["lessons"][0]
        self.assertEqual((model["distance"], model["angle"]), (97, -14))
        for changes in [{"distance": -2}, {"angle": 1000}, {"play": []}, {"correct": 8},
                        {"play": [dict(diagram["play"][0], point=[120, 120])]}]:
            with self.assertRaises(ValueError):
                self.compile(dict(diagram, **changes))
        with self.assertRaises(ValueError):
            self.compile(diagram, diagram)

    def test_audio_optional_timing_and_utf16_markers(self):
        with wave.open(str(self.root / "step.wav"), "wb") as wav:
            wav.setparams((1, 2, 8000, 0, "NONE", "PCM"))
            wav.writeframes(bytes(16000))
        track = dict(text="🟢文字", duration=1000, words=[dict(text="文", start=2, end=3, ms=53)])
        path = self.root / "time.json"
        path.write_text(json.dumps(track), encoding="utf-8")
        source = linear()
        source["narration"] = [dict(audio="step.wav", track="time.json")] + [{} for _ in range(5)]
        result = self.compile(source)["lessons"][0]
        self.assertTrue(result["audio"].startswith("data:audio/wav;base64,"))
        self.assertEqual(result["play"][0]["marks"], [dict(ms=53, start=2)])
        self.assertAlmostEqual(result["play"][1]["start"], 1.32)
        self.assertFalse(self.compile(source, check=True)["lessons"][0]["audio"])
        for item in [dict(track="time.json"), dict(audio="../missing.wav"),
                     dict(audio="step.wav", duration_ms=5000)]:
            source["narration"][0] = item
            with self.assertRaises(ValueError):
                self.compile(source)

    def test_output_text_is_data_and_revision_is_kept(self):
        title = "</script>/*board*/"
        html = BUILD.render(self.compile(dict(linear(), title=title)))
        self.assertEqual(html.count("</script>"), 1)
        self.assertIn(r"\u003c/script>/*board*/", html)
        self.assertNotIn('<script src=', html)
        out = self.root / "lesson.html"
        out.write_text("existing", encoding="utf-8")
        for args in [[self.source, out], ["--check", self.source, out]]:
            run = subprocess.run([sys.executable, "-I", "-B", str(SKILL/"scripts/build.py"), *args],
                                 capture_output=True, encoding="utf-8", timeout=10)
            self.assertEqual(run.returncode, 2)
            self.assertNotIn("Traceback", run.stderr)
            self.assertEqual(out.read_text(encoding="utf-8"), "existing")


if __name__ == "__main__":
    unittest.main()
