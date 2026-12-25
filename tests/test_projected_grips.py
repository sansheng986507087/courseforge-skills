"""Numeric grip checks. No GLB, artwork, audio or export is needed."""

from pathlib import Path
import shutil
import subprocess
import unittest


SKILL = Path(__file__).resolve().parents[1] / "plugins/courseforge-picture-book/skills/courseforge-picture-book"
MOTION = SKILL / "assets/motion"
SCRIPTS = SKILL / "scripts"


@unittest.skipUnless(shutil.which("node"), "数值检查需要 Node.js")
class ProjectedGrips(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.runtime = "\n".join(path.read_text(encoding="utf-8") for path in (
            MOTION / "pose.js", MOTION / "transport.js", SCRIPTS / "inspect_grips.js",
            SCRIPTS / "inspect_frames.js"))
        cls.helpers = """
const assert=require('node:assert/strict'),pt=Rig.point;
function body(){
  const model3d={hands:['right','left'],sockets:{right:0,left:1}};
  const a={hands:2,model:{id:'arm',model3d},nodes:{right:pt(100,210),left:pt(200,210)}};
  const p={root:pt(100,210),model:{id:'rod',grips:[[0,0],[100,0]]},
           link:{joint:'right',offset:[0,0],u:1}};
  return {a,p};
}
function check({a,p}){
  const issues=[],out={holds:0,maxGripError:0,secondaryHolds:0,maxSecondaryGripError:0,issues};
  inspectGrips(a,p,420,out,(level,code,ms,detail,actor)=>issues.push({level,code,ms,detail,actor}),Rig);
  return out;
}
// The numerical sampler and the inspector are real. Replace only the surface
// readback and the GLB projection so no assets or graphics context are needed.
const context={getImageData:()=>({width:1,height:1,data:[0,0,0,0]})};
const document={createElement:()=>({getContext:()=>context})};
const StageArt={stage:()=>()=>0,foregroundFrame:()=>({x:0,y:0,scale:1})};
const MeshStage={mode:()=>'test',release(){},project(a,world){
  const {first,drift}=a.model;
  a.nodes[first]=pt(100,225);
  a.nodes[first==='right'?'left':'right']=pt(200,225+drift(world.ms));
}};
async function createScene(page){
  return (time,clips)=>Rig.sample(page.scene,clips,time);
}
function actor(id,first,drift){
  return {id,first,drift,at:[100,300],rig:'free',model3d:body().a.model.model3d};
}
function inspect(actors,actions,prop={}){
  const props=[{id:'bar',at:[97,225],grips:[[3,0],[103,0]],...prop}];
  const scene={size:[640,400],actors,props,actions};
  return inspectFrames({id:'test',version:2,scene,track:{duration:2000}},{},{fps:4});
}
"""

    def run_js(self, test):
        code = "\n".join((self.runtime, self.helpers, "(async()=>{", test,
                          "})().catch(e=>{console.error(e);process.exitCode=1});"))
        proc = subprocess.run(["node", "-"], input=code, encoding="utf-8", capture_output=True, timeout=20)
        self.assertEqual(proc.returncode, 0, proc.stderr[-1600:])

    def test_swapped_primary_rotated_prop_and_local_offset(self):
        self.run_js("""
const {a,p}=body();
// A rotated, mirrored grip pair transforms to (388,306) and (388,326).
p.root=pt(400,300,90,2,-3);
p.model.grips=[[3,-4],[13,-4]];
p.link={joint:'left',offset:[2,-2],u:1};
a.nodes.left=pt(382,310,90,-2,3);
a.nodes.right=pt(388,326);
const before=JSON.stringify({a,p}),r=check({a,p});
assert.deepEqual(r.issues,[]);
assert.equal(r.holds,2);
assert.equal(r.secondaryHolds,1);
assert.ok(r.maxGripError<1e-8);
assert.equal(before,JSON.stringify({a,p}));
a.nodes.left.y+=3;
a.nodes.right.x-=9;
const bad=check({a,p});
assert.equal(bad.maxGripError,9);
assert.equal(bad.maxSecondaryGripError,9);
assert.deepEqual(bad.issues.map(v=>v.code),['grip','grip-secondary']);
assert.match(bad.issues[0].detail,/left/);
assert.match(bad.issues[1].detail,/right/);
""")

    def test_thresholds_use_projected_span_and_primary_stays_exact(self):
        self.run_js("""
for(const [scale,delta,expected] of [
  [.2,2,null],[.2,2.1,'review'],[.2,6,'review'],[.2,6.1,'error'],
  [1,2,null],[1,2.1,'review'],[1,10,'review'],[1,10.1,'error'],
  [4,8,null],[4,8.1,'review'],[4,40,'review'],[4,40.1,'error']]){
  const {a,p}=body();
  p.root.sx=scale;
  a.nodes.left=pt(100+100*scale,210+delta);
  const r=check({a,p});
  assert.equal(r.issues.length,Number(!!expected));
  if(expected){
    assert.equal(r.issues[0].code,'grip-secondary');
    assert.equal(r.issues[0].level,expected);
    assert.equal(r.issues[0].actor,'arm');
    assert.equal(r.issues[0].ms,420);
  }
  assert.ok(Math.abs(delta-r.maxSecondaryGripError)<1e-8);
  assert.equal(r.maxGripError,r.maxSecondaryGripError);
}
const {a,p}=body();
a.nodes.right.x+=1;
assert.deepEqual(check({a,p}).issues,[]);
a.nodes.right.x+=.01;
assert.deepEqual(check({a,p}).issues.map(v=>v.code),['grip']);
""")

    def test_single_hand_custom_attachment_and_ordinary_ik(self):
        self.run_js("""
const {a,p}=body();
a.hands=1;
delete a.nodes.left;
p.model.grips.pop();
const one=check({a,p});
assert.deepEqual([one.holds,one.secondaryHolds,one.issues],[1,0,[]]);
a.hands=2;
delete a.model.model3d.hands;
const old=check({a,p});
assert.deepEqual([old.holds,old.secondaryHolds,old.issues],[1,0,[]]);
delete a.model.model3d;
assert.equal(check({a,p}).holds,1);
p.link=null;
a.nodes={hand:pt(100,210),farHand:pt(100,210)};
const ik=check({a,p});
assert.deepEqual([ik.holds,ik.secondaryHolds,ik.issues],[2,0,[]]);
a.nodes.farHand.x+=3;
assert.deepEqual(check({a,p}).issues.map(v=>v.code),['grip']);
a.hands=1;
assert.deepEqual(check({a,p}).issues,[]);
""")

    def test_broken_pair_missing_node_and_nonfinite_coordinates(self):
        self.run_js("""
for(const change of [
  ({p})=>p.model.grips.pop(),
  ({p})=>p.link=null,
  ({p,a})=>{p.link.joint='hook';a.nodes.hook=pt(100,210)},
  ({a})=>a.model.model3d.hands=['right','right'],
  ({a})=>a.model.model3d.sockets.left=0,
  ({a})=>delete a.model.model3d.sockets.left]){
  const input=body();
  change(input);
  const row=check(input);
  assert.deepEqual(row.issues.map(v=>[v.level,v.code]),[['error','grip-pair']]);
  assert.equal(row.secondaryHolds,0);
}
const {a,p}=body();
delete a.nodes.left;
assert.deepEqual(check({a,p}).issues.map(v=>v.code),['socket']);
a.nodes.left=pt(NaN,1);
const invalid=check({a,p});
assert.deepEqual(invalid.issues.map(v=>v.code),['coordinates']);
assert.equal(invalid.maxGripError,0);
assert.equal(invalid.secondaryHolds,0);
""")

    def test_real_inspector_filters_transition_and_reports_worsening_separation(self):
        self.run_js("""
const worker=actor('worker','right',t=>t<400||t>=1600?70:t<500?0:t<1000?4:14);
const actions=[{action:'grab',actor:'worker',target:'bar',hands:2,joint:'right',ms:0,span:400},
               {action:'release',actor:'worker',target:'bar',ms:1600,span:100}];
const row=await inspect([worker],actions);
assert.deepEqual(row.issues.map(i=>[i.code,i.level,i.ms]),
                 [['grip-secondary','review',500],['grip-secondary','error',1000]]);
assert.equal(row.maxGripError,14);
assert.equal(row.maxSecondaryGripError,14);
assert.ok(row.secondaryHolds>=4);
assert.equal(row.holds,row.secondaryHolds*2);
const single=await inspect([worker],[{...actions[0],hands:1},actions[1]]);
assert.deepEqual(single.issues,[]);
assert.equal(single.secondaryHolds,0);
assert.equal(single.maxSecondaryGripError,0);
""")

    def test_handoff_starts_checking_the_receivers_other_hand_at_contact(self):
        self.run_js("""
const donor=actor('donor','right',()=>45); // The donor is using one hand.
const receiver=actor('receiver','left',t=>t===600?17:0);
const action={action:'give',actor:'donor',target:'bar',toActor:'receiver',
              toJoint:'left',hands:2,ms:200,span:400};
const row=await inspect([donor,receiver],[action],{heldBy:'donor',joint:'right',hands:1});
assert.deepEqual(row.issues.map(i=>[i.actor,i.code,i.ms]),[['receiver','grip-secondary',600]]);
assert.match(row.issues[0].detail,/right/);
assert.equal(row.maxSecondaryGripError,17);
assert.ok(row.holds>2*row.secondaryHolds);
""")


if __name__ == "__main__":
    unittest.main()
