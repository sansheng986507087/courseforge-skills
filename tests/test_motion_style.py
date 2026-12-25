"""Numeric sampling only. Character timing should not change authored cues or contacts."""
from pathlib import Path
import shutil
import subprocess
import unittest


POSE = (Path(__file__).resolve().parents[1] / "plugins/courseforge-picture-book"
        / "skills/courseforge-picture-book/assets/motion/pose.js")

HARNESS = r"""
const assert=require('node:assert/strict');
const close=(actual,want)=>assert.ok(Math.abs(actual-want)<1e-7,actual+' != '+want);
const distance=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
const defaults={stride:1,lift:1,swing:1,bob:1,breath:1,blink_ms:3560};
const light={stride:.5,lift:.4,swing:.25,bob:.4,breath:.2,blink_ms:2200};
function play(style,action='walkTo',cue={},actor={},cut=0){
  const scene={actors:[{id:'kid',rig:'biped',at:[0,320],motionStyle:style,...actor}],
               props:[],elapsed:cut};
  const clips=action?[{actor:'kid',action,start:-cut,span:4000,to:[515,362],...cue}]:[];
  Rig.prepare(scene,clips);
  return ms=>Rig.sample(scene,clips,ms).actors.kid;
}
function pose(a){
  return [a.nodes,a.at,a.contacts,a.blink,a.jump,a.bob,a.flap,a.reachIssues];
}
"""


@unittest.skipUnless(shutil.which("node"), "需要 Node.js 运行数值采样器")
class MotionStyle(unittest.TestCase):
    def run_js(self, check):
        script = POSE.read_text(encoding="utf-8") + "\n" + HARNESS + check
        run = subprocess.run(["node", "-"], input=script.encode(), capture_output=True, timeout=20)
        self.assertEqual(run.returncode, 0, run.stderr.decode())

    def test_auto_stride_changes_cadence_but_preserves_stance_and_arrival(self):
        self.run_js(r"""
        for(const rig of ['biped','quadruped'])for(const dir of [-1,1]){
          const actor={rig,facing:dir<0?'left':'right'};
          const cue={to:[515*dir,320+42*dir]};
          const normal=play(undefined,'walkTo',cue,actor);
          assert.equal(normal(500).stepCount,8);
          for(const [style,count] of [[light,12],[{stride:1.25,lift:1.4,bob:1.2},6]]){
            const sample=play(style,'walkTo',cue,actor);
            assert.equal(sample(500).stepCount,count);
            let last,locked=0;
            for(let i=0;i<=240;i++){
              const a=sample(i*1000/60),n=a.nodes;
              assert.ok(a.contacts.some(k=>k!=null));
              for(const [s,foot] of ['farFoot','foot'].entries()){
                const k=a.contacts[s];
                if(last&&k!=null&&last.contacts[s]===k){
                  close(distance(n[foot],last.nodes[foot]),0);
                  if(rig==='quadruped'){
                    const front=s?'farFrontFoot':'frontFoot';
                    close(distance(n[front],last.nodes[front]),0);
                  }
                  locked++;
                }
              }
              if(rig==='biped'){
                for(const [h,k,f] of [[n.hip,n.knee,n.ankle],[n.farHip,n.farKnee,n.farAnkle]]){
                  close(distance(h,k),a.metrics.leg);
                  close(distance(k,f),a.metrics.leg);
                }
              }
              last=a;
            }
            assert.ok(locked>220);
            assert.deepEqual(last.at,cue.to);
            for(const id of ['foot','farFoot'])close(distance(last.nodes[id],normal(4000).nodes[id]),0);
          }
        }
        // Two cast members share a cue without sharing timing state.
        const scene={actors:[{id:'kid',at:[0,320],motionStyle:light},{id:'pal',at:[0,320]}],props:[]};
        const clips=scene.actors.map(({id})=>({actor:id,action:'walkTo',start:0,span:4000,to:[515,362]}));
        Rig.prepare(scene,clips);
        const pair=Rig.sample(scene,clips,981).actors;
        assert.equal(pair.kid.stepCount,12);
        assert.equal(pair.pal.stepCount,8);
        close(pair.kid.blink,1);close(pair.pal.blink,0);
        assert.deepEqual(pose(pair.kid),pose(play(light)(981)));
        assert.deepEqual(pose(pair.pal),pose(play(undefined)(981)));
        const short=play(light,'runTo',{steps:4,to:[240,320]});
        assert.equal(short(500).stepCount,4);
        const long=play({stride:1.25},'runTo',{steps:2,to:[780,170]});
        assert.ok(long(500).stepCount>=10);
        assert.deepEqual(long(4000).at,[780,170]);
        """)

    def test_lift_bob_and_arm_swing_are_independent_with_explicit_height_priority(self):
        self.run_js(r"""
        const cue={steps:4,to:[220,320]};
        for(const [action,height] of [['walkTo',27],['runTo',43]]){
          const usual=play(undefined,action,cue),soft=play(light,action,cue);
          close(usual(500).nodes.farFoot.y,320-height);
          close(soft(500).nodes.farFoot.y,320-height*light.lift);
          close(soft(500).bob,usual(500).bob*light.bob);
          for(const h of [0,19])close(play(light,action,{...cue,height:h})(500).nodes.farFoot.y,320-h);
          const wrist=({nodes:n})=>n.hand.x-n.shoulder.x-24;
          close(wrist(soft(1250)),wrist(usual(1250))*light.swing);
          const still=play({swing:0},action,cue)(1250);
          close(wrist(still),0);
          assert.deepEqual(still.nodes.head,usual(1250).nodes.head);
          for(let t=0;t<=4000;t+=20){
            const {nodes:n,metrics:m}=soft(t);
            for(const [arm,hand] of [[n.shoulder,n.hand],[n.farShoulder,n.farHand]]){
              assert.ok(distance(arm,hand)<2*m.arm);
            }
          }
        }
        for(const [action,height] of [['hopTo',90],['jump',108],['fallBack',64]]){
          const t=action==='hopTo'?2040:2000;
          close(play(light,action,{steps:1})(t).jump,height*.4);
          close(play(light,action,{steps:1,height:23})(t).jump,23);
        }
        const flight=play(light,'flyTo',{arc:79},{rig:'flyer'});
        const other=play(undefined,'flyTo',{arc:79},{rig:'flyer'});
        for(const t of [170,650,1600,2900,4000]){
          assert.deepEqual(flight(t).at,other(t).at);
          close(flight(t).flap,other(t).flap);
          close(flight(t).bob,other(t).bob*light.bob);
        }
        """)

    def test_breathing_and_blinks_use_story_time_and_keep_explicit_blinks(self):
        self.run_js(r"""
        for(const rig of ['biped','quadruped','flyer']){
          // Leave the knees room to absorb the full breathing amplitude.
          const actor={rig,metrics:{leg:67}};
          const silent=play({breath:0,blink_ms:0},null,{},actor);
          const normal=play(undefined,null,{},actor);
          const calm=play(light,null,{},actor);
          close(normal(2341).blink,1);
          close(silent(2341).blink,0);
          for(const t of [981,3181,5381,7581]){
            close(calm(t).blink,1);
            close(calm(t+125).blink,0);
            close(silent(t).nodes.hip.y,silent(0).nodes.hip.y);
            close(calm(t).nodes.hip.y-210,(normal(t).nodes.hip.y-210)*light.breath);
          }
          const cue=play({blink_ms:0},'blink',{span:600},{rig});
          close(cue(300).blink,1);
          close(cue(300).nodes.eye.sy,.03);
          close(cue(600).blink,0);
        }
        """)

    def test_reverse_seek_replay_and_cross_page_history_are_identical(self):
        self.run_js(r"""
        const style={...light,blink_ms:3619},cut=2400;
        for(const [rig,action] of [['biped','runTo'],['quadruped','hopTo'],['flyer','flyTo']]){
          const first=play(style,action,{}, {rig});
          const next=play(style,action,{}, {rig},cut);
          const frame=pose(first(cut));
          close(first(cut).blink,1);
          for(const dt of [0,11,745,1600,1444,25,0]){
            assert.deepEqual(pose(next(dt)),pose(first(cut+dt)));
          }
          first(4000);first(0);
          assert.deepEqual(pose(first(cut)),frame);
        }
        """)

    def test_default_style_and_unrelated_rigs_keep_their_original_poses(self):
        self.run_js(r"""
        for(const rig of ['biped','quadruped','flyer']){
          for(const action of ['walkTo','hopTo','flyTo','wave','turn','jump']){
            const old=play(undefined,action,{}, {rig}),same=play(defaults,action,{}, {rig});
            for(const t of [0,215,1650,2341,3090,4000])assert.deepEqual(pose(old(t)),pose(same(t)));
          }
        }
        for(const actor of [{rig:'free'},{rig:'biped',model3d:{}}]){
          const old=play(undefined,'walkTo',{},actor),ignored=play(light,'walkTo',{},actor);
          for(const t of [315,1400,2341,3975])assert.deepEqual(pose(old(t)),pose(ignored(t)));
        }
        """)


if __name__ == "__main__":
    unittest.main()
