function makeRefraction(config, controls) {
  'use strict';
  const {lowName, highName, lowIndex, highIndex} = config;
  const degree = Math.PI / 180;
  const critical = Math.asin(lowIndex / highIndex) / degree;
  const range = controls.find(c => c.key === 'angle');
  const angleLabel = n => angleReading(n,critical);
  const instrument = refractionApparatus(lowName, highName);

  function compute({angle, reverse}) {
    const first = reverse ? highIndex : lowIndex;
    const second = reverse ? lowIndex : highIndex;
    const near = !!reverse && Math.abs(angle - critical) < 1e-10;
    const tir = !!reverse && !near && angle > critical;
    const ratio = first / second * Math.sin(angle * degree);
    const refracted = tir ? null : near ? 90 : Math.asin(Math.min(1, ratio)) / degree;
    const status = tir ? '全反射' : near ? '沿界面传播' :
      angle === 0 ? '垂直入射' : reverse ? '偏离法线' : '靠近法线';
    const hint = tir ? '入射角大于临界角，此时没有折射光。' :
      near ? '折射角达到 90°，再增大入射角将发生全反射。' :
      angle === 0 ? '光沿法线入射，反射光沿原路返回，折射光方向不变。' :
      '固定入射角，交换介质，再比较光路。';
    const incident = angleLabel(angle);
    const result = tir ? status : refracted>89.9 && !near ?
        (refracted>89.99995 ? '<90°' : fmt(refracted,4)+'°') : fmt(refracted,1)+'°';
    const facts = [
      ['入射角 i', incident, ''],
      ['反射角 i′', incident, ''],
      ['折射角 r', result, '']
    ];
    const lines = [
      'i′ = i ≈ ' + incident,
      'n₁ sin i = n₂ sin r',
      'sin r = ' + fmt(first, 4) + ' / ' + fmt(second, 4) + ' × sin i',
      tir ? 'i > i临 ≈ ' + angleLabel(critical) + '，全反射' :
        near ? 'sin i临 = n₂ / n₁，r = 90°' : angle === 0 ? 'r = i = 0°' :
          'r ≈ ' + result + (reverse ? '，r > i' : '，r < i')
    ];
    return {angle, reverse, first, second, near, refracted, facts, lines, status, hint, angleText:incident, resultText:result};
  }

  function draw(g, w, h, s, {guides, reveal}) {
    return instrument(g, w, h, {
      ...s, guides: guides && reveal > 0,
      incident: Math.min(1, reveal * 4),
      reflection: Math.min(1, Math.max(0, (reveal - .25) * 3)),
      refraction: Math.min(1, Math.max(0, (reveal - .58) / .42))
    });
  }

  function drag(geometry, x, y, p) {
    const {handle: [hx, hy], pivot: [px, py]} = geometry;
    const read = (x, y) => Math.atan2(px - x, py - y) / degree;
    const onHandle = Math.hypot(hx - x, hy - y) <= Math.max(32, .2 * Math.hypot(hx - px, hy - py));
    if (!onHandle && (x > px || y > py || Math.hypot(px - x, py - y) < 16)) return null;
    const offset = onHandle ? p.angle - read(x, y) : 0;
    return (x, y) => ({angle: read(x, y) + offset});
  }

  const actions = [{label: '交换介质', apply: p => ({reverse: Number(!p.reverse)})}];
  if (critical >= range.min && critical <= range.max) {
    actions.push({label: '临界角', apply: () => ({angle: critical, reverse: 1})});
  }
  return {compute, draw, drag, actions, angleLabel, guideLabel: '角度标注'};

  /* Radial optical bench. Coordinates passed in and returned are CSS pixels. */
  function refractionApparatus(lowName, highName) {
    const DEG = Math.PI / 180, TAU = Math.PI * 2;
    const amber = '#FFBC54', coral = '#FF8372', cyan = '#50E4EE';
    const ui = '"PingFang SC","Microsoft YaHei",system-ui,sans-serif';
    const num = '"Helvetica Neue",Arial,sans-serif';
    const cache = {};
    let g, R, W, H, X, Y, tiny;
    function stops(grad, colors) {
      colors.forEach((s, i) => {
        if (Array.isArray(s)) grad.addColorStop(s[0], s[1]);
        else grad.addColorStop(i / (colors.length - 1), s);
      });
      return grad;
    }
    const grad = (x, y, x1, y1, ...colors) => stops(g.createLinearGradient(x,y,x1,y1), colors);
    const radial = (x, y, r, ...colors) => stops(g.createRadialGradient(x,y,0,x,y,r), colors);
    const clamp = v => Math.min(1, Math.max(0,v));
    function paint(fill, stroke, width=1) {
      if (fill) {g.fillStyle = fill; g.fill()}
      if (stroke) {g.strokeStyle = stroke; g.lineWidth=width; g.stroke()}
    }
    function disc(x,y,r,fill,stroke,width) {
      g.beginPath(); g.arc(x,y,r,0,TAU); paint(fill,stroke,width);
    }
    function ring(r,stroke,width=1) {disc(0,0,r,null,stroke,width)}
    function line(x,y,x1,y1,stroke,width=1) {
      g.beginPath(); g.moveTo(x,y); g.lineTo(x1,y1); paint(null,stroke,width);
    }
    function box(x,y,w,h,r,fill,stroke,width=1) {
      g.beginPath(); g.roundRect(x,y,w,h,r); paint(fill,stroke,width);
    }
    function label(str,x,y,font,color,align='center') {
      g.font=font; g.textAlign=align; g.textBaseline='middle'; g.fillStyle=color;
      g.fillText(str,x,y);
    }
    function glow(x,y,r,color) {disc(x,y,r,radial(x,y,r,color,color.slice(0,7)+'00'))}
    function shadow(amount, color='#000c', dy=0) {
      const p = g.getTransform().a, q = g.getTransform().b, m = Math.hypot(p,q);
      g.shadowBlur=amount*m; g.shadowColor=color; g.shadowOffsetY=dy*m;
    }
    function noShadow() {g.shadowColor='transparent'; g.shadowOffsetY=0; g.shadowBlur=0}
    function screw(x,y,r,a) {
      g.save(); g.translate(x,y);
      disc(0,.13*r,r*1.18,grad(0,-r,0,r,'#000','#25363b','#6f8c91'));
      disc(0,0,r*1.09,'#081116');
      disc(0,0,r,grad(-r,-r,r,r,'#f5f5df','#74878a','#2c3f46','#849092'));
      disc(0,0,r*.86,grad(-r*.7,-r*.7,r*.7,r*.7,'#576265','#dbe1d9','#859594','#465456','#bfc6be'));
      g.rotate(a);
      box(-r*.74,-r*.10,r*1.48,r*.29,r*.09,'#f5fffc88');
      box(-r*.74,-r*.17,r*1.48,r*.25,r*.07,grad(0,-r*.2,0,r*.13,'#11191b','#364143'));
      g.restore();
    }
    function table() {
      g.fillStyle=radial(-R*.62,-R*.88,2.9*R,'#214047','#102934','#06141f');
      g.fillRect(-X,-Y,W,H);
      // The perforations repeat outwards from the instrument axis, including on wide panels.
      const spacing = Math.max(37,R*.243), hole = Math.max(2.8,R*.016);
      for(let j=-Math.floor(Y/spacing); j<=Y/spacing; j++) {
        for(let i=-Math.floor(X/spacing); i<=X/spacing; i++) {
          const x=i*spacing, y=j*spacing;
          if(x*x+y*y < R*R*1.08 || !j) continue;
          disc(x,y,hole*1.18,grad(0,y-hole,0,y+hole,'#071416','#243e47','#49626a'));
          disc(x,y,hole,radial(x+hole*.45,y+hole*.35,hole,'#14242b','#051119'));
        }
      }
      // Low-amplitude, deterministic surface grain.
      let z=211;
      const rand=()=>((z=Math.imul(1664525,z)+1013904223|0)>>>0)/4294967296;
      g.fillStyle='#bfe7e80d';
      for(let k=W*H*.075; k>0; k--) g.fillRect(rand()*W-X, rand()*H-Y,.78,.78);
      g.fillStyle=grad(0,-Y,0,H-Y,'#000b1236','#000b1200','#000b1200','#000b1236');
      g.fillRect(-X,-Y,W,H);
      // Horizontal guide rail.
      const t=R*.024;
      g.fillStyle=grad(0,-t,0,t,'#061319','#657d7e','#293f49','#13212a','#030d14');
      g.fillRect(-X,-t,W,2*t);
      line(-X,0,X,0,'#030e15',t*.78);
      line(-X,0,X,0,'#d5ae6f',1);
    }
    function dial() {
      const r=R;
      const gold=grad(-r,-r*.4,r,r*.4,'#715937','#ebd5a2','#9e8252','#655332','#c9aa72','#90784b');
      shadow(r*.075,'#000a',r*.038);
      disc(0,r*.021,r*1.005,'#020a10'); noShadow();
      disc(0,r*.014,r*1.004,grad(-r,0,r,0,'#2b404b','#09141b','#182630','#071119'));
      disc(0,0,r,grad(-r*.6,-r*.8,r*.6,r*.8,'#8ba3a3','#283b46','#0f222f','#4c6270','#08131b'));
      ring(r*.991,'#0d1c25',r*.007);
      disc(0,0,r*.985,grad(-r*.5,-r,r*.75,r,'#49616a','#233845','#152830','#192d3a'));
      ring(r*.974,'#88a3ac55',r*.0025);
      ring(r*.951,'#08181e',r*.015);
      ring(r*.95,gold,r*.007);
      ring(r*.937,'#73949745',1);
      disc(0,0,r*.917,grad(-r,-r,r,r,'#172933','#0c1621','#29414d','#506973'));
      disc(0,0,r*.909,'#07131a');
      disc(0,0,r*.895,grad(0,-r,0,r,'#192f39','#1e343f','#304958'));
      ring(r*.883,'#071c25',r*.011);
      ring(r*.874,gold,r*.005);
      disc(0,0,r*.866,radial(-r*.25,-r*.47,r*1.55,'#183240','#102536','#081b28'));
      for(let i=0;i<8;i++) {
        const a=(i+.5)*TAU/8;
        screw(Math.cos(a)*r*.929, Math.sin(a)*r*.929, r*.024, i*1.62-.8);
      }
      // Faint fine engraved markings around the outer lip.
      g.beginPath();
      for(let i=0; i<360; i+=2) {
        const u=Math.cos(i*DEG), v=Math.sin(i*DEG);
        g.moveTo(u*r*.964,v*r*.964);
        g.lineTo(u*r*.97,v*r*.97);
      }
      paint(null,'#c8e2e957',r*.0025);
      ring(r*.817,'#76a6ba55',r*.003);
      ring(r*.602,'#7ab0c02c',r*.003);
    }
    function block(fromDense) {
      const b=R*.818;
      g.save();
      g.scale(1,fromDense?-1:1);
      function semi(y) {
        g.beginPath(); g.arc(0,y,b,0,Math.PI); g.closePath();
      }
      // Ground rim with a polished bevel, seen head on.
      semi(0);
      paint(grad(-b*.85,b*.78,b*.81,-b*.24,'#438897','#c2fbff','#5198b4','#50dfea','#1b829e'));
      g.save(); semi(0); g.clip();
      g.beginPath(); g.arc(0,0,b*.972,0,Math.PI); g.closePath();
      paint(radial(-b*.37,-b*.13,b*1.39,'#194c5a','#17465a','#144059','#105274'));
      const gleam=grad(-b,b*.85,b*.98,0,'#5edcff03',[.22,'#5edcff10'],[.223,'#80efff21'],[.355,'#bfffff06'],[.64,'#a0eeff02'],[.65,'#bbffff0d'],[.82,'#a5eeff00'],'#aacfff05');
      g.fillStyle=gleam; g.fillRect(-b,0,b*2,b);
      g.fillStyle=radial(0,0,b,'#00caf900',[.78,'#00caf900'],[.93,'#14d5ff1a'],[.969,'#8eefff40'],[.974,'#063c54aa'],'#98effe33');
      g.fillRect(-b,0,b*2,b);
      g.fillStyle=grad(0,0,0,R*.047,'#ddffff99','#87fbff3a','#6de5ff00');
      g.fillRect(-b,0,2*b,R*.047);
      ring(b*.984,'#e1fdff65',R*.004);
      ring(b*.968,'#0a5676a8',R*.004);
      ring(b*.957,'#b5ebff47',R*.0025);
      ring(R*.602,'#85deed26',R*.003);
      g.restore();
      g.beginPath(); g.arc(0,0,b,0,Math.PI);
      paint(null,grad(-b,0,b,0,'#dbffff','#70c9de','#efffff','#4a9bba','#a6edff'),R*.0055);
      g.restore();
    }
    function scale() {
      const step=tiny ? 15 : 10;
      for(let i=0;i<360;i++) {
        const u=Math.sin(i*DEG), v=-Math.cos(i*DEG), major=i%step===0, med=i%5===0;
        const t=(major ? .697 : med ? .73 : .753)*R, end=R*.775;
        line(u*t,v*t,u*end,v*end,major?'#ebfbff':med?'#cbe4ec':'#98c9d9a0',
          (major ? .0068 : med ? .0044 : .0029)*R);
      }
      for(const j of [-1,1]) {
        line(j*R*.821,0,j*R,0,'#08131c',R*.029);
        line(j*R*.82,0,j*R,0,'#bea46e',R*.008);
        line(0,0,j*R*.591,0,'#d4f9ff',Math.max(1,R*.005));
      }
      line(-R*.819,0,R*.819,0,'#e3feff8a',R*.003);
    }
    function numbers(a, reflected, refracted) {
      const step=tiny?15:10, size=Math.max(10,R*.051);
      const rays=[360-a,reflected,180-refracted];
      g.save();
      g.font='500 '+size+'px '+num; g.textAlign='center'; g.textBaseline='middle';
      g.lineJoin='round'; g.lineWidth=size*.235; g.strokeStyle='#0f2734';
      for(let i=0;i<360;i+=step) {
        const n=90-Math.abs((i%180)-90);
        const x=Math.sin(i*DEG)*R*.652, y=-Math.cos(i*DEG)*R*.652+size*.04;
        const near=rays.some(k=>Math.abs(i-k)<5 || 360-Math.abs(i-k)<5);
        if(near||n===90) g.strokeText(n,x,y);
        g.fillStyle=n%90?'#deeff3':'#fff3cc';
        g.fillText(n,x,y);
      }
      g.restore();
    }
    function base(ctx, fromDense) {
      const matrix=ctx.getTransform();
      const dpr=Math.min(3,Math.hypot(matrix.a,matrix.b)) || 1;
      const key=[W,H,dpr,fromDense].join('/');
      if(cache.key!==key) {
        const cvs=cache.canvas || (typeof OffscreenCanvas==='function'
          ? new OffscreenCanvas(1,1) : document.createElement('canvas'));
        cvs.width=Math.ceil(W*dpr); cvs.height=Math.ceil(H*dpr);
        cache.canvas=cvs;
        g=cvs.getContext('2d');
        g.scale(dpr,dpr); g.translate(X,Y);
        table(); dial(); block(fromDense); scale();
        cache.key=key;
      }
      g=ctx;
      g.drawImage(cache.canvas,0,0,W*dpr,H*dpr,0,0,W,H);
    }
    function laser(a) {
      g.save(); g.rotate(a);
      // Local axis points up the barrel from the emitter window.
      const unit=R*.28;
      g.translate(0,-R*.826);
      g.scale(unit,unit); g.scale(1,-1);
      const steel=grad(-.181,0,.181,0,'#13252d','#74848a','#f1f6ef','#aab9bc','#52616a','#16272e','#647d87');
      const brass=grad(-.17,0,.17,0,'#543822','#b88340','#ffeab1','#d8a052','#845b2b','#54371a','#c79758');
      const body=grad(-.204,0,.204,0,'#071620','#2d414f','#576977','#293948','#0a1824','#040f1a','#2d414a');
      shadow(4,'#000c',3);
      box(-.194,.187,.388,.746,.055,'#030910');
      noShadow();
      box(-.176,.866,.352,.12,.04,steel,'#0e1822',.014);
      box(-.196,.221,.392,.716,.024,body,'#07121b',.015);
      for(let j=0;j<6;j++) {
        const t=.716+j*.034;
        line(-.177,t,.177,t,'#040a11',.015);
        line(-.181,t+.013,.181,t+.013,'#e5ffff30',.009);
      }
      box(-.204,.607,.408,.077,.01,brass,'#190d02',.012);
      box(-.101,.303,.202,.25,.067,'#0d151d','#92a1a777',.01);
      disc(0,.44,.078,brass);
      disc(0,.44,.052,'#fc9318');
      disc(-.009,.45,.035,'#fff3be');
      box(-.187,.192,.374,.076,.016,brass,'#241b14',.012);
      box(-.142,.078,.284,.119,.016,steel,'#182732',.009);
      box(-.16,.034,.32,.07,.015,brass,'#38230b',.009);
      box(-.108,.006,.216,.043,.01,'#341e0e');
      glow(0,0,.299,'#ff921566');
      box(-.067,.003,.134,.032,.016,'#fff6ba');
      g.restore();
    }
    function beam(angle, start, end, color, amount, power, towards) {
      if(!(amount>0)) return;
      g.save(); g.rotate(angle);
      g.globalAlpha*=clamp(amount*4)*power;
      const d=towards ? end : (end-start)*amount+start;
      if(towards) start=end-(end-start)*amount;
      const weight=Math.max(1,R/207);
      const width=weight * (color===coral&&power<.9?1.32:1.85);
      const gap=towards?0:Math.max(.01*R,1);
      // Taper the halo across both sides of a straight ray.
      const spread=weight*(power>.9?12:9);
      g.fillStyle=grad(-spread,0,spread,0,color+'00',[.27,color+'12'],[.43,color+'60'],[.5,color+'b0'],[.57,color+'60'],[.73,color+'12'],color+'00');
      g.fillRect(-spread,-d,2*spread,d-start);
      g.lineCap='round';
      line(0,-start,0,-d,color,width*1.9);
      line(0,-start,0,-d,'#fffff2',width*.68);
      const tip=R*(towards ? .422 : .563), size=Math.max(10,R*.052);
      if(d>=tip && start<=tip) {
        g.save();
        g.globalAlpha*=clamp((towards?tip-start:d-tip)/(size*.75));
        g.translate(0,-tip); if(towards)g.rotate(Math.PI);
        g.beginPath(); g.moveTo(0,-size*.48); g.lineTo(size*.412,size*.5);
        g.lineTo(0,size*.302); g.lineTo(-size*.412,size*.5);
        g.closePath(); paint(color,'#ffffffd9',.6); g.restore();
      }
      if(!towards) glow(0,-d,gap*4,color+'ee');
      g.restore();
    }
    function normal() {
      const segment=R*.023;
      g.save();
      g.setLineDash([segment,segment*.72]);
      for(const s of [-1,1]) {
        line(0,0,0,s*R*.609,'#e7f4facc',Math.max(1.2,R*.005));
      }
      g.restore();
      const font=Math.max(10.5,R*.052);
      box(-font*1.3,R*.92-font*.66,font*2.6,font*1.31,3,'#162b35','#82969c',.65);
      label('法线',0,R*.92,'500 '+font+'px '+ui,'#d6ecf3');
    }
    function media(fromDense) {
      const font=Math.min(17,Math.max(11,R*.063));
      const span=(Math.max(Array.from(lowName).length,Array.from(highName).length)+.5)*font;
      // Keep both material names clear of the laser, including near grazing incidence.
      const outer=X>1.13*R+span+font*.4;
      const x=outer ? -1.13*R-span/2 : X-span/2-font*.45;
      for(const k of [-1,1]) {
        const dense=(k<0)===fromDense;
        const y=k*(outer?font*1.6:R*.906);
        if(!outer) {
          box(x-span/2,y-font*.84,span,font*1.68,4,'#142934','#5d7880',.8);
        }
        label(dense?highName:lowName,x,y,'550 '+font+'px '+ui,dense?'#a6f3ff':'#d0dde0');
      }
    }
    function marker(a, dir, kind, color, progress, value) {
      if(progress<.6 || a==null) return;
      const lower=kind==='r';
      const f=dir*a*DEG;
      const radius=R*(lower ? .332 : .298);
      g.save(); g.globalAlpha*=clamp((progress-.6)*2.5);
      if(lower) g.scale(1,-1);
      g.beginPath(); g.moveTo(0,0); g.arc(0,0,radius,-Math.PI*.5,f-Math.PI*.5,dir<0); g.closePath();
      paint(color+'16');
      g.beginPath(); g.arc(0,0,radius,-Math.PI*.5,f-Math.PI*.5,dir<0);
      paint(null,color, Math.max(1.3,R*.007));
      if(lower) g.scale(1,-1);
      const font=Math.max(10,R*.064)*Math.min(1,8/value.length);
      const symbol=kind==='p'?'i′':kind;
      const sf='italic 600 '+font*1.1+'px Georgia,"Times New Roman",serif';
      const nf='600 '+font+'px '+num;
      g.font=sf;
      const sw=g.measureText(symbol).width, symbolWidth=g.measureText(lower?'r':'i′').width;
      g.font=nf; const tw=g.measureText(value).width;
      const textWidth=sw+font*.34+tw;
      // Reserve a fixed-width decimal readout to keep mirror labels aligned
      // and prevent a layout jump each time the pointer crosses a whole degree.
      const w=font*.34+Math.max(tw,g.measureText('88.8°').width)+symbolWidth;
      // Fit the text between the normal and ray, or move it just beyond the arc
      // with a short leader when the angle is too narrow.
      const t=a*DEG, u=Math.sin(t), v=Math.cos(t), vSign=lower?1:-1;
      const gap=Math.max(.022*R,3.5), tall=font*.54, r=R*.468;
      let y=r*Math.cos(t/2), x=r*Math.sin(t/2);
      const x0=w/2+gap;
      const x1=Math.min(
        ((y-tall)*u-gap)/Math.max(.00001,v)-w/2,
        Math.sqrt((.59*R)**2-(y+tall)**2)-w/2);
      if(x0<x1) {
        x=Math.min(x1,Math.max(x0,x));
      } else {
        y=.306*R;
        for(;y>.093*R;y-=R*.004) {
          const limit=Math.sqrt((.574*R)**2-(y+tall)**2)-w/2;
          const clear=((y+tall)*u+gap)/v+w/2;
          x=Math.max(clear,Math.min(.345*R,limit));
          if(x<=limit) break;
        }
        const ax=u*radius+gap*.63*v;
        const ay=v*radius-gap*.63*u;
        line(dir*ax,vSign*ay,dir*(x-textWidth/2-gap*.46),vSign*y,color+'b0',Math.max(.85,R*.003));
      }
      x*=dir; y*=vSign;
      shadow(font*.32,'#041221',1);
      label(symbol,x-textWidth/2,y,sf,color,'left');
      label(value,x+textWidth/2,y,nf,color,'right');
      noShadow();
      g.restore();
    }
    return function draw(ctx,w,h,s) {
      if (!(w>0 && h>0)) return {handle:[0,0],pivot:[0,0]};
      W=w; H=h; X=W*.5; Y=H*.518;
      R=Math.min(W*.45,H*.456);
      tiny=R<201;
      const a=Number(s.angle)*DEG;
      const refr=s.refracted, tir=refr==null;
      const p=clamp(s.reflection), q=clamp(s.refraction);
      ctx.save();
      base(ctx,!!s.reverse);
      g.translate(X,Y);
      if(s.guides) normal();
      media(!!s.reverse);
      beam(-a,0,R*.832,amber,s.incident,1,true);
      beam(a,0,R*.846,coral,p,tir?1:.75,false);
      if(!tir) beam(Math.PI-refr*DEG,0,R*.846,cyan,q,1,false);
      numbers(s.incident>.7?s.angle:NaN,p>.7?Number(s.angle):NaN,q>.7&&!tir?refr:NaN);
      laser(-a);
      g.save(); g.globalAlpha=s.incident;
      glow(0,0,R*.073,'#ffe8a0ca');
      disc(0,0,Math.max(2.1,R*.013),'#fffcec');
      g.restore();
      if(s.guides) {
        marker(s.angle,-1,'i',amber,s.incident,s.angleText);
        marker(s.angle,1,'p',coral,p,s.angleText);
        if(!tir) marker(refr,1,'r',cyan,q,s.resultText);
      }
      g.restore();
      const d=R*.969;
      return {handle:[X-Math.sin(a)*d,Y-Math.cos(a)*d],pivot:[X,Y]};
    };
  }
}
