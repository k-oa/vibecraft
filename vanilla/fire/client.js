// Fire visuals: flames per burning FACE, drawn from the replicated `fire` cell-state layer (value = face mask).
// Animated 32-frame flipbooks (painted here); all flames share the two animated materials.
//   top face:    Project 2's fire on top of the block (4 planes leaning inwards + 2 crossing planes)
//   side faces:  two planes just outside the face, one leaning out, flames rising along it
//   bottom face: a short sheet of flames hanging under the block
import { THREE } from '../../client/lib/three.js';
import { cellKey } from '../../shared/world/coords.js';
import { updraftSystem } from './updraft.js';

function fireStrip(seed) {                   // 16x512, 32 looping frames: smooth tongues of flame licking upwards
  const c = document.createElement('canvas'); c.width = 16; c.height = 512; const g = c.getContext('2d'), T = Math.PI * 2;
  const tones = [[.95, '#fff6b0'], [.70, '#ffd84a'], [.44, '#ff9a2a'], [.20, '#f5522e'], [.06, '#d12a48']];
  for (let f = 0; f < 32; f++) for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const h = y / 15, up = (y - f) / 16 * T, a = x / 16 * T;                     // the pattern rises one pixel per frame and repeats every 16
    const n = Math.sin(a * 2 + Math.sin(up + seed) * 1.1 + seed) * .5 + Math.sin(a * 3 - up * 1 + seed * 2) * .3 + Math.sin(a + up * 2) * .2;
    const v = 1.18 - h * 1.25 + n * (.18 + h * .55) - Math.pow(Math.abs(x - 7.5) / 8.4, 4) * .8, t = tones.find(q => v > q[0]);
    if (t) { g.fillStyle = t[1]; g.fillRect(x, f * 16 + 15 - y, 1, 1); }
  }
  return c.toDataURL();
}

const fireView = {
  name: 'fireView', order: 40, deps: ['cellStates', 'renderer', 'physics'],
  create({ cellStates, renderer, physics }) {
    const mats = [0, 1].map(i => {
      const t = new THREE.TextureLoader().load(fireStrip(i * 2.1 + .4));
      t.magFilter = t.minFilter = THREE.NearestFilter; t.repeat.set(1, 1 / 32);
      return new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: .4, side: THREE.DoubleSide, depthWrite: false });
    });
    const geo = new THREE.PlaneGeometry(1, 1.2); geo.translate(0, .6, 0);   // plane standing on its bottom edge
    const sideGeo = new THREE.PlaneGeometry(1, 1.1); sideGeo.translate(0, .55, 0);
    const lowGeo = new THREE.PlaneGeometry(1, .5); lowGeo.translate(0, -.25, 0);
    const SIDE = { 0: [1, 0, Math.PI / 2], 1: [-1, 0, -Math.PI / 2], 4: [0, 1, 0], 5: [0, -1, Math.PI] };   // face -> outward x, z, plane yaw
    const build = (x, y, z, mask) => { const info = physics.infoAt(x, y, z), g = flames(info ? info.top : 1, mask); g.position.set(x + .5, y, z + .5); return g; };
    /** the flames of one block: a group whose origin is the middle of its bottom. Also for burning blocks of machines (vanilla/physics) */
    function flames(top, mask) {
      const g = new THREE.Group();
      if (mask & 4) {                                                  // top
        const t = new THREE.Group(); t.position.y = top;
        for (let i = 0; i < 4; i++) {
          const p = new THREE.Mesh(geo, mats[i % 2]), a = i * Math.PI / 2;
          p.position.set(Math.sin(a) * .42, 0, Math.cos(a) * .42); p.rotation.set(0, a, 0); p.rotateX(-.22); t.add(p);
        }
        for (const a of [Math.PI / 4, -Math.PI / 4]) { const p = new THREE.Mesh(geo, mats[a > 0 ? 1 : 0]); p.rotation.y = a; t.add(p); }
        g.add(t);
      }
      for (const f of [0, 1, 4, 5]) {                                  // sides
        if (!(mask & (1 << f))) continue;
        const [ox, oz, yaw] = SIDE[f];
        for (let k = 0; k < 2; k++) {
          const p = new THREE.Mesh(sideGeo, mats[(f + k) % 2]);
          p.position.set(ox * (.52 + k * .04), 0, oz * (.52 + k * .04)); p.rotation.y = yaw; if (k) p.rotateX(.25); g.add(p);
        }
      }
      if (mask & 8) for (const a of [Math.PI / 4, -Math.PI / 4]) { const p = new THREE.Mesh(lowGeo, mats[a > 0 ? 1 : 0]); p.rotation.y = a; g.add(p); }   // bottom
      return g;
    }
    const fires = new Map();
    const stop = k => { const f = fires.get(k); if (f) { renderer.scene.remove(f); fires.delete(k); } };
    cellStates.layer('fire').onChange((x, y, z, mask) => {
      const k = cellKey(x, y, z); stop(k);
      if (mask) { const f = build(x, y, z, mask); renderer.scene.add(f); fires.set(k, f); }
    });
    let clock = 0;
    return {
      flames,
      update(dt) {
        clock += dt; mats.forEach((m, i) => m.map.offset.y = 1 - ((Math.floor(clock * 20) + i * 11) % 32 + 1) / 32);   // flipbook frame
        if (fires.size) renderer.bump();
      },
    };
  },
};

export default { systems: [fireView, updraftSystem] };
