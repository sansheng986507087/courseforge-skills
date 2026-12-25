"""Numerical checks of the shipped 2D sampler. No assets, browser or book are built."""
from pathlib import Path
import shutil
import subprocess
import unittest


POSE = (Path(__file__).resolve().parents[1] / "plugins/courseforge-picture-book"
        / "skills/courseforge-picture-book/assets/motion/pose.js")

HARNESS = r"""
const assert=require("node:assert/strict");
const distance=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' != '+b);
const short={hip:100,leg:43,spread:28};
function sample({metrics,dx=120,dy=0,scale=1,facing='right',steps=2,duration=2200,
                 action='walkTo',rig='biped',model3d,carry=false,height=16}={}){
  const actor={id:'kid',at:[200,400],rig,model3d,scale,facing,metrics};
  const props=carry?[{id:'bag',at:[306,241],heldBy:'kid',hands:2,grips:[[-8,2],[9,-1]],mass:2}]:[];
  const scene={actors:[actor],props};
  const clip={actor:'kid',id:'gate',start:0,end:duration,span:duration,action,steps,height,
              to:[200+dx,400+dy],...(carry?{target:'bag',loaded:true}:{})};
  Rig.prepare(scene,[clip]);
  return t=>Rig.sample(scene,t<0?[]:[clip],t);
}
function inspect(at,duration,scale=1){
  let previous,peak=0,holds=0,frameCount=0;
  const angles=[],supports=[0,0],lifts=[0,0];
  for(let j=0;j<=Math.ceil(duration*60/1000);j++){
    const ms=Math.min(j*1000/60,duration);
    const world=at(ms),a=world.actors.kid,n=a.nodes;
    const legs=[[n.farHip,n.farKnee,n.farAnkle,n.farFoot],[n.hip,n.knee,n.ankle,n.foot]];
    const length=a.metrics.leg*scale;
    const state=[];
    for(let side=0;side<2;side++){
      const [hip,knee,ankle,foot]=legs[side];
      close(distance(hip,knee),length);
      close(distance(knee,ankle),length);
      const extension=distance(hip,ankle)/(2*length);
      assert.ok(extension<.99,ms+' overextension '+extension);
      const bend=2*Math.acos(extension)*180/Math.PI;
      const plant=a.contacts[side],last=previous?.[side];
      if(last)peak=Math.max(peak,Math.abs(bend-last.bend));
      if(plant!=null){
        close(foot.angle,0);
        if(last?.plant===plant){close(distance(foot,last.foot),0);holds++}
        supports[side]++;angles.push(bend);
      }else lifts[side]++;
      state.push({foot,plant,bend});
    }
    if(world.props.bag){
      const bag=world.props.bag;
      for(const [i,hand] of [n.hand,n.farHand].entries()){
        const target=Rig.local(bag.root,Rig.point(...bag.model.grips[i]));
        close(distance(target,hand),0);
      }
    }
    assert.ok(a.contacts.some(i=>i!=null));
    previous=state;frameCount++;
  }
  assert.ok(holds>frameCount*.8);
  assert.ok([...supports,...lifts].every(v=>v>0));
  assert.ok(Math.max(...angles)-Math.min(...angles)>5);
  return peak;
}
"""


@unittest.skipUnless(shutil.which("node"), "需要 Node.js 运行数值采样器")
class BipedStride(unittest.TestCase):
    def run_js(self, check):
        script = POSE.read_text(encoding="utf-8") + "\n" + HARNESS + check
        result = subprocess.run(["node", "-"], input=script.encode(), capture_output=True, timeout=20)
        self.assertEqual(result.returncode, 0, result.stderr.decode())

    def test_short_legs_stay_bent_without_popping_or_losing_a_grip(self):
        self.run_js(r"""
        for(const carry of [false,true]){
          const at=sample({metrics:short,carry,action:carry?'carry':'walkTo'});
          assert.equal(at(1100).actors.kid.stepCount,2);
          assert.ok(inspect(at,2200)<4);
          const frame=at(915).actors.kid.nodes;
          at(2200);at(0);
          assert.deepEqual(at(915).actors.kid.nodes,frame);
          for(const t of [0,1100,2200]){
            const before=at(t-.001).actors.kid.nodes,after=at(t+.001).actors.kid.nodes;
            for(const key of ['hip','neck','head','foot','farFoot','knee','farKnee']){
              assert.ok(distance(before[key],after[key])<.01,key+' jumped at '+t);
            }
          }
        }
        """)

    def test_direction_mirrors_grades_and_final_plants(self):
        self.run_js(r"""
        for(const facing of ['right','left'])for(const dx of [-320,320]){
          for(const dy of [-72,0,72]){
            const at=sample({metrics:short,dx,dy,duration:3800,scale:1.25,facing,steps:5});
            assert.ok(inspect(at,3800,1.25)<12);
            const end=at(3800).actors.kid.nodes;
            close(end.root.x,200+dx);close(end.root.y,400+dy);
            const sign=facing==='right'?1:-1;
            close(end.foot.x,200+dx+sign*short.spread*1.25);
            close(end.farFoot.x,200+dx-sign*short.spread*1.25);
            close(end.foot.y,400+dy);close(end.farFoot.y,400+dy);
          }
        }
        """)

    def test_feasible_default_and_overlong_strides(self):
        self.run_js(r"""
        const normal=sample();
        close(normal(0).actors.kid.nodes.hip.y,290);
        assert.equal(normal(700).actors.kid.stepCount,2);
        assert.ok(inspect(normal,2200)<4);
        for(const action of ['walkTo','runTo']){
          for(const steps of [null,2]){
            const at=sample({action,steps,dx:620,dy:-105,height:30,duration:4600});
            assert.ok(at(500).actors.kid.stepCount>2);
            inspect(at,4600);
          }
        }
        """)

    def test_other_rigs_keep_their_own_timing(self):
        self.run_js(r"""
        for(const spec of [{rig:'free'},{rig:'quadruped'},{rig:'flyer'},{model3d:{}}]){
          const at=sample({...spec,metrics:short,steps:2,dx:590});
          const a=at(1100).actors.kid;
          assert.equal(a.stepCount,2);
          close(a.root.x,495);
          if(spec.rig==='free')assert.deepEqual(Object.keys(a.nodes),['root']);
          else close(a.nodes.hip.y,400-short.hip+Math.sin(1.1*3.72)*1.6);
        }
        """)


if __name__ == "__main__":
    unittest.main()
