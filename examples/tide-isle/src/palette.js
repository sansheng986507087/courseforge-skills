import * as T from 'three';
const materials = new Map();
export function mat(hex,kind='paint'){
  const key=String(hex)+':'+kind;
  if(!materials.has(key)){
    const c = new T.Color(hex), luminous=kind==='glass'||kind==='lamp';
    const material = new T.MeshStandardMaterial({
      color:c, metalness:kind==='metal'?.25:.01,
      roughness:kind==='metal'?.46:kind==='glass'?.22:.78,
      emissive: luminous?c:0, emissiveIntensity:kind==='lamp'?.6:.035
    });
    material.userData.kind=kind;
    materials.set(key,material);
  }
  return materials.get(key);
}
