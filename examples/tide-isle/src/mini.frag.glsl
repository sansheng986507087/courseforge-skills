uniform highp sampler2DShadow uShadow;
uniform vec3 uSun,uLens,uAim;
uniform float uNight,uHot,uMirror,uTime,uTexel,uMap,uHorizon;
uniform sampler2D uNoise;
varying vec4 vInk;
varying vec3 vN,vP,vSun;
varying float vKind;
float shade(float n){
 if(n<=0.||vSun.x<.006||vSun.y<.006||vSun.x>.994||vSun.y>.994||vSun.z>1.||vSun.z<0.)return 1.;
 vec3 uv=vSun;
 uv.z-=.00024+.00038*(1.-n);
 vec2 d=vec2(1.,0.)*uTexel;
 float value=texture(uShadow,uv)*2.;
 value+=texture(uShadow,uv+vec3(d,0.))+texture(uShadow,uv-vec3(d,0.));
 value+=texture(uShadow,uv+vec3(d.yx,0.))+texture(uShadow,uv-vec3(d.yx,0.));
 vec2 e=vec2(d.x*.78);
 value+=texture(uShadow,uv+vec3(e,0.))+texture(uShadow,uv-vec3(e,0.));
 e.y=-e.y;
 value+=texture(uShadow,uv+vec3(e,0.))+texture(uShadow,uv-vec3(e,0.));
 return value*.1;
}
float spot(vec3 q,float r){
 return r/(r+dot(q,q));
}
void main(){
 if(vP.y<-.01)discard;
 if(uHorizon>.5){
  float d=-(viewMatrix*vec4(vP,1.)).z;
  float fade=(uHorizon>1.5?smoothstep(9.,12.,d):smoothstep(3.8,5.25,d))*(1.-smoothstep(.16,.72,uMap));
  if(fade<=0.||fade<fract(dot(gl_FragCoord.xy,vec2(.447,.713))))discard;
 }
 vec3 n=normalize(vN),v=normalize(cameraPosition-vP),L=uSun;
 vec3 base=vInk.rgb;
 float k=floor(vKind+.5),ao=mix(.47,1.,vInk.a);
 float ndl=dot(n,L),lit=max(.0,ndl),hemi=n.y*.5+.5,vis=shade(ndl);
 float sun=pow(lit,.76)*vis;
 float facing=clamp(1.-dot(n,v),0.,1.);
 float edge=pow(facing,3.);
 float gloss=clamp(dot(normalize(v+L),n),0.,1.);
 float spec=pow(gloss,24.)*vis;
 vec3 warm=vec3(1.,.85,.64);
 vec3 fill=mix(vec3(.69,.541,.455),vec3(.731,.856,1.06),hemi);
 vec3 direct=vec3(1.,.839,.65);
 vec3 reflected=vec3(1.,.61,.25)*max(0.,-n.y)*.16;
 vec3 sunColor=base*(fill*.88*ao+reflected+direct*sun*.554*(.62+.38*ao));
 sunColor+=.076*warm*spec+.095*edge*vec3(.84,.94,1.)*(.3+hemi);
 float dim=(1.-vis)*max(ndl,0.);
 sunColor=pow(max(sunColor,vec3(.0)),vec3(1.07));
 sunColor+=vec3(.014,.026,.062)*(.9-.6*sun+dim);
 if(k==1.)sunColor+=.34*warm*pow(gloss,70.)*vis+edge*.055;
 if(k==4.)sunColor+=vec3(.42,.77,.99)*(.26*edge+.12)+.4*pow(gloss,75.)*vis;
 if(k==5.)sunColor=mix(sunColor,vec3(1.,.945,.68),.66);
 if(k==6.)sunColor+=vec3(.142,.129,.0)*hemi*(1.-sun)*ao;
 if(k==7.)sunColor=mix(sunColor,vec3(1.,.989,.945),.45);
 if(k==9.)sunColor+=warm*.14;
 // A slight surface variation prevents large stucco panels from looking flat.
 if(k==2.||k==3.||k==11.)sunColor+=(texture2D(uNoise,vec2(vP.x+vP.z*.62,vP.z*.4+vP.y)*.15).r-.5)*.037;
 vec3 dusk=vec3(0.);
 if(uNight>.0){
  float moon=max(0.,dot(n,normalize(vec3(-.18,.63,-.72))));
  dusk=base*(vec3(.121,.171,.344)+vec3(.124,.179,.263)*hemi+vec3(.245,.349,.57)*moon)*ao;
  dusk+=vec3(.013,.026,.091)+vec3(.18,.30,.48)*edge*(.46+.6*hemi);
  vec2 cell=vec2(abs(vP.x),vP.z);
  vec2 inFront=cell-vec2(.86,4.34),frontSide=cell-vec2(4.06,3.04),centerSide=cell-vec2(2.3,.59);
  float light=spot(vec3(inFront,vP.y-2.54),.23)+spot(vec3(frontSide,vP.y-2.54),.28)+spot(vec3(centerSide,vP.y-2.52),.31);
  float angle=atan(vP.x/7.62,vP.z/6.36);
  float q=floor(angle*3.1831+.5)/3.1831;
  vec3 dx=vP-vec3(8.12*sin(q),1.73,6.85*cos(q));
  light+=spot(dx,.31);
  vec3 local=vP-uLens;
  light+=spot(local,.7)*1.7+smoothstep(.975,.999,dot(normalize(local),uAim))*.61;
  dusk+=(.23+base*.77)*vec3(1.,.526,.13)*light*1.03;
  if(k==5.)dusk=vec3(1.15,.943,.607);
  if(k==4.)dusk=mix(vec3(1.,.52,.165),vec3(1.06,.937,.516),clamp(base.g*.82+base.r*.21+edge*.22,0.,1.));
  if(k==1.)dusk+=vec3(.18,.24,.29)*pow(gloss,19.);
  if(k==7.)dusk*=.82;
 }
 float sunset=sin(uNight*3.14159265);
 vec3 outCol=mix(sunColor,dusk,uNight);
 outCol=mix(outCol,outCol*vec3(1.22,.85,.84)+vec3(.098,.016,.046)+.175*sun*vec3(1.,.52,.16),sunset*sunset);
 outCol+=uHot*vec3(1.,.71,.18)*(.15+edge*.66);
 float distanceFromEye=length(vP.xz)+max(.0,length(cameraPosition-vP)-22.)*.22;
 float f=mix(smoothstep(10.5,45.,distanceFromEye)*.74,0.,uMap);
 vec3 haze=mix(vec3(.465,.782,.876),vec3(.118,.211,.416),uNight);
 outCol=mix(outCol,haze,f);
 gl_FragColor=vec4(outCol,1.);
}
