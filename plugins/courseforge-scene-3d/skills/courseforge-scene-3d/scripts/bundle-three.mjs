// Maintainers only. Supply a disposable directory with these two pinned npm packages.
// Producing or using a lesson does not run this tool or access the network.
import {createRequire} from 'node:module';
import {readFileSync, writeFileSync} from 'node:fs';
import {resolve, join} from 'node:path';

if (!process.argv[2]) throw Error('Usage: node scripts/bundle-three.mjs <dependency-directory>');
const dir = resolve(process.argv[2]);
const require = createRequire(join(dir, 'package.json'));
const esbuild = require('esbuild');
const root = resolve(require.resolve('three'), '../..');
const info = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
if (info.version !== '0.186.1' || esbuild.version !== '0.28.2')
  throw Error('Use three@0.186.1 and esbuild@0.28.2');

const api = [
  'Vector2','Vector3','Box3','Matrix3','Matrix4','Euler','Quaternion','MathUtils',
  'Scene','Group','Mesh','Raycaster','Camera','OrthographicCamera','Timer',
  'BufferGeometry','BufferAttribute','PlaneGeometry','BoxGeometry','SphereGeometry',
  'CylinderGeometry','TorusGeometry','LatheGeometry','ExtrudeGeometry','TubeGeometry',
  'CatmullRomCurve3','Shape','Path','InstancedBufferGeometry','InstancedBufferAttribute',
  'DynamicDrawUsage','CustomBlending','OneFactor','ZeroFactor','MeshBasicMaterial',
  'ShaderMaterial','WebGLRenderer','WebGLRenderTarget','DataTexture','DepthTexture',
  'UnsignedIntType','LessEqualCompare','LessEqualDepth','LinearFilter','RepeatWrapping','RGBAFormat'
];
const source = 'export {' + api.join(',') + '} from "three";\n' +
  'export {RoundedBoxGeometry} from "three/addons/geometries/RoundedBoxGeometry.js";\n';
const result = await esbuild.build({
  stdin:{contents:source,resolveDir:dir},bundle:true,minify:true,write:false,
  platform:'browser',target:'es2021',format:'iife',globalName:'T',legalComments:'none',
  charset:'ascii',supported:{'inline-script':false,'template-literal':false}
});
const license = readFileSync(join(root,'LICENSE'),'utf8').replace(/\r\n/g,'\n').trimEnd();
const body = '/*! three ' + info.version + '\n' + license + '\n*/\n' + result.outputFiles[0].text;
if (/<\/script/i.test(body)) throw Error('Not safe for inline HTML');
writeFileSync(new URL('../assets/stage/three.min.js',import.meta.url),body);
