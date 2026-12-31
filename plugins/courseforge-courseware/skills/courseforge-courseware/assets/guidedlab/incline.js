function makeIncline(config, controls) {
  'use strict';
  const {mass, gravity, staticMu, kineticMu} = config;
  const weight = mass * gravity;
  const degree = Math.PI / 180;
  const critical = Math.atan(staticMu) / degree;
  const range = controls.find(c => c.key === 'angle');
  const angleLabel = n => angleReading(n,critical);
  const instrument = inclineApparatus();

  function compute({angle}) {
    const theta = angle * degree;
    const normal = weight * Math.cos(theta);
    const parallel = weight * Math.sin(theta);
    const maximum = staticMu * normal;
    // Equal at the critical angle. Do not decide from rounded force readouts.
    const near = Math.abs(angle - critical) < 1e-10;
    const motion = !near && angle > critical;
    const friction = motion ? kineticMu * normal : parallel;
    const acceleration = motion ? (parallel - friction) / mass : 0;
    const status = motion ? '沿斜面下滑' : near ? '临界静止' : '保持静止';
    const relation = motion ? '>' : '<';
    const forceName = motion ? '滑动摩擦力' : '静摩擦力';
    const hint = motion ? '沿斜面分力超过最大静摩擦力。释放木块，观察下滑。' :
      near ? '静摩擦力恰好达到上限，木块仍能保持静止。' :
      '静摩擦力抵消沿斜面分力，尚未达到上限。';
    const value = n => n && n < .01 ? n.toExponential(1) : fmt(n);
    const facts = [
      ['沿斜面分力', value(parallel), 'N'],
      ['最大静摩擦力', value(maximum), 'N'],
      [forceName, value(friction), 'N']
    ];
    const lines = [
      'G = mg ≈ ' + value(weight) + ' N',
      'G∥ = G sin θ，Fₙ ≈ ' + value(normal) + ' N',
      near ? 'fₘₐₓ = G∥，tan θ = μₛ ≈ ' + value(staticMu) :
        'fₘₐₓ = μₛ Fₙ ≈ ' + value(maximum) + ' N，G∥ ' + relation + ' fₘₐₓ',
      motion ? 'fₖ = μₖ Fₙ，a ≈ ' + value(acceleration) + ' m/s²' :
        'fₛ = G∥ ≈ ' + value(friction) + ' N，a = 0'
    ];
    return {angle, weight, normal, parallel, maximum, motion, near, friction, acceleration,
            facts, lines, status, hint};
  }

  function releaseDuration(s) {
    return s.motion ? Math.sqrt(2 / s.acceleration) : 0;
  }

  function draw(g, w, h, s, {guides, reveal, release}) {
    const fade = start => Math.min(1, Math.max(0, (reveal - start) * 4));
    return instrument(g, w, h, {
      ...s,
      forces: fade(0),
      normalAlpha: fade(.22),
      frictionAlpha: fade(.47),
      decomp: guides ? fade(.75) : 0,
      travel: release == null ? 0 : s.acceleration * release ** 2 / 2
    });
  }

  function drag(geometry, x, y, p) {
    const {handle: [hx, hy], pivot: [px, py]} = geometry;
    const reach = Math.hypot(hx - px, hy - py);
    const read = (x, y) => Math.atan2(py - y, x - px) / degree;
    const onHandle = Math.hypot(hx - x, hy - y) <= Math.max(32, .1 * reach);
    if (!onHandle && (x < px + .16 * reach || y > py + 15)) return null;
    const offset = onHandle ? p.angle - read(x, y) : 0;
    return (x, y) => ({angle: read(x, y) + offset});
  }

  const actions = critical <= range.max && critical >= range.min ?
    [{label: '临界倾角', apply: () => ({angle: critical})}] : [];
  return {compute, draw, drag, actions, angleLabel, guideLabel: '分解重力', releaseDuration};

  // Side elevation of a hinged laboratory incline. All geometry is in the
  // plane of the apparatus, including the two pivots and the force diagram.
  function inclineApparatus() {
    const pi = Math.PI, length = 628, { sin, cos, min, max, abs } = Math;
    const clamp = (v,a=0,b=1) => max(a,min(v,b));
    const brass = ['#623817','#c48a42','#f6cd78','#fff3b7','#d39e4c','#95622c','#d8ac6a','#74421e'];
    const steel = ['#354756','#a2b6be','#f7f8f3','#b5c0c1','#6c7b7b','#34424c','#7f959f','#455664'];
    const navy = ['#487271','#305960','#183f4b','#10313c','#0e2127'];
    let c, u, ratio, backdrop, maple, px, py, a, co, si, alpha, w, h;

    function grad(x,y,xx,yy,p) {
      const g = c.createLinearGradient(x,y,xx,yy);
      p.forEach((v,i) => g.addColorStop(i/(p.length-1),v));
      return g;
    }
    const vx = (x,X,p) => grad(x,0,X,0,p);
    const vy = (y,Y,p) => grad(0,y,0,Y,p);
    function glow(x,y,r,colors) {
      const g=c.createRadialGradient(x,y,0,x,y,r);
      colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
      return g;
    }
    function finish(fill,edge,t=1) {
      if (fill) { c.fillStyle=fill; c.fill(); }
      if (edge) { c.lineWidth=t; c.strokeStyle=edge; c.stroke(); }
    }
    function box(x,y,b,k,r,fill,edge,t) {
      c.beginPath(); c.roundRect(x,y,b,k,r); finish(fill,edge,t);
    }
    function oval(x,y,rx,ry,fill,edge,t) {
      c.beginPath(); c.ellipse(x,y,rx,ry,0,0,pi*2); finish(fill,edge,t);
    }
    function circle(x,y,r,fill,edge,t) { oval(x,y,r,r,fill,edge,t); }
    function path(points,fill,edge,t) {
      c.beginPath(); c.moveTo(points[0],points[1]);
      for(let i=2;i<points.length;i+=2) c.lineTo(points[i],points[i+1]);
      if(fill) c.closePath();
      finish(fill,edge,t);
    }
    const line=(points,color,t=1)=>path(points,null,color,t);
    function shade(x,y,rx,ry,opacity) {
      c.save(); c.translate(x,y); c.scale(rx,ry);
      circle(0,0,1,glow(0,0,1,['rgba(33,16,4,'+opacity+')','rgba(41,22,9,'+opacity*.54+')','rgba(67,32,6,0)']));
      c.restore();
    }
    function label(text,x,y,color,font) {
      c.textAlign='center'; c.textBaseline='middle'; c.font=font; c.fillStyle=color;
      c.fillText(text,x,y);
    }
    function seed(n) {
      return () => { n=(Math.imul(1664525,n)+1013904223)>>>0; return n/4294967296; };
    }
    // Keep the room lighting, wood grain and contact textures out of the frame loop.
    function layer(width,height,dpr,paint) {
      const canvas=document.createElement('canvas'), save=c;
      canvas.width=Math.ceil(width*dpr); canvas.height=Math.ceil(height*dpr);
      c=canvas.getContext('2d'); c.scale(canvas.width/width,canvas.height/height);
      paint(); c=save; return canvas;
    }
    function tableGrain(width,height,bright) {
      const rand=seed(545);
      c.save();
      c.beginPath(); c.rect(0,0,width,height); c.clip();
      for(let i=0;i<height*(bright?6.5:3.7);i++) {
        const x=(rand()*1.4-.45)*width, y=rand()*height, d=(.02+rand()*.77)*width;
        const m=(rand()-.5)*(bright?6:1.5);
        c.beginPath(); c.moveTo(x,y);
        c.bezierCurveTo(x+d*.31,y+m,x+d*.63,y+m*.7,x+d,y+(rand()-.5)*1.8);
        c.lineWidth=.24+rand()*(i%17===0?2.4:1);
        c.globalAlpha=rand()*(bright?.21:.17);
        c.strokeStyle=i%3?'#89401b':'#fff3ba'; c.stroke();
      }
      for(let i=0;i<width*height*.12;i++) {
        c.fillStyle=i%2?'#5c2207':'#ffe9b2'; c.globalAlpha=rand()*.15;
        c.fillRect(rand()*width,rand()*height,.7+rand()*2.1,.45+rand()*.64);
      }
      c.restore();
    }
    function room() {
      const rand=seed(417), W=860,H=860*h/w, horizon=H*.618, r=min(2,ratio*w/W);
      const far=layer(W,H+12,r,()=>{
        const k=horizon;
        box(-10,-10,W+20,H+70,0,grad(0,k*.13,W,k*.82,['#fff7da','#c8d9ce','#9cbdbc','#6e928e']));
        // Sunlight through a high window, reflected in the glassware.
        const x=229;
        box(-20,-20,x+20,k+45,0,vy(0,k,['#fffcee','#f4fffb','#fcf3d0']));
        for(let i=0;i<75;i++) {
          const ox=rand()*x, oy=k*(rand()*.67+.37), rad=rand()*42+4;
          circle(ox,oy,rad,['#bfca8065','#fdfffebf','#90b2a348','#fffbd58f'][i%4]);
        }
        box(x, -18,17,k+24,0,'#e7e3c9');
        box(x+17,-18,10,k+24,0,'#67797492');
        box(64,-18,11,k+20,0,'#d5d7c6');
        box(-12,k*.44,x+18,14,0,'#d9d9c6');
        box(-12,k*.48,x+14,4,0,'#fff9e7');
        box(-10,k*.85,274,22,2,'#fff5d7');
        box(290,-35,585,k*.72,12,'#d3c6a5');
        box(300,-29,585,k*.68,6,grad(300,-30,800,k*.53,['#86a89e','#719e97','#467d7c']));
        path([300,-20,678,-20,443,k*.55,300,k*.55], '#e0efcb22');
        box(290,k*.68-35,610,18,5,'#5d675f77');
        box(289,k*.68-43,615,8,4,'#f9ddaf');
        box(-12,k-29,W+20,42,2,'#bfa47e');
        box(-12,k-14,W+24,28,1,'#fae6b5');
        // A potted plant on the sill.
        for(let i=0;i<31;i++) {
          let dx=rand()*152-76, dy=-rand()*min(159,k*.56)-27;
          c.save(); c.translate(85,k-60); line([0,0,dx,dy],'#566e3c80',2.4);
          c.translate(dx,dy); c.rotate(.64*dx/55+rand()-.6);
          oval(0,0,rand()*11+5,rand()*24+12,['#4b744ca8','#68844cbb','#a3b656a3','#3e8158bb'][i%4]);
          c.restore();
        }
        path([44,k-87,124,k-87,116,k-22,52,k-22],vx(44,124,['#fffef9','#ffeacd','#aa9a79']));
        box(39,k-88,89,13,3,'#fffbe8');
        for(let i=0;i<3;i++) {
          let x=160+i*12,y=k-49-i*20;
          box(x,y,153-14*i,21,6,['#574a37','#477171','#b17a40'][i]);
          box(x+2,y+4,135-14*i,11,2,'#e3d4a7');
        }
        for (const [x,v,f] of [[715,1.14,0],[808,1.34,1],[670,.72,1]]) {
          c.save(); c.translate(x,k-25); c.scale(v,v);
          const glass=vx(-31,31,['#2f666a','#d7f3db','#81c2b1','#4c9396','#316566']);
          box(-11,-119,22,64,5,glass);
          if(f) path([-10,-77,10,-77,37,-3,32,0,-32,0,-37,-3],glass,'#defce5',1.6);
          else circle(0,-33,34,glass);
          box(-13,-126,26,11,3,'#d9f8de');
          box(-22,-37,6,18,4,'#f3fff0');
          c.restore();
        }
      });
      backdrop=layer(W,H,r,()=>{
        c.fillStyle='#e0d5b6'; c.fillRect(0,0,W,H);
        c.save(); c.filter='blur('+Math.ceil(10*r)+'px)';
        c.drawImage(far,-36,-27,W+72,H+60);
        c.restore();
        box(0,0,W,H,0,grad(0,0,W,0,['#fff3d642','#f6efd06b','#ffffe53a']));
        const top=horizon+4;
        c.save(); c.translate(0,top);
        const depth=H-top;
        box(0,0,W,depth+8,0,vy(0,depth,['#c98d54','#daa464','#eab478','#efc287','#d69855']));
        let cursor=1;
        for (let j=0;j<7;j++) {
          let y=cursor;
          box(0,y,860,depth*(.056+j*.058),0,['#fff1a11c','#bc723b14','#bc77270b'][j%3]);
          line([-6,y,W+10,y+2],'#a05c2f46',.85+.12*j);
          line([-6,y+1.4,W+10,y+3.4],'#fff3b04b',1);
          cursor+=depth*(.056+j*.058);
        }
        tableGrain(W,depth,false);
        box(0,-12,W,depth+20,0,grad(0,0,W,0,['#ffefbe7b','#ffefa322','#cf732a11','#8032001d']));
        box(0,-10,W,45,0,vy(-10,35,['#f6e0a900','#f2dcaaad','#ffe8c200']));
        path([20,0,443,0,123,depth,-10,depth,-10,0],'#fff9b926');
        path([513,0,620,0,336,depth,196,depth],'#fff5c626');
        c.restore();
        box(0,0,W,H,0,glow(364,H*.40,W*.73,['#fffdf407','#ffddba00','#854d2719']));
      });
      backdrop.view=[w,h,ratio];
      if (!maple) maple=layer(162,103,2,()=>{
        box(0,0,162,103,0,grad(46,0,70,103,['#ffe4a0','#f3ac52','#ef9132','#e5852a','#ca6119']));
        tableGrain(162,103,true);
        const rand=seed(978);
        for(let j=0;j<40;j++){
          let y=37+j*.94;
          c.beginPath(); c.moveTo(-5,y);
          c.bezierCurveTo(65,y+13-j*.4,75,y-15+j*.48,166,y-3);
          c.lineWidth=rand()*1.3; c.strokeStyle=j%3?'#af500c25':'#ffe79855'; c.stroke();
        }
      });
    }
    function screw(x,y,r,angle=0,warm=false) {
      c.save(); c.translate(x,y); c.rotate(angle);
      circle(0,.6,r+1,'#0c161d99','#fffceb77',.75);
      circle(0,0,r,grad(-r,-r*.6,r,r,warm?brass:steel),'#293638',.55);
      box(-.69*r,-r*.12+1,1.38*r,r*.28,.6,'#f8f4d6aa');
      box(-.69*r,-r*.14,1.38*r,r*.29,.6,'#142528');
      c.restore();
    }
    function base() {
      shade(308,72,438,42,.32);
      shade(305,65,384,19,.47);
      shade(319,57,384,14,.42);
      // Rubber feet, level adjustment collars and cast enamel bed.
      for (let x of [-6,618]) {
        shade(x,75,86,12,.56);
        box(x-30,61,60,14,5, vx(x-31,x+31,['#261e1a','#4a4230','#28211c','#100e0e']),'#241d16');
        box(x-26,57,52,10,3,vx(x-26,x+26,brass),'#392f20');
        box(x-31,57,62,6,3,'#151f26');
      }
      path([-50,33,-26,16,657,16,677,33,666,45,-42,45],vy(15,41,['#2f4c4c','#6a9590','#486365']),'#233d40');
      line([-25,17,657,17],'#dfedcc99',1.6);
      box(-50,32,728,33,9,vy(32,65,navy),'#192d32',1.4);
      box(-47,33,722,27,7,null,'#99c3b777',1.5);
      line([-43,34,670,34],'#e7f6df7e',1.2);
      line([-42,59,670,59],'#030f15',1.5);
      box(-43,52,715,3,1.5,vy(52,55,['#07131c','#597974']));
      box(-44,38,716,8,3,vy(38,46,['#9cd1c726','#4f979506']));
      screw(-33,46,5,.4); screw(659,46,5,2.2);
      // An inset linear slide lets the vertical jack follow the moving pin.
      box(393,19,266,11,5,'#16282c','#b5cdbc',1);
      box(397,23,258,6,3,vy(23,29,steel));
      box(394,38,259,10,4,'#0d232b','#456163');
      for(let i=0;i<25;i++) {
        const X=406+i*10;
        line([X,39,X,39+(i%5?4:7)],'#8aaca3',.86);
      }
      // Brass fork on the left.
      shade(0,27,49,6,.61);
      box(-39,18,78,13,4,vy(18,31,brass),'#5a421f');
      box(-24,-16,48,43,7,vx(-24,24,brass),'#704820',1.3);
      line([-22,23,21,23],'#553517',2);
      screw(-31,25,3.4,-.5); screw(31,25,3.4,.43);
    }
    function jack(x,y) {
      shade(x+7,24,60,8,.76);
      box(x-42,16,84,16,4,vy(16,32,brass),'#49341f',1.2);
      box(x-38,29,76,10,3,vy(29,39,['#315559','#112e34']));
      line([x-39,21,x+39,21],'#fff2cc',.85);
      screw(x-31,25,4.1,.24); screw(x+31,25,4.1,-.64);
      const t=y*.52;
      box(x-11,y,22,-y+14,3,vx(x-11,x+11,steel),'#324349');
      for(let j=t-4;j>y+5;j-=4.8) {
        line([x-10,j+1,x+10,j-1],'#23313295',1.4);
        line([x-9,j+2.3,x+9,j+.3],'#e5fcfc9c',1.1);
      }
      box(x-16,t,32,19-t,2,vx(x-16,x+16,brass),'#605027');
      box(x-22,t-5,44,13,3,vx(x-22,x+22,brass),'#5f3c1a');
      for(let i=-19;i<=20;i+=3.5) line([x+i,t-3.5,x+i,t+5.5],'#5d341881',1.35);
      line([x-18,t+9,x+18,t+9],'#5b3b20b0',1.9);
      box(x-21,6,42,16,3,vx(x-21,x+21,brass),'#684222');
      line([x-19,9,x+19,9],'#62472899');
      box(x-17,y-7,34,35,6,vx(x-17,x+17,brass),'#5c3418');
    }
    function rail() {
      // The outer lower edge defines the plane used to measure the angle.
      path([-18,-34,-7,-45,length+9,-45,length+23,-33,length+21,-20,-15,-20],
        vy(-45,-28,['#faffef','#b5bec0','#ffffff','#d0d3cf']),'#627270');
      box(-18,-37,length+37,37,7,vy(-37,.5,['#fbfaf0','#eeeada','#fff9e6','#d6c7a6']),'#526061',1.7);
      box(-16,-39,length+32,8,3,vy(-39,-31,steel),'#425056',1.3);
      line([-8,-38,length+11,-38],'#fdfeee',1.35);
      box(-17,-6,length+34,6,2,vy(-6,.5,['#455553','#d9d7c6','#959991','#4d5452']));
      box(31,-29,length-65,20,2,vy(-29,-8,['#dfd2b7','#fbf1d9','#fff8e5']),'#b7ae94',.75);
      for (let i=0;i<=100;i++) {
        const x=72+i*5;
        line([x,-28,x,-28+(i%10===0?17:(i%5===0?8:4.8))],'#344041',i%5===0?1.55:.92);
        if(i%10===0) label(''+i*2.5,x+13,-14.4,'#2c3d3b','600 9.7px Arial, sans-serif');
      }
      label('cm',49,-18.4,'#2c3d3b','600 10.5px Arial, sans-serif');
      for (const x of [14, length-15]) {
        box(x-8,-31,16,25,3,vx(x-8,x+8,brass),'#714315',.6);
        screw(x,-22,4.8,x, true);
      }
    }
    function pivots() {
      // Concentric polished washers. The outer ring of the moving one is knurled.
      circle(0,2,25,'#1d1d1db0');
      circle(0,0,24,grad(-18,-16,13,21,brass),'#644421',1.25);
      circle(0,0,20.5,grad(0,-19,0,19,['#ffe4aa','#b48335','#98602f']),'#765326');
      circle(0,0,15,vy(-15,15,['#435960','#121e2a']),'#f6dc91',1.8);
      screw(0,0,10.1,-.48);
      const X=length*co, Y=-length*si;
      c.save(); c.translate(X,Y);
      circle(2,4,33,'#3a240f63');
      circle(0,0,33,grad(-20,-27,10,31,brass),'#5d4022',1.5);
      for(let i=0;i<50;i++) {
        c.rotate(pi/25); line([0,29.5,0,32.5],'#34221496',1.75);
      }
      c.restore();
      c.save(); c.translate(X,Y);
      circle(0,0,28.5,vy(-30,28,['#fff5cf','#bc812f','#764928','#eabc63']),'#fada90',1.3);
      circle(0,0,23.5,glow(-8,-17,43,['#478387','#144956','#0b2930']),'#54371c',1.65);
      circle(0,-.5,21.7,null,'#c3e6de65',.95);
      c.lineCap='round'; c.lineJoin='round';
      line([-7,-6,0,-13,7,-6],'#fff9e4',3.2);
      line([-7,6,0,13,7,6],'#fff9e4',3.2);
      line([0,-11.5,0,11.5],'#fff9e4',3);
      c.restore();
    }
    function block(x) {
      c.save(); c.translate(x,0);
      shade(5,-39,122,9,.58);
      line([-76,-38,80,-38],'#261606b8',3);
      // Dark grip strip, exposed end grain, lacquered top and front face.
      path([-75,-141,-62,-152,83,-152,90,-145,90,-55,77,-42,-72,-43],
        vx(-70,89,['#a4440b','#da7d28','#9a461b']),'#6d3518',1.5);
      path([-76,-141,-63,-152,83,-152,88,-149,75,-136,-70,-135],
        vy(-152,-135,['#f3ab47','#fff2ab','#f7c176']),'#984d19',1);
      for(let i=1;i<5;i++) line([-61-i*2.7,-152+i*2.1,82-i*2.2,-152+i*2.1],i%2?'#fff5bf55':'#8b411734',.8);
      for(let i=0;i<9;i++) line([79+i,-138-i,79+i,-46-i],'#ffac4c4d',.85);
      box(-76,-52,152,12,2,vy(-52,-40,['#572613','#352521','#162023','#0c1413']),'#392014');
      box(-78,-142,156,97,6,vy(-142,-45,['#ffcb73','#b35a1d','#a0420b','#883607']),'#814314',1.6);
      c.save();
      c.beginPath(); c.roundRect(-75,-139,150,89,5); c.clip();
      c.drawImage(maple,-76,-140,154,92); c.restore();
      box(-75,-139,150,89,5,null,'#ffdf8eab',1.5);
      line([-70,-140,69,-140],'#fff2c0',2);
      line([-71,-47,68,-47],'#f6aa495c',1);
      line([-69,-43,69,-43],'#9a6942',.95);
      // A small center index reads directly against the centimeter scale.
      path([-7,-48,7,-48,7,-38,0,-29,-7,-38],vy(-48,-29,['#ffe18c','#c17f2c','#613508']),'#502805',.9);
      line([0,-44,0,-32],'#fffbe1',1.6);
      // Central fastener marks the mass center even before forces appear.
      circle(0,-92,10,'#74360866','#ffe29e');
      circle(0,-92,8.4,grad(-8,-100,8,-84,brass),'#874310');
      circle(0,-92,4.8,'#322b1e','#fff0bc');
      c.restore();
    }
    const ui='"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
    function angleMark(moving) {
      const R=moving?298:131, f=max(1,14/(u*22)), L=R+44*f;
      c.save();
      c.beginPath(); c.moveTo(0,0); c.arc(0,0,L+40*f,-a,0); c.closePath();
      finish(glow(0,0,L+40*f,['#00827240','#00827246','#00987600']));
      c.setLineDash([7,5]); line([24,0,moving?427:L+53*f,0],'#134743',2.25); c.setLineDash([]);
      c.beginPath(); c.arc(0,0,R,-a,0); finish(null,'#fffada',6);
      c.beginPath(); c.arc(0,0,R,-a,0); finish(null,'#195c5b',3.8);
      const low=alpha<11;
      const x=moving?370:L*cos(a/2), y=low?17*f+3:moving?-16*f-4:-L*sin(a/2);
      const text=angleLabel(alpha);
      const b=14+text.length*13.5;
      c.translate(x,y); c.scale(f,f);
      box(-b/2,-15,b,30,7,'#fffcecef','#739589',1.15);
      label(text,1,1,'#104d4b','700 22px Arial,sans-serif');
      c.restore();
      return [x,y,b*f,30*f];
    }

    // Opaque arrows with a light keyline read as applied forces. Dashed lines of
    // the parallelogram resolve G on the tangent and the normal of the incline.
    function arrow(X,Y,stroke,amount,dashed) {
      if(amount<=0) return;
      const L=Math.hypot(X,Y);
      if(L<1) return;
      const f=max(1,.75/u), head=min(L*.58,(dashed?13:16)*f), radius=max(head*.49,5.4*f);
      c.save(); c.globalAlpha=amount; c.rotate(Math.atan2(Y,X));
      if(dashed) c.setLineDash([7*f,4.1*f]);
      for(const halo of [true,false]) {
        const thick=(dashed?3.45:5)*f, color=halo?'#fffef6':stroke;
        line([0,0,L-head*.67,0],color,thick+(halo?3*f:0));
      }
      c.setLineDash([]);
      path([L,0,L-head,-radius,L-head*.85,0,L-head,radius],stroke,'#fffef6',1.6*f);
      line([L-head*1.25,0,L-head*.65,0],stroke,(dashed?3.45:5)*f);
      c.restore();
    }
    function diagram(x,s,mark) {
      const F=clamp(s.forces??0), D=clamp(s.decomp??0);
      const Fn=clamp(s.normalAlpha??F), Ft=clamp(s.frictionAlpha??F);
      if(!(F>0||D>0)) return;
      const ox=x*co-92*si, oy=-x*si-92*co;
      // A single drawing scale converts all forces from newtons to diagram units.
      // With m, g fixed the weight vector is a common reference across all angles.
      const unit=165/s.weight;
      const G=[0,s.weight*unit], N=[-si*s.normal*unit,-co*s.normal*unit];
      const T=[co*s.friction*unit,-si*s.friction*unit];
      const P=[-co*s.parallel*unit,si*s.parallel*unit], Q=[-N[0],-N[1]];
      const red='#cc432f', blue='#135bc3', green='#087858', purple='#7140a4';
      c.save(); c.translate(ox,oy); c.lineCap='round'; c.lineJoin='round';
      if(D>0) {
        c.save(); c.globalAlpha=D; c.setLineDash([4.5,5.5]);
        const edges=[...P,...G,...Q];
        line(edges,'#fffef3b8',4.75); line(edges,'#70429dda',2.2);
        c.restore();
        arrow(...P,purple,D,true); arrow(...Q,purple,D,true);
      }
      arrow(...G,red,F,false); arrow(...N,blue,Fn,false); arrow(...T,green,Ft,false);
      c.restore();
      c.save(); c.globalAlpha=max(F,D);
      circle(ox,oy,max(6,4/u),'#1d2c36','#fffef4',max(2,1.4/u));
      c.restore();

      // Select label locations in screen coordinates to keep the type legible
      // on a phone, including at the lower end of the ramp.
      const mul=max(1,12.8/u/17.5);
      const occupied=[mark,[0,0,54,54],[length*co,-length*si,71,71]];
      const bounds=[(-px+5)/u,(w-px-5)/u,(-py+6)/u,(h-py-6)/u];
      const rays=F>0?[G,N,T]:[]; if(D>0)rays.push(P,Q);
      function tag(tip,text,symbol,color,opacity,dirs,component=false) {
        if(!opacity || Math.hypot(...tip)<1)return;
        const width=(component?46:text.length*18+(symbol==='Fₙ'?46:37))*mul, height=(component?30:32)*mul;
        const [left,right,up,down]=bounds;
        const X=ox+tip[0],Y=oy+tip[1];
        let best=Infinity, xx, yy;
        dirs.forEach(([dx,dy],i)=>{
          const ax=X+dx*(width/2+8*mul),ay=Y+dy*(height/2+8*mul);
          const q=clamp(ax,left+width/2,right-width/2), r=clamp(ay,up+height/2,down-height/2);
          let score=i*1.8+abs(q-ax)+abs(r-ay);
          for(const [x,y,b,h] of occupied) {
            const wide=(width+b)/2+3*mul-abs(x-q), tall=(height+h)/2+3*mul-abs(y-r);
            if(wide>0&&tall>0)score+=80+wide*tall;
          }
          for (const ray of rays) for(let j=1;j<=16;j++) {
            if(abs(ox+ray[0]*j/16-q)<width/2+5&&abs(oy+ray[1]*j/16-r)<height/2+5) score+=20;
          }
          if(score<best) { best=score; xx=q; yy=r; }
        });
        occupied.push([xx,yy,width,height]);
        c.save(); c.globalAlpha=opacity; c.translate(xx,yy); c.scale(mul,mul);
        const b=width/mul, k=height/mul;
        box(-b/2,-k/2+2,b,k,8,'#21190132');
        box(-b/2,-k/2,b,k,8,'#fffef9fa',color,1.45);
        if(component) {
          label('G',-5.3,1,color,'italic 700 20px Georgia,serif');
          if(symbol==='∥') {
            line([6,1,6,9],color,1.85); line([10,1,10,9],color,1.85);
          } else line([8,0,8,9,3,9,13,9],color,1.85);
        } else {
          label(text,symbol==='Fₙ'?-12:-7,1,color,'650 17.5px '+ui);
          if(symbol==='Fₙ'){
            label('F',b/2-22,1,color,'italic 700 19.5px Georgia,serif');
            label('n',b/2-11,6,color,'italic 700 13.5px Georgia,serif');
          } else label(symbol,b/2-15,1,color,'italic 700 19.5px Georgia,serif');
        }
        c.restore();
      }
      tag(N,'支持力','Fₙ',blue,Fn,[[0,-1],[1,-.5],[1,0],[-1,-.4],[-1,0],[.5,-1],[1,-1]]);
      tag(T,'摩擦力','f',green,Ft,[[1,0],[1,-.7],[1,.8],[.7,-1],[1.4,0],[1,-1.3]]);
      tag(G,'重力','G',red,F,[s.motion?[0,1]:[-1,0],[-1,0],[-1,.8],[-1,1],[0,1],[.5,1],[1,.8],[1.4,0],[-1,-1],[0,1.5]]);
      tag(P,'','∥',purple,D,[[-1,0],[-1,.5],[-1,1],[-1,-1],[-1.5,0],[0,1],[0,-1],[1,1],[0,1.3],[0,1.65],[-.4,1.5],[0,-1.3],[0,-1.65],[-.4,1.35],[-1,1.3]],true);
      tag(Q,'','⊥',purple,D,[[1,0],[1,-.5],[1,1],[0,1],[0,-1],[1.4,0],[1,-1],[1,-1.25],[1,-1.6],[1.3,-1.7]],true);
    }

    return function draw(g,width,height,s) {
      c=g; w=width; h=height;
      if(!w||!h) return {handle:[0,0],pivot:[0,0]};
      ratio=clamp(g.getTransform().a,1,2);
      alpha=s.angle; a=alpha*pi/180; co=cos(a); si=sin(a);
      if(!backdrop||backdrop.view[0]!==w||backdrop.view[1]!==h||backdrop.view[2]!==ratio) room();
      c.save();
      c.drawImage(backdrop,0,0,w,h);
      // Reserve the 45° envelope even at zero tilt so the ruler never zooms.
      const top=509;
      u=min(w/780,h/(top+99));
      px=w/2-u*length/2; py=h/2+(top-96)*u/2;
      c.translate(px,py); c.scale(u,u);
      const dx=length*co,dy=-length*si;
      // The center travels from the 150 cm mark to the 50 cm mark.
      const x=372-200*clamp(s.travel||0);
      base(); jack(dx,dy);
      c.save(); c.rotate(-a); rail(); block(x); c.restore();
      pivots();
      const mark=angleMark(s.motion&&s.forces>0);
      diagram(x,s,mark);
      c.restore();
      return {handle:[px+dx*u,py+dy*u],pivot:[px,py]};
    };
  }
}
