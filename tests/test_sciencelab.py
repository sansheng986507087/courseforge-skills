"""Fixed-step, offline friction experiment and data-chart handoff."""
import csv
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
LAB = ROOT / "plugins/courseforge-courseware/skills/courseforge-courseware"
CHART = ROOT / "plugins/courseforge-data-chart/skills/courseforge-data-chart/scripts/build.py"
SAMPLE = dict(model="sciencelab", id="t", title="T", grade="G", lead="L",
              startFriction=1, controlFriction=3, initialSpeed=5.5)
loader = importlib.util.spec_from_file_location("friction_lab", LAB / "scripts/sciencelab.py")
lab = importlib.util.module_from_spec(loader)
loader.loader.exec_module(lab)


class Contract(unittest.TestCase):
    def test_preflight_reads_no_assets_and_rejects_false_units(self):
        with patch.object(Path, "read_text", side_effect=AssertionError("unexpected asset")):
            lab.validate(SAMPLE)
            self.assertIn("3 秒", lab.summary(SAMPLE))
            for field, value in [("initialSpeed", True), ("initialSpeed", 6), ("initialSpeed", 3.3),
                                 ("startFriction", 0), ("controlFriction", 6), ("controlFriction", True),
                                 ("id", "A"), ("lead", " "), ("grade", "\ud800"), ("units", "m")]:
                with self.subTest(field=field, value=value), self.assertRaises(ValueError):
                    lab.validate({**SAMPLE, field: value})

    def test_bundled_runtime_and_escaped_data(self):
        name = "</title><script>1"
        source = lab.render({**SAMPLE, "title": name})
        self.assertNotIn(name, source)
        self.assertIn("&lt;/title&gt;&lt;script&gt;1", source)
        self.assertIn("matter-js 0.20.0", source)
        self.assertIn("Copyright (c) Liam Brummitt", source)
        self.assertIn("script-src 'sha256-", source)
        self.assertNotIn("unsafe-eval", source)
        self.assertNotIn("<script src=", source)


@unittest.skipUnless(os.getenv("TEST_COURSEFORGE") == "1", "需要 Playwright 和 Chrome")
class SlideLab(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from playwright.sync_api import sync_playwright
        pw = sync_playwright().start()
        cls.addClassCleanup(pw.stop)
        cls.browser = pw.chromium.launch(channel="chrome")
        cls.addClassCleanup(cls.browser.close)

    def page(self, width, **options):
        source = self.tmp / "lesson.html"
        source.write_text(lab.render({**SAMPLE, **options}), encoding="utf-8")
        p = self.browser.new_page(offline=True, viewport=dict(width=width, height=865), has_touch=width < 600)
        self.addCleanup(p.close)
        p.set_default_timeout(3500)
        p.on("pageerror", lambda e: self.errors.append(str(e)))
        p.on("console", lambda m: self.errors.append(m.text) if m.type == "error" else None)
        p.on("request", lambda r: self.errors.append(r.url) if r.url.startswith(("https:", "http:")) else None)
        p.goto(source.as_uri())
        self.assertLessEqual(p.evaluate("document.documentElement.scrollWidth"), width)
        return p

    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.tmp = Path(directory.name)
        self.errors = []

    def tearDown(self):
        self.assertEqual([], self.errors)

    def test_desktop_play_pause_seek_and_control(self):
        p = self.page(1280)
        p.click('[data-guess="B"]')
        p.click("#play")
        p.wait_for_timeout(280)
        p.click("#play")
        read = lambda: p.evaluate("""["time","da","db","delta"].map(id=>document.getElementById(id).textContent)
          .concat(document.getElementById('blockA').getAttribute('transform'),
            document.getElementById('lineB').getAttribute('d'))""")
        paused = read()
        p.wait_for_timeout(130)
        self.assertEqual(paused, read())
        p.click("#next")
        self.assertNotEqual(paused, read())
        p.click("#prev")
        self.assertEqual(paused, read())
        p.press("#scrub", "End")
        self.assertEqual(["3.00 s", "9.25", "5.17", "4.08"], read()[:4])
        self.assertIn("B 更远", p.inner_text("#msg"))
        p.press("#scrub", "Home")
        p.select_option("#rate", "2")
        p.click("#play")
        p.locator("#play", has_text="重播").wait_for()
        self.assertEqual(["3.00 s", "9.25", "5.17", "4.08"], read()[:4])
        self.assertEqual(1, p.locator(".record").count())
        p.click("#reset")
        self.assertEqual("0.00", p.inner_text("#da"))
        self.assertEqual(1, p.locator(".record").count())
        p.once("dialog", lambda dialog: dialog.accept())
        p.click("#clear")
        self.assertEqual(0, p.locator(".record").count())
        self.assertTrue(p.is_disabled("#chart"))

    def test_phone_comparisons_and_both_exports(self):
        p = self.page(320)
        values = []
        for level in range(1, 6):
            p.tap(f'[data-level="{level}"]')
            p.press("#scrub", "End")
            values.append(float(p.inner_text("#da")))
            self.assertEqual("5.17", p.inner_text("#db"))
            if level == 3:
                self.assertEqual("0.00", p.inner_text("#delta"))
                self.assertEqual(p.get_attribute("#lineA", "d"), p.get_attribute("#lineB", "d"))
        self.assertTrue(all(x > y for x, y in zip(values, values[1:])))
        self.assertEqual([9.25, 5.17, 2.93], values[::2])
        for key, name in (("csv", "friction.csv"), ("chart", "friction.json")):
            with p.expect_download() as info:
                p.tap("#" + key)
            info.value.save_as(self.tmp / name)
        with (self.tmp / "friction.csv").open(encoding="utf-8-sig", newline="") as fh:
            data = list(csv.reader(fh))
        self.assertEqual(values, [float(row[4]) for row in data[1:]])
        source = self.tmp / "friction.json"
        rows = json.loads(source.read_text(encoding="utf-8"))["rows"]
        self.assertEqual(values, [r["value"] for r in rows[::2]])
        self.assertEqual([5.17] * 5, [r["value"] for r in rows[1::2]])
        subprocess.run([sys.executable, "-B", str(CHART), str(source), str(self.tmp / "chart.html")],
                       check=True, capture_output=True, timeout=20)

    def test_alternative_speed_and_reference(self):
        p = self.page(820, initialSpeed=3, startFriction=5, controlFriction=1)
        p.press("#scrub", "End")
        self.assertEqual("1.18", p.inner_text("#da"))
        self.assertEqual("3.73", p.inner_text("#db"))
        self.assertIn("B 多滑", p.inner_text("#msgTitle"))


if __name__ == "__main__":
    unittest.main()
