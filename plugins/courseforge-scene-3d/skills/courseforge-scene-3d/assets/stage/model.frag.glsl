uniform highp sampler2DShadow uShadow;
uniform vec3 uSun,uKey,uFill,uAccent,uSky,uFog,uCenter;
uniform float uHot,uTexel,uUnit,uGlow,uExplode,uMap;
uniform sampler2D uNoise;
varying vec4 vInk;
varying vec3 vN,vP,vSun,vLocal;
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
void main(){
  vec3 n=normalize(vN),v=normalize(cameraPosition-vP);
  vec3 base=vInk.rgb;
  float k=floor(vKind+.5);
  float ao=mix(.47,1.,mix(vInk.a,1.,uExplode));
  float ndl=dot(n,uSun),hemi=n.y*.5+.5,vis=shade(ndl);
  float sun=pow(max(0.,ndl),.76)*vis;
  float edge=pow(clamp(1.-dot(n,v),0.,1.),3.);
  float gloss=clamp(dot(normalize(v+uSun),n),0.,1.);
  // Warm bounce, cool sky and contact occlusion retain shape in shadow.
  vec3 fill=mix(uFill*vec3(.85,.66,.52),uFill*vec3(.94,1.,1.1),hemi);
  vec3 bounce=uKey*vec3(1.,.76,.48)*max(0.,-n.y)*.16;
  vec3 color=base*(fill*.85*ao+bounce+uKey*sun*.57*(.62+.38*ao));
  vec3 rim=mix(uSky,vec3(1.),.48);
  color+=.076*uKey*pow(gloss,24.)*vis+.095*edge*rim*(.3+hemi);
  color=pow(max(color,vec3(.0)),vec3(1.06));
  color+=uFill*vec3(.016,.027,.052)*(.9-.6*sun);
  if(k==1.){
    vec3 r=reflect(-v,n);
    vec3 env=mix(uFog,uSky,smoothstep(-.3,.7,r.y));
    float band=.23*exp(-15.*abs(r.y-.16))+.12*smoothstep(.84,1.,r.y);
    color=mix(color,base*(env+band)*1.27,.36)+.46*uKey*pow(gloss,70.)*vis+edge*.09;
  }
  if(k==2.)color+=.18*uKey*pow(gloss,64.)*vis+.08*rim*edge;
  if(k==3.){
    vec2 tex=vec2(vLocal.x+.62*vLocal.z,vLocal.y+.4*vLocal.z)/uUnit;
    color+=(texture2D(uNoise,tex*1.48).r-.5)*.047;
  }
  if(k==4.)color+=rim*(.18*edge+.062)+.43*pow(gloss,72.)*vis;
  if(k==5.)color=mix(color,base*(1.+.26*uGlow)+.09*uGlow,min(1.,.25+.82*uGlow));
  if(k==6.)color+=base*vec3(.28,.21,.025)*max(0.,-ndl)*ao;
  color+=uHot*uAccent*(.15+.63*edge);
  float f=smoothstep(1.15,5.8,length(vP-uCenter)/uUnit)*.69*(1.-uMap);
  // Preserve highlight hue and modelling on bright paint instead of
  // clipping channels independently to featureless white.
  float peak=max(color.r,max(color.g,color.b));
  if(peak>.84&&k!=5.)color*=(.84+.16*(1.-exp(-6.25*(peak-.84))))/peak;
  gl_FragColor=vec4(mix(color,uFog,f),1.);
}
