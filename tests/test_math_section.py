"""Numeric tests for the standalone plane/convex-solid intersection runtime."""
from pathlib import Path
import shutil
import subprocess
import unittest


SCRIPT = (Path(__file__).resolve().parents[1] / "plugins" / "courseforge-math-tutor" /
          "skills" / "courseforge-math-tutor" / "assets" / "solid" / "section.js")

PRELUDE = """
const assert = require("node:assert/strict");
function near(value, wanted, tol = 1e-9) {
  assert.ok(Number.isFinite(value) && Math.abs(value-wanted) <= tol, value+" != "+wanted);
}
function vector(p, q) {
  assert.equal(p.length,q.length);
  p.forEach((x,i)=>near(x,q[i]));
}
const horizontal = [[0,0,0],[1,0,0],[0,1,0]];
const tetra = {vertices:[[0,0,0],[4,0,0],[0,6,0],[0,0,8]], plane:horizontal,
               edges:[[0,1],[1,2],[2,0],[3,0],[3,1],[3,2]]};
"""


@unittest.skipUnless(shutil.which("node"), "需要 Node.js")
class SectionTests(unittest.TestCase):
    def run_js(self, code):
        result = subprocess.run(["node", "-"], input=SCRIPT.read_text(encoding="utf8") + "\n" + PRELUDE + code,
                                encoding="utf8", capture_output=True, timeout=10)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_plane_in_face_at_vertex_and_outside(self):
        self.run_js("""
const s = makeSection(tetra);
vector(s.normal, [0,0,1]);
near(s.min, 0); near(s.max, 8);
const face = s.at();
vector(face.center, [4/3,2,0]);
near(face.area, 12);
assert.equal(face.points.length, 3);
assert.ok(!face.regular);
near(s.at(4).area, 3);
vector(s.at(4).center, [2/3,1,4]);
const peak = s.at(s.max);
vector(peak.center, [0,0,8]);
assert.equal(peak.points.length, 1);
assert.ok(!peak.regular);
near(peak.area,0);
for (const d of [-0.0001, 9]) {
  assert.deepEqual(s.at(d), {points:[],center:null,area:0,sides:[],regular:false});
}
const down = makeSection({...tetra,plane:[[1,2,5],[1,3,5],[2,2,5]]});
near(down.min,-3); near(down.max,5);
vector(down.normal, [0,0,-1]);
near(down.at(1).area, s.at(4).area);
""")

    def test_includes_a_whole_edge_once(self):
        self.run_js("""
const s = makeSection({...tetra,plane:[[0,0,0],[0,0,1],[1,-1,0]]});
const line = s.at(s.min);
assert.equal(line.points.length,2);
vector(line.center,[0,0,4]);
near(line.area,0);
assert.ok(!line.regular);
assert.deepEqual(line.sides,[]);
const trapezoid = s.at(Math.SQRT2);
assert.equal(trapezoid.points.length,4);
for (const [x,y] of trapezoid.points) near(x+y,2);
near(trapezoid.area,28*Math.SQRT2/3);
""")

    def test_area_centroid_and_equal_sides_are_distinct_from_regularity(self):
        self.run_js("""
function prism(base) {
  const vertices = [0,7].flatMap(z=>base.map(([x,y])=>[x,y,z]));
  const edges = base.flatMap((_,i)=>[[i,(i+1)%4],[i+4,(i+1)%4+4],[i,i+4]]);
  // A triangulated lateral face also contributes an interior point on a side.
  edges.push([0,5]);
  return makeSection({vertices,edges,plane:horizontal});
}
const t = prism([[0,0],[4,0],[2,3],[0,3]]).at(2.5);
assert.equal(t.points.length,4);
near(t.area,9);
vector(t.center,[14/9,4/3,2.5]);
const r = prism([[0,-3],[4,0],[0,3],[-4,0]]).at(0.2);
vector(r.sides,[5,5,5,5]);
assert.ok(!r.regular);
near(r.area,24);
const sq = prism([[0,0],[1,0],[1,1],[0,1]]).at(5);
assert.ok(sq.regular);
""")

    def test_octahedron_oblique_sections_integrate_to_volume(self):
        self.run_js("""
const axes = [[1,0,0],[0,1,0],[0,0,1]];
const vertices = axes.flatMap(p=>[p,p.map(x=>-x)]);
const edges = vertices.flatMap((_,i)=>vertices.map((_,j)=>[i,j])
                       .filter(([i,j])=>j>i && (i>>1)!==(j>>1)));
const plane = [[0,0,0],[1,-1,0],[1,0,-1]];
const s = makeSection({vertices,edges,plane});
const h = 1/Math.sqrt(3);
near(s.max,h); near(s.min,-h);
assert.equal(s.at().points.length,6);
assert.ok(s.at().regular);
near(s.at().area,3*Math.sqrt(3)/4);
let volume=0;
const n=100;
for (let i=0; i<=n; i++) {
  const d = h*(2*i/n-1), cut = s.at(d);
  const extreme = i===0 || i===n;
  assert.equal(cut.points.length,extreme?3:6);
  assert.equal(cut.regular,extreme || i===n/2);
  vector(cut.center, [h*d,h*d,h*d]);
  near(cut.area,3*Math.sqrt(3)*(1-d*d)/4);
  cut.points.forEach(([x,y,z],k)=>{
    near(h*(x+y+z),d);
    const [u,v,w] = cut.points[(k+1)%cut.points.length];
    assert.ok((x*v-y*u)+(y*w-z*v)+(z*u-x*w)>0);
    near(cut.sides[k], Math.hypot(x-u,y-v,z-w));
  });
  volume += (extreme?1:i%2?4:2)*cut.area;
}
near(volume*(2*h/n)/3,4/3);
""")

    def test_scale_independence_and_no_source_mutation(self):
        self.run_js("""
for (const k of [1e-9,1,1e9]) {
  const transform = ([x,y,z]) => [k*(30+y),k*(20+z),k*(10+x)];
  const shape = {...tetra,vertices:tetra.vertices.map(transform),plane:horizontal.map(transform)};
  const before = JSON.stringify(shape);
  const s = makeSection(shape);
  near(s.at(4*k).area/(k*k),3);
  near(s.max/k,8);
  assert.equal(before,JSON.stringify(shape));
  s.normal[0]=10;
  s.at().points[0][1]=0;
  near(s.at().area/(k*k),12);
}
""")

    def test_invalid_coordinates_faces_edges_and_distances(self):
        self.run_js("""
for(const item of [
  null, {}, {vertices:[]}, {vertices:[...horizontal,[1,1,0]]},
  {plane:[[0,0,0],[1,1,1],[2,2,2]]}, {plane:[...horizontal.slice(0,2),[0,0,0]]},
  {plane:[[1,2],[1,2,3],[5,4,2]]}, {plane:[[1,2,3],[5,4,2],[4,1,NaN]]},
  {edges:tetra.edges.slice(1)}, {edges:[...tetra.edges,[1,0]]},
  {edges:[...tetra.edges,[3,3]]}, {edges:[...tetra.edges,[0,4]]},
  {vertices:[...horizontal,[4,1,Infinity]]}
]) {
  assert.throws(()=>makeSection(item && Object.keys(item).length?{...tetra,...item}:item),RangeError);
}
for(const d of [NaN,Infinity,-Infinity,null,'2']) assert.throws(()=>makeSection(tetra).at(d),RangeError);
""")


if __name__ == "__main__":
    unittest.main()
