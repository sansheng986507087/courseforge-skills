// Ideal voltage source, negligible lead and ammeter resistance. Conventional current.
function makeCircuit(config, controls) {
  'use strict';
  const limit = Object.fromEntries(controls.map(c => [c.key, c.max - c.min]));
  const number = n => n && n < .0001 ? n.toPrecision(2) : fmt(n, n && n < .1 ? 4 : 3);
  function compute(p) {
    const {voltage, r1, r2, parallel} = p;
    const resistance = parallel ? r1*r2/(r1+r2) : r1+r2;
    const current = voltage/resistance;
    const i1 = parallel ? voltage/r1 : current, i2 = parallel ? voltage/r2 : current;
    const v1 = parallel ? voltage : i1*r1, v2 = parallel ? voltage : i2*r2;
    const mode = parallel ? '并联' : '串联';
    const facts = [['总电流 I', number(current), 'A'], ['电流 I₁', number(i1), 'A'], ['电流 I₂', number(i2), 'A']];
    const lines = [
      (parallel ? 'R = R₁R₂/(R₁ + R₂)' : 'R = R₁ + R₂') + ' ≈ ' + number(resistance) + ' Ω',
      'I = U/R ≈ ' + number(current) + ' A',
      parallel ? 'I = I₁ + I₂ ≈ ('+number(i1)+' + '+number(i2)+') A' : 'I₁ = I₂ = I ≈ '+number(current)+' A',
      parallel ? 'U₁ = U₂ = U ≈ '+number(voltage)+' V' : 'U = U₁ + U₂ ≈ ('+number(v1)+' + '+number(v2)+') V'
    ];
    const hint = !voltage ? '电压为零，电流为零。向右拖动电源旋钮。' : parallel ?
      '并联时两支路电压相等。左右拖动一个电阻，比较两支路的电流。' :
      '串联时两电阻电流相等。左右拖动一个电阻，观察总电流。';
    return {...p, resistance, current, i1, i2, v1, v2, mode, facts, lines, status:mode, hint};
  }

  function draw(g, w, h, s, frame) {
    const H = Math.max(536, Math.min(780, 800*h/w));
    const scale = Math.min(w/800, h/H), ox=(w-800*scale)/2, oy=(h-H*scale)/2;
    const top=H-220, terminals=H-88, rail=s.parallel ? top*.25 : top*.5;
    const x1=s.parallel ? 400 : 223, x2=800-x1;
    const y1=s.parallel?rail:rail-21, y2=s.parallel?top-rail:y1;
    const pi=Math.PI, gold='#ffcf73', mint='#86f6e1', ivory='#f4f9f6';
    const small=scale<.58, type=small?30:25;
    g.save();
    g.translate(ox, oy); g.scale(scale, scale);
    g.lineCap=g.lineJoin='round';
    function grad(x,y,u,v,...colors) {
      const a=g.createLinearGradient(x,y,u,v);
      colors.forEach((c,i)=>a.addColorStop(i/(colors.length-1),c));
      return a;
    }
    function paint(fill,stroke,lw=1) {
      if(fill){g.fillStyle=fill;g.fill()}
      if(stroke){g.strokeStyle=stroke;g.lineWidth=lw;g.stroke()}
    }
    function box(x,y,b,d,r,fill,stroke,lw) {
      g.beginPath();g.roundRect(x,y,b,d,r);paint(fill,stroke,lw);
    }
    function disc(x,y,r,fill,stroke,lw) {
      g.beginPath();g.arc(x,y,r,0,2*pi);paint(fill,stroke,lw);
    }
    function line(points,color,lw=1) {
      g.beginPath();g.moveTo(points[0],points[1]);
      for(let i=2;i<points.length;i+=2)g.lineTo(points[i],points[i+1]);
      paint(null,color,lw);
    }
    function text(str,x,y,color,size,maxWidth) {
      g.font='650 '+size+'px "Helvetica Neue","PingFang SC","Microsoft YaHei",sans-serif';
      g.textAlign='center';g.textBaseline='middle';g.fillStyle=color;
      g.fillText(str,x,y,maxWidth);
    }
    function bolt(x,y,r,brass=false) {
      disc(x,y+1,r+2,'#08141c');
      const metal=brass?['#ffecb8','#b4772d','#76411a','#e3b763']:['#e5e4cc','#8ea3a2','#324046','#c2d8d0'];
      disc(x,y,r,grad(x-r,y-r,x+r,y+r,...metal));
      line([x-r*.55,y+r*.4,x+r*.55,y-r*.4],'#202c31',r*.32);
    }
    // Each insulator surrounds a wire of the same gauge. The arrows indicate
    // direction only; their spacing and length do not encode current.
    function cable(points,color) {
      line(points,'#071019',18);line(points,color,13);
      g.save();g.translate(-1.4,-2.7);line(points,'#ffffff57',3);g.restore();
    }
    function arrow(x,y,angle) {
      if(!s.current || !frame.guides || !frame.reveal)return;
      g.save();g.translate(x,y);g.rotate(angle);g.globalAlpha*=Math.min(1,frame.reveal*2);
      line([-8,-12,8,0,-8,12],'#0f151b',10);
      line([-8,-12,8,0,-8,12],gold,6);
      g.restore();
    }
    function resistor(x,y,k,r,i,v) {
      g.save();g.translate(x,y);
      box(-99,-6,198,12,3,grad(0,-6,0,6,'#384545','#fff8cd','#ba9461','#634521'));
      box(-91,-24,182,53,10,'#0008');
      box(-89,-22,178,44,8,grad(0,-22,0,22,'#956028','#ffebaa','#d79b45','#885320','#c38535'),'#523918',2);
      box(-72,-25,144,50,7,grad(0,-25,0,25,'#315558','#abf0d1','#5fb1ab','#28656a','#154246','#307476'),'#09252b',2);
      for(const z of [-62,62]){
        box(z-4,-24,8,48,2,grad(0,-24,0,24,'#916946','#f9e0a3','#d9a250','#71401d','#ac762c'));
      }
      // Chevron pair marks the horizontal adjustment axis.
      for(const d of [-1,1])line([d*37,-9,d*49,0,d*37,9],'#edfbea',4);
      box(-28,-17,56,34,6,'#123e46');
      text('R'+k,0,2,'#fcfce8',type,52);
      text(number(r)+' Ω',0,-53,ivory,type+2,242);
      if(frame.guides && frame.reveal>.5){
        g.globalAlpha*=Math.min(1,2*frame.reveal-1);
        text('I'+k+' ≈ '+number(i)+' A',0,53,mint,type,272);
        if(!s.parallel)text('U'+k+' ≈ '+number(v)+' V',0,93,gold,type,272);
      }
      g.restore();
    }
    function panel(x) {
      box(x-3,top+4,330,204,16,'#010c12ad');
      box(x,top,324,198,15,grad(0,top,0,top+198,'#6c8487','#243945','#152937','#081725'),'#061119',3);
      box(x+5,top+5,314,184,12,grad(x,top,x+324,top+198,'#335260','#1c3645','#132531'),'#8bafaa',1.4);
      for(const a of [x+18,x+306])for(const b of [top+19,top+176])bolt(a,b,6);
    }
    function display(x,y,label,color) {
      box(x-97,y-25,194,50,7,'#05131a','#000912',4);
      box(x-95,y-21,190,14,3,'#29444d5e');
      text(label,x,y+2,color,type+3,178);
    }
    function post(x,positive) {
      const y=terminals;
      disc(x,y,26,'#02131d');
      disc(x,y,22,grad(x-16,y-16,x+14,y+14,...(positive ?
        ['#ffd0a6','#e85035','#8e2326','#511b1d'] : ['#adc5c5','#3f5057','#162734','#030d14'])));
      bolt(x,y,12,true);
      text(positive?'+':'−',x,y-43,positive?'#ffa38e':'#c6e7f1',32,40);
    }
    function knob(x,y) {
      const start=pi*.72, span=pi*1.56;
      g.save();g.translate(x,y);
      for(let i=0;i<=24;i++){
        const a=start+span*i/24, r=i%4?47:43;
        line([r*Math.cos(a),r*Math.sin(a),51*Math.cos(a),51*Math.sin(a)],i%4?'#82a7b7':ivory,2);
      }
      g.rotate(start+span*s.voltage/limit.voltage);
      disc(0,0,41,'#08131a');
      disc(0,0,38,grad(-25,-29,29,26,'#fff5cb','#aa8049','#725023','#eec987'),'#b88a44',1.5);
      disc(0,0,32,grad(-20,-26,24,23,'#597483','#1f3645','#0e2431'),'#172934',2);
      line([15,0,35,0],gold,6);
      g.restore();
      text('◀',x-68,y,'#cce5e7',19,22); text('▶',x+68,y,'#cce5e7',19,22);
    }
    const left=-ox/scale, up=-oy/scale;
    g.fillStyle=grad(0,0,670,H,'#294955','#16303f','#0d1d2c');
    g.fillRect(left,up,w/scale,h/scale);
    g.beginPath();
    for(let x=400%36+Math.floor(left/36)*36;x<=800-left;x+=36){
      for(let y=18+Math.floor(up/36)*36;y<=H-up;y+=36){
        g.moveTo(x+2.4,y);g.arc(x,y,2.4,0,pi*2);
      }
    }
    paint('#0519239c','#71b1b222');
    panel(65);panel(411);
    cable([105,terminals,40,terminals,40,y1,400,y1],'#dc5d48');
    cable([400,y1,760,y1,760,terminals,695,terminals],'#6ebccb');
    if(s.parallel) {
      cable([40,y2,400,y2],'#dc5d48');
      cable([400,y2,760,y2],'#6ebccb');
      for(const x of [40,760])bolt(x,y2,12,true);
    } else cable([x1+87,y1,x2-87,y1],'#c2a679');
    cable([349,terminals,451,terminals],'#6ebccb');
    for(const y of s.parallel?[y1,y2]:[y1]){
      arrow(s.parallel?169:90,y,0);arrow(s.parallel?631:710,y,0);
    }
    arrow(40,(y2+terminals)/2,-pi/2);arrow(760,(y2+terminals)/2,pi/2);
    arrow(400,terminals,pi);
    resistor(x1,y1,'₁',s.r1,s.i1,s.v1);resistor(x2,y2,'₂',s.r2,s.i2,s.v2);
    for(const x of [105,349,451,695])post(x,x===105||x===695);
    display(227,top+43,number(s.voltage)+' V',gold);
    knob(227,terminals+1);
    display(573,top+43,number(s.current)+' A',mint);
    text('总电流 I',573,top+105,ivory,type-1,157);
    text(s.mode,573,top+151,'#b0ced3',type-2,133);
    g.restore();
    const target=(key,x,y,r)=>({key,x:ox+x*scale,y:oy+y*scale,r:r*scale});
    return [target('voltage',227,terminals+1,60),target('r1',x1,y1,105),target('r2',x2,y2,105)];
  }
  function drag(targets,x,y,p) {
    const hit=targets.find(t=>Math.abs(x-t.x)<=Math.max(23,t.r) &&
      Math.abs(y-t.y)<=Math.max(23,t.r*(t.key==='voltage'?1:.53)));
    if(!hit)return null;
    const span=Math.max(135,hit.r*(hit.key==='voltage'?5:3));
    return nx=>({[hit.key]:p[hit.key]+(nx-x)*limit[hit.key]/span});
  }
  return {compute,draw,drag,guideLabel:'电路标注',
    actions:[{label:'切换串并联',apply:p=>({parallel:1-p.parallel})}]};
}
