"""Compile synthetic solid parameters in temporary directories and smoke-test the offline player."""
import importlib.util
from itertools import combinations, product
import json
import os
from pathlib import Path
import tempfile
import unittest

SKILL = Path(__file__).resolve().parents[1] / "plugins/courseforge-math-tutor/skills/courseforge-math-tutor"
SPEC = importlib.util.spec_from_file_location("solid_build", SKILL / "scripts/build.py")
BUILD = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(BUILD)


def synthetic(size=4):
    axes = [[size if i == j else 0 for i in range(3)] for j in range(3)]
    plane = [[x / 2, y / 2, size / 2] for x, y, _ in [[0, 0, 0], *axes[:2]]]
    shape = dict(vertices=[[0, 0, 0], *axes], labels=list("ABCD"),
                 edges=list(combinations(range(4), 2)), plane=plane,
                 marks={"X": plane[1]}, sphere=[size / 2] * 3)
    steps = [
        dict(title="s1", part=1, note="a" * 24 + "，" + "b" * 24, lines=["l1", "l2"],
             duration_ms=4000, camera=[15, 30, 1], layers=["section"], show=["X"],
             segments=[["A", "X"]], cues=dict(lines=[0, .5], show=[.1], segments=[.2])),
        dict(title="s2", part=2, note="c", lines=["l3"], duration_ms=3000,
             layers=["section", "fan", "sphere"], cues=dict(parts={"2": .25})),
    ]
    return dict(id=f"r{size}", tab=str(size), title="t", kind="solid", badge="b", lead="l",
                questions=["q1", "q2"], solid=shape, play=steps)


class SolidTutor(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.source = Path(folder.name) / "input.json"

    def compile(self, *items):
        self.source.write_text(json.dumps(dict(id="w", title="t", lessons=items)), encoding="utf8")
        return BUILD.compile_work(self.source, check=True)

    def test_silent_timeline_and_self_contained_export(self):
        model = self.compile(synthetic(), synthetic(2))
        self.assertEqual(list(self.source.parent.iterdir()), [self.source])
        self.assertEqual(model, BUILD.compile_work(self.source))
        first = model["lessons"][0]
        self.assertFalse(first["audio"])
        self.assertEqual([step["start"] for step in first["play"]], [0, 4.32])
        self.assertAlmostEqual(first["total"], 7.64)
        html = BUILD.render(model)
        self.assertIn('id="scene"', html)
        self.assertNotIn('<script src=', html)
        self.assertNotIn('id="drill"', html)
        for slot in ("styles", "data", "desk", "section", "scene", "player"):
            self.assertNotIn(f"/*{slot}*/", html)

    def test_invalid_geometry(self):
        item = synthetic()
        shape = item["solid"]
        edges = shape["edges"]
        for changes in [
            dict(edges=edges[:-1]), dict(edges=edges[:-1] + [(1, 0)]),
            dict(labels=list("ABCA")), dict(marks={"B": [0, 0, 0]}),
            dict(vertices=shape["vertices"] + [[.1] * 3], labels=list("ABCDE")),
            dict(plane=shape["vertices"][:3]), dict(plane=[[i] * 3 for i in range(3)]),
            # A nonzero cross product can still have an unusably small angle.
            dict(plane=[[0, 0, .5], [1000, 0, .5], [1000, 1e-10, .5]]),
            dict(sphere=[0, 0, 0]),
        ]:
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                self.compile(dict(item, solid=dict(shape, **changes)))

    def test_invalid_playback_and_mixed_lessons(self):
        item = synthetic()
        for changes in [
            dict(part=3), dict(camera=[0, 90, 1]), dict(show=["Z"]),
            dict(segments=[["A", "Z"]]), dict(dashed=2), dict(layers=["fan"]), dict(layers=["explore"]),
            dict(cues={"lines": [.5, .1]}), dict(cues={"show": []}),
            dict(cues={"segments": [1.1]}), dict(cues={"parts": {"3": 0}}),
        ]:
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                self.compile(dict(item, play=[dict(item["play"][0], **changes)]))
        with self.assertRaisesRegex(ValueError, "三维"):
            self.compile(item, dict(kind="linear", id="r0", tab="0", a=1, b=0, c=1))

    @unittest.skipUnless(os.getenv("TEST_COURSEFORGE") == "1", "需要 Chrome 和 Playwright")
    def test_cue_order_and_final_frame(self):
        from playwright.sync_api import sync_playwright
        item = synthetic()
        vertices = list(product((0, .02), repeat=3))
        edges = [(i, j) for i, j in combinations(range(8), 2)
                 if sum(a != b for a, b in zip(vertices[i], vertices[j])) == 1]
        item["solid"] = dict(vertices=vertices, labels=list("ABCDEFGH"), edges=edges,
                             plane=[[0, 0, .01], [.02, 0, .01], [0, .02, .01]])
        lines = ["a", "b", "c", "d", "e", "S = 0.02 × 0.02 = 0.0004"]
        item["play"] = [dict(title="s", note="n", lines=lines, duration_ms=4000,
                             layers=["section", "fan"], cues=dict(parts={"1": .6, "2": .1}))]
        html = self.source.with_suffix(".html")
        html.write_text(BUILD.render(self.compile(item)), encoding="utf8")
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="chrome")
            page = browser.new_page(offline=True)
            page.goto(html.as_uri())
            with self.subTest("question cues follow time, not question number"):
                questions = page.locator("#questions button")
                for i in (1, 0):
                    questions.nth(i).click()
                    self.assertEqual(questions.nth(i).get_attribute("aria-current"), "step")

            # Capture the label actually painted on the model, separately from the DOM readout.
            page.evaluate("""() => {
                const ctx = document.querySelector('#scene').getContext('2d');
                const draw = ctx.fillText.bind(ctx);
                window.areaLabels = [];
                ctx.fillText = (text, ...args) => {
                    if (text.startsWith('S = ')) areaLabels.push(text.slice(4));
                    draw(text, ...args);
                };
            }""")
            page.press("#seek", "End")
            with self.subTest("last chalk line fully revealed"):
                last = page.locator("#chalk p").last
                self.assertEqual(last.text_content(), lines[-1])
                self.assertEqual(last.evaluate("e => getComputedStyle(e).clipPath"), "none")
            with self.subTest("small positive square section"):
                self.assertAlmostEqual(float(page.inner_text("#reading").split("=")[-1]), .0004)
                labels = page.evaluate("areaLabels")
                self.assertTrue(labels)
                self.assertAlmostEqual(float(labels[-1]), .0004)
            browser.close()

    @unittest.skipUnless(os.getenv("TEST_COURSEFORGE") == "1", "需要 Chrome 和 Playwright")
    def test_offline_navigation_captions_and_slice(self):
        from playwright.sync_api import sync_playwright
        html = self.source.with_suffix(".html")
        html.write_text(BUILD.render(self.compile(synthetic(2), synthetic())), encoding="utf8")
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="chrome")
            page = browser.new_page(offline=True, viewport={"width": 1280, "height": 800})
            page.set_default_timeout(5000)
            errors = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.add_init_script("""
                window.edgeDashes = [];
                const dash = CanvasRenderingContext2D.prototype.setLineDash;
                CanvasRenderingContext2D.prototype.setLineDash = function(pattern) {
                    if (this.canvas.id === 'diagram') window.edgeDashes.push(pattern.length > 0);
                    return dash.call(this, pattern);
                };
            """)
            page.goto(html.as_uri() + "#r4")
            # In this view only the edge AC is behind both adjacent faces.
            self.assertEqual(page.evaluate("edgeDashes"), [False, True, False, False, False, False])
            self.assertEqual(page.locator("#select option:checked").inner_text(), "4")
            self.assertTrue(page.is_hidden("#sound"))
            page.click("#play")
            page.wait_for_function("() => +document.querySelector('#seek').value > 0")
            self.assertTrue(page.inner_text("#cap").startswith("a"))
            page.locator("#questions button").last.click()
            self.assertGreaterEqual(float(page.input_value("#seek")), 4.32 + 3 * .25)
            self.assertIn("l3", page.text_content("#chalk"))
            page.press("#seek", "Home")
            self.assertNotIn("l3", page.text_content("#chalk"))
            page.press("#seek", "End")
            page.press("#scene", "ArrowLeft")
            page.click("#home")

            bar = page.locator("#slice")
            for width in (1280, 320):
                with self.subTest(width=width):
                    page.set_viewport_size({"width": width, "height": 800})
                    page.click("#zero")
                    initial = bar.bounding_box()
                    self.assertGreater(initial["width"], 50)
                    self.assertTrue(page.inner_text("#reading").endswith("S = 2"))
                    x = initial["x"] + initial["width"] / 2
                    y = initial["y"] + initial["height"] / 2
                    page.mouse.move(x, y)
                    page.mouse.down()
                    page.mouse.move(x + initial["width"] / 4, y, steps=8)
                    page.mouse.up()
                    self.assertAlmostEqual(int(bar.input_value()), 500, delta=50)
                    page.click("#zero")
                    for key, value in [("ArrowRight", "1"), ("End", "1000"), ("ArrowLeft", "999"),
                                       ("Home", "-1000"), ("ArrowRight", "-999")]:
                        bar.press(key)
                        self.assertEqual(bar.input_value(), value)
                        self.assertTrue(page.locator("#reading").evaluate("e => e.scrollWidth <= e.clientWidth"))
                        current = bar.bounding_box()
                        for axis in ("x", "width"):
                            self.assertAlmostEqual(current[axis], initial[axis], delta=.1)
                    bar.press("Home")
                    self.assertTrue(page.inner_text("#reading").endswith("S = 8"))
                    bar.press("End")
                    self.assertTrue(page.inner_text("#reading").endswith("S = 0"))
                    self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"), width)
            page.select_option("#select", label="2")
            self.assertEqual(bar.input_value(), "0")
            self.assertTrue(page.inner_text("#reading").endswith("S = 0.5"))
            self.assertEqual(errors, [])
            browser.close()


if __name__ == "__main__":
    unittest.main()
