"""Authoring rules and numerical playback only, with no page build or drawing."""
from importlib.util import module_from_spec, spec_from_file_location
import json
import re
from pathlib import Path
import shutil
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1] / "plugins"


def skill(kind):
    name = "courseforge-" + kind
    return ROOT / name / "skills" / name


def validator(kind):
    spec = spec_from_file_location(kind, skill(kind) / "scripts" / "build.py")
    module = module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


motion = validator("animation")
space = validator("scene-3d")


def numerical(kind, commands):
    script = "const api=require(process.argv[2]);\n" + commands
    result = subprocess.run(["node", "-", str(skill(kind) / "assets" / "runtime.js")],
                            input=script, encoding="utf-8", capture_output=True, timeout=10)
    if result.returncode:
        raise AssertionError(result.stderr)
    return json.loads(result.stdout)


class AnimationChecks(unittest.TestCase):
    def test_observation_is_in_the_visible_caption_interval(self):
        first = dict(at=0, label="a", caption="a")
        last = dict(at=2, label="b", caption="b")
        motion.validate_steps([dict(first, observeAt=1.99), dict(last, observeAt=4)], 4)
        for index, time in ((0, 2), (0, -1), (1, 1.99), (1, 4.01), (0, False)):
            steps = [first.copy(), last.copy()]
            steps[index]["observeAt"] = time
            with self.subTest(index=index, time=time), self.assertRaisesRegex(ValueError, "observeAt"):
                motion.validate_steps(steps, 4)

    def test_camera_cannot_see_outside_the_board(self):
        full = dict(at=0, x=400, y=260, zoom=1)
        edge = dict(at=1, x=600, y=130, zoom=2, ease="hold")
        motion.validate_camera([full, edge], 2)
        for change in (dict(at=0), dict(x=600.01), dict(y=129.99), dict(zoom=0),
                       dict(at=2.01), dict(ease="bounce"), dict(zoom=True)):
            with self.subTest(change=change), self.assertRaises(ValueError):
                motion.validate_camera([full, dict(edge, **change)], 2)
        with self.assertRaisesRegex(ValueError, "camera"):
            motion.validate_camera([edge], 2)

    def test_replay_has_duration_and_an_observation_hint(self):
        clip = {"from": 0, "to": 5, "hint": "a"}
        motion.validate_replay(clip, 5)
        for change in ({"from": 5}, {"from": 2, "to": 1}, {"to": 6}, {"hint": " "}, {"hint": 1}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                motion.validate_replay({**clip, **change}, 5)

    @unittest.skipUnless(shutil.which("node"), "需要 Node.js")
    def test_viewport_tracks_absolute_time_and_stays_inside(self):
        result = numerical("animation", """
const keys=api.lens([{at:0,x:400,y:260,zoom:1,ease:'linear'},
  {at:1,x:200,y:130,zoom:2,ease:'hold'},{at:2,x:600,y:390,zoom:2}]);
const points=[0,.5,1,1.99,2,10,.5].map(t=>api.viewport(keys,t));
const inside=Array.from({length:201},(_,i)=>api.viewport(keys,i/100))
  .every(([x,y,w,h])=>x>=-1e-9&&y>=-1e-9&&x+w<=800+1e-9&&y+h<=520+1e-9);
const eased=api.sample([{at:0,x:0},{at:1,x:1}],.25)('x');
console.log(JSON.stringify({points,inside,eased}));
""")
        points = result["points"]
        self.assertTrue(result["inside"])
        self.assertAlmostEqual(result["eased"], .15625)
        self.assertEqual(points[0], [0, 0, 800, 520])
        self.assertEqual(points[1], [0, 0, 600, 390])
        self.assertEqual(points[2], points[3])
        self.assertEqual(points[4], [400, 260, 400, 260])
        self.assertEqual(points[4], points[5])
        self.assertEqual(points[1], points[-1])

    @unittest.skipUnless(shutil.which("node"), "需要 Node.js")
    def test_subsecond_clocks_and_minute_boundaries(self):
        times = numerical("animation", """
console.log(JSON.stringify([0,.5,1.25,59.999,3600].map(api.shortTime)));
""")
        self.assertEqual(times, ["0:00.00", "0:00.50", "0:01.25", "1:00.00", "60:00.00"])

    @unittest.skipUnless(shutil.which("node"), "需要 Node.js")
    def test_step_fallback_and_half_speed_clip_stop_are_exact(self):
        result = numerical("animation", """
const steps=[{at:0},{at:2},{at:4}], clip={from:1,to:3};
const positions=()=>steps.map((_,i)=>api.observation(steps,8,i));
const before=positions();
steps[1].observeAt=2.25;
const paused=api.playback(clip.from,1.5,8,clip);
const resumed=api.playback(paused.t,100,8,clip);
const normal=api.playback(resumed.t,1,8,null);
console.log(JSON.stringify([before,positions(),paused,resumed,normal]));
""")
        self.assertEqual(result[0][::2], [0, 8])
        self.assertAlmostEqual(result[0][1], 3.97)
        self.assertEqual(result[1], [0, 2.25, 8])
        self.assertEqual(result[2:], [{"t": 1.75, "done": False}, {"t": 3, "done": True},
                                      {"t": 4, "done": False}])


class ViewChecks(unittest.TestCase):
    def test_assembly_only_model_does_not_require_a_fictional_displacement(self):
        text = (skill("scene-3d") / "references/authoring.md").read_text(encoding="utf-8")
        original = json.loads(re.search(r"```json\n(.*?)\n```", text, re.S)[1])
        space.validate(original)
        self.assertIn("可拆解", space.summary(original))
        del original["parts"][0]["explode"]
        with self.assertRaisesRegex(ValueError, "explode"):
            space.validate(original)
        for part in original["parts"]:
            part.pop("explode", None)
        space.validate(original)
        self.assertIn("保持组装", space.summary(original))

    @unittest.skipUnless(shutil.which("node"), "需要 Node.js")
    def test_assembly_only_and_exploded_view_offsets(self):
        offsets = numerical("scene-3d", """
console.log(JSON.stringify([api.separation({}),api.separation({explode:[0,1,-2]})]));
""")
        self.assertEqual(offsets, [[0, 0, 0], [0, 1, -2]])

    def test_observations_reject_incorrect_claims_and_references(self):
        points = {"a": [1, 2, 3], "b": [1, 2, 8]}
        pair = {"from": "a", "to": "b", "view": "front", "explanation": "a"}
        for kind, expected, wrong in (("alignment", True, 1), ("depth", "to", "from"),
                                      ("distance", 5, 4.99)):
            row = dict(pair, kind=kind, expected=expected)
            space.validate_observations([row], points)
            for change in (dict(expected=wrong), dict(view="left"), dict(to="a"),
                           dict(to="unknown"), dict(kind=[]), dict(explanation=" ")):
                with self.subTest(change=change), self.assertRaises(ValueError):
                    space.validate_observations([dict(row, **change)], points)

    @unittest.skipUnless(shutil.which("node"), "需要 Node.js")
    def test_all_three_axes_match_the_author_checker(self):
        cases = [[[1, 2, 3], [1, 2, 8]], [[1, 2, 3], [-5, 2, 3]],
                 [[.1 + .2, 5, 0], [.3, 1, 0]], [[0, 0, 0], [3, -4, 12]]]
        results = numerical("scene-3d", "const cases=" + json.dumps(cases) + """;\n
console.log(JSON.stringify(cases.map(([a,b])=>
  ['front','right','top'].map(view=>api.measure(a,b,view)))));
""")
        for (start, end), row in zip(cases, results):
            for view, values in zip(("front", "right", "top"), row):
                for kind in ("depth", "alignment", "distance"):
                    expected = space.measurement(start, end, view, kind)
                    if kind == "distance":
                        self.assertAlmostEqual(values[kind], expected)
                    else:
                        self.assertEqual(values[kind], expected)
        self.assertEqual([value["gap"] for value in results[0]], [0, 5, 5])
        self.assertEqual([row[0]["depth"] for row in results[:2]], ["to", "same"])
        self.assertTrue(results[2][2]["alignment"])

    @unittest.skipUnless(shutil.which("node"), "需要 Node.js")
    def test_distance_labels_agree_with_alignment_and_explain_rounding(self):
        checks = numerical("scene-3d", """
const read=(a,b,view)=>api.distanceReading(api.measure(a,b,view));
console.log(JSON.stringify([
  read([.1+.2,5,0],[.3,1,0],"top"),
  read([0,0,0],[1,0,.001],"front"),
  read([0,0,0],[1,0,0],"front"),
  read([1,2,3],[1+1e-11,2,3],"right")
]));
""")
        self.assertEqual(checks, [
            {"gap": 0, "distance": 4, "roundedTie": False},
            {"gap": 1, "distance": 1, "roundedTie": True},
            {"gap": 1, "distance": 1, "roundedTie": False},
            {"gap": 0, "distance": 0, "roundedTie": False},
        ])

    @unittest.skipUnless(shutil.which("node"), "需要 Node.js")
    def test_assembly_datum_never_includes_explosion_or_camera(self):
        point = {"center": [2, 1, -3], "pieces": [{"center": [-2, 0, 1]}], "explode": [4, 5, 6]}
        result = numerical("scene-3d", "const part=" + json.dumps(point) + """;\n
const top=api.initial(api.directions.top);
const check=(camera,a,b)=>api.ready(camera,'top',a,b);
console.log(JSON.stringify([api.datum(part),top,check(top,0,0),check({...top,zoom:1.8},0,0),
  check(top,.2,0),check(top,0,1),check(api.initial({}),0,0),
  api.aligned({yaw:270,pitch:0},'right')]));
""")
        self.assertEqual(result[0], space.datum(point))
        self.assertEqual(result[0], [0, 1, -2])
        self.assertEqual(result[1], {"yaw": 0, "pitch": 90, "zoom": 1})
        self.assertEqual(result[2:], [True, True, False, False, False, True])


if __name__ == "__main__":
    unittest.main()
