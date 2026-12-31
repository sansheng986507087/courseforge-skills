// Quasistatic equilibrium of a light ideal spring. One shared ruler for all k.
function makeSpring(config, controls) {
  'use strict';
  const {gravity}=config;
  const number=n=>n && n<.001?n.toPrecision(2):fmt(n,n && n<.1?4:3);
  const massLimit=controls.find(c=>c.key==='mass').max;
  const minK=controls.find(c=>c.key==='stiffness').min;
  const maxK=controls.find(c=>c.key==='stiffness').max;
  // The entire control range fits without changing the scale between trials.
  const cmRange=Math.ceil(massLimit/1000*gravity/minK*5)*20;
  function compute(p) {
    const {mass, stiffness}=p, kg=mass/1000, force=kg*gravity, extension=force/stiffness*100;
    const facts=[['重力 G',number(force),'N'],['弹力 F',number(force),'N'],['伸长量 Δx',number(extension),'cm']];
    const lines=[
      'm ≈ '+number(mass)+' g ≈ '+(kg===0?'0':String(+kg.toPrecision(6)))+' kg',
      'G = mg ≈ '+number(force)+' N',
      'F = G ≈ '+number(force)+' N',
      'Δx = F/k ≈ '+number(extension)+' cm'
    ];
    const status=mass?'静止平衡':'未挂重物';
    const hint=mass?'上下拖砝码调质量，左右拖 k 调劲度系数。':'沿空钩下方的虚框向下拖动，增加悬挂质量。';
    return {...p,force,extension,facts,lines,status,hint};
  }

  function draw(g,w,h,s,frame) {
    const scale=Math.min(w/528,h/640), X=w/2, Y=(h-640*scale)/2;
    const half=X/scale, upper=-Y/scale;
    const pi=Math.PI, axis=-52, zero=202, perCm=244/cmRange;
    const pointer=zero+s.extension*perCm, cy=pointer+66;
    const small=scale<.64, size=small?23:19;
    const blue='#126494', red='#ac3825', ink='#18373b', green='#127061';
    const brass=['#683919','#cb8a42','#fff4b9','#f1cb74','#bb732d','#7b431f','#d9a14e'];
    const steel=['#233743','#83969d','#fbfaf0','#bdcbc8','#526872','#233a46','#97a9ab'];
    const dark=['#738680','#3d5e5c','#193738','#0f262d','#315258'];
    g.save();g.translate(X,Y);g.scale(scale,scale);
    g.lineCap=g.lineJoin='round';
    function gradient(x,y,u,v,colors) {
      const q=g.createLinearGradient(x,y,u,v);
      colors.forEach((c,i)=>q.addColorStop(i/(colors.length-1),c));
      return q;
    }
    const across=(a,b,colors)=>gradient(a,0,b,0,colors);
    const down=(a,b,colors)=>gradient(0,a,0,b,colors);
    function fill(color,edge,width=1){
      if(color){g.fillStyle=color;g.fill()}
      if(edge){g.strokeStyle=edge;g.lineWidth=width;g.stroke()}
    }
    function box(x,y,a,b,r,color,edge,width){
      g.beginPath();g.roundRect(x,y,a,b,r);fill(color,edge,width);
    }
    function oval(x,y,a,b,color,edge,width){
      g.beginPath();g.ellipse(x,y,a,b,0,0,2*pi);fill(color,edge,width);
    }
    function line(points,stroke,width=1){
      g.beginPath();g.moveTo(points[0],points[1]);
      for(let i=2;i<points.length;i+=2)g.lineTo(points[i],points[i+1]);
      fill(null,stroke,width);
    }
    function text(label,x,y,color,font,maxWidth){
      g.font='650 '+font+'px "Helvetica Neue","PingFang SC","Microsoft YaHei",sans-serif';
      g.textBaseline='middle';g.textAlign='center';g.fillStyle=color;g.fillText(label,x,y,maxWidth);
    }
    function bolt(x,y) {
      oval(x,y,9,9,across(x-8,x+8,steel),'#233739',1);
      line([x-5,y+3,x+5,y-3],'#243739',2.4);
    }
    function scene(){
      const horizon=490;
      g.fillStyle=gradient(-half,45,half,horizon,['#fff8dc','#dce8db','#aac9bf','#88afa7']);
      g.fillRect(-half,upper,half*2,640-2*upper);
      const edge=Math.min(-258,-half*.68);
      box(-half,upper,half+edge,horizon-upper,0,'#fffbea95');
      if(half>=390) {
        // Frosted glassware and the diffuse reflection from the laboratory window.
        g.save();
        g.globalAlpha=.44;
        for(let i=0;i<2;i++){
          const x=half*.47+151+i*58;
          const top=326+i*46;
          const glass=across(x-30,x+30,['#4f7974','#d8ece3','#88bbba','#608589']);
          box(x-12,top,24,410-top,6,glass);
          oval(x,418,34,38,glass);
          box(x-14,top,28,7,3,'#e7f4df');
          oval(x-13,416,4,18,'#f1fff8');
        }
        const left=-half*.5-112;
        for(let i=0;i<3;i++){
          const a=left+i*16,b=429-i*27;
          box(a,b,151-i*10,27,6,['#577675','#ac7b46','#906450'][i]);
          box(a+4,b+4,132-i*10,18,3,'#fff3cb');
        }
        g.restore();
      }
      box(edge,upper,18,horizon-upper,0,'#fefff99b');
      box(-half,116,half+edge,14,0,'#fffde6ad');
      box(-half,456,half*2,34,0,down(456,490,['#fcf1cf99','#f7f6df92','#8b967d52']));
      box(-half,horizon,half*2,640-upper-horizon,0,down(horizon,640,['#d29257','#f3cf94','#e4ad66','#f7d697','#ba7943']));
      let seed=73;
      for(let i=0;i<130;i++){
        seed=seed*16807%2147483647;
        const x=half*(seed/1073741824-1), y=horizon+(seed%271)*(640-upper-horizon)/271;
        line([x,y,x+seed%313,y+(seed%3)-1],i%2?'#8e462718':'#ffffe430',.75);
      }
      oval(7,603,254,19,'#62381230');oval(3,600,233,17,'#6136115c');
      box(-226,576,452,31,11,down(576,607,dark),'#183235',2);
      box(-221,572,442,15,6,down(572,588,['#779792','#45656a','#294855']),'#26444a',1.6);
      line([-205,591,205,591],'#d2ad63',2);
      for(const x of [-186,186])box(x-20,605,40,7,3,'#24272a');
      // Steel post, socket and clamped head.
      box(-214,26,28,538,6,across(-214,-186,steel),'#4a564e',1.2);
      box(-222,543,44,35,4,across(-222,-178,brass),'#754828');
      box(-226,568,52,12,4,across(-226,-174,brass),'#754828');
      box(-218,31,351,24,7,down(31,55,steel),'#425459');
      box(-222,20,44,52,6,across(-222,-178,brass),'#784621',1.4);
      bolt(-200,46);
      box(axis-22,26,44,35,5,across(axis-22,axis+22,dark),'#223d43',1.5);
      bolt(axis,43);
      line([axis,61,axis,87],'#314351',6);line([axis-1,61,axis-1,87],'#f1f8e8',1.6);
    }
    function scalePlate(){
      const bottom=zero+244;
      box(42,54,47,bottom-54,3,across(42,89,steel),'#46545a');
      box(26,zero-56,86,326,8,across(26,112,brass),'#885c32',1.5);
      box(32,zero-49,74,315,4,across(32,106,['#f3dfaa','#fff6d6','#fffcdf','#e8d4a0']),'#755a38');
      text('cm',69,zero-24,ink,size,60);
      for(let cm=0;cm<=cmRange;cm+=2){
        const y=zero+perCm*cm, major=cm%(small?20:10)===0;
        line([33,y,major?54:cm%10===0?48:42,y],ink,major?2.2:1);
        if(major)text(String(cm),80,y+1,ink,size-1,45);
      }
    }
    function coil(){
      // A helix viewed from a shallow elevation, drawn back turns first.
      const turns=11, first=88, end=pointer-15, gap=(end-first)/turns;
      const start=axis-32, finish=axis+32;
      line([axis,86,start,first],'#42575a',5);
      line([start,end,axis,end+4,axis,pointer+14],'#344c55',6);
      for(let side=0;side<2;side++){
        const wire=side?across(start,finish,steel):across(start,finish,['#30474f','#465e68','#243739']);
        for(let i=0;i<turns;i++){
          const y=first+i*gap+side*gap*.5;
          const a=side?finish:start,b=side?start:finish;
          g.beginPath();g.moveTo(a,y);
          g.bezierCurveTo(a,y-4,b,y+gap*.5-4,b,y+gap*.5);
          fill(null,'#21383e',5.9);fill(null,wire,4.2);
        }
      }
      line([axis-21,pointer,33,pointer],'#873427',7);
      line([axis-21,pointer-1,33,pointer-1],'#ec5941',3);
      g.beginPath();g.moveTo(24,pointer-8);g.lineTo(43,pointer);g.lineTo(24,pointer+8);
      g.closePath();fill('#cf412c','#7e2b20');
      bolt(axis,pointer);
    }
    function mass(){
      oval(axis,pointer+19,10,11,null,'#3c5358',6);
      oval(axis,pointer+19,10,11,null,'#acc3bd',2);
      if(s.mass){
        box(axis-53,cy-35,106,70,10,across(axis-53,axis+53,brass),'#72401c',2);
        for(const dy of [-30,30])box(axis-55,cy+dy-4,110,8,3,across(axis-55,axis+55,brass),'#774421');
        box(axis-46,cy-17,92,34,5,down(cy-17,cy+17,dark),'#ffe19d',1.4);
        text(number(s.mass)+' g',axis,cy+2,'#fff4ce',size,85);
      }else{
        g.setLineDash([6,5]);box(axis-53,cy-35,106,70,10,'#fff8db79','#79603f',2);g.setLineDash([]);
        text('0 g',axis,cy+2,ink,size,85);
      }
      for(const d of [-1,1])line([axis-8,cy+d*20,axis,cy+d*26,axis+8,cy+d*20],ink,2.6);
    }
    function annotations(){
      if(!frame.guides||!frame.reveal)return;
      g.save();g.globalAlpha=Math.min(1,frame.reveal*2);
      const y=pointer;
      g.setLineDash([6,5]);line([111,zero,153,zero],'#4c675f',2);g.setLineDash([]);
      line([111,y,153,y],green,2);
      line([140,zero,140,y],green,2);
      const middle=(zero+y)/2;
      box(150,middle-34,106,68,7,'#fffce9e8','#80a894',1.5);
      text('Δx',203,middle-13,green,size,92);
      text(number(s.extension)+' cm',203,middle+14,green,size,96);
      if(s.mass && frame.reveal>.5){
        g.globalAlpha=Math.min(1,2*frame.reveal-1);
        // Both arrows use a fixed force scale. Move the inset, never shorten
        // the arrows near the base. Its leader always ends at the suspended load.
        const x=-146, len=s.force*16, tip=Math.min(8,len*.5);
        const m=Math.min(cy,544-len);
        g.setLineDash([3,4]);line([x,m,axis-53,cy],'#486765',1.3);g.setLineDash([]);
        for(const d of [-1,1]){
          const color=d<0?blue:red, y=m+d*len;
          line([x,m,x,y],color,3.5);
          line([x-tip*.67,y-d*tip,x,y,x+tip*.67,y-d*tip],color,3);
          text(d<0?'F':'G',x-20,m+d*Math.max(14,len),color,size,29);
        }
        oval(x,m,4,4,ink);
      }
      g.restore();
    }
    scene();scalePlate();coil();mass();annotations();
    box(14,79,232,46,10,'#11323422');
    box(14,75,232,46,10,down(75,121,dark),'#1f3f45',1.5);
    text('k = '+number(s.stiffness)+' N/m',130,100,'#fff4c7',size,179);
    for(const d of [-1,1])line([130+d*92,90,130+d*101,98,130+d*92,106],'#a6ded3',3);
    g.restore();
    return {x:X+axis*scale,y:Y+cy*scale,kx:X+130*scale,ky:Y+98*scale,scale,perCm};
  }

  function drag(a,x,y,p) {
    const {scale}=a;
    if(Math.abs(y-a.ky)<=Math.max(23,scale*25) && Math.abs(x-a.kx)<=scale*118)
      return nx=>({stiffness:p.stiffness+(nx-x)*(maxK-minK)/(scale*200)});
    if(Math.abs(x-a.x)>Math.max(25,scale*59)||Math.abs(y-a.y)>Math.max(25,scale*43))return null;
    return (_,ny)=>({mass:p.mass+(ny-y)*10*p.stiffness/(gravity*a.perCm*scale)});
  }
  return {compute,draw,drag,guideLabel:'受力与伸长'};
}
