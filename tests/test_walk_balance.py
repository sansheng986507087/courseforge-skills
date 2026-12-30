"""Check the shipped flat-ground walk at arbitrary timestamps and page cuts."""
from pathlib import Path
import shutil
import subprocess
import unittest


MOTION = (Path(__file__).resolve().parents[1] / "plugins/courseforge-picture-book"
          / "skills/courseforge-picture-book/assets/motion")
HELPERS = r"""
const assert=require('node:assert/strict');
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b);
const dist=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
const metrics={hip:102,leg:58,arm:72,spread:27};
const names=['farFoot','foot'];
function walk({steps=7,dir=1,back=false,carry=false,cut=0,actor={},prop={},cue={},more=[]}={}){
  const scene={size:[1200,800],elapsed:cut,props:[],actors:[{id:'kid',at:[400,620],
    metrics,scale:1.2,facing:dir===1?'right':'left',...actor}]};
  if(carry)scene.props.push({id:'bag',heldBy:'kid',hands:2,angle:17,
    at:[400+dir*108,430],grips:[[-8,2],[8,-2]],...prop});
  const clips=[{actor:'kid',action:carry?'carry':'walkTo',start:-cut,span:steps*500,steps,
    to:[400+dir*(back?-1:1)*steps*84,620],height:22,...cue},...more];
  Rig.prepare(scene,clips);
  return ms=>Rig.sample(scene,clips,ms);
}
"""


@unittest.skipUnless(shutil.which("node"), "需要 Node.js 运行数值采样器")
class WalkBalance(unittest.TestCase):
    def run_js(self, check):
        src = "\n".join((MOTION / f).read_text(encoding="utf-8") for f in ("pose.js", "paint.js"))
        out = subprocess.run(["node", "-"], input=src + "\n" + HELPERS + check,
                             capture_output=True, encoding="utf-8", timeout=20)
        self.assertEqual(out.returncode, 0, out.stderr)

    def test_cruise_crosses_each_plant_without_braking_or_stretching_the_final_step(self):
        self.run_js(r"""
        for(const dir of [-1,1])for(const back of [false,true])for(const steps of [3,8,13]){
          const at=walk({steps,dir,back}),end=500*steps;
          const x=t=>at(t).actors.kid.root.x;
          close(x(0),400);
          close(x(end),400+dir*(back?-1:1)*steps*84);
          assert.ok(Math.abs(x(1)-x(0))<.001&&Math.abs(x(end)-x(end-1))<.001);
          const cruise=x(550)-x(500);
          let last;
          for(let t=0;t<=end;t+=10){
            const a=at(t).actors.kid,n=a.nodes;
            assert.equal(a.stepCount,steps);
            if(t>=550&&t<=end-750)close(x(t)-x(t-50),cruise);
            assert.ok(a.contacts.some(c=>c!==null));
            for(const [s,f] of names.entries()){
              const k=a.contacts[s];
              if(k!==null&&k===last?.contacts[s])close(dist(n[f],last.nodes[f]),0);
              const [hip,knee,ankle]=s?[n.hip,n.knee,n.ankle]:[n.farHip,n.farKnee,n.farAnkle];
              close(dist(hip,knee),1.2*metrics.leg);
              close(dist(knee,ankle),1.2*metrics.leg);
              assert.ok(dist(hip,ankle)<1.98*1.2*metrics.leg);
              if(t>=end-500&&k===steps-2)assert.ok(Math.abs(n[f].x-a.root.x)<1.15*metrics.leg*1.2);
            }
            last=a;
          }
        }
        """)

    def test_toe_and_heel_do_not_slide_during_roll_and_clear_the_floor_in_flight(self):
        self.run_js(r"""
        for(const dir of [-1,1])for(const back of [true,false]){
          const at=walk({dir,back}),id=back?'foot':'farFoot';
          const shoe=ms=>at(ms).actors.kid.nodes[id];
          const pivot=toe=>Rig.point((toe ? .62 : -.39)*metrics.leg,0);
          const edge=(ms,toe)=>Rig.local(shoe(ms),pivot(toe));
          for(const t of [17,24,477,484]){
            const toe=(t<250)!==back;
            assert.ok(shoe(t).angle*dir*(toe?1:-1)>0);
            close(dist(edge(t,toe),edge(t<250?0:500,toe)),0);
          }
          for(let t=0;t<=500;t+=4){
            assert.ok(Math.max(edge(t,false).y,edge(t,true).y)<=620.00001);
            assert.ok(shoe(t).y>=620-22*1.2-1e-6);
          }
          close(shoe(250).y,620-22*1.2);
          const flat=walk({dir,back,cue:{height:0}})(155).actors.kid.nodes[id];
          close(flat.y,620);close(flat.angle,0);
        }
        """)

    def test_load_follows_attenuated_rise_with_both_grips_exact_across_a_page_cut(self):
        self.run_js(r"""
        for(const dir of [1,-1]){
          const at=walk({dir,carry:true}),next=walk({dir,carry:true,cut:1070});
          const bag=[],hip=[];
          for(let t=1000;t<=1500;t+=5){
            const w=at(t),n=w.actors.kid.nodes,p=w.props.bag;
            bag.push(p.root.y);hip.push(n.hip.y);
            close(p.root.x-n.root.x,dir*108);
            for(const [s,hand] of [n.hand,n.farHand].entries())
              close(dist(hand,Rig.local(p.root,Rig.point(...p.model.grips[s]))),0);
          }
          const amplitude=ys=>Math.max(...ys)-Math.min(...ys);
          assert.ok(amplitude(bag)>1&&amplitude(bag)<amplitude(hip));
          assert.ok(bag.indexOf(Math.min(...bag))>hip.indexOf(Math.min(...hip)));
          close(at(0).props.bag.root.y,430);close(at(3500).props.bag.root.y,430);
          for(const t of [0,400,1201,31,0]){
            assert.deepEqual(at(1070+t).props.bag.root,next(t).props.bag.root);
            assert.deepEqual(at(1070+t).actors.kid.nodes,next(t).actors.kid.nodes);
          }
          close(walk({dir,carry:true,actor:{motionStyle:{bob:0}}})(1380).props.bag.root.y,430);
          const socket=walk({dir,carry:true,prop:{joint:'hand'}})(1320);
          const grip=Rig.local(socket.props.bag.root,Rig.point(...socket.props.bag.model.grips[0]));
          close(dist(grip,socket.actors.kid.nodes.hand),0);
          const place=walk({dir,carry:true,more:[{actor:'kid',target:'bag',action:'place',
            start:1320,span:800,to:[580,550]}]});
          close(dist(place(1320).props.bag.root,at(1320).props.bag.root),0);
          close(dist(place(2120).props.bag.root,Rig.point(580,550)),0);
        }
        """)

    def test_contact_shadows_remain_under_plants_and_obey_hidden_parts(self):
        self.run_js(r"""
        const scene={size:[1200,800],actors:[{id:'kid',at:[300,550]}],props:[]};
        const clips=[{actor:'kid',action:'walkTo',start:0,span:3000,steps:6,to:[720,550]}];
        Rig.prepare(scene,clips);
        const shadows=[];
        const ctx=new Proxy({ellipse(x,y,r){if(y===550)shadows.push(x)}},
          {get:(o,k)=>o[k]??(()=>{})});
        const draw=StageArt.stage({width:1200,height:800,getContext:()=>ctx},scene,{});
        function sample(t,hide=[]){
          scene.actors[0].hide=hide;shadows.length=0;draw(t,clips);return shadows.slice();
        }
        const early=sample(1110),late=sample(1370);
        assert.equal(early.length,3);
        assert.ok(late[0]>early[0]&&late[1]>early[1]);
        close(early[2],late[2]);
        assert.deepEqual(sample(1110,['leg']),early.slice(0,2));
        assert.deepEqual(sample(1110,['shadow']),[]);
        assert.equal(sample(3000).length,1);
        """)


if __name__ == "__main__":
    unittest.main()
