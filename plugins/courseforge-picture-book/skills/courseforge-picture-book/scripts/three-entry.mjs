// Optional, offline engine. Rebuild in a temporary directory with three@0.180.0
// and esbuild@0.28.2, then copy both the bundle and three/LICENSE to assets/motion.
// esbuild three-entry.mjs --bundle --format=iife --global-name=BookGL --minify \
//   --platform=browser --target=es2020 --supported:template-literal=false \
//   --line-limit=1400 --legal-comments=none --outfile=three.min.js
export {AnimationMixer, Color, DirectionalLight, HemisphereLight, OrthographicCamera,
        Scene, TextureLoader, Vector3, WebGLRenderer} from 'three';
export {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
