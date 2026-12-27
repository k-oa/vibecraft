// WebGL renderer, main scene and camera. Near plane .15 (Project 2: phones often have a 16-bit depth buffer and a tiny near
// plane wastes its precision); far 9000 for Project 1's draw distance. First-person arms have their own scene
// (systems/viewmodel.js). Lights only affect Lambert materials (characters, items); terrain uses its own shader.
// bump(): something in the scene changed (Project 1's "skip rendering when nothing changes" option relies on it).
// overlays: functions (R) drawn after the world, in order (the first-person arms: vanilla/player/client/viewmodel.js).
// stage: {scene, cam, clear} drawn INSTEAD of the world while set (the character creator, vanilla/avatar).
import { THREE } from '../lib/three.js';
import { Frame } from './Frame.js';

export function addLights(sc) {
  sc.add(new THREE.HemisphereLight(0xffffff, 0x8a8070, .8));
  const d = new THREE.DirectionalLight(0xffffff, .55); d.position.set(.4, 1, .6); sc.add(d);
}

export function createRenderer(options) {
  const O = options.values;
  const R = new THREE.WebGLRenderer({ antialias: false, stencil: false, powerPreference: 'high-performance' });
  R.useLegacyLights = true;                         // Project 2's light intensities (tuned on r149)
  R.outputColorSpace = THREE.LinearSRGBColorSpace;  // colours as authored
  document.body.prepend(R.domElement);
  // no scene.background: three.js would clear the screen again in render() and erase the terrain, which is drawn before
  // the scene (systems/render.js). The sky is a mesh in the scene (render/sky/SkyDome.js).
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(70, 1, .15, 9000); cam.rotation.order = 'YXZ';
  addLights(scene);
  const r = {
    R, scene, cam, ver: 0, overlays: [], stage: null, frame: new Frame(R, options),   // frame: antialiasing and post effects (Frame.js)
    bump() { r.ver++; },
    resize() { R.setPixelRatio(Math.min(devicePixelRatio, O.res)); R.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); r.bump(); },
  };
  addEventListener('resize', r.resize); r.resize();
  return r;
}
