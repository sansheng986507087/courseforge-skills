attribute vec4 ink;
attribute float kind;
varying vec4 vInk;
varying vec3 vN,vP,vLocal;
varying float vKind;
uniform mat4 uSunMatrix;
varying vec3 vSun;
void main(){
 vec4 w=modelMatrix*vec4(position,1.);
 vP=w.xyz;vLocal=position;vInk=ink;vKind=kind;
 // Instance-level transforms have uniform scale after the build pass.
 vN=normalize(mat3(modelMatrix)*normal);
 vSun=(uSunMatrix*w).xyz*.5+.5;
 gl_Position=projectionMatrix*viewMatrix*w;
}
