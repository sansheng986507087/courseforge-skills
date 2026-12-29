varying vec3 vFrom,vTo;
varying vec2 vUv;
uniform mat4 uUnproject;
void main(){
 vec2 p=position.xy;vUv=.5+.5*p;
 vec4 a=uUnproject*vec4(p,-1.,1.),b=uUnproject*vec4(p,1.,1.);
 vFrom=a.xyz/a.w;vTo=b.xyz/b.w;
 gl_Position=vec4(p,1.,1.);
}
