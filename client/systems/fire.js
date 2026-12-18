// Fire visuals: flames per burning FACE (server FIRE: x,y,z,mask). Animated 32-frame flipbook (placeholder art strips when
// present, otherwise a procedural strip); all flames share the two animated materials.
//   top face:    Project 2's fire on top of the block (4 planes leaning inwards + 2 crossing planes)
//   side faces:  two planes just outside the face, one leaning out, flames rising along it
//   bottom face: a short sheet of flames hanging under the block
import { THREE } from '../lib/three.js';
import { S2C } from '../../shared/protocol/messages.js';
import { cellKey } from '../../shared/world/coords.js';

function fireStrip() {                       // procedural fallback: 16x512, 32 frames of flickering flame tongues
  const c = document.createElement('canvas'); c.width = 16; c.height = 512; const g = c.getContext('2d');
  const col = ['#7a1d08', '#c8400c', '#f07818', '#ffb43a', '#ffe9a0'];
  for (let f = 0; f < 32; f++) for (let x = 0; x < 16; x++) {
    const h = 6 + 5 * Math.abs(Math.sin(x * 1.7 + f * .45)) + 3 * Math.sin(x * .6 - f * .3);
    for (let y = 0; y < h; y++) { const k = Math.min(4, Math.floor((h - y) / h * 5 + (y < 2 ? 1 : 0))); g.fillStyle = col[Math.max(0, 4 - k)]; g.fillRect(x, f * 16 + 15 - y, 1, 1); }
  }
  return c.toDataURL();
}

export default {
  name: 'fireView', order: 40, deps: ['net', 'renderer', 'physics', 'world'],
  create({ net, renderer, physics, world }) {
    const P = globalThis.PLACEHOLDER;
    const mats = [0, 1].map(i => {
      const t = new THREE.TextureLoader().load(P ? P.fire[i] : fireStrip());
      t.magFilter = t.minFilter = THREE.NearestFilter; t.repeat.set(1, 1 / 32);
      return new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: .4, side: THREE.DoubleSide, depthWrite: false });
    });
    const geo = new THREE.PlaneGeometry(1, 1.2); geo.translate(0, .6, 0);   // plane standing on its bottom edge
    const sideGeo = new THREE.PlaneGeometry(1, 1.1); sideGeo.translate(0, .55, 0);
    const lowGeo = new THREE.PlaneGeometry(1, .5); lowGeo.translate(0, -.25, 0);
    const SIDE = { 0: [1, 0, Math.PI / 2], 1: [-1, 0, -Math.PI / 2], 4: [0, 1, 0], 5: [0, -1, Math.PI] };   // face -> outward x, z, plane yaw
    function build(x, y, z, mask) {
      const info = physics.infoAt(x, y, z), top = info ? info.top : 1;
      const g = new THREE.Group(); g.position.set(x + .5, y, z + .5);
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
    net.on(S2C.FIRE, m => {
      const a = m.cells;
      for (let i = 0; i < a.length; i += 4) {
        const k = cellKey(a[i], a[i + 1], a[i + 2]); stop(k);
        if (a[i + 3]) { const f = build(a[i], a[i + 1], a[i + 2], a[i + 3]); renderer.scene.add(f); fires.set(k, f); }
      }
    });
    world.onEdit((x, y, z, v) => { if (!(v & 4095)) stop(cellKey(x, y, z)); });
    let clock = 0;
    return {
      update(dt) {
        clock += dt; mats.forEach((m, i) => m.map.offset.y = 1 - ((Math.floor(clock * 20) + i * 11) % 32 + 1) / 32);   // flipbook frame
        if (fires.size) renderer.bump();
      },
    };
  },
};
