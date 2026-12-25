"""Review the specific story clue in view, without exporting a picture book."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import unittest
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[1] / "plugins/courseforge-picture-book/skills/courseforge-picture-book"
SCRIPTS = ROOT / "scripts"


class AuthorMarks(unittest.TestCase):
    def test_author_only_checkpoints(self):
        with patch.object(sys, "path", [str(SCRIPTS), *sys.path]):
            from audit_book import focus_points
            from acting_review import overview
            mark = dict(subject="seed", ms=1190, note="<img> & leaf")
            source = {"pages": [dict(id="a", shot={"moments": [mark]}), dict(id="b")]}
            page = dict(id="a", scene={}, version=2, track={"duration": 1190})
            self.assertEqual(focus_points(source, {"pages": [page]}),
                             {"a": [dict(mark, joint="root", radius=0)]})
            for candidate in [[], [dict(page, version=1)], [dict(page, scene={"stillOnly": True})],
                              [dict(page, track={"duration": 500})]]:
                with self.subTest(candidate=candidate), self.assertRaisesRegex(ValueError, "a .*moments"):
                    focus_points(source, {"pages": candidate})
            content = overview(dict(title="B", pages=[dict(id="a", title="P", text="...")]),
                               [dict(id="a", focus=[dict(mark, joint="root", status="inside")])])
            self.assertIn("&lt;img&gt; &amp; leaf", content)
            self.assertIn("00:01.190", content)
            self.assertNotIn("<img> &", content)


@unittest.skipUnless(shutil.which("node"), "requires Node for numeric stage checks")
class FocusGeometry(unittest.TestCase):
    def data(self, body):
        src = "\n".join(p.read_text(encoding="utf-8") for p in [
            ROOT / "assets/motion/pose.js", ROOT / "assets/motion/paint.js", SCRIPTS / "acting.js"])
        case = """
const issues=[],flag=(level,code,ms,detail,id)=>issues.push([level,code,ms,id]);
const root=(x,y)=>({x,y,sx:1,sy:1,opacity:1});
const scene={size:[1080,720],view:[0,540],narrowFocus:['child']};
const world={actors:{child:{root:root(699,510),nodes:{eye:root(624,280)}}},
  props:{light:{root:root(241,432)},other:{root:root(955,640)}}};
function check(subject,joint='root',radius=0){
  const left=scene.view?StageArt.viewLeft(scene,world):0;
  return ActingReview.focus({subject,joint,radius,ms:4180},scene,world,left,
                            StageArt.foregroundFrame(scene,left),flag);
}
"""
        run = subprocess.run(["node", "-"], input=src + "\n" + case + body, capture_output=True,
                             encoding="utf-8", timeout=12)
        self.assertEqual(run.returncode, 0, run.stderr)
        return json.loads(run.stdout)

    def test_clue_can_be_offscreen_while_character_fits(self):
        values, issues = self.data("""
const result=[check('child','eye'),check('light'),check('other','root',24)];
scene.narrowFrame={scale:.8,anchorY:640,panX:-140};
result.push(check('light'));
scene.view=null;
result.push(check('light'));
console.log(JSON.stringify([result,issues]));""")
        self.assertEqual(values[0]["status"], "inside")
        self.assertEqual(values[1]["wide"], "inside")
        self.assertEqual(values[1]["narrow"], "outside")
        self.assertEqual(values[1]["narrowPoint"][0], -188)
        self.assertEqual(values[2]["narrow"], "clipped")
        self.assertAlmostEqual(values[3]["narrowPoint"][0], 15.6)
        self.assertEqual(values[3]["status"], "inside")
        self.assertEqual(values[4]["narrowPoint"], values[4]["widePoint"])
        self.assertEqual([x[1] for x in issues], ["acting-focus", "acting-focus"])

    def test_hidden_and_missing_anchor_have_different_outcomes(self):
        values, issues = self.data("""
world.actors.child.nodes.eye.opacity=0;
const result=[check('child','eye'),check('child','missing'),check('missing')];
console.log(JSON.stringify([result,issues]));""")
        self.assertTrue(values[0]["hidden"])
        self.assertEqual([x["status"] for x in values], ["review", "missing", "missing"])
        self.assertEqual([x[:2] for x in issues], [
            ["review", "acting-focus"], ["error", "acting-anchor"], ["error", "acting-anchor"]])

    def test_dense_action_sampling_keeps_requested_moments(self):
        times = self.data("""
const marks=Array.from({length:12},(_,i)=>({ms:1111+i*49,subject:'spot'+i}));
const track={duration:7200,clips:[{action:'keyframes',start:0,span:7200,cycles:500,keys:[{t:0},{t:1}]}]};
const review=ActingReview.schedule(track,[0,1800,3600,5400,7200],marks);
console.log(JSON.stringify(review.choose([]).shots.map(x=>x.ms)));""")
        self.assertTrue({1111 + i * 49 for i in range(12)}.issubset(times))
        self.assertLessEqual(len(times), 30)

    def test_ineffective_facial_gestures_do_not_warn_about_passive_poses(self):
        issues = self.data("""
const inspect=(id,extra={},gestures=['blink','smile','speak','look','nod'])=>{
  const rig={rig:'biped',id,custom:true,parts:[{on:'head',image:'one'}],...extra};
  const clips=gestures.map(action=>({actor:id,action,start:100,...(id==='silent'?{sounds:[]}:{})}));
  ActingReview.expressions({actors:[rig]},{clips},flag);
};
inspect('painted');inspect('builtin',{custom:false});inspect('mesh',{model3d:{}});
inspect('passive',{},['nod','look']);inspect('silent',{},['speak']);
inspect('rigged',{joints:[{id:'lid',parent:'eye'}],parts:[{on:'lid'},{on:'mouth'}]});
console.log(JSON.stringify(issues));""")
        self.assertEqual([x[-1] for x in issues], ["painted"] * 3 + ["rigged"])
        self.assertTrue(all(i[:2] == ["review", "acting-expression"] for i in issues))
