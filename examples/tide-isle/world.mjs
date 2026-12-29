import * as T from 'three';
import {readFileSync} from 'node:fs';
import {townBase,surrounding} from './src/terrain.js';
import {landmark} from './src/landmarks.js';
import {house} from './src/houses.js';
import {railway} from './src/rail.js';
export const specs=JSON.parse(readFileSync('src/work.json','utf8'));
export function world(){
 const g=new T.Group();
 const map=townBase();map.userData.layer='island';g.add(map);
 for(const [i,p] of specs.parts.entries()){
   const part=i<3?house(p.id):landmark(p.id);
   const body=p.pieces[0],height=body.size[body.shape==='frustum'?2:1];
   part.position.set(p.center[0],p.center[1]-height/2,p.center[2]);
   part.userData.layer=p.id;g.add(part)
 }
 const rail=railway();rail.userData.layer='rail';g.add(rail);
 const horizon=surrounding();horizon.userData.layer='horizon';g.add(horizon);
 g.updateMatrixWorld(true);
 return g;
}
