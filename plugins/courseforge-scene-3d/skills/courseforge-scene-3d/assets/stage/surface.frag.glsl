varying vec2 vScreen;
uniform sampler2D uNoise,uReflection;
uniform highp sampler2DShadow uShadow;
uniform mat4 uSunMatrix,uReflVP,uUnproject;
uniform float uTime,uMap,uReflect,uSurface,uFloorY,uUnit,uTexel,uBackdrop;
uniform vec3 uSky,uFog,uFloor,uSun,uKey,uCenter;
vec2 R(vec2 p){return mat2(.814,.58,-.58,.814)*p;}
float noise(vec2 p){return texture2D(uNoise,p*(1./256.)).r;}
vec3 pattern(vec2 p){return texture2D(uNoise,p*(1./256.)).rgb;}
float fbm(vec2 p){
 return .50*noise(p)+.265*noise(R(p)*2.05)+.15*noise(p*4.15+13.)+.085*noise(R(p)*8.35);
}
float shadowAt(vec3 p){
  vec3 q=(uSunMatrix*vec4(p,1.)).xyz*.5+.5;
  if(any(lessThan(q,vec3(.005)))||any(greaterThan(q,vec3(.995))))return 0.;
  q.z-=.00035;
  vec2 d=vec2(uTexel*1.75,.0);
  return 1.-.25*(texture(uShadow,q+d.xyy)+texture(uShadow,q-d.xyy)+
                 texture(uShadow,q+d.yxy)+texture(uShadow,q-d.yxy));
}
void main(){
  vec4 a=uUnproject*vec4(vScreen,-1.,1.),b=uUnproject*vec4(vScreen,1.,1.);
  vec3 eye=a.xyz/a.w,rd=normalize(b.xyz/b.w-eye);
  float gradient=1.-exp(-max(0.,rd.y)*6.2);
  vec3 backdrop=mix(uFog,uSky,gradient);
  if(uSurface<.5||eye.y<=uFloorY)backdrop=mix(uFog,uSky,.5+.5*vScreen.y);
  if(uBackdrop>.5&&uMap<.999){
    float h=max(.0,rd.y);
    if(uBackdrop<1.5){
      vec2 uv=rd.xz/(h+.105)*1.63+vec2(-.017,.004)*uTime;
      float f=fbm(uv);
      float mask=smoothstep(.48,.63,f)*smoothstep(.0,.09,h);
      float light=smoothstep(.41,.6,fbm(uv+vec2(-.09,.205)));
      backdrop=mix(backdrop,mix(uFog,uKey*.42+vec3(.58),light),.78*mask);
    }else{
      // Decorative stars are anchored to viewing direction, not to the screen.
      vec2 sky=vec2(atan(rd.x,rd.z)/6.2831853,asin(clamp(rd.y,-1.,1.))/3.14159265)*vec2(512.,256.);
      vec3 cell=pattern(floor(sky)+.5);
      float dist=length(fract(sky)-.5-(cell.rg-.5)*.72);
      float star=smoothstep(.79,.985,cell.b)*(1.-smoothstep(.01,.1,dist));
      backdrop+=mix(vec3(.79,.88,1.),uKey,cell.g)*star*.86;
    }
  }
  float rim=1.-.064*dot(vScreen,vScreen);
  float fade=(1.-smoothstep(.0,.12,-rd.y))*(1.-uMap);
  if(uSurface<.5||rd.y>=-.0001||eye.y<=uFloorY||uMap>=.999){
    gl_FragColor=vec4(mix(backdrop,(uSky+uFog)*.5,uMap)*rim,1.);
    return;
  }
  vec3 p=eye+rd*((uFloorY-eye.y)/rd.y);
  vec2 uv=(p.xz-uCenter.xz)*8./uUnit;
  float dist=length(uv),shade=shadowAt(p);
  float grazing=pow(clamp(1.+rd.y,0.,1.),3.);
  float water=step(2.5,uSurface);
  vec3 col=mix(uFloor,uFog,.065+.52*grazing+.28*smoothstep(7.,32.,dist));
  vec2 flow=vec2(.0);
  if(water>.5){
    float t=uTime;
    vec2 wave=uv*vec2(.84,1.97)+vec2(.15,-.38)*t;
    vec3 grain=pattern(wave)*.52+pattern(wave*2.16+vec2(-1.,.33)*t)*.28
                 +pattern(R(uv*vec2(3.,7.))+t*.24)*.2;
    flow=grain.rg-.5;
    float ripple=fbm(uv*.77+flow*.57+vec2(.023*t,-.074*t));
    float ridges=pow(.5+.5*sin(18.*ripple+uv.y*2.7-2.17*t),10.);
    col*=.73+.48*ripple+.085*ridges+.17*(grain.b-.45);
    vec3 normal=normalize(vec3(flow.x*.48,1.,flow.y*.54));
    float spec=pow(max(0.,dot(reflect(rd,normal),uSun)),77.);
    col+=uKey*(.48*spec+.15*smoothstep(.63,.77,grain.x))*(1.-shade);
  }
  col*=1.-.11*exp(-dot(uv,uv)/34.);
  col*=1.-vec3(.34,.30,.23)*shade;
  if(uReflect>.5){
    vec4 proj=uReflVP*vec4(p,1.);
    vec2 pos=proj.xy/proj.w*.5+.5+flow*vec2(.023,.058);
    float safe=smoothstep(.0,.034,min(min(pos.x,1.-pos.x),min(pos.y,1.-pos.y)));
    vec4 reflection=texture2D(uReflection,pos);
    float strength=(.29+.24*grazing)*safe*step(.001,proj.w);
    col=col*(1.-reflection.a*strength)+reflection.rgb*strength;
  }
  col=mix(col,uFog,max(fade,.44*smoothstep(28.,92.,dist)));
  gl_FragColor=vec4(mix(col,(uSky+uFog)*.5,uMap)*rim,1.);
}
