"""Numeric-only checks of the reader's actual step, hold and camera transforms."""

from importlib.util import module_from_spec, spec_from_file_location
import json
from pathlib import Path
import shutil
import subprocess
import unittest

SKILL = Path(__file__).resolve().parents[1] / "plugins/courseforge-picture-book/skills/courseforge-picture-book"
SCRIPTS = SKILL / "scripts"
MOTION = SKILL / "assets/motion"


def pose_tracks(dx):
    """Run the compiler's ordinary whole-pose lowering without creating media."""
    spec = spec_from_file_location("drawings_for_continuity", SCRIPTS / "drawings.py")
    drawings = module_from_spec(spec)
    spec.loader.exec_module(drawings)
    positions = {"a": {"palm": [80, -145]}, "b": {"palm": [80 + dx, -145]}}
    data = {"poseTrack": {"toy": [{"cue": 0, "pose": "a"}, {"cue": 700, "pose": "b"}]}}
    actions, _ = drawings.timeline(data, {"toy": positions}, {"duration": 2000}, lambda _, cue: cue, {})
    return [{**a, "ms": a["cue"], "span": a["duration_ms"]} for a in actions]


@unittest.skipUnless(shutil.which("node"), "数值采样需要 Node.js")
class MotionContinuity(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = "\n".join(p.read_text(encoding="utf-8") for p in (
            MOTION / "pose.js", MOTION / "transport.js", MOTION / "paint.js", SCRIPTS / "acting.js"))
        cls.helpers = """
const toy={id:'toy',at:[390,570],rig:'free',shadow:false,
  joints:[{id:'palm'},{id:'pose.a'},{id:'pose.b'}],
  parts:[{on:'pose.a',image:'a',size:[240,320]},{on:'pose.b',image:'b',size:[250,315]}]};
const load={id:'parcel',at:[450,425],heldBy:'toy',joint:'palm',grips:[[20,0]],
  size:[90,80],fill:'#ffcc55'};
const key=(keys,fields={})=>({action:'keyframes',actor:'toy',ms:0,span:2000,
  joint:'root',interpolation:'step',keys,...fields});
const step=(x,other={})=>key([{t:0},{t:.35,x,...other},{t:1,x,...other}]);
function measure(actions,{actors=[toy],props=[],focus=null,duration=2000}={}){
  const scene={size:[1200,800],view:[0,600],actors,props,actions};
  if(focus)scene.narrowFocus=focus;
  const score=compile({scene,track:{duration},version:2});
  const schedule=ActingReview.schedule(score,[0,500,1000,1500,duration]),issues=[];
  const result=ActingReview.continuity(scene,score,schedule.cuts,(level,code,ms,detail,actor)=>{
    issues.push({level,code,ms,detail,actor});
  });
  const shots=schedule.choose(issues).shots.map(s=>s.ms);
  return {...result,issues,shots};
}
"""

    def run_js(self, body):
        js = self.engine + "\n" + self.helpers + "\nconsole.log(JSON.stringify((()=>{\n" + body + "\n})()));"
        p = subprocess.run(["node", "-"], input=js, capture_output=True, encoding="utf-8", timeout=20)
        self.assertEqual(p.returncode, 0, p.stderr[-1200:])
        return json.loads(p.stdout)

    def test_stationary_pose_switch_and_genuine_holding_jump(self):
        same = self.run_js("return measure(" + json.dumps(pose_tracks(0)) + ",{props:[load],focus:['toy','parcel']});")
        self.assertGreater(same["sampled"], 0)
        self.assertEqual(same["issues"], [])
        accent = self.run_js("return measure(" + json.dumps(pose_tracks(47)) + ",{props:[load]});")
        self.assertEqual(accent["issues"], [])
        moved = self.run_js("return measure(" + json.dumps(pose_tracks(95)) + ",{props:[load],focus:['toy','parcel']});")
        warnings = {i["code"]: i for i in moved["issues"]}
        self.assertEqual(set(warnings), {"acting-hold-jump", "acting-pan-jump"})
        self.assertEqual(warnings["acting-hold-jump"]["actor"], "toy")
        self.assertIn("parcel", warnings["acting-hold-jump"]["detail"])
        self.assertEqual([i["delta"] for i in moved["jumps"]], [95, 47.5])
        self.assertTrue(all(i["level"] == "review" and i["ms"] == 700 for i in warnings.values()))
        self.assertTrue({699, 700, 701}.issubset(moved["shots"]))

    def test_step_root_moves_camera_without_double_counting_the_load(self):
        result = self.run_js("""
return measure([step(143)],{props:[load],focus:['toy','parcel']});
""")
        self.assertEqual([i["code"] for i in result["issues"]], ["acting-root-jump", "acting-pan-jump"])
        self.assertTrue(all(i["delta"] == 143 for i in result["jumps"]))
        self.assertEqual(result["sampled"], 1)

    def test_visibility_changes_dont_create_motion_warnings(self):
        rows = self.run_js("""
const hand=key([{t:0},{t:.35,x:237},{t:1,x:237}],{joint:'palm'});
const hide=key([{t:0},{t:.35,opacity:0},{t:1,opacity:0}],{actor:null,target:'parcel',joint:'cover'});
const painted={...load,fill:null,joints:[{id:'cover'}],
  parts:[{on:'cover',image:'mask',size:[90,80]},{on:'root',size:[50,10],opacity:.6}]};
return [
  measure([step(130,{opacity:0})],{focus:['toy']}),
  measure([key([{t:0,opacity:0},{t:.5,x:120,opacity:1},{t:1,x:120}])],{focus:['toy']}),
  measure([hand,hide],{props:[painted],focus:['toy','parcel']}),
  measure([hand],{props:[{...load,opacity:0}],focus:['parcel']}),
  measure([step(230)],{actors:[{...toy,at:[-130,570]}],focus:['toy']})
];
""")
        self.assertTrue(all(r["sampled"] >= 1 for r in rows))
        self.assertEqual([r["issues"] for r in rows], [[]] * len(rows))

    def test_smooth_motion_is_not_a_cut_even_at_high_velocity(self):
        row = self.run_js("""
const fast=key([{t:0},{t:1,x:300}],{interpolation:'smooth',ms:699,span:2});
const gesture=key([{t:0},{t:.35,opacity:0},{t:1,opacity:0}],{joint:'pose.a'});
return measure([gesture,fast],{props:[load],focus:['toy']});
""")
        self.assertEqual(row["sampled"], 2)
        self.assertEqual(row["issues"], [])

    def test_moderate_repeated_judder_but_not_a_single_small_accent(self):
        rows = self.run_js("""
const march=dx=>key([0,1,2,3,4].map(i=>({t:i/10,x:dx*i})).concat([{t:1,x:4*dx}]));
return [measure([march(20)],{focus:['toy']}),measure([step(20)],{focus:['toy']}),
        measure([march(4)],{focus:['toy']})];
""")
        self.assertEqual({j["code"] for j in rows[0]["jumps"]}, {"acting-root-jump", "acting-pan-jump"})
        self.assertTrue(all(j["count"] == 4 for j in rows[0]["jumps"]))
        self.assertFalse(rows[1]["issues"])
        self.assertFalse(rows[2]["issues"])

    def test_fractional_cuts_and_cycle_resets(self):
        step, loop = self.run_js("""
return [measure([key([{t:0},{t:.1102,x:155},{t:1,x:155}])]),
        measure([key([{t:0},{t:1,x:175}],{interpolation:'smooth',cycles:2})])];
""")
        self.assertEqual(step["jumps"][0]["ms"], 220)
        self.assertEqual(step["jumps"][0]["delta"], 155)
        self.assertEqual(loop["jumps"][0]["ms"], 1000)
        self.assertEqual(loop["jumps"][0]["delta"], 175)

    def test_actor_follows_projected_socket_even_when_world_root_is_fixed(self):
        # Numeric stand-in for a projected model socket. No GLB or canvas.
        jumped, fixed, fallback, cuts = self.run_js("""
const model3d={focusSocket:'chest',actions:{wave:0}};
const tracked={...toy,model3d,joints:[{id:'chest',at:[35,-120]}]};
const local=dx=>key([{t:0},{t:.35,x:dx},{t:1,x:dx}],{joint:'chest'});
const active=measure([local(130)],{actors:[tracked]});
const stable=measure([step(130),local(-130)],{actors:[tracked]});
const absent=measure([step(130)],{actors:[{...toy,model3d}]});
const score={scene:{actors:[tracked]},duration:2000,clips:[
  {actor:'toy',action:'motionClip',start:100,end:500,span:400},
  {actor:'toy',action:'wave',start:760,end:1210,span:450}]};
return [active,stable,absent,ActingReview.schedule(score,[0,500,1000,1500,2000]).cuts];
""")
        self.assertEqual(jumped["jumps"][0]["code"], "acting-root-jump")
        self.assertIn("chest", jumped["issues"][0]["detail"])
        self.assertEqual(jumped["jumps"][0]["delta"], 130)
        self.assertFalse(fixed["issues"])
        self.assertEqual(fallback["jumps"][0]["delta"], 130)
        self.assertEqual(cuts, [100, 500, 760, 1210])

    def test_sampling_cost_is_bounded_and_disclosed(self):
        row = self.run_js("""
return measure([key([{t:0},{t:.5,x:1},{t:1,x:0}],{cycles:200})]);
""")
        self.assertGreater(row["omitted"], 0)
        self.assertLessEqual(row["sampled"], 160)
        self.assertEqual(row["candidates"], row["sampled"] + row["omitted"])
        self.assertFalse(row["issues"])


if __name__ == "__main__":
    unittest.main()
