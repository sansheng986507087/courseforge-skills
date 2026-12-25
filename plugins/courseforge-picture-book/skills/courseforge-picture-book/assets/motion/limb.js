// A sleeve or trouser leg is the outside of two tapered, round-ended spans.
// Both include the elbow/knee disk. Seen from its centre each ray intersects
// the union in one interval, even when an arm doubles back over itself.
const LimbArt=(()=>{
  const tau=2*Math.PI;
  const point=(x,y)=>({x,y});

  // Distance to the boundary of the convex hull of two disks. The exposed
  // side is tangent to both circles; the shorter circle may be hidden entirely.
  function span(dx,dy,middle,tip,angles){
    const d=Math.hypot(dx,dy);
    if(d+tip<=middle)return ()=>middle;
    const heading=Math.atan2(dy,dx);
    const add=a=>angles.push((a%tau+tau)%tau);
    add(heading);
    const cap=(x,y)=>dx*x+dy*y+Math.sqrt(Math.max(0,tip*tip-(dx*y-dy*x)**2));
    if(d+middle<=tip)return cap;
    const u=dx/d,v=dy/d,k=(middle-tip)/d,q=Math.sqrt(Math.max(0,1-k*k));
    const shoulder=Math.atan2(q,k),end=Math.atan2(tip*q,d+tip*k),limit=Math.cos(end);
    // Include the actual tangent points. Uniform rays alone can miss a small
    // cuff at the end of a long arm.
    for(const sign of [-1,1]){
      add(heading+sign*shoulder);
      add(heading+sign*end);
    }
    return (x,y)=>{
      const along=x*u+y*v;
      if(along<=k)return middle;
      if(along>=limit)return cap(x,y);
      return middle/(along*k+Math.abs(x*v-y*u)*q);
    };
  }

  // Return one ordered, closed-by-the-caller contour. No drawing context or
  // cached previous frame is needed, so reverse seeks use identical geometry.
  function outline(a,b,c,widths,tolerance=.07){
    const r=widths[1]/2,angles=Array.from({length:16},(_,i)=>i*tau/16);
    const first=span(a.x-b.x,a.y-b.y,r,widths[0]/2,angles);
    const last=span(c.x-b.x,c.y-b.y,r,widths[2]/2,angles);
    const ab=Math.hypot(a.x-b.x,a.y-b.y),bc=Math.hypot(c.x-b.x,c.y-b.y),length=ab*bc;
    const cosine=length?((a.x-b.x)*(c.x-b.x)+(a.y-b.y)*(c.y-b.y))/length:1;
    const softness=.46*Math.min(r,ab,bc)*Math.min(1,Math.max(0,4*(1-cosine)));
    function edge(t){
      const x=Math.cos(t),y=Math.sin(t),s=first(x,y),e=last(x,y);
      const far=Math.max(r,s,e),near=Math.min(s,e);
      // Only round the inside crease, never inflate the caps, the common
      // disk or two coincident spans. The correction is at most .115*r.
      const band=Math.min(softness,near-r,4*r-far);
      const extra=band>0?Math.max(0,band-(far-near))**2/(4*band):0;
      return point(b.x+(far+extra)*x,b.y+(far+extra)*y);
    }
    const path=[],error=tolerance*tolerance;
    function join(start,p,end,q,depth){
      const half=(start+end)/2,h=edge(half);
      const dx=q.x-p.x,dy=q.y-p.y,d2=dx*dx+dy*dy;
      function outside(v){
        const x=v.x-p.x,y=v.y-p.y,dot=dx*x+dy*y;
        if(dot<=0)return x*x+y*y>error;
        if(dot>=d2)return (v.x-q.x)**2+(v.y-q.y)**2>error;
        return (x*dy-y*dx)**2>error*d2;
      }
      // At a tight fold the outline may change curvature twice in a sector.
      if(depth<12&&(outside(h)||outside(edge((start+half)/2))||outside(edge((half+end)/2)))){
        join(start,p,half,h,depth+1);
        join(half,h,end,q,depth+1);
      }else path.push(p);
    }
    angles.sort((x,y)=>x-y);
    let start=0,p=edge(0);
    for(const end of [...angles,tau]){
      if(end-start<1e-12)continue;
      const q=end===tau?edge(0):edge(end);
      join(start,p,end,q,0);
      start=end;p=q;
    }
    return path;
  }

  function draw(ctx,part,nodes,color){
    const a=nodes[part.on],b=nodes[part.via],c=nodes[part.end];
    const alpha=(a.opacity??1)*(part.opacity??1);
    const scale=Math.abs((a.sy??1)*(part.scale??1));
    if(!(scale>0&&alpha>0))return;
    // Set up the same local paint coordinates as other articulated parts.
    // Changing sleeve scale affects width and ink, never the world-space grip.
    const flip=(a.sx??1)*(a.sy??1)<0?-1:1;
    const dx=b.x-a.x,dy=b.y-a.y;
    let angle=Math.atan2(dy,dx);
    const projected=Math.hypot(dx,dy)/scale;
    const fraction=Math.min(1,projected/(part.widths[0]*.4));
    if(fraction<1){
      // A nearly end-on upper arm has no useful direction for the gradient.
      const chord=Math.atan2(c.y-a.y,c.x-a.x);
      const delta=Math.atan2(Math.sin(angle-chord),Math.cos(angle-chord));
      angle=chord+delta*fraction*fraction*(3-2*fraction);
    }
    const u=Math.cos(angle),v=Math.sin(angle);
    const local=p=>point(((p.x-a.x)*u+(p.y-a.y)*v)/scale,
      ((p.y-a.y)*u-(p.x-a.x)*v)*flip/scale);
    const ring=outline(point(0,0),local(b),local(c),part.widths,.07/scale);
    ctx.save();
    try{
      ctx.translate(a.x,a.y);ctx.rotate(angle);ctx.scale(scale,scale*flip);
      ctx.globalAlpha*=Math.min(1,alpha);
      ctx.beginPath();
      ctx.moveTo(ring[0].x,ring[0].y);
      for(let i=1;i<ring.length;i++)ctx.lineTo(ring[i].x,ring[i].y);
      ctx.closePath();
      if(part.fill!=='none'){
        ctx.fillStyle=color(part.fill)||'#845336';
        ctx.fill();
      }
      if(part.stroke&&part.stroke!=='none'&&(part.strokeWidth??2)>0){
        ctx.strokeStyle=color(part.stroke);
        ctx.lineWidth=part.strokeWidth??2;
        ctx.lineJoin='round';
        ctx.stroke();
      }
    }finally{ctx.restore()}
  }
  return {outline,draw};
})();
