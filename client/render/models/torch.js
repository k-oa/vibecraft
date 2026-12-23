// Torch model (Minecraft's: a 2x10x2-pixel stick whose top 2 pixels glow), made of boxes, fullbright (a torch is lit by
// itself). Used for placed torches (systems/torches.js, instanced), held torches and the hotbar icon.
import { THREE } from '../../lib/three.js';
import { TORCH_WALL } from '../../../shared/world/shapes.js';

const PX = 1 / 16;
export const TORCH = { height: 10 * PX, lean: Math.PI / 8 };   // wall torches lean 22.5 degrees away from the wall
const STICK = ['#7a3045', '#9e4539', '#cd683d', '#e6904e'];
export function stickGeometry() {
  const g = new THREE.BoxGeometry(2 * PX, 8 * PX, 2 * PX); g.translate(0, 4 * PX, 0);
  const p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { c.set(STICK[Math.min(3, Math.floor(p.getY(i) / (8 * PX) * 3.99))]); col.set([c.r, c.g, c.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
}
export function headGeometry() { const g = new THREE.BoxGeometry(2 * PX, 2 * PX, 2 * PX); g.translate(0, 9 * PX, 0); return g; }
/** how a torch block of this state stands in its cell: {foot [x, y, z], turn (Euler x, z), tip (the flame)}. Wall torches lean away from the wall */
const POSES = [0, 1, 2, 3, 4].map(st => {
  if (!st) return { foot: [.5, 0, .5], turn: new THREE.Euler(), tip: [.5, 10 * PX, .5] };
  const [dx, , dz] = TORCH_WALL[st - 1], foot = [.5 + dx * (.5 - PX), 3.5 * PX, .5 + dz * (.5 - PX)], turn = new THREE.Euler(-dz * TORCH.lean, 0, dx * TORCH.lean);
  return { foot, turn, tip: new THREE.Vector3(0, 10 * PX, 0).applyEuler(turn).add(new THREE.Vector3(...foot)).toArray() };
});
export const torchPose = st => POSES[st] || POSES[0];
/** a torch for the hand: bottom of the stick at the origin, `size` = metres per block */
export function buildTorch(def, size = 1) {
  const g = new THREE.Group(), T = def.torch || {};
  const stick = new THREE.Mesh(stickGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true }));
  const head = new THREE.Mesh(headGeometry(), new THREE.MeshBasicMaterial({ color: T.flame || '#ffb03a' }));
  const core = new THREE.Mesh(new THREE.BoxGeometry(1.2 * PX, 1.2 * PX, 1.2 * PX), new THREE.MeshBasicMaterial({ color: T.core || '#fff1c4' }));
  core.position.y = 10.05 * PX;
  for (const m of [stick, head, core]) { m.userData.noTint = true; g.add(m); }
  g.scale.setScalar(size); return g;
}
/** 16x16 icon (data URL) */
export function torchIcon(def) {
  const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d'), T = def.torch || {};
  const P = (x, y, col) => { g.fillStyle = col; g.fillRect(x, y, 1, 1); };
  for (let y = 6; y < 16; y++) for (let x = 7; x < 9; x++) P(x, y, STICK[Math.min(3, Math.floor((15 - y) / 10 * 4))]);
  g.globalAlpha = .35; g.fillStyle = T.flame || '#ffb03a'; g.fillRect(5, 2, 6, 6); g.globalAlpha = 1;
  for (let y = 5; y < 8; y++) for (let x = 7; x < 9; x++) P(x, y, T.flame || '#ffb03a');
  P(7, 4, T.flame || '#ffb03a'); P(8, 5, T.core || '#fff1c4'); P(7, 5, T.core || '#fff1c4');
  return c.toDataURL();
}
/** soft round glow around flames: camera-facing quads (one instanced draw), radial falloff computed in the shader */
export function glowMaterial(size) {
  return new THREE.ShaderMaterial({
    uniforms: { size: { value: size } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float size; varying vec2 vp; varying vec3 vc;
      void main(){ vp = position.xy; vc = instanceColor; vec4 c = modelViewMatrix * instanceMatrix * vec4(0., 0., 0., 1.);
        c.xy += position.xy * size; gl_Position = projectionMatrix * c; }`,
    fragmentShader: `varying vec2 vp; varying vec3 vc;
      void main(){ float a = max(0., 1. - length(vp) * 2.); gl_FragColor = vec4(vc * a * a, 1.); }`,
  });
}
