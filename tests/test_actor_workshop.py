"""Synthetic coordinates only. No role art, book, story, Blender, service, or network."""
from pathlib import Path
import json
import os
import shutil
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SKILL = ROOT / "plugins/courseforge-picture-book/skills/courseforge-picture-book"
SCRIPTS = SKILL / "scripts"
RIG = SKILL / "assets/actor/rig.js"
with patch.object(sys, "path", [str(SCRIPTS), *sys.path]):
    from compile_motion import MotionBook
    from mesh_asset import parse, performance
    from pack_actor import bundle
    from render_posters import plan


def coordinates():
    # Two pinned links and independent locators. Not a human or a character.
    return dict(duration_ms=1500, bones=[
        dict(id="base", at=[0, 0, 0]), dict(id="a", parent="base", at=[0, .85, 0]),
        dict(id="b", parent="a", at=[0, -.5, 0]), dict(id="c", parent="b", at=[0, -.5, 0]),
        dict(id="d", parent="base", at=[-.2, 0, 0])],
        surfaces=[dict(path=["a", "b", "c"], radii=[.08, .1, .06], color="#153546"),
                  dict(bone="a", radii=[.08, .04, .07], color="#efb258"),
                  dict(bone="b", profile=[[-.05, .04, .04], [0, .07, .06], [.09, .02, .04]], color="#183217")],
        tracks={"base": {"move": [[0, 0, 0, 0], [750, .15, .01, 0], [1500, .3, 0, 0]]}},
        chains=[dict(joints=["a", "b", "c"], pole=[0, 0, 1], level=True,
                     targets=[[0, 0, 0, 0], [1000, 0, 0, 0], [1500, .25, 0, 0]])],
        sockets={"axis": "a", "end": "c", "aux": "d"}, feet=["end", "aux"],
        focusSocket="axis", timeline={"one": 100}, frame=2.45, units=200)


def two_pages(root, sidecar, duration=700):
    compiler = MotionBook(root, {}, None)
    actor = dict(id="x", at=[480, 280], model3d=sidecar)
    compiler.add(dict(id="one", text=""), dict(actors=[actor], size=[960, 360], duration_ms=700, spread=True,
                                               narrowFocus=["x"]), 4/3, index=0)
    compiler.add(dict(id="two", text=""), dict(continues="one", duration_ms=duration), 4/3, index=1)
    return compiler


class Validation(unittest.TestCase):
    def test_bundle_is_portable(self):
        html = bundle()
        self.assertNotIn("<script src=", html)
        self.assertIn("connect-src 'none'", html)
        self.assertIn("BookGL", html)
        self.assertIn("three.js authors", html)
        self.assertIn("ActorRig.build", html)
        self.assertEqual(html, (ROOT / "tools/actor-studio.html").read_text(encoding="utf-8"))

    def test_limb_and_actor_options(self):
        with tempfile.TemporaryDirectory() as root:
            book = MotionBook(root, {}, None)
            sleeve = dict(shape="limb", on="shoulder", via="elbow", end="hand", widths=[30, 25, 20], fill="#aeddee")
            opts = dict(reachAssist=True, motionStyle=dict(stride=.7, lift=.7, swing=.6, bob=.4, breath=.3, blink_ms=0))
            def read(part=sleeve, **extra):
                actor = dict(id="a", at=[10, 0], parts=[part], **{**opts, **extra})
                return book.entity(actor, "actors", set())[0]
            self.assertEqual(read()["parts"][0]["via"], "elbow")
            for change in (dict(via="hand"), dict(via="none"), dict(widths=[1, 2, 0]), dict(size=[1, 2])):
                with self.subTest(change=change), self.assertRaises(ValueError):
                    read({**sleeve, **change})
            for change in (dict(reachAssist=1), dict(rig="quadruped"), dict(motionStyle={"blink_ms": 1}),
                           dict(motionStyle={"breath": 2}), dict(motionStyle={"preset": "generic"})):
                with self.subTest(change=change), self.assertRaises(ValueError):
                    read(**change)


@unittest.skipUnless(shutil.which("node"), "Optional numerical tests use Node")
class GeneratedSkin(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.source = self.root / "original.json"
        self.draft = coordinates()
        self.dest = self.root / "out"
        self.sidecar = self.dest / "actor.model3d.json"

    def run_cli(self, success=True):
        self.source.write_text(json.dumps(self.draft), encoding="utf8")
        r = subprocess.run(["node", str(SCRIPTS / "build_actor.js"), str(self.source), str(self.dest)],
                           capture_output=True, encoding="utf8", timeout=20)
        self.assertEqual(r.returncode == 0, success, r.stderr)
        return r

    def test_joint_motion_clock_and_ownership(self):
        self.run_cli()
        raw = (self.dest / "actor.glb").read_bytes()
        self.assertEqual(parse(raw)[2], ["performance"])
        stats = performance(raw)
        self.assertEqual(stats["end_ms"], 1500)
        self.assertGreater(stats["moving_joints"], 1)
        self.assertEqual(stats["step_joints"], 0)
        self.assertEqual(stats["joints"], 5)
        self.run_cli(False)
        self.assertEqual(raw, (self.dest / "actor.glb").read_bytes())
        book = two_pages(self.root, "out/actor.model3d.json")
        self.assertEqual(len(book.pool), 1)
        left, right = [p["scene"] for p in book.pages]
        self.assertEqual(right["elapsed"], 700)
        for scene in [left, right]:
            model = scene["actors"][0]["model3d"]
            self.assertEqual(model["offset_ms"], 100)
            self.assertFalse(model["loop"])
            self.assertNotIn("timeline", model)
            self.assertEqual(model["sockets"]["axis"], 1)
        with self.assertRaisesRegex(ValueError, "超出片段"):
            two_pages(self.root, "out/actor.model3d.json", 712)
        cfg = json.loads(self.sidecar.read_text(encoding="utf-8"))
        for bad in (dict(timeline={"one": 100, "two": 0}), dict(timeline={"absent": 0}),
                    dict(focusSocket="bad"), dict(feet=["aux", "aux"]), dict(hands=["aux", "missing"]),
                    dict(loop=True), dict(rate=.5), dict(clip=None), dict(offset_ms=10), dict(file="../actor.glb")):
            self.sidecar.write_text(json.dumps({**cfg, **bad}), encoding="utf-8")
            with self.subTest(bad=bad), self.assertRaisesRegex(ValueError, "GLB"):
                two_pages(self.root, "out/actor.model3d.json")

    def test_posters_for_shared_glb_timeline(self):
        self.run_cli()
        actor = dict(id="x", at=[480, 280], model3d="out/actor.model3d.json")
        left = dict(actors=[actor], size=[960, 360], duration_ms=700, spread=True, narrowFocus=["x"])
        pages = [dict(id="one", text="", image="left.png", motion=left),
                 dict(id="two", text="", image="right.png", motion=dict(continues="one", duration_ms=700))]
        args = SimpleNamespace(source=self.root / "book.json", page=["two"], replace=True)
        args.source.write_text(json.dumps(dict(cover="cover.png", pages=pages)), encoding="utf8")
        _, targets = plan(args)
        self.assertEqual(list(targets), [(self.root / "right.png").resolve()])
        self.assertEqual(next(iter(targets.values()))["scene"]["elapsed"], 700)
        args.source.write_text(json.dumps(dict(cover="right.png", pages=pages)), encoding="utf8")
        with self.assertRaisesRegex(ValueError, "输出不能覆盖封面"):
            plan(args)

    def test_prevent_double_motion_and_unbound_hands(self):
        self.run_cli()
        def attempt(actions, props=None):
            compiler = MotionBook(self.root, {}, None)
            actor = dict(id="x", at=[480, 280], model3d="out/actor.model3d.json")
            compiler.add(dict(id="one", text=""), dict(actors=[actor], duration_ms=900,
                props=props or [], actions=[dict(cue=10, duration_ms=200, actor="x", **a) for a in actions]), 4/3)
        for action in [dict(action="walkTo", to=[100, 260]), dict(action="motionClip", clip=0),
                       dict(action="turn", facing="left"), dict(action="blink")]:
            with self.subTest(action=action), self.assertRaisesRegex(ValueError, "timeline"):
                attempt([action])
        prop = dict(id="p", fill="#fac657", size=[16, 10], at=[0, 0])
        for a in (dict(hands=1), dict(hands=2, joint="end"), dict(hands=True, joint="end")):
            with self.subTest(a=a), self.assertRaises(ValueError):
                attempt([dict(action="grab", target="p", **a)], [prop])
        attempt([dict(action="grab", target="p", hands=1, joint="end")], [prop])

    def test_no_unreachable_target_stretched_bone_or_empty_animation(self):
        for key, patch_data in (
            ("chains", []), ("feet", ["end", "end"]), ("tracks", {"b": {"turn": [[0, 1, 2, 3]]}}),
            ("chains", [{**coordinates()["chains"][0], "targets": [[0, 9, 0, 0]]}]),
            ("surfaces", [{"path": ["a", "c"], "radii": [.2, .2], "color": "#ff4433"}]),
            ("sockets", {"unknown": "ghost"}), ("fps", 0), ("unrecognized", "text")):
            with self.subTest(key=key):
                self.draft = coordinates()
                self.draft[key] = patch_data
                self.run_cli(False)
                self.assertFalse(self.dest.exists())

    def test_elbow_does_not_flip_between_samples(self):
        self.draft.update(duration_ms=1000, tracks={}, timeline={"one": 0})
        self.draft["chains"][0]["targets"] = [[0, -.01, .85, .75], [1000, .01, .85, .75]]
        for fps in (15, 30, 45):
            self.draft["fps"] = fps
            with self.subTest(fps=fps):
                bad = self.run_cli(False)
                self.assertIn("pole", bad.stderr)
                self.assertIn("a / b / c", bad.stderr)
                self.assertIn(" ms", bad.stderr)
        self.draft["chains"][0]["pole"] = [0, 1, 0]
        self.run_cli()

    def test_analytic_contact_and_reversibility(self):
        run = subprocess.run(["node", "-"], input="""
const rig=require(%s).prepare(%s);
const a=rig.sample(447);
let error=0;
for(let t=0;t<=1000;t+=5){
  const p=rig.sample(t);
  for(const [i,j] of [[1,2],[2,3]]){
    const d=Math.hypot(...p[j].pos.map((v,k)=>v-p[i].pos[k]));
    error=Math.max(error,Math.abs(d-.5));
  }
  error=Math.max(error,Math.hypot(...p[3].pos));
}
console.log(JSON.stringify([error,JSON.stringify(a)===JSON.stringify(rig.sample(447))]));
""" % (json.dumps(str(RIG)), json.dumps(self.draft)), capture_output=True, encoding="utf8", timeout=15)
        self.assertEqual(run.returncode, 0, run.stderr)
        error, reversible = json.loads(run.stdout)
        self.assertLess(error, 1e-8)
        self.assertTrue(reversible)


@unittest.skipUnless(os.environ.get("TEST_COURSEFORGE") == "1", "Offline Chrome verification")
class BrowserAuthoring(unittest.TestCase):
    def test_creation_export_restore_sample_and_projection(self):
        from playwright.sync_api import expect, sync_playwright
        with sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            html = root / "standalone.html"
            html.write_text(bundle(), encoding="utf-8")
            for flags in [[], ["--disable-webgl"]]:
                with self.subTest(flags=flags):
                    browser = pw.chromium.launch(channel="chrome", args=flags)
                    try:
                        errors, external = [], []
                        page = browser.new_page(offline=True, accept_downloads=True, viewport={"width": 380, "height": 840})
                        page.set_default_timeout(8000)
                        page.on("pageerror", lambda e: errors.append(str(e)))
                        page.on("request", lambda r: external.append(r.url) if r.url.startswith(("http:", "https:")) else None)
                        page.goto(html.as_uri())
                        self.assertTrue(page.is_disabled("#save"))
                        self.assertTrue(page.evaluate("document.documentElement.scrollWidth<=innerWidth"))
                        page.fill("#source", '{"bones": "bad"}')
                        page.click("#build")
                        self.assertTrue(page.is_disabled("#save"))
                        self.assertFalse(page.is_disabled("#diagnose"))
                        spike = coordinates()
                        spike.update(duration_ms=12000, chains=[], frame=3.0,
                                     tracks={"b": {"move": [[0, 0, 0, 0], [5000, 0, 0, 0],
                                                             [5100, 2, 0, 0], [5200, 0, 0, 0]]}})
                        page.fill("#source", json.dumps(spike))
                        page.click("#build")
                        page.locator("#save:enabled").wait_for()
                        self.assertIn("裁切", page.inner_text("#status"))
                        page.fill("#source", json.dumps(coordinates()))
                        page.click("#build")
                        page.locator("#save:enabled").wait_for()
                        page.check("#overlay")
                        page.select_option("#rate", ".5")
                        page.click("#play")
                        expect(page.locator("#time")).not_to_have_text("0.00 / 1.50 s")
                        page.click("#reset")
                        self.assertEqual(page.input_value("#seek"), "0")
                        if flags:
                            self.assertIn("软件绘制", page.inner_text("#info"))
                        with page.expect_download() as export:
                            page.click("#save")
                        with zipfile.ZipFile(export.value.path()) as z:
                            self.assertIsNone(z.testzip())
                            self.assertEqual(set(z.namelist()), {"actor.glb", "actor.model3d.json",
                                                                "actor.source.json", "readme.txt"})
                            self.assertEqual(json.loads(z.read("actor.source.json")), coordinates())
                            self.assertEqual(performance(z.read("actor.glb"))["end_ms"], 1500)
                            z.extractall(root)
                        page.set_input_files("#file", str(root / "actor.source.json"))
                        page.locator("#save:enabled").wait_for()
                        book = two_pages(root, "actor.model3d.json")
                        playback = page.evaluate("""async ({pages,pool})=>{
                          const result=[];
                          for(const page of pages){
                            const sc=page.scene,spec=sc.actors[0],cv=document.createElement('canvas');
                            cv.width=960;cv.height=360;
                            await MeshStage.prepare(sc,pool);
                            const draw=StageArt.stage(cv,{...sc,view:null},{});
                            for(const ms of [0,350,700,0]){
                              const world=draw(ms,[],sc),a=world.actors.x;
                              const {x,y}=a.nodes.end,foot=a.contactShadows[0],bounds=MeshStage.extent(spec);
                              result.push([x,y,StageArt.viewLeft(sc,world),foot.base.x,foot.strength,bounds.cut,
                                a.clippedSockets.length,a.nodes.axis.x]);
                            }
                            MeshStage.release(sc);
                          }
                          return result;
                        }""", {"pages": book.pages, "pool": book.pool})
                        self.assertEqual(playback[0], playback[3])
                        self.assertEqual(playback[2], playback[4])
                        self.assertEqual(playback[4], playback[7])
                        self.assertGreater(playback[2][2], playback[0][2] + 15)
                        self.assertAlmostEqual(playback[6][0], 530, places=3)
                        for i, (x, y, left, shadow_x, strength, cut, clipped, focus) in enumerate(playback):
                            if i in (0, 1, 2, 3, 4, 7):
                                self.assertAlmostEqual(x, 480, delta=.04)
                                self.assertAlmostEqual(y, 280, delta=.04)
                                self.assertAlmostEqual(strength, 1, delta=.002)
                            self.assertAlmostEqual(x, shadow_x, places=4)
                            self.assertAlmostEqual(left, focus - 240, places=4)
                            self.assertFalse(cut)
                            self.assertEqual(clipped, 0)
                        # Foreground cue and the default play the SAME clip at
                        # different positions. Both edges must actually crossfade.
                        clocks = page.evaluate("""async ({sc,pool})=>{
                          const spec=sc.actors[0];
                          Object.assign(spec.model3d,{blend_ms:80,offset_ms:0,loop:false});
                          await MeshStage.prepare(sc,pool);
                          const cue={actor:'x',action:'motionClip',clip:0,start:500,end:1100,span:600};
                          const read=t=>Rig.sample(sc,[cue],t).actors.x.nodes.axis.x;
                          const times=[499,500,501,590,1000,1099,1100,1101,501,500,499];
                          const blend=times.map(read);
                          cue.hold=true;const held=[read(1100),read(1200)];
                          cue.hold=false;cue.loop=true;const loop=[read(500),read(501),read(1099),read(1100)];
                          MeshStage.release(sc);
                          return {blend,held,loop};
                        }""", {"sc": book.pages[0]["scene"], "pool": book.pool})
                        blend = clocks["blend"]
                        for a, b in [(0, 1), (1, 2), (5, 6), (6, 7)]:
                            self.assertLess(abs(blend[a] - blend[b]), 1)
                        for a, b in [(0, -1), (1, -2), (2, -3)]:
                            self.assertAlmostEqual(blend[a], blend[b], places=4)
                        self.assertAlmostEqual(clocks["held"][0], clocks["held"][1], places=4)
                        self.assertLess(abs(clocks["loop"][0] - clocks["loop"][1]), 1)
                        self.assertLess(abs(clocks["loop"][2] - clocks["loop"][3]), 1)
                        self.assertEqual(external, [])
                        self.assertEqual(errors, [])
                    finally:
                        browser.close()
