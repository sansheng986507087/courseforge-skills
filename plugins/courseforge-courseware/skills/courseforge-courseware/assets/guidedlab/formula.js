// A quantitative relation with interchangeable axes. Formula text is display-only.
function makeFormula(config, controls) {
  const {outputs, x, y} = config;
  const axis = controls.find(c => c.key === x);
  const ordinate = outputs.find(o => o.key === y);
  const ops = {
    "+": (a,b) => a+b, "-": (a,b) => a-b, "*": (a,b) => a*b, "/": (a,b) => a/b,
    "**": Math.pow, neg: a => -a, abs: Math.abs, sqrt: Math.sqrt, log: Math.log,
    log10: Math.log10, exp: Math.exp, sin: Math.sin, cos: Math.cos,
    tan: a => Math.abs(Math.cos(a)) < 1e-12 ? NaN : Math.tan(a),
    acos: Math.acos, asin: Math.asin, atan: Math.atan, min: Math.min, max: Math.max
  };
  function reader(tree) {
    if (typeof tree === "number") return () => tree;
    if (typeof tree === "string") return p => p[tree];
    const op = ops[tree[0]], a = reader(tree[1]), b = tree.length === 3 && reader(tree[2]);
    return p => {
      const lhs = a(p), rhs = b ? b(p) : 0;
      if (!Number.isFinite(lhs) || !Number.isFinite(rhs)) return NaN;
      const result = b ? op(lhs,rhs) : op(lhs);
      return Math.abs(result) <= 1e12 ? result : NaN;
    };
  }
  const functions = outputs.map(o => reader(o.tree));
  function measure(params) {
    const values = {...params};
    for (let j = 0; j < outputs.length; j++) {
      const value = functions[j](values);
      if (!Number.isFinite(value)) return null;
      values[outputs[j].key] = value;
    }
    return values;
  }
  const short = (v, digits=4) => {
    const n = Math.abs(v);
    if (n > 0 && n < 0.5 * 10 ** -digits) return v.toExponential(Math.max(3,digits)).replace("e+","e");
    return fmt(v, digits);
  };
  const inputText = n => inputReading(n,axis);
  const expression = text => text.replaceAll("**","^").replaceAll("*","×")
    .replace(/\bpi\b/g,"π").replace(/\s+/g,"");
  function compute(p) {
    const values = measure(p);
    const error = values ? "" : "当前条件超出公式定义域，请调整参数后重试。";
    const input = inputText(p[x]);
    const facts = [[axis.label, input, axis.unit]];
    const valueText = input + (axis.unit ? " " + axis.unit : "");
    const xText = x + (Number(input)===p[x] ? " = " : " ≈ ") + valueText;
    const lines = [axis.label.length + xText.length < 36 ? axis.label + " " + xText : xText];
    for (const out of outputs) {
      const v = values ? short(values[out.key],out.digits) : "—";
      facts.push([out.label, v, out.unit, values?.[out.key]]);
      const label = out.key + " = " + expression(out.expr);
      const reading = values ? " ≈ " + v + (out.unit ? " " + out.unit : "") : " 超出定义域";
      lines.push((label.length + reading.length <= 60 ? label : out.key) + reading);
    }
    return {
      facts, lines, values, error, status: error ? "无法计算" : axis.label + " → " + ordinate.label,
      hint: error || "沿横轴拖动读数点，观察" + ordinate.label + "。保持其他条件不变再对照。"
    };
  }

  // Cache the line during horizontal drags. Never bridge an invalid sample.
  let previous, samples;
  function curve(values) {
    const fixed = controls.filter(c => c.key !== x).map(c => values[c.key]).join(",");
    if (fixed !== previous) {
      previous = fixed;
      samples = Array.from({length:257}, (_,i) => {
        const n = i === 256 ? axis.max : axis.min + (axis.max-axis.min) * i / 256;
        return measure({...values,[x]:n})?.[y];
      });
    }
    return samples;
  }

  function ticks(lo, hi, count) {
    const step = (hi-lo)/count;
    const scale = 10 ** Math.floor(Math.log10(step));
    if (!scale || !Number.isFinite(scale)) return [];
    const unit = ([1,2,2.5,5].find(n => n*scale >= step) || 10) * scale;
    const a = Math.ceil(lo / unit - 1e-10);
    const marks = [];
    for (let i=0; i<=count+1; i++) {
      const n = (a+i)*unit;
      if (n > hi + unit*1e-9) break;
      marks.push({value:n, label: String(+n.toPrecision(9)).replace("e+","e")});
    }
    return marks;
  }

  function draw(g, w, h, state, frame) {
    const {values} = state;
    const font = '"Avenir Next","PingFang SC","Microsoft Yahei",sans-serif';
    const bg = g.createLinearGradient(0,0,w,h);
    bg.addColorStop(0,"#16424c");bg.addColorStop(.54,"#0d2937");bg.addColorStop(1,"#0b1f31");
    g.fillStyle=bg;
    g.fillRect(0,0,w,h);
    if (!values) return null;
    const u = Math.max(.78,Math.min(1.65,w/610,h/430));
    const data = curve(values);
    const [bottom,top] = config.extent;
    let low = Math.min(bottom, values[y]), high = Math.max(top, values[y]);
    for (const n of data) if (Number.isFinite(n)) {low=Math.min(low,n);high=Math.max(high,n)}
    const guard = 1e-8 * Math.max(Math.abs(high),Math.abs(low));
    const pad = high === low ? Math.abs(high)*.1 || 1 : Math.max(guard,(high-low)*.065);
    low -= pad; high += pad;
    const yMarks = ticks(low,high,Math.max(3,Math.floor((h/u-120)/50)));
    g.font = '500 '+14*u+'px '+font;
    const margin = Math.max(38*u,...yMarks.map(m => g.measureText(m.label).width+22*u));
    const left = Math.min(w*.32,margin), right = w-34*u;
    const upper = 60*u, lower = h-81*u;
    const width = right-left, height = lower-upper;
    const X = n => left+(n-axis.min)/(axis.max-axis.min)*width;
    const Y = n => upper+(high-n)/(high-low)*height;
    const xMarks = ticks(axis.min,axis.max,Math.max(2,Math.floor(width/(68*u))));
    const markerX = X(values[x]), markerY = Y(values[y]);
    function line(ax,ay,bx,by,color,size=1) {
      g.beginPath();g.moveTo(ax,ay);g.lineTo(bx,by);
      g.strokeStyle=color;g.lineWidth=size*u;g.stroke();
    }
    function dot(a,b,r,color) {
      g.beginPath();g.arc(a,b,r*u,0,2*Math.PI);
      g.fillStyle=color;g.fill();
    }
    function text(value,a,b,color,align,size,weight,maxWidth) {
      g.font=weight+' '+size*u+'px '+font;
      g.fillStyle=color;g.textAlign=align;g.textBaseline='middle';
      g.fillText(value,a,b,maxWidth);
    }
    const aqua="#76f1d9", amber="#ffcf74", soft="#a7c9ce";
    const grid=n => n===0 ? "#72989c" : "#2c4c58";
    const valueBox=(c,value,t,color,arrow) => {
      dot(24*u,t,4,color);
      text(arrow+"  "+c.label,37*u,t,"#e1efee","left",18,600,w*.49);
      text(value+" "+c.unit,w-24*u,t,color,"right",21,600,w*.38);
    };
    valueBox(ordinate,short(values[y],ordinate.digits),30*u,aqua,"↑");
    valueBox(axis,inputText(values[x]),h-28*u,amber,"→");
    g.fillStyle="#06192599";g.fillRect(left,upper,width,height);
    for(let i=1;i<20;i++) {
      const cx=left+width*i/20, cy=upper+height*i/20;
      line(cx,upper,cx,lower,"#88d4d211",.7);
      line(left,cy,right,cy,"#88d4d211",.7);
    }
    for (const m of yMarks) {
      const cy=Y(m.value);
      line(left-4*u,cy,right,cy,grid(m.value));
      text(m.label,left-10*u,cy,soft,"right",14,500,left-16*u);
    }
    for (const m of xMarks) {
      const cx=X(m.value);
      line(cx,lower+4*u,cx,upper,grid(m.value));
      text(m.label,cx,lower+17*u,soft,"center",14,500,
           Math.min(2*(w-cx-4*u),width/Math.max(xMarks.length-1,1)-4*u));
    }
    line(left,upper,left,lower,"#75999e",1.25);
    line(left,lower,right,lower,"#75999e",1.25);
    const reveal = Math.max(0,Math.min(1,frame.reveal));
    g.save();
    g.beginPath();g.rect(left-2*u,upper,width*reveal+4*u,height);g.clip();
    g.beginPath();
    let reset = true;
    data.forEach((n,i)=>{
      if (!Number.isFinite(n)) {reset=true;return}
      const cx=left+width*i/256,cy=Y(n);
      if (reset) g.moveTo(cx,cy); else g.lineTo(cx,cy);
      reset=false;
    });
    g.lineJoin="round";g.lineCap="round";g.strokeStyle=aqua;
    g.shadowColor="#32e3ba99";g.shadowBlur=10*u;
    g.lineWidth=3.25*u;
    if (reveal) g.stroke();
    g.restore();
    if (frame.guides) {
      g.setLineDash([5*u,4*u]);
      line(left,markerY,markerX,markerY,amber,1.35);
      line(markerX,markerY,markerX,lower,amber,1.35);
      g.setLineDash([]);
      dot(left,markerY,3,amber);dot(markerX,lower,3,amber);
    }
    dot(markerX,markerY,17,"#ffcb6833");dot(markerX,markerY,10,"#092832");
    dot(markerX,markerY,7.8,amber);dot(markerX,markerY,3,"#fff8e0");
    return {left,right,upper,lower};
  }
  function drag(geometry, px, py) {
    if (!geometry) return null;
    const {left,right,upper,lower} = geometry;
    if (px < left-16 || px > right+16 || py < upper-16 || py > lower+20) return null;
    return xPos => ({[x]:axis.min+(axis.max-axis.min)*(xPos-left)/(right-left)});
  }
  return {compute,draw,drag,guideLabel:"辅助线"};
}
