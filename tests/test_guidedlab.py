"""Numerical, authoring, timeline and offline assembly contracts. No stored works."""
import csv
import importlib.util
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import wave

ROOT = Path(__file__).resolve().parents[1]
SKILL = ROOT / "plugins/courseforge-courseware/skills/courseforge-courseware"
ASSETS = SKILL / "assets/guidedlab"
spec = importlib.util.spec_from_file_location("_courseware", SKILL / "scripts/build.py")
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)
guided = build.lesson_module("guidedlab")


def unit(kind, **kw):
    return dict(id=kind, tab=kind[:8], title="T", lead="L", kind=kind,
                steps=[dict(text="A", title="B", line=1)], **kw)


def pack(*items):
    return dict(model="guidedlab", id="t", title="T", experiments=list(items))


def curve(expr="x**2"):
    return unit("formula",
                config=dict(x="x", y="y", outputs=[dict(key="y", label="Y", unit="", expr=expr)]),
                controls=[dict(key="x", label="X", unit="", min=0, max=4, step=.2, value=1)])


def slope():
    return unit("incline", config=dict(mass=2, gravity=9.8, staticMu=.4, kineticMu=.3),
                initial=dict(angle=5))


def node(body):
    files = ["incline", "refraction", "spring", "circuit", "formula", "player"]
    logic = "\n".join((ASSETS / (file+".js")).read_text(encoding="utf-8") for file in files)
    script = logic.split("\n(()=>{\n  const $", 1)[0]
    subprocess.run(["node", "-"], input="const assert = require('node:assert/strict');\n"+script+"\n"+body,
                   check=True, encoding="utf-8", timeout=10)


class GuidedTests(unittest.TestCase):
    def test_preflight_without_assets_or_audio(self):
        a = slope()
        a["steps"][0].update(to={"angle": "critical"}, source="v/a")
        with patch.object(Path, "read_text", side_effect=AssertionError("loaded an asset")):
            self.assertIn("incline", build.summary(pack(a, curve())))
            item = guided.prepare(pack(a))[0]
            self.assertAlmostEqual(item["steps"][0]["after"]["angle"], math.degrees(math.atan(.4)))
        self.assertEqual(a["steps"][0]["to"]["angle"], "critical")

    def test_invalid_labs(self):
        a = slope()
        for change in (dict(config={**a["config"], "staticMu": .2}),
                       dict(initial={"angle": -1}), dict(steps=[]), dict(kind="new"),
                       dict(initial={"angle": False}), dict(initial={"angle": math.nan})):
            with self.subTest(change=change), self.assertRaises(ValueError):
                build.validate(pack({**a, **change}))
        for change in (dict(to={"mass": 1}), dict(to={"angle": 12}, release=True),
                       dict(source="../v"), dict(line=5), dict(at=.5, cue="A"),
                       dict(to={"angle": 60}), dict(duration=0), dict(span=2)):
            with self.subTest(change=change), self.assertRaises(ValueError):
                build.validate(pack({**a, "steps": [{**a["steps"][0], **change}]}))
        with self.assertRaises(ValueError):
            build.validate(pack(a, a))
        r = unit("refraction", config=dict(lowName="a", highName="b", lowIndex=1, highIndex=1.3),
                 initial=dict(reverse=0, angle=10))
        r["steps"][0]["to"] = dict(angle="critical")
        with self.assertRaises(ValueError):
            build.validate(pack(r))
        r["steps"][0]["to"]["reverse"] = 1
        angle = guided.prepare(pack(r))[0]["steps"][0]["after"]["angle"]
        self.assertAlmostEqual(angle, math.degrees(math.asin(1/1.3)))

    def test_formula_boundary_and_dependency(self):
        for expr in ("x.__class__", "not_a_function(x)", "z*x", "x/0", "1/(x-2)",
                     "sqrt(x-1)", "1e200*x", "x%2", "x[0]", "1"):
            with self.subTest(expr=expr), self.assertRaises(ValueError):
                build.validate(pack(curve(expr)))
        f = curve("sqrt(x)")
        f["config"]["outputs"].append(dict(key="z", label="Z", unit="m", expr="pi*y"))
        f["config"]["y"] = "z"
        config = guided.prepare(pack(f))[0]["config"]
        self.assertAlmostEqual(guided.helper("guided_formula").measure(config, {"x": 4})["z"], 2*math.pi)
        self.assertNotIn("tree", f["config"]["outputs"][0])

    def test_manuscript_and_output_outside_plugin(self):
        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp)/"source.json"
            target = Path(temp)/"result.html"
            build.check_lesson_paths(source, target)
            for base in (SKILL, SKILL.parent.parent):
                with self.assertRaises(ValueError):
                    build.check_lesson_paths(base/"source.json", target)
                with self.assertRaises(ValueError):
                    build.check_lesson_paths(source, base/"result.html")

    @unittest.skipUnless(shutil.which("node"), "requires Node.js")
    def test_display_precision(self):
        item = curve("10000*x")
        item["controls"][0].update(max=1024, step=.125)
        data = guided.prepare(pack(item))[0]
        node("const graph="+json.dumps(data)+";\n"+r"""
        const f=makeFormula(graph.config,graph.controls);
        assert.equal(f.compute({x:.125}).facts[0][1],"0.125");
        assert.equal(f.compute({x:.125}).facts[1][1],"1250");
        assert.equal(f.compute({x:1001}).facts[1][1],"10010000");
        const optics=makeRefraction({lowIndex:1,highIndex:1.5},[{key:'angle',min:0,max:85}]);
        for (const angle of [41.81,41.811,41.82]) {
          const s=optics.compute({angle,reverse:1});
          assert.equal(s.facts[0][1],angle+"°");
          assert.equal(s.facts[1][1],optics.angleLabel(angle));
          assert.equal(s.refracted===null,angle>41.81);
        }
        """)

    def test_selective_render_and_escaping(self):
        a = curve()
        a["title"] = "</script><b>T</b>"
        built = build.render(pack(a))
        self.assertNotIn(a["title"], built)
        self.assertNotIn("makeIncline", built)
        self.assertIn("makeFormula", built)
        self.assertNotIn("data:audio", built)
        self.assertNotIn("{{DATA}}", built)
        self.assertIn("Content-Security-Policy", built)
        self.assertNotIn("eval(", built)

    def test_clip_and_cue(self):
        a = slope()
        a["steps"][0].update(text="A。B", cue="B", source="a")
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            with wave.open(str(base/"a.wav"), "wb") as output:
                output.setparams((1, 2, 8000, 0, "NONE", ""))
                output.writeframes(bytes(32000))
            data = dict(text="A。B", duration=2000, words=[dict(text="A", ms=110), dict(text="B", ms=800)])
            (base/"a.json").write_text(json.dumps(data), encoding="utf-8")
            lesson = guided.prepare(pack(a))[0]
            guided.soundtrack(lesson, a, tmp)
            self.assertAlmostEqual(lesson["steps"][0]["at"], .4)
            self.assertTrue(lesson["audio"].startswith("data:audio/wav;base64,"))
            a["steps"][0]["text"] = "B"
            with self.assertRaises(ValueError):
                build.render(pack(a), tmp)

    @unittest.skipUnless(shutil.which("node"), "requires Node.js")
    def test_project_seek_and_computation(self):
        a = slope()
        a["steps"][0].update(duration=4, at=0, span=1, to=dict(angle=35))
        a["steps"].append(dict(title="C", text="D", line=4, release=True, at=.25, duration=4))
        lesson = guided.prepare(pack(a))[0]
        guided.soundtrack(lesson, a, None)
        graph = guided.prepare(pack(curve("x**2")))[0]
        node("const lesson="+json.dumps(lesson)+", graph="+json.dumps(graph)+";\n"+r"""
        const half=project(lesson,2);
        assert.equal(half.params.angle,20);
        assert.equal(project(lesson,4.5).release,null);
        assert.ok(Math.abs(project(lesson,6.26).release-.25)<1e-8);
        assert.deepEqual(half,project(lesson,2));
        const curve=makeFormula(graph.config,graph.controls);
        assert.equal(curve.compute({x:2}).values.y,4);
        const ramp=makeIncline(lesson.config,lesson.controls);
        const angle=ramp.actions[0].apply({}).angle;
        assert.equal(ramp.compute({angle}).motion,false);
        const sliding=ramp.compute({angle:angle+.1});
        assert.ok(sliding.motion);
        assert.ok(Math.abs(sliding.acceleration*ramp.releaseDuration(sliding)**2/2-1)<1e-9);
        const bench=makeRefraction({lowIndex:1,highIndex:1.5},[{key:'angle',min:0,max:85}]);
        assert.equal(bench.compute({angle:42,reverse:1}).refracted,null);
        assert.equal(bench.compute(bench.actions[1].apply({})).refracted,90);
        const circuit=makeCircuit({},[]);
        for(const parallel of [0,1]){
          const s=circuit.compute({voltage:12,r1:12,r2:24,parallel});
          assert.ok(Math.abs(s.current-(parallel ? s.i1+s.i2 : s.i1))<1e-9);
          assert.ok(Math.abs(12-(parallel ? s.v1 : s.v1+s.v2))<1e-9);
        }
        const spring=makeSpring({gravity:10},[{key:"mass",max:1000},{key:"stiffness",min:10,max:100}]);
        assert.equal(spring.compute({mass:500,stiffness:25}).extension,20);
        """)


@unittest.skipUnless(os.environ.get("TEST_COURSEFORGE") == "1", "需要 Playwright 和 Chrome")
class GuidedBrowser(unittest.TestCase):
    def test_csv_keeps_precision_and_short_desktop_can_scroll(self):
        from playwright.sync_api import sync_playwright
        a = curve("(x+a+b+c+d)/3")
        control = a["controls"][0]
        control.update(label="X", unit="kg/(m·s)", min=1234560, max=1234568, value=1234567.625, step=.125)
        a["controls"].extend(dict(control, key=k, label=k.upper()) for k in "abcd")
        a["prompt"] = "请改变一个条件，保持其余条件不变。" * 2
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
            path = Path(tmp)/"work.html"
            path.write_text(build.render(pack(a)), encoding="utf-8")
            browser = pw.chromium.launch(channel="chrome")
            page = browser.new_page(offline=True, viewport=dict(width=980, height=640))
            page.set_default_timeout(3500)
            page.goto(path.as_uri())
            page.click("#reset")
            self.assertTrue(page.eval_on_selector("#reset",
                "e=>{const r=e.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===e}"))
            page.click("#save")
            with page.expect_download() as download:
                page.click("#export")
            with Path(download.value.path()).open(encoding="utf-8-sig") as handle:
                rows = list(csv.reader(handle))
            self.assertAlmostEqual(float(rows[1][6]), 1234567.625*5/3, places=8)
            browser.close()

    def test_offline_readings_resume_and_export(self):
        from playwright.sync_api import sync_playwright
        a = curve()
        a["steps"][0]["duration"] = 3.002
        a["steps"].extend([dict(text="B", title="C", line=2, to=dict(x=2)),
                           dict(text="C", title="D", line=2, to=dict(x=3))])
        with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
            path = Path(temp) / "work.html"
            path.write_text(build.render(pack(a, slope())), encoding="utf-8")
            browser = pw.chromium.launch(channel="chrome")
            page = browser.new_page(offline=True, has_touch=True, viewport=dict(width=320, height=740))
            page.set_default_timeout(3500)
            errors = []
            page.on("pageerror", lambda err: errors.append(str(err)))
            page.on("console", lambda event: errors.append(event.text) if event.type == "error" else None)
            page.on("request", lambda req: errors.append(req.url) if req.url.startswith("http") else None)
            page.goto(path.as_uri())
            page.tap("#save")
            page.press("#var-x", "End")
            self.assertIn("16", page.inner_text("#facts"))
            page.tap("#save")
            self.assertTrue(page.eval_on_selector("#rows", "e=>e.scrollHeight<=e.clientHeight+1"))
            page.tap("#rows button:first-child")
            self.assertEqual(page.input_value("#var-x"), "1")
            with page.expect_download() as download:
                page.tap("#export")
            with Path(download.value.path()).open(encoding="utf-8-sig") as handle:
                rows = list(csv.reader(handle))
            self.assertEqual(rows[0].count("X"), 1)
            self.assertEqual([v[1:3] for v in rows[1:]], [["1", "1"], ["4", "16"]])
            page.tap("#chapters button:nth-child(2)")
            page.wait_for_timeout(200)
            self.assertEqual(page.inner_text("#stepNo"), "02")
            page.press("#var-x", "Home")
            self.assertEqual(page.inner_text("#stepNo"), "试")
            pos = page.input_value("#timeline")
            self.assertGreater(float(pos), 3)
            page.wait_for_timeout(100)
            self.assertEqual(page.input_value("#timeline"), pos)
            page.tap("#play")
            page.wait_for_timeout(180)
            self.assertGreater(float(page.input_value("#timeline")), float(pos))
            page.press("#timeline", "End")
            self.assertEqual(page.inner_text("#stepNo"), "03")
            self.assertIn("轮到你了", page.inner_text("#speech"))
            page.press("#timeline", "Home")
            self.assertEqual(page.inner_text("#stepNo"), "01")
            page.tap("#tabs button:last-child")
            self.assertEqual(page.locator("#rows button").count(), 0)
            page.tap("#action0")
            self.assertIn("临界", page.inner_text("#speech"))
            page.tap("#tabs button:first-child")
            self.assertEqual(page.locator("#rows button").count(), 2)
            self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"), 320)
            self.assertFalse(errors)
            browser.close()


if __name__ == "__main__":
    unittest.main()
