varying vec3 vFrom,vTo;
varying vec2 vUv;
uniform sampler2D uNoise,uReflection;
uniform highp sampler2DShadow uShadow;
uniform mat4 uSunMatrix;
uniform float uNight,uTime,uMap,uReflect,uQuiet;
uniform mat4 uReflVP;
uniform vec3 uSun,uLens,uAim;
const float PI=3.14159265;
vec2 R(vec2 p){return mat2(.814,.58,-.58,.814)*p;}
float noise(vec2 p){return texture2D(uNoise,p*(1./256.)).r;}
vec3 pattern(vec2 p){return texture2D(uNoise,p*(1./256.)).rgb;}
float fbm(vec2 p){
 return .50*noise(p)+.265*noise(R(p)*2.05)+.15*noise(p*4.15+13.)+.085*noise(R(p)*8.35);
}
vec3 horizon(){return mix(vec3(1.,.95,.78),vec3(.432,.309,.537),uNight);}
vec3 sky(vec3 rd){
 float h=max(0.,rd.y),a=atan(rd.x,rd.z);
 float t=uTime*.13;
 vec3 day=mix(horizon(),vec3(.283,.736,.988),1.-exp(-h*13.));
 day=mix(day,vec3(.175,.575,.912),smoothstep(.02,.55,h));
 vec3 night=mix(horizon(),vec3(.058,.143,.396),1.-exp(-h*13.5));
 night=mix(night,vec3(.037,.066,.22),smoothstep(.035,.535,h));
 vec2 film=rd.xz/(.105+h)*3.05+vec2(-t,.2*t)+vec2(6.68,9.51);
 float f=fbm(film*.53),mask=smoothstep(.47,.62,f)*smoothstep(.0,.067,h);
 float under=smoothstep(.48,.6,fbm(film*.53+vec2(-.09,.205)));
 day=mix(day,mix(vec3(.966,.907,.815),vec3(1.,1.,.997),under),mask*.87);
 vec3 moonDir=normalize(vec3(-.102,.080,-1.));
 float d=length(rd-moonDir);
 float moon=1.-smoothstep(.0304,.0315,d);
 vec2 map=vec2(a,h)*53.,part=fract(map)-.5;
 vec3 st=pattern(floor(map)+.5);
 float ix=length(part-(st.rg-.5)*.77);
 float star=smoothstep(.91,.984,st.b)*(1.-smoothstep(.0,.115,ix))*(.68+.32*sin(3.1*uTime+18.*st.r));
 night+=vec3(.765,.903,1.)*star*smoothstep(.013,.19,h);
 night+=vec3(.46,.661,.86)*exp(-17.*d);
 night=mix(night,vec3(1.,.947,.73),moon);
 night=mix(night,mix(vec3(.29,.265,.456),vec3(.405,.397,.64),under),mask*.44);
 float amber=pow(max(0.,sin(PI*uNight)),2.);
 vec3 col=mix(day,night,uNight);
 vec3 evening=mix(vec3(1.,.703,.286),vec3(.644,.318,.574),smoothstep(.0,.223,h));
 evening+=mask*vec3(.26,.104,.055)+vec3(.153,.078,.086)*exp(-d*5.);
 col=mix(col,evening,.92*amber);
 // Far-away ridgelines are continuous across the azimuth seam.
 for(int i=0;i<3;i++){
  float j=float(i);
  float crest=fbm(rd.xz*(6.+j*2.1)+j*89.);
  float height=.001+pow(crest,2.)*(.094-.017*j)-.004*j;
  vec3 ridge=mix(mix(vec3(.864,.871,.903),vec3(.53,.727,.835),j*.49),mix(vec3(.282,.263,.487),vec3(.13,.16,.363),j*.49),uNight);
  col=mix(col,ridge,(1.-smoothstep(height,height+.002,h))*.86);
 }
 return col;
}
float spark(vec2 x,float bright,float size){
 float radius=length(x);
 vec2 k=abs(x);
 float pin=min(k.x,k.y);
 float plus=exp(-pin*56.)*max(0.,1.-radius/size);
 return (plus*plus+exp(-radius*24.))*bright;
}
vec3 sea(vec3 rd,vec3 p,float farD){
 vec2 uv=p.xz;
 float t=uTime;
 float dist=length(uv*vec2(.84,1.));
 float sinT=sin(t*1.314),cosT=cos(t*1.284);
 float fade=1.-smoothstep(17.,70.,farD);
 vec2 a=uv*vec2(.84,1.97)+vec2(.15,-.38)*t;
 vec3 n=pattern(a)*.52+pattern(a*2.16+vec2(-1.,.33)*t)*.28+pattern(R(uv*vec2(3.,7.))+t*.24)*.2;
 vec2 flow=(n.rg-.5);
 float r=fbm(uv*.77+flow*.57+vec2(.023*t,-.074*t));
 float shore=dist+1.35*(r-.51)+.04*cos(uv.x*6.7+t*.54);
 float shallow=1.-smoothstep(6.55,12.45,shore);
 float wave=sin(17.*r+dist*3.3-2.23*t+1.6*n.y);
 float lightRidge=pow(.5+.5*wave,8.)*smoothstep(5.7,7.,shore)*(1.-smoothstep(7.,10.,shore));
 float sand=.12*lightRidge+.10*(r-.42);
 vec3 sea=mix(vec3(.012,.344,.72),vec3(.036,.718,.89),.36+.63*r);
 sea=mix(sea,vec3(.102,.837,.787),shallow);
 sea+=sand+vec3(.021,.064,.078)*(n.b-.42)*2.2;
 float grazing=pow(1.-max(0.,-rd.y),3.);
 sea=mix(sea,vec3(.69,.946,.995),.67*grazing);
 vec3 dark=mix(vec3(.031,.071,.222),vec3(.026,.384,.53),shallow);
 dark+=vec3(.048,.126,.25)*(.15+grazing+.33*n.x+sand*2.);
 vec3 col=mix(sea,dark,uNight);
 // Stone piers, contact darkening and surf. Direction follows the viaduct.
 float angle=atan(uv.x/7.62,uv.y/6.36);
 float q=floor(angle*3.18309886+.5)*.314159265;
 vec2 rel=uv-vec2(sin(q)*7.62,cos(q)*6.36);
 float wall=length(rel);
 float shoreFoam=(1.-smoothstep(.5,.825,wall+(n.r-.5)*.32))*.9;
 float ao=max(1.-smoothstep(5.05,7.29,dist),1.-smoothstep(.05,1.22,wall));
 float bridgeShade=0.;
 if(dist<9.5&&uNight<.998){
  vec3 qv=(uSunMatrix*vec4(p.x,.012,p.z,1.)).xyz*.5+.5;
  vec2 dr=vec2(.0021,.0);
  bridgeShade=(1.-.25*(texture(uShadow,qv+dr.xyy)+texture(uShadow,qv-dr.xyy)+texture(uShadow,qv+dr.yxy)+texture(uShadow,qv-dr.yxy)))*(1.-uNight);
 }
 float amber=pow(max(0.,sin(PI*uNight)),2.);
 col=mix(col,col*vec3(.87,.608,.913)+vec3(.217,.027,.053)+vec3(.725,.326,.028)*grazing,amber*.85);
 col*=vec3(1.)-vec3(.27,.22,.14)*ao-vec3(.18,.196,.143)*bridgeShade;
 // Reflect the very same animated bridge, steam, houses and boat geometry.
 if(uReflect>.5){
  vec4 reflection=uReflVP*vec4(p,1.);
  vec2 uvM=reflection.xy/reflection.w*.5+.5;
  uvM+=flow*vec2(.023,.058)*(.43+.85*shallow)+.003*vec2(sin(uv.y*14.+t*2.),cos(uv.x*5.+t));
  float safe=smoothstep(.0,.034,min(min(uvM.x,1.-uvM.x),min(uvM.y,1.-uvM.y)));
  vec4 mir=texture2D(uReflection,uvM);
  float strength=(.262+.22*grazing+.055*wave+.216*uNight)*safe*step(.001,reflection.w);
  col=col*(1.-mir.a*strength)+mir.rgb*strength;
 }
 float inlet=smoothstep(5.91,6.25,shore)*(1.-smoothstep(6.25,6.69,shore));
 float foam=clamp(shoreFoam*.56+inlet*.38+lightRidge*.43,0.,1.);
 col=mix(col,mix(vec3(.84,1.,.974),vec3(.23,.69,.835),uNight),foam);
 // Sun glitter and broken moonlight on the moving wavelets.
 vec3 N=normalize(vec3(flow.x*.47,1.,flow.y*.51));
 vec3 glint=reflect(rd,N);
 float daySpec=pow(max(0.,dot(glint,normalize(vec3(-.57,.27,-.79)))),78.);
 float nightSpec=pow(max(0.,dot(glint,normalize(vec3(-.102,.15,-1.)))),203.);
 float ripple=smoothstep(.645,.745,n.x)*smoothstep(.46,.62,n.z);
 float stars=0.;
 if(fade>.01){
  vec2 pool=R(uv)*vec2(1.41,1.27);
  vec3 rng=pattern(floor(pool)+.5);
  float bright=pow(max(0.,sin(t*(1.31+rng.g)+rng.r*64.)),4.)*smoothstep(.78,.951,rng.z);
  stars=spark(fract(pool)-.5-(rng.xy-.5)*.46,bright,.26);
 }
 col+=mix(vec3(1.,.969,.82)*(.59*daySpec+.112*ripple)*(1.-bridgeShade)*(1.-ao*.92),vec3(.67,.813,1.)*(.55*nightSpec+.082*ripple),uNight);
 col+=mix(vec3(1.),vec3(.62,.91,1.),uNight)*stars*fade;
 if(uNight>.001){
  float golden=exp(-length(rel+flow*.29)*2.62)*(.42+n.y);
  vec3 shaft=normalize(p-uLens);
  float beam=smoothstep(.97,.9998,dot(normalize(vec2(shaft.x,shaft.z)),normalize(vec2(uAim.x,uAim.z))))*smoothstep(7.,11.,dist);
  col+=uNight*vec3(1.,.57,.19)*(golden*.63+beam*(.065+.39*ripple)*fade);
 }
 float hFog=(1.-smoothstep(.0,.066,-rd.y))*(1.-uMap);
 vec3 mist=mix(vec3(.665,.866,.941),vec3(.19,.236,.447),uNight);
 return mix(col,mist,clamp(hFog+.161*(1.-fade),0.,1.));
}
vec3 aligned(vec3 rd){
 float up=abs(rd.y);
 vec3 art=mix(vec3(.765,.928,.971),vec3(.41,.799,.939),vUv.y);
 vec3 night=mix(vec3(.175,.28,.454),vec3(.039,.071,.215),vUv.y);
 vec3 col=mix(art,night,uNight);
 if(up<.5){
  float d=vFrom.y;
  float axis=abs(d)/max(fwidth(d),.001);
  col=mix(col,mix(vec3(.369,.809,.879),vec3(.089,.319,.504),uNight),1.-smoothstep(-.1,.09,d));
  col+=.1*exp(-.1*axis);
 }
 vec2 worldXZ=up>.5?vFrom.xz:vec2(abs(rd.z)>.5?vFrom.x:vFrom.z,vFrom.y);
 vec2 dist=abs(fract(worldXZ+.5)-.5)/max(fwidth(worldXZ),vec2(.001));
 float spots=1.-smoothstep(.5,1.64,length(dist));
 float hair=1.-smoothstep(.0,.87,min(dist.x,dist.y));
 col+=.152*spots+.046*hair;
 return col;
}
void main(){
 vec3 rd=normalize(vTo-vFrom);
 vec3 col;
 if(rd.y>=-.000001) col=sky(rd);
 else {
  float d=-vFrom.y/rd.y;
  vec3 p=vFrom+rd*d;
  col=sea(rd,p,mix(d,length(p.xz),uMap));
 }
 if(uMap>.24)col=mix(col,aligned(rd),smoothstep(.24,.987,uMap)*(1.-abs(rd.y)*.23));
 gl_FragColor=vec4(col,1.);
}
