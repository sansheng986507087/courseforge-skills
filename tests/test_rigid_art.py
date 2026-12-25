"""Numerical-only acting checks. No artwork, sound, canvas output or GLB files."""

from pathlib import Path
import shutil
import subprocess
import unittest


SKILL = Path(__file__).resolve().parents[1] / "plugins/courseforge-picture-book/skills/courseforge-picture-book"
MOTION = SKILL / "assets/motion"
SCRIPTS = SKILL / "scripts"


@unittest.skipUnless(shutil.which("node"), "数值检查需要 Node.js")
class RigidArt(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.runtime = "\n".join(path.read_text(encoding="utf-8") for path in (
            MOTION / "pose.js", MOTION / "transport.js", SCRIPTS / "acting.js",
            SCRIPTS / "inspect_grips.js", SCRIPTS / "inspect_frames.js"))
        cls.helpers = """
const assert=require('node:assert/strict'),pt=Rig.point;
const document={createElement:()=>({getContext:()=>({getImageData:()=>({width:1,height:1,data:[0,0,0,0]})})})};
const MeshStage={mode:()=>'test',release(){},project(a){a.nodes.palm=pt(300,250)}};
// Simulate an alpha readback, leaving the timeline, grips and pose solver intact.
function coverage({model,nodes},at,depth){
  return (model.fill==='ink'||(model.parts||[]).some(p=>p.image!=='transparent'&&
    p.fill!=='none'&&(p.opacity??1)>.4&&nodes[p.on||'root']?.opacity>.3&&
    (p.z??40)>depth&&(!p.noMouth||at.y<nodes.mouth.y-1)))?1:0;
}
const StageArt={stage:()=>coverage,viewLeft:()=>0,foregroundFrame:()=>({x:0,y:0,scale:1})};
ActingReview.comparisons=async()=>({});
async function createScene({scene}){
  return (t,clips)=>{
    const world=Rig.sample(scene,clips,t);
    if(scene.inject)scene.inject(world.actors.a,t);
    return world;
  };
}
const head={image:'face',on:'head',size:[136,132]};
const arm={image:'arm',on:'shoulder',end:'hand',size:[105,38]};
const actor=(parts,extra={})=>({id:'a',at:[300,410],rig:'biped',custom:true,parts,...extra});
const act=(action,extra={})=>({action,actor:'a',ms:100,span:700,...extra});
async function check(a,actions=[],extra={},acting=true){
  const scene={actors:[a],size:[800,520],actions,props:[],...extra};
  const result=await inspectFrames({id:'test',version:2,scene,track:{duration:1200}}, {}, {fps:4,acting});
  return result.issues;
}
const codes=rows=>rows.map(x=>x.code);
"""

    def run_js(self, test):
        script = "\n".join((self.runtime, self.helpers, "(async()=>{", test,
                            "})().catch(e=>{console.error(e);process.exitCode=1});"))
        p = subprocess.run(["node", "-"], input=script, encoding="utf-8", capture_output=True, timeout=25)
        self.assertEqual(p.returncode, 0, p.stderr[-1600:])

    def test_static_face_only_in_acting_and_no_duplicate_gesture_warning(self):
        self.run_js("""
const look=act('look'),painted=actor([head]);
assert.deepEqual(await check(painted,[look],{},false),[]);
const result=await check(painted,[look]);
assert.deepEqual(codes(result),['acting-rigid-face']);
assert.equal(result[0].level,'review');
assert.equal(result[0].actor,'a');
assert.ok(result[0].ms>=look.ms);
const explicit=await check(painted,[act('blink'),act('speak')]);
assert.deepEqual(codes(explicit),['acting-expression','acting-expression']);
assert.deepEqual(await check(painted,[act('speak',{sounds:[]})]),[]);
const free=actor([head],{rig:'free',joints:[{id:'head',at:[0,-130]}]});
assert.deepEqual(codes(await check(free,[look])),['acting-rigid-face']);
""")

    def test_overlay_and_exempt_illustrations(self):
        self.run_js("""
const look=[act('look')];
assert.deepEqual(codes(await check(actor([head],{custom:false}),look)),['acting-rigid-face']);
for(const model of [
  actor([],{custom:false}),actor([{...head,z:19}],{custom:false}),
  actor([{...head,noMouth:true}],{custom:false}),actor([{...head,image:'transparent'}]),
  actor([{...head,opacity:0}]),actor([head],{opacity:0}),
  actor([head,{...head,image:'smile'}]),actor([head,{on:'eye',fill:'ink'}]),
  actor([head,{on:'lip',fill:'ink'}],{joints:[{id:'lip',parent:'mouth'}]}),
  actor([head],{rig:'free',model3d:{}}),actor([{on:'root',image:'tool'}],{rig:'free'}),
  actor([{image:'art',on:'pose.A'}],{rig:'free',joints:[{id:'pose.A'}]})
])assert.deepEqual(await check(model,look),[]);
assert.deepEqual(await check(actor([{...head,image:'transparent'}]),[act('blink')]),[]);
assert.deepEqual(await check(actor([{image:'art',on:'pose.A'}],{rig:'free',
  joints:[{id:'pose.A'}]}),[act('speak')]),[]);
""")

    def test_cross_elbow_art_must_really_stretch_and_be_visible(self):
        self.run_js("""
const clips=[act('keyframes',{joint:'hand',keys:[{t:0},{t:.5,x:90},{t:1}]})];
const stretched=await check(actor([arm]),clips);
assert.ok(codes(stretched).includes('acting-sleeve'));
assert.equal(stretched.find(x=>x.code==='acting-sleeve').ms,450);
const reverse={...arm,on:'hand',end:'shoulder'};
assert.ok(codes(await check(actor([reverse]),clips)).includes('acting-sleeve'));
for(const parts of [[{...arm,image:'transparent'}],[{...arm,opacity:0}],
   [{...arm,end:'elbow'},{...arm,on:'elbow'}]]){
  assert.ok(!codes(await check(actor(parts),clips)).includes('acting-sleeve'));
}
const scale=act('keyframes',{joint:'root',keys:[{t:0},{t:.5,sx:.66,sy:.66},{t:1}]});
assert.ok(!codes(await check(actor([arm]),[scale])).includes('acting-sleeve'));
""")

    def test_reach_issues_require_the_active_visible_limb(self):
        self.run_js("""
function state(side,code,distance,other={}){
  return {inject:a=>{
    a.reach={weight:1,hands:2};a.reachIssues=[{side,code,distance,reach:100}];
    Object.assign(a,other);
  }};
}
const normal=actor([],{custom:false});
const over=state('near','overreach',125),fold=state('far','folded',4);
assert.deepEqual(codes(await check(normal,[],over)),['acting-overreach']);
assert.deepEqual(codes(await check(normal,[],fold)),['acting-folded']);
assert.deepEqual(codes(await check(actor([arm]),[],over)),['acting-overreach']);
assert.deepEqual(await check(normal,[],over,false),[]);
for(const sample of [state('near','overreach',105),state('near','folded',10),
  state('near','overreach',125,{driven:true}),state('far','folded',4,{reach:{hands:1,weight:1}}),
  state('near','overreach',125,{reach:{hands:1,weight:.1}})])
  assert.deepEqual(await check(normal,[],sample),[]);
for(const m of [actor([head]),actor([{...arm,image:'transparent'}]),actor([arm],{opacity:0}),
                actor([],{custom:false,hide:['arm','hand']})])
  assert.deepEqual(await check(m,[],over),[]);
""")

    def test_real_solver_reaches_and_held_objects(self):
        self.run_js("""
const model=actor([],{custom:false});
const shoulder=Rig.sample({actors:[model],props:[]},[],450).actors.a.nodes.shoulder;
const folded=act('reach',{to:[shoulder.x,shoulder.y],hands:1});
const rows=await check(model,[folded]);
assert.deepEqual(codes(rows),['acting-folded']);
assert.equal(rows[0].ms,450);
const far=act('reach',{to:[495,220],hands:1});
const long=await check(model,[far]);
assert.deepEqual(codes(long),['acting-overreach']);
assert.match(long[0].detail,/近侧/);
assert.deepEqual(codes(await check(model,[far],{},false)),['reach']);
const ordinary={id:'rod',heldBy:'a',at:[495,255],size:[30,20],fill:'ink',hands:1};
assert.deepEqual(codes(await check(model,[],{props:[ordinary]})),['acting-overreach']);
const custom=actor([],{custom:false,joints:[{id:'mount',at:[64,-120]}]});
assert.deepEqual(await check(custom,[],{props:[{...ordinary,joint:'mount'}]}),[]);
""")

    def test_contact_gap_at_pickup_and_only_large_visible_holding_offsets(self):
        self.run_js("""
const model=actor([],{rig:'free',model3d:{hands:['palm','other'],sockets:{palm:1,other:2}}});
const grab=act('grab',{target:'tool',joint:'palm',hands:1});
const tool={id:'tool',at:[560,250],size:[40,20],fill:'ink'};
const far=await check(model,[grab],{props:[tool]});
assert.deepEqual(codes(far),['acting-grab-gap']);
assert.equal(far[0].ms,100);
assert.deepEqual(await check(model,[grab],{props:[{...tool,at:[305,250]}]}),[]);
assert.deepEqual(await check(model,[grab],{props:[{...tool,fill:'transparent'}]}),[]);
const held={...tool,at:[0,0],heldBy:'a',hands:1,joint:'palm'};
assert.deepEqual(await check(model,[],{props:[held]}),[]);
const wrong={...held,offset:[210,0]};
assert.deepEqual(codes(await check(model,[],{props:[wrong]})),['acting-hold-offset']);
assert.deepEqual(codes(await check(model,[],{props:[{...held,grips:[[210,0]]}]})),['acting-hold-offset']);
assert.deepEqual(await check(model,[],{props:[{...wrong,fill:'transparent'}]}),[]);
assert.deepEqual(await check(model,[],{props:[wrong]},false),[]);
""")


if __name__ == "__main__":
    unittest.main()
