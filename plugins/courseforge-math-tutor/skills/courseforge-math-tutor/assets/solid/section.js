// Convex solids. Distances are signed translations along (B−A) × (C−A).
function makeSection(solid) {
  const check = (ok, message) => { if (!ok) throw new RangeError(message); };
  const xyz = p => {
    check(Array.isArray(p) && p.length === 3 && [...p].every(Number.isFinite), '坐标必须包含三个有限数');
    return [...p];
  };
  const sub = (a,b) => a.map((x,i) => x-b[i]);
  const dot = (a,b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const length = v => Math.hypot(...v);
  const unit = v => {
    const len = length(v);
    check(len > 0 && Number.isFinite(len), '定平面的点不能重合，坐标差应为有限数');
    return v.map(x => x/len);
  };
  check(Array.isArray(solid?.plane) && solid.plane.length === 3, '截面需要三个点');
  const [a,b,c] = Array.from(solid.plane, xyz);
  const u = unit(sub(b,a)), axis = cross(u,unit(sub(c,a)));
  const eps = 1e-11;
  check(length(axis) > eps, '定平面的三点不能共线');
  const normal = unit(axis), v = cross(normal,u);
  check(Array.isArray(solid.vertices) && solid.vertices.length >= 4, '凸多面体至少需要四个顶点');
  const vertices = Array.from(solid.vertices,xyz), origin = vertices[0];
  // Condition the coordinates before distances, turns and areas are evaluated.
  const offsets = vertices.map(p => sub(p,origin));
  const scale = Math.max(...offsets.map(length));
  check(scale*scale > 0 && Number.isFinite(scale*scale), '顶点重合或坐标范围过大');
  const local = offsets.map(p => p.map(x => x/scale));
  check(new Set(local.map(p => p.join(','))).size === local.length, '顶点不能重复');
  const farthest = list => list.reduce((p,q) => length(p) >= length(q) ? p : q);
  const radial = farthest(local), perpendicular = farthest(local.map(q => cross(radial,q)));
  const heightScale = length(perpendicular);
  check(heightScale > eps && local.some(q => Math.abs(dot(q,perpendicular)) > eps*heightScale),
        '多面体的顶点不能全部共面');
  const level = local.map(p => dot(p,normal)), base = dot(sub(origin,a),normal);
  const bottom = Math.min(...level), top = Math.max(...level);
  const min = base + scale*bottom, max = base + scale*top;
  check(Number.isFinite(min) && Number.isFinite(max) && min < max, '截面距离超出可计算范围');

  check(Array.isArray(solid.edges) && solid.edges.length >= 6, '凸多面体至少需要六条棱');
  const seen = new Set(), degree = vertices.map(() => 0);
  const edges = Array.from(solid.edges, pair => {
    check(Array.isArray(pair) && pair.length === 2 &&
          [...pair].every(i => Number.isInteger(i) && i >= 0 && i < local.length), '请检查棱的端点编号');
    const [i,j] = pair, key = Math.min(i,j)+','+Math.max(i,j);
    check(!seen.has(key) && length(sub(local[i],local[j])) > eps, '棱不能重复或长为零');
    degree[i]++; degree[j]++;
    seen.add(key);
    return [i,j];
  });
  check(degree.every(n => n >= 3), '每个顶点至少需要三条棱');

  // A planar convex hull omits collinear points and interior face diagonals.
  function chain(list) {
    const hull = [];
    for (const q of list) {
      while (hull.length > 1) {
        const p = hull[hull.length-2], r = hull[hull.length-1];
        const turn = (r.x-p.x)*(q.y-p.y) - (r.y-p.y)*(q.x-p.x);
        if (turn > eps*Math.hypot(q.x-p.x,q.y-p.y)) break;
        hull.pop();
      }
      hull.push(q);
    }
    hull.pop();
    return hull;
  }
  function at(d=0) {
    check(Number.isFinite(d), '截面平移距离必须是有限数');
    const h = d === min ? bottom : d === max ? top : (d-base)/scale;
    const delta = level.map(z => z-h);
    // Count on-plane vertices once, independently of how many edges meet there.
    const hits = local.filter((_,i) => Math.abs(delta[i]) <= eps);
    for (const [i,j] of edges) {
      if (!(delta[i] < -eps && delta[j] > eps || delta[i] > eps && delta[j] < -eps)) continue;
      const t = delta[i] / (delta[i]-delta[j]);
      hits.push(local[i].map((x,k) => x + (local[j][k]-x)*t));
    }
    const sorted = hits.map(p => ({p, x: dot(p,u), y: dot(p,v)}))
                       .sort((p,q) => p.x-q.x || p.y-q.y);
    const polygon = sorted.length <= 1 ? sorted : chain(sorted).concat(chain(sorted.reverse()));
    const toWorld = p => p.map((x,i) => origin[i]+scale*x);
    const points = polygon.map(q => toWorld(q.p));
    if (points.length < 3) {
      const center = points.length === 2 ? toWorld(polygon[0].p.map((x,i) => (x+polygon[1].p[i])/2))
                                         : points[0] || null;
      return {points, center, area:0, sides:[], regular:false};
    }
    // Signed triangle weights give the area centroid even for unequal sides.
    let twice = 0;
    const first = polygon[0].p, moment = [0,0,0];
    for (let i=2; i<points.length; i++) {
      const x = sub(polygon[i-1].p,first), y = sub(polygon[i].p,first);
      const weight = dot(cross(x,y),normal);
      twice += weight;
      for (let k=0; k<3; k++) moment[k] += weight*(x[k]+y[k])/3;
    }
    check(twice > 0, '截面退化，无法计算形心');
    const center = first.map((x,i) => x+moment[i]/twice);
    const lengths = polygon.map(({p},i) => length(sub(p,polygon[(i+1)%polygon.length].p)));
    const radii = polygon.map(({p}) => length(sub(p,center)));
    const equal = list => list.every(x => Math.abs(x-list[0]) <= 1e-8*list[0]);
    return {points, center:toWorld(center), area:twice/2*scale*scale,
            sides:lengths.map(x => x*scale), regular:equal(lengths) && equal(radii)};
  }
  return {min, max, normal:[...normal], at};
}
