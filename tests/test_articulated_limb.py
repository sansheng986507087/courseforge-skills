"""Verify joint geometry and drawing commands numerically, without creating media."""
from pathlib import Path
import shutil
import subprocess
import unittest

SOURCE = (Path(__file__).resolve().parents[1] /
          "plugins/courseforge-picture-book/skills/courseforge-picture-book/assets/motion/limb.js")
ACTING = SOURCE.parents[2] / "scripts/acting.js"


@unittest.skipUnless(shutil.which("node"), "关节轮廓数值测试需要 Node.js")
class ArticulatedLimb(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.lib = SOURCE.read_text(encoding="utf-8") + r"""
const assert=require('node:assert/strict');
const p=(x,y)=>({x,y}),o=p(0,0);
const near=(a,b,e=.000001)=>assert(Math.abs(a-b)<=e,[a,b,e]);
function area(r){
  let acc=0;
  for(let i=0;i<r.length;i++){
    const a=r[i],b=r[(i+1)%r.length];
    acc+=a.x*b.y-a.y*b.x;
  }
  return acc/2;
}
// Every angular sector has the same winding around the elbow. Together they
// must make exactly one turn, with no backwards edges or internal seams.
function winding(r,centre,sign=1){
  let angle=0;
  for(let i=0;i<r.length;i++){
    const a=r[i],b=r[(i+1)%r.length];
    const x=a.x-centre.x,y=a.y-centre.y,u=b.x-centre.x,v=b.y-centre.y;
    const cross=sign*(x*v-y*u);
    assert(Number.isFinite(cross)&&cross>=-1e-8);
    angle+=Math.atan2(cross,x*u+y*v);
  }
  near(angle,2*Math.PI);
  assert(r.length>=16&&r.length<600);
}
function outside(poly,x,y){
  let inside=false,dist=Infinity;
  for(let j=poly.length-1,i=0;i<poly.length;j=i++){
    const a=poly[j],b=poly[i],dx=b.x-a.x,dy=b.y-a.y;
    if((a.y>y)!==(b.y>y)&&(x-a.x)<dx*(y-a.y)/dy)inside=!inside;
    const k=Math.min(1,Math.max(0,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1)));
    dist=Math.min(dist,(x-a.x-k*dx)**2+(y-a.y-k*dy)**2);
  }
  return inside?0:Math.sqrt(dist);
}
function covers(poly,points,widths){
  for(let j=0;j<2;j++)for(let i=0;i<=4;i++){
    const f=i/4,a=points[j],b=points[j+1];
    const x=a.x+(b.x-a.x)*f,y=a.y+(b.y-a.y)*f,r=(widths[j]+(widths[j+1]-widths[j])*f)/2;
    for(let n=0;n<16;n++){
      const t=n*Math.PI/8;
      assert(outside(poly,x+r*Math.cos(t),y+r*Math.sin(t))<.11);
    }
  }
}
"""

    def check(self, body):
        run = subprocess.run(["node", "-"], input=self.lib + "\n" + body, timeout=20,
                             capture_output=True, encoding="utf-8")
        self.assertEqual(run.returncode, 0, run.stderr[-1400:])

    def review(self, body):
        self.check(ACTING.read_text(encoding="utf-8") + """
const node=(x,y)=>({x,y,sx:1,sy:1,opacity:1});
const across=[[40,180],[50,100],[150,100]];
const elbow=[[40,180],[100,100],[160,180]];
function checkArm(points,{custom=true,keys=['shoulder','elbow','hand'],part={},head={},
                          back=false,mask=true,repeat=false,extra=[]}={}){
  const [on,via,end]=keys,root=node(90,200);
  const nodes={root,head:node(100,100),eye:node(100,100),face:node(100,100),mouth:node(100,100)};
  keys.forEach((key,i)=>nodes[key]=node(...points[i]));
  const sleeve={shape:'limb',on,via,end,widths:[18,16,14],z:40,fill:'$sleeve',...part};
  const face={on:'head',size:[84,84],z:20,...head};
  const parts=custom?(back?[sleeve,face]:[face,sleeve]):[sleeve];
  parts.push(...extra);
  const model={id:'pupil',custom,rig:'biped',hide:['arm','farArm'],palette:{sleeve:'#fad'},parts};
  const a={model,nodes,root,metrics:{arm:85,head:42}};
  const coverage=({model:m,nodes:n},at,z)=>Number(m.parts.some(v=>{
    if((v.z??40)<=z||v.transparentPixel)return false;
    if(v.shape!=='limb')return true;
    assert.equal(m.palette.sleeve,'#fad');
    const r=LimbArt.outline(n[v.on],n[v.via],n[v.end],v.widths);
    return outside(r,at.x,at.y)<.01;
  }));
  const events=[];
  const probe=ActingReview.monitor({size:[700,500]},(level,code,t,msg,id)=>events.push([level,code,t,id]),
                                  mask?coverage:null);
  probe(137,{actors:[a]});
  if(repeat)probe(160,{actors:[a]});
  probe.finish();
  return events;
}
const hit=[['review','acting-face',137,'pupil']];
""" + body)

    def test_face_check_follows_both_segments_and_shared_joint(self):
        self.review("""
assert.deepEqual(checkArm(across),hit);
assert.deepEqual(checkArm([...across].reverse()),hit);
assert.deepEqual(checkArm(elbow,{repeat:true}),hit);
assert.deepEqual(checkArm(elbow,{keys:['farShoulder','farElbow','farHand']}),hit);
assert.deepEqual(checkArm(across,{keys:['hand','cuff','shoulder']}),hit);
assert.deepEqual(checkArm(across,{custom:false}),hit);
// This very long procedural sleeve is not a stretched shoulder-to-hand image.
assert.deepEqual(checkArm([[20,100],[100,100],[500,100]]),hit);
""")

    def test_face_check_ignores_chords_hidden_sleeves_and_trousers(self):
        self.review("""
const around=[[40,100],[100,175],[160,100]];
assert.deepEqual(checkArm(around,{mask:false}),[]);
assert.deepEqual(checkArm(elbow,{keys:['hip','knee','foot']}),[]);
assert.deepEqual(checkArm(elbow,{part:{z:-16}}),[]);
assert.deepEqual(checkArm(elbow,{part:{z:20},back:true}),[]);
assert.deepEqual(checkArm(elbow,{part:{z:20}}),hit);
assert.deepEqual(checkArm(elbow,{custom:false,part:{z:25}}),[]);
assert.deepEqual(checkArm(elbow,{custom:false,extra:[{on:'head',z:41}]}),[]);
assert.deepEqual(checkArm(elbow,{extra:[{on:'eye',z:41,transparentPixel:true}]}),hit);
assert.deepEqual(checkArm(elbow,{part:{opacity:0}}),[]);
assert.deepEqual(checkArm(elbow,{part:{transparentPixel:true}}),[]);
assert.deepEqual(checkArm(elbow,{head:{transparentPixel:true}}),[]);
assert.deepEqual(checkArm([[20,170],[40,150],[100,100]]),[]);
""")

    def test_inspector_reports_one_cause_at_the_peak_reach(self):
        engine = "\n".join(path.read_text(encoding="utf-8") for path in (
            SOURCE.with_name("pose.js"), SOURCE.with_name("transport.js"), ACTING,
            ACTING.with_name("inspect_grips.js"), ACTING.with_name("inspect_frames.js")))
        self.check(engine + """
const document={createElement:()=>({getContext:()=>({getImageData:()=>({width:1,height:1,data:[0,0,0,0]})})})};
const StageArt={stage:()=>({model})=>Number(!model.parts.some(v=>v.image==='empty')),
                viewLeft:()=>0,foregroundFrame:()=>({x:0,y:0,scale:1})};
ActingReview.comparisons=async()=>({});
async function createScene({scene}){
  return (t,clips)=>{
    const world=Rig.sample(scene,clips,t);
    scene.inject?.(world.actors.pupil,t);
    return world;
  };
}
const sleeve={shape:'limb',on:'shoulder',via:'elbow',end:'hand',widths:[18,16,14],fill:'#faa',z:40};
const face={on:'head',size:[100,100],z:20};
const body={id:'pupil',rig:'biped',at:[300,410]};
const dressed={...body,custom:true,parts:[face,sleeve]};
const cutout={...dressed,parts:[{image:'fabric',on:'shoulder',end:'hand',size:[110,34]}]};
const reach=x=>({action:'reach',to:[x,255],hands:1,actor:'pupil',ms:100,span:700});
async function check(model,actions,inject,acting=true,detail=false){
  const scene={actors:[model],actions,inject,size:[800,520],props:[]};
  const row=await inspectFrames({id:'case',version:2,scene,track:{duration:1200}},{},{fps:4,acting});
  return detail?row.issues:row.issues.map(i=>[i.code,i.ms]);
}
(async()=>{
  for(const model of [body,{...dressed,parts:[sleeve]},cutout]){
    for(const x of [495,540,720]){
      assert.deepEqual(await check(model,[reach(x)]),[['acting-overreach',450]]);
    }
  }
  const combined=await check(cutout,[reach(720)],null,true,true);
  assert.match(combined[0].detail,/袖子图/);
  const empty={...cutout,parts:[{...cutout.parts[0],image:'empty'}]};
  assert.deepEqual(await check(empty,[reach(720)]),[]);
  // An unsupported target or a different joint deforming at the same time
  // still needs the original diagnosis, separate from the near-arm target.
  const weak=a=>{if(a.reach)a.reach.weight=.2};
  assert.deepEqual(await check(body,[reach(720)],weak),[['acting-stretch',240]]);
  for(const distort of [a=>{a.nodes.head.sx=3},a=>{a.nodes.farElbow.x+=230}]){
    assert.deepEqual(await check(body,[reach(720)],distort),[['acting-stretch',0],['acting-overreach',450]]);
  }
  const bend=(a,t)=>{
    const n=a.nodes,{x,y}=n.face;
    Object.assign(n.shoulder,{x:x-60,y:y+80});
    Object.assign(n.elbow,{x:x-50,y});
    Object.assign(n.hand,{x:x+(t<700?10:50),y});
  };
  assert.deepEqual(await check(dressed,[],bend),[['acting-face',0]]);
  assert.deepEqual(await check(dressed,[],bend,false),[]);
  const kink=a=>{a.nodes.elbow.x+=230};
  assert.deepEqual(await check(body,[],kink),[['acting-stretch',0]]);
})().catch(e=>{console.error(e);process.exitCode=1});
""")

    def test_straight_span_taper_and_reversal(self):
        self.check("""
const a=p(-85,0),c=p(75,0),r=LimbArt.outline(a,o,c,[32,32,32]);
winding(r,o);
near(area(r),32*160+Math.PI*16**2,4);
near(Math.min(...r.map(q=>q.x)),-101);near(Math.max(...r.map(q=>q.x)),91);
const tapered=LimbArt.outline(a,o,c,[50,32,16]);
near(Math.min(...tapered.map(q=>q.x)),-110);
near(Math.max(...tapered.map(q=>q.x)),83);
assert.deepEqual(tapered,LimbArt.outline(c,o,a,[16,32,50]));
covers(tapered,[a,o,c],[50,32,16]);
""")

    def test_coincident_joints_foreshortening_and_acute_fold(self):
        self.check("""
const cases=[
  [o,o,o,[20,50,12]],[o,o,o,[17,6,50]],
  [p(-4,1),o,p(1,2),[13,56,11]],
  [o,o,p(-75,2),[10,35,17]],
  [p(-40,50),o,p(0,1e-9),[41,15,39]],
  [p(-110,0),o,p(-110,.001),[9,55,40]],
  [p(-98,0),o,p(-50,-39),[30,16,32]],
  [p(14,-55),o,p(1,-42),[27,44,52]]
];
for(const [a,b,c,widths] of cases){
  const ring=LimbArt.outline(a,b,c,widths);
  winding(ring,b);covers(ring,[a,b,c],widths);
  assert.deepEqual(ring,LimbArt.outline(c,b,a,[...widths].reverse()));
}
const collapsed=LimbArt.outline(o,o,o,[24,50,32]);
for(const v of collapsed)near(Math.hypot(v.x,v.y),25);
""")

    def test_continuity_through_a_full_rotation_and_repeated_seek(self):
        self.check("""
const first=p(-77,0),w=[36,30,21];
const at=t=>LimbArt.outline(first,o,p(82*Math.cos(t),82*Math.sin(t)),w);
const saved=at(1.6);
let previous=area(at(0));
for(let j=0;j<=720;j++){
  const ring=at(j*Math.PI/360);
  winding(ring,o);
  const next=area(ring);
  assert(Math.abs(next-previous)<80,[j,previous,next]);
  previous=next;
}
assert.deepEqual(at(1.6),saved);
""")

    def test_randomized_joints_cover_interpolated_diameters(self):
        self.check("""
let seed=456782;
const rand=()=>((seed=(Math.imul(16807,seed)+12345)&2147483647)/2147483647);
for(let i=0;i<500;i++){
  const a=p(rand()*220-110,rand()*220-110),c=p(rand()*220-110,rand()*220-110);
  const widths=[4+rand()*62,3+rand()*72,2+rand()*60];
  const ring=LimbArt.outline(a,o,c,widths);
  winding(ring,o);covers(ring,[a,o,c],widths);
}
""")

    def test_single_fill_and_outer_stroke_share_pinned_scaled_geometry(self):
        self.check("""
for(const facing of [-1,1]){
  const ops=[],points=[],colors=[];
  let pivot,angle,sx,sy;
  const ctx={
    globalAlpha:.7,
    save(){ops.push('save');this.previous=this.globalAlpha},
    restore(){ops.push('restore');this.globalAlpha=this.previous},
    translate(x,y){pivot=p(x,y)},rotate(t){angle=t},scale(x,y){sx=x;sy=y},
    beginPath(){ops.push('begin')},
    moveTo(x,y){ops.push('move');this.lineTo(x,y)},
    lineTo(x,y){
      const a=x*sx,b=y*sy;
      points.push(p(pivot.x+a*Math.cos(angle)-b*Math.sin(angle),pivot.y+a*Math.sin(angle)+b*Math.cos(angle)));
    },
    closePath(){ops.push('close')},
    fill(){ops.push('fill');near(this.globalAlpha,.7*.8*.5);assert.equal(this.fillStyle,'cream')},
    stroke(){ops.push('stroke');near(this.lineWidth,2.5);assert.equal(this.strokeStyle,'brown')}
  };
  const nodes={a:{x:43,y:21,sx:1.6*facing,sy:1.6,opacity:.8},b:p(43+41*facing,95),c:p(43+115*facing,49)};
  const part={on:'a',via:'b',end:'c',widths:[42,24,16],fill:'cream',stroke:'brown',strokeWidth:2.5,
              scale:1.25,opacity:.5};
  const resolve=ink=>{colors.push(ink);return ink};
  LimbArt.draw(ctx,part,nodes,resolve);
  assert.deepEqual(ops,['save','begin','move','close','fill','stroke','restore']);
  assert.deepEqual(colors,['cream','brown']);
  near(ctx.globalAlpha,.7);near(sx,2);near(sy,2*facing);
  winding(points,nodes.b,facing);
  covers(points,[nodes.a,nodes.b,nodes.c],[84,48,32]);
  const count=ops.length;
  LimbArt.draw(ctx,{...part,opacity:0},nodes,resolve);
  LimbArt.draw(ctx,{...part,scale:0},nodes,resolve);
  assert.equal(ops.length,count);
}
""")


if __name__ == "__main__":
    unittest.main()
