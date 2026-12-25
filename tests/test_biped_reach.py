"""Use the shipped rig directly, with only numeric poses and grip coordinates."""
from pathlib import Path
import shutil
import subprocess
import unittest


POSE = (Path(__file__).resolve().parents[1] / "plugins/courseforge-picture-book"
        / "skills/courseforge-picture-book/assets/motion/pose.js")

HARNESS = r"""
const assert=require('node:assert/strict');
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+' != '+y);
const grips=[[-6,1],[7,-2]];
function held(at,actor={},prop={},clips=[]){
  const scene={actors:[{id:'kid',at:[0,0],rig:'biped',reachAssist:true,...actor}],
               props:[{id:'box',at,heldBy:'kid',hands:2,...prop}]};
  Rig.prepare(scene,clips);
  return ms=>Rig.sample(scene,clips,ms);
}
function checkBody(a){
  assert.deepEqual(a.reachIssues,[]);
  const n=a.nodes,k=a.model.scale||1;
  for(const [u,v,w] of [[n.shoulder,n.elbow,n.hand],[n.farShoulder,n.farElbow,n.farHand]]){
    close(dist(u,v),k*a.metrics.arm);
    close(dist(v,w),k*a.metrics.arm);
    assert.ok(((v.x-u.x)*(w.y-u.y)-(v.y-u.y)*(w.x-u.x))*a.dir<0,'elbow flipped');
  }
  for(const [u,v,w] of [[n.hip,n.knee,n.ankle],[n.farHip,n.farKnee,n.farAnkle]]){
    close(dist(u,v),k*a.metrics.leg);
    close(dist(v,w),k*a.metrics.leg);
  }
}
function contact(a,p){
  for(const [j,h] of [a.nodes.hand,a.nodes.farHand].entries()){
    const grip=p.model.grips?.[j]||[0,0];
    close(dist(Rig.local(p.root,Rig.point(...grip)),h),0);
  }
}
"""


@unittest.skipUnless(shutil.which("node"), "需要 Node.js 运行数值采样器")
class BipedReach(unittest.TestCase):
    def run_js(self, check):
        script = POSE.read_text(encoding="utf-8") + "\n" + HARNESS + check
        run = subprocess.run(["node", "-"], input=script.encode(), capture_output=True, timeout=20)
        self.assertEqual(run.returncode, 0, run.stderr.decode())

    def test_reach_grab_and_carry_share_the_stance_without_sliding(self):
        self.run_js(r"""
        for(const dir of [-1,1])for(const scale of [.85,1.3]){
          const at=[172*dir*scale,-125*scale],facing=dir<0?'left':'right';
          const clips=[
            {action:'reach',start:0,span:1400,actor:'kid',target:'box',hands:2,hold:true,useGrips:true},
            {action:'grab',start:1400,span:150,actor:'kid',target:'box',hands:2,pregrasp:true},
            {action:'carry',start:1550,span:2800,actor:'kid',target:'box',steps:4,loaded:true,
             to:[200*dir*scale,-43*scale]}
          ];
          const opts={grips,angle:18,heldBy:null,mass:2.1};
          const sample=held(at,{scale,facing},opts,structuredClone(clips));
          const legacy=held(at,{scale,facing,reachAssist:false},opts,structuredClone(clips));
          const initial=sample(0).actors.kid.nodes;
          const grasp=sample(1400).actors.kid.nodes;
          assert.ok((grasp.hip.x-initial.hip.x)*dir>4*scale);
          assert.ok(grasp.hip.y-initial.hip.y>5*scale);
          assert.ok((grasp.hip.angle-initial.hip.angle)*dir>10);
          assert.ok(Math.abs((grasp.shoulder.x-grasp.chest.x)*dir/scale+18.5)>1);
          assert.ok(legacy(1400).actors.kid.reachIssues.some(i=>i.code==='overreach'));
          let prev,locked=0;
          for(let frame=0;frame<=261;frame++){
            const ms=frame*1000/60,w=sample(ms),a=w.actors.kid;
            checkBody(a);
            assert.deepEqual(w.props.box.root,legacy(ms).props.box.root);
            if(ms>=1400)contact(a,w.props.box);
            if(ms<=1550)for(const f of ['foot','farFoot'])close(dist(initial[f],a.nodes[f]),0);
            if(prev&&a.contacts)for(const [side,f] of ['farFoot','foot'].entries()){
              const plant=a.contacts[side];
              if(plant!=null&&plant===prev.contacts?.[side]){
                close(dist(prev.nodes[f],a.nodes[f]),0);
                locked++;
              }
            }
            prev=a;
          }
          assert.ok(locked>150);
          const pose=sample(2477).actors.kid.nodes;
          sample(4350);sample(800);
          assert.deepEqual(sample(2477).actors.kid.nodes,pose);
        }
        """)

    def test_wrist_crossing_the_shoulder_does_not_flip_the_elbow(self):
        self.run_js(r"""
        const move={action:'place',start:100,span:3400,actor:'kid',target:'box',arc:0,to:[160,-202]};
        const sample=held([-130,-202],{}, {}, [move]);
        let previous,peak=0;
        for(let f=0;f<=210;f++){
          const ms=f*1000/60,w=sample(ms),a=w.actors.kid;
          checkBody(a);contact(a,w.props.box);
          if(previous)for(const id of ['elbow','farElbow']){
            peak=Math.max(peak,dist(a.nodes[id],previous[id]));
          }
          previous=a.nodes;
        }
        assert.ok(peak<12,'elbow jumped '+peak);
        """)

    def test_impossible_and_folded_targets_are_visible_to_the_auditor(self):
        self.run_js(r"""
        for(const reachAssist of [true,false]){
          const far=held([900,-400],{scale:2,reachAssist},{hands:1})(0);
          const a=far.actors.kid;
          const [issue]=a.reachIssues;
          assert.equal(a.reachIssues.length,1);
          assert.equal(issue.code,'overreach');
          assert.equal(issue.side,'near');
          close(issue.distance,dist(a.nodes.hand,a.nodes.shoulder)/2);
          close(issue.reach,134);
          close(dist(a.nodes.hand,far.props.box.root),0);
          close(a.nodes.foot.x,50);
          const shoulder=held([0,0],{},{heldBy:null})(0).actors.kid.nodes.shoulder;
          const key={action:'keyframes',actor:'kid',joint:'hip',start:0,span:1000,keys:[{t:0},{t:1}]};
          const folded=held([shoulder.x,shoulder.y],{reachAssist},{hands:1},[key])(0).actors.kid;
          assert.equal(folded.reachIssues[0].code,'folded');
          close(folded.reachIssues[0].distance,0);
          close(dist(folded.nodes.hand,shoulder),0);
          if(reachAssist)close(dist(folded.nodes.elbow,shoulder),67);
        }
        """)

    def test_give_keeps_rotated_grips_connected_through_the_handoff(self):
        self.run_js(r"""
        const scene={actors:[{id:'kid',at:[0,0],reachAssist:true},
                            {id:'pal',at:[260,0],facing:'left',reachAssist:true}],
          props:[{id:'box',at:[143,-125],heldBy:'kid',hands:2,grips,angle:25}]};
        const clips=[{action:'give',actor:'kid',target:'box',toActor:'pal',hands:2,
                      start:0,span:1400,angle:-28}];
        Rig.prepare(scene,clips);
        const sample=t=>Rig.sample(scene,clips,t);
        const on=sample(1400),before=sample(1399.999),after=sample(1400.001);
        assert.equal(before.props.box.owner,'kid');
        assert.equal(on.props.box.owner,'pal');
        for(const name of ['kid','pal']){
          contact(on.actors[name],on.props.box);
          checkBody(on.actors[name]);
          for(const id of ['hip','head','shoulder','hand','farHand','elbow']){
            assert.ok(dist(before.actors[name].nodes[id],after.actors[name].nodes[id])<.002,id);
          }
        }
        contact(sample(1701).actors.pal,sample(1701).props.box);
        assert.deepEqual(sample(1400).actors.kid.nodes,on.actors.kid.nodes);
        """)

    def test_opt_in_and_actor_driven_sockets_do_not_change_other_rigs(self):
        self.run_js(r"""
        const socket={joint:'hook',hands:1,offset:[5,-7],grips};
        const h={joints:[{id:'hook',parent:'hand',at:[3,6]}]};
        const on=held([450,-20],h,socket)(800),off=held([450,-20],{...h,reachAssist:false},socket)(800);
        assert.deepEqual(on.props.box.root,off.props.box.root);
        assert.deepEqual(on.actors.kid.nodes,off.actors.kid.nodes);
        assert.deepEqual(on.actors.kid.reachIssues,[]);
        for(const spec of [{rig:'free'},{rig:'quadruped'},{rig:'flyer'},{model3d:{}}]){
          const yes=held([300,-130],spec)(700),no=held([300,-130],{...spec,reachAssist:false})(700);
          assert.deepEqual(yes.actors.kid.nodes,no.actors.kid.nodes);
          assert.equal(yes.actors.kid.reachIssues,undefined);
        }
        const legacy=held([300,-130],{reachAssist:undefined})(700);
        assert.deepEqual(legacy.actors.kid.nodes,held([300,-130],{reachAssist:false})(700).actors.kid.nodes);
        """)


if __name__ == "__main__":
    unittest.main()
