import fs from "node:fs";
import assert from "node:assert/strict";
const stage=process.argv[2]+'/assets/stage/';
const src=['three.min','model','camera','occlusion','render','software'].map(v=>fs.readFileSync(stage+v+'.js','utf8')).join('\n');
const run=new Function('assert',src+'\n'+test.toString()+';test();');
run(assert);
function test(){
  const work={stage:{},parts:[
    {id:'a',center:[0,0,2],explode:[0,2,0],pieces:[{shape:'box',bevel:.08,size:[1,1,1],color:'#ffffff'}]},
    {id:'b',center:[0,0,-1],explode:[0,0,0],pieces:[{shape:'ellipsoid',size:[1,1,1],color:'#555555'}]},
    {id:'c',center:[2,0,0],explode:[1,0,0],motion:{kind:'route',period:4,path:[[0,0,0],[2,0,2],[4,0,0],[2,0,-2]],follow:true},pieces:[{shape:'torus',size:[.5,.1],color:'#ffff00'}]}
  ]};
  const model=buildModel(work),cam=new T.Camera(),f=createFraming(work,model);
  occlusion(model);
  const check=(v,a)=>assert.ok(v.distanceTo(vector(a))<1e-6,JSON.stringify([v,a]));
  check(model.anchor('a'),[0,0,2]);
  model.move(1,0);check(model.anchor('c'),[4,0,2]);
  model.move(0,1);check(model.anchor('a'),[0,2,2]);model.move(0,0);
  for(const key of ['front','top','right','back','home'])for(const ar of [.5,1.9]){
    const p=f.preset(key,ar,0);
    pointCamera(cam,p,ar,model.radius);
    let a=model.anchor('a').project(cam),b=model.anchor('b').project(cam);
    assert.ok(Math.abs(a.x)<1&&Math.abs(a.y)<1);
    if(key==='front'||key==='back'){
      assert.ok(Math.abs(a.x-b.x)<1e-8&&Math.abs(a.y-b.y)<1e-8);
      assert.equal(pickAt(model,cam,a.x,a.y).object.userData.id,key==='front'?'a':'b');
    }
  }
  const compose=[{label:'a',part:'c',move:2,hold:1,light:1,yaw:175,pitch:18},
                 {label:'b',part:'a',move:1,hold:2,light:0,yaw:-175,pitch:20}];
  const travel=director(compose,f);
  const first=f.preset('home',1.6,0);
  function sample(t){
    model.move(t,0);
    return travel.sample(t,1.6,first,0);
  }
  const initial=sample(2.25);
  assert.equal(initial.light,1);
  check(initial.pose.at,model.anchor('c').toArray());
  const transition=sample(3.5);
  assert.equal(transition.pose.yaw,180);
  assert.equal(transition.light,.5);
  assert.deepEqual(sample(2.25),initial);

  const arm=new T.Group();
  const m=joint(arm,{kind:'swing',axis:[0,0,1],pivot:[2,0,0],angle:90,period:4});
  m.sample(1);
  check(vector([2,0,0]).applyMatrix4(arm.matrix),[2,0,0]);
  check(vector([3,0,0]).applyMatrix4(arm.matrix),[2,1,0]);
  m.sample(100);assert.ok(arm.matrix.equals(new M()));
  const slide=joint(arm,{kind:'slide',offset:[0,2,1],period:4});
  slide.sample(2);check(new V().applyMatrix4(arm.matrix),[0,2,1]);
  slide.sample(0);check(new V().applyMatrix4(arm.matrix),[0,0,0]);
  const ring=loft([[0,1,1,0,0,0],[2,.5,.5,0,0,0]],24);
  assert.ok(ring.attributes.normal.getX(0)>.9);
  assert.ok(ring.attributes.normal.getY(48)<-.99);
  assert.ok(ring.attributes.normal.getY(73)>.99);
  const repeated={shape:'group',repeat:{count:8,axis:[0,1,0],angle:45},
    pieces:[{shape:'box',size:[.2,1,1],center:[2,0,0],color:'#a44421'}]};
  const part={id:'__proto__',center:[0,0,1],pieces:[repeated]};
  const scene=buildModel({stage:{},parts:[part]});
  assert.equal(scene.stats.batches,1);
  assert.equal(scene.stats.triangles,8*12);
  check(scene.anchor('__proto__'),[0,0,1]);
}
