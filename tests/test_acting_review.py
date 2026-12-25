"""Regression checks for local acting review, without artwork, media or sample books."""

from contextlib import redirect_stdout
from importlib.util import module_from_spec, spec_from_file_location
from io import StringIO
import json
from pathlib import Path
import shutil
import subprocess
import sys
import unittest
from unittest.mock import patch

SKILL = Path(__file__).resolve().parents[1] / "plugins/courseforge-picture-book/skills/courseforge-picture-book"
SCRIPTS = SKILL / "scripts"
MOTION = SKILL / "assets/motion"


def module(name):
    spec = spec_from_file_location("_acting_test_" + name, SCRIPTS / (name + ".py"))
    result = module_from_spec(spec)
    with patch.object(sys, "path", [str(SCRIPTS), *sys.path]):
        spec.loader.exec_module(result)
    return result


class ReviewOutput(unittest.TestCase):
    def test_index_escapes_fields_and_discloses_sampling_limits(self):
        book = dict(title='A & <B>', pages=[dict(id='p', title='"1"', text='<b>原文</b>')])
        row = dict(id="p", samples=56, issues=[dict(level="review", ms=1050, detail="人物 <a>")],
                   acting=dict(shots=[{}], candidates=41, omitted=40, probeCandidates=41, probeSelected=36,
                               skippedEvents=31, sheets=[dict(file='001-01.jpg', times=[1050])]))
        doc = module("acting_review").overview(book, [row])
        for token in ('零报错', '正常播放', '静音', '慢放', '抽样已截断', '省略 40', '另有 31', '36 / 41',
                      '00:01.050', '人物 &lt;a&gt;', 'A &amp; &lt;B&gt;', '&lt;b&gt;原文&lt;/b&gt;',
                      'src="001-01.jpg"', 'href="001-01.jpg"', "default-src 'none'"):
            self.assertIn(token, doc)
        self.assertNotIn('<script', doc.lower())
        self.assertNotIn('https:', doc)

    def test_review_only_becomes_fatal_in_strict_mode(self):
        audit = module("audit_book")
        for strict, errors, review, should_raise in [
            (False, 0, 1, False), (True, 0, 1, True), (True, 0, 0, False), (False, 1, 0, True)
        ]:
            with self.subTest(strict=strict, errors=errors, review=review):
                args = ["audit_book.py", "fixture.json", "--acting", "observations", "--frames", "stills"]
                if strict:
                    args.append("--strict")
                with patch.object(sys, "argv", args), redirect_stdout(StringIO()), patch.object(
                    audit, "audit", return_value=dict(errors=errors, review=review)
                ) as inspect:
                    if should_raise:
                        with self.assertRaises(SystemExit) as exit_code:
                            audit.main()
                        self.assertEqual(exit_code.exception.code, 1)
                    else:
                        audit.main()
                parsed = inspect.call_args.args[0]
                self.assertEqual(parsed.acting, Path("observations"))
                self.assertEqual(parsed.frames, Path("stills"))


@unittest.skipUnless(shutil.which("node"), "数值回归需要 Node.js")
class ActingGeometry(unittest.TestCase):
    # Exercise the real scene scheduler and pose solver. A geometry-only canvas
    # records which viewport and times were requested, without making images.
    def sample(self, body):
        engine = "\n".join(path.read_text(encoding="utf-8") for path in [
            MOTION / "pose.js", MOTION / "transport.js", SCRIPTS / "acting.js",
            SCRIPTS / "inspect_grips.js", SCRIPTS / "inspect_frames.js"])
        geometry = """
const narrow=[];
const context={getImageData:()=>({width:1,height:1,data:[0,0,0,0]}),drawImage(){},fillRect(){},fillText(){}};
const document={createElement:()=>({getContext:()=>context,toDataURL:()=>"stub"})};
const StageArt={stage:()=>()=>0,viewLeft:()=>0,foregroundFrame:()=>({x:0,y:0,scale:1})};
async function createScene(page,pool,canvas){
  const scene=page.scene;
  canvas.width=scene.view?.[1]||scene.size[0];canvas.height=scene.size[1];
  return (t,clips,current=scene,single=false)=>{
    if(single)narrow.push([t,current.narrowFrame?.scale,current.view[1]]);
    return Rig.sample(current,clips,t);
  };
}
const actor=(id,fields={})=>({id,at:[220,300],rig:'free',parts:[{shape:'ellipse',size:[80,60]}],...fields});
const key=(id,keys,fields={})=>({actor:id,action:'keyframes',ms:0,span:2000,keys,...fields});
const inspect=(actors,actions,acting,fields={})=>inspectFrames(
  {id:'p',version:2,track:{duration:2000},scene:{actors,actions,props:[],size:[960,480],...fields}},
  {},{fps:1,frames:true,number:1,acting});
"""
        code = engine + "\n" + geometry + "\n(async()=>{\n" + body + """
})().then(x=>console.log(JSON.stringify(x))).catch(e=>{console.error(e);process.exit(1)});
"""
        proc = subprocess.run(["node", "-"], input=code, text=True, encoding="utf-8",
                              capture_output=True, timeout=25)
        self.assertEqual(proc.returncode, 0, proc.stderr[-1000:])
        return json.loads(proc.stdout)

    def test_mirror_plateau_distortion_and_frames_compatibility(self):
        data = self.sample("""
const actors=[actor('turner'),actor('pale',{opacity:.5}),actor('stretch')];
const clips=[key('stretch',[{t:0,sx:3},{t:1,sx:3}]),
             {action:'turn',actor:'turner',ms:170,span:400,facing:'left'}];
const plain=await inspect(actors,clips,false);
const review=await inspect(actors,clips,true,{view:[0,480],narrowFrame:{scale:.67,anchorY:340}});
return {plain,review,narrow};
""")
        self.assertNotIn("acting", data["plain"])
        self.assertEqual(data["plain"]["issues"], [])
        self.assertEqual(data["plain"]["frames"], data["review"]["frames"])
        self.assertEqual([f["ms"] for f in data["plain"]["frames"]], [0, 500, 1000, 1500, 2000])
        issues = {v["code"]: v for v in data["review"]["issues"]}
        self.assertEqual(set(issues), {"acting-turn", "acting-opacity", "acting-stretch"})
        self.assertEqual(issues["acting-turn"]["actor"], "turner")
        self.assertEqual(issues["acting-turn"]["ms"], 370)
        self.assertEqual(issues["acting-opacity"]["actor"], "pale")
        self.assertGreaterEqual(issues["acting-opacity"]["ms"], 700)
        self.assertEqual(issues["acting-stretch"]["actor"], "stretch")
        self.assertTrue(all(v["level"] == "review" for v in issues.values()))
        times = [s["ms"] for s in data["review"]["acting"]["shots"]]
        self.assertTrue({369, 370, 371} <= set(times))
        self.assertEqual(data["narrow"], [[t, .67, 480] for t in times])

    def test_step_exposures_do_not_blend_or_trigger_false_ghosts(self):
        data = self.sample("""
const parts=[{on:'a',image:'pose1',size:[190,240]},{on:'b',image:'pose2',size:[190,240]},
             {on:'root',size:[80,60],opacity:.4}];
const toy=actor('toy',{parts,joints:[{id:'a'},{id:'b'}]});
const exposure=(joint,first)=>key('toy',[{t:0,opacity:first},{t:.37,opacity:1-first},
                                         {t:1,opacity:1-first}],{joint,interpolation:'step'});
const clips=[exposure('a',1),exposure('b',0),key('fade',[{t:0,opacity:0},{t:1,opacity:1}]),
             {action:'turn',actor:'still',ms:50,span:700,facing:'right'}];
const row=await inspect([toy,actor('fade'),actor('still')],clips,true);
const states=[739,740,741].map(t=>{
  const scene={actors:[toy],props:[]};
  const n=Rig.sample(scene,clips.slice(0,2).map(c=>({...c,start:0})),t).actors.toy.nodes;
  return [n.a.opacity,n.b.opacity];
});
return {row,states};
""")
        self.assertEqual(data["row"]["issues"], [])
        times = [s["ms"] for s in data["row"]["acting"]["shots"]]
        self.assertTrue({739, 740, 741} <= set(times))
        self.assertEqual(data["states"], [[1, 0], [0, 1], [0, 1]])

    def test_only_the_rendered_foreground_arm_can_cross_a_face(self):
        issues = self.sample("""
const events=[];
const coverage=({model},at,z)=>model.parts.some(part=>part.z>z&&!part.transparentPixel)?1:0;
const probe=ActingReview.monitor({size:[700,500]},(...event)=>events.push(event),coverage);
const p=(x,y,opacity=1)=>({x,y,sx:1,sy:1,opacity});
function body(id,z=40,opacity=1,far=false){
  const near=far?'farShoulder':'shoulder',end=far?'farHand':'hand';
  const model={id,rig:'biped',custom:true,parts:[{on:'head',size:[100,100],z:20},
    {on:near,end,z,opacity,size:[100,20]}]};
  const root=p(120,240);
  return {model,root,metrics:{arm:70,head:50},nodes:{root,head:p(120,100),eye:p(121,95),face:p(120,100),
    shoulder:p(60,100),hand:p(180,100),farShoulder:p(60,100),farHand:p(180,100)}};
}
const actors=[body('front'),body('behind',-10),body('hidden',50,0),body('far',50,1,true)];
const sleeveHole=body('clearSleeve'),emptyHead=body('emptyHead');
sleeveHole.model.parts[1].transparentPixel=true;
emptyHead.model.parts[0].transparentPixel=true;
actors.push(sleeveHole,emptyHead);
probe(115,{actors});return events;
""")
        self.assertEqual([(v[0], v[1], v[2], v[4]) for v in issues],
                         [("review", "acting-face", 115, "front"), ("review", "acting-face", 115, "far")])

    def test_short_opacity_hold_small_mirror_and_invisible_pose_do_not_warn(self):
        row = self.sample("""
const actors=[actor('short'),actor('mini',{parts:[{size:[8,8]}]}),
              actor('transparent',{parts:[{size:[150,220],opacity:0}]})];
const clips=[key('short',[{t:0,opacity:.4},{t:.25,opacity:1},{t:1,opacity:1}],{interpolation:'step'}),
             {action:'turn',actor:'mini',ms:120,span:220,facing:'left'},
             {action:'turn',actor:'transparent',ms:220,span:220,facing:'left'}];
return await inspect(actors,clips,true);
""")
        self.assertEqual(row["issues"], [])

    def test_drawings_and_overview_follow_what_is_actually_painted(self):
        result = self.sample("""
async function inspectPose(duplicate){
  const ids=['pose.a','pose.b','pose.c'];
  const model=actor('kid',{parts:ids.map(on=>({on,image:duplicate?'same':on,size:[140,150]})),
    joints:ids.map(id=>({id}))});
  const clips=ids.map((joint,i)=>key('kid',[0,.25,.6,1].map((t,j)=>({t,opacity:+(Math.min(j,2)===i)})),
    {joint,interpolation:'step'}));
  clips.push({action:'moveTo',actor:'kid',ms:0,span:2000,to:[600,300]});
  const row=await inspect([model],clips,true);
  return {issues:row.issues.map(x=>x.code),strip:row.acting.strip.times};
}
return [await inspectPose(false),await inspectPose(true)];
""")
        self.assertEqual(result[0], {"issues": [], "strip": [0, 1000, 2000]})
        self.assertIn("rigid", result[1]["issues"])

    def test_catching_palm_follows_next_pose_and_reports_a_bad_transfer(self):
        result = self.sample("""
async function handoff(gap,linked){
  const props=[{id:'item',at:[250,210],heldBy:'a',hands:1,
    ...(linked?{joint:'palm'}:{}),size:[10,10],fill:'#444'}];
  const actors=[actor('a',{rig:linked?'free':'biped',joints:[{id:'palm',at:[30,-90]}]}),
    actor('b',{at:[270+gap,300],joints:[{id:'palm',at:[-20,-90]}]})];
  const actions=[key('b',[{t:0},{t:.6,x:40},{t:1,x:40}],{joint:'palm',interpolation:'step'}),
    {action:'give',target:'item',actor:'a',toActor:'b',toJoint:'palm',hands:1,offset:[-20-gap,-90],ms:200,span:400}];
  const row=await inspect(actors,actions,true,{props});
  const scene={actors,actions,props};
  const clips=compile({scene,track:{duration:2000},version:2}).clips;
  const positions=[1400,599,600,2000,601].map(t=>{
    const p=Rig.sample(scene,clips.filter(c=>c.start<=t),t).props.item;
    return [p.owner,p.at[0],p.at[1]];
  });
  return [row.issues.map(x=>x.code),positions];
}
return [await handoff(0,true),await handoff(48,true),await handoff(0,false),await handoff(48,false)];
""")
        for issues, poses in [result[0], result[2]]:
            self.assertEqual(issues, [])
            self.assertEqual(poses[0], ["b", 290, 210])
            self.assertEqual(poses[1][0], "a")
            self.assertEqual(poses[2:], [["b", 250, 210], ["b", 290, 210], ["b", 250, 210]])
        for bad in [result[1], result[3]]:
            self.assertIn("handoff", bad[0])

    def test_contact_throw_peak_and_dense_page_limits(self):
        data = self.sample("""
const score={duration:4000,clips:[
  {action:'grab',start:100,end:500,span:400},
  {action:'throw',start:1000,end:2000,span:1000,from:[150,75],to:[650,175],arc:100},
  {action:'turn',start:2000,end:2600,span:600},
  {action:'keyframes',interpolation:'step',start:2500,end:4000,span:1500,cycles:500,
   keys:[{t:0,x:0},{t:.5,x:1},{t:1,x:0}]}
]};
const s=ActingReview.schedule(score,[0,1000,2000,3000,4000]);
return {extra:s.extra,view:s.choose([])};
""")
        view = data["view"]
        times = {s["ms"] for s in view["shots"]}
        self.assertLessEqual(len(data["extra"]), 480)
        self.assertLessEqual(len(times), 30)
        self.assertTrue({0, 500, 1000, 1375, 2000, 2299, 2300, 2301, 4000} <= times)
        self.assertGreater(view["skippedEvents"], 0)
        self.assertGreater(view["omitted"], 0)
        self.assertEqual(len(times) + view["omitted"], view["candidates"])


if __name__ == "__main__":
    unittest.main()
