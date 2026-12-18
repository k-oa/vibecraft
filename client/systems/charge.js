// Shock glow (Project 2): conducting cells reached by a shock wave flicker yellow/cyan for a moment. The server sends the
// wave (CHARGE: x,y,z,delay per cell); each cell gets a tinted overlay (multiply blending, like Project 2's vertex tint)
// that starts after its delay and lasts rules.shock.glowSeconds. Changing the cell removes its glow.
import { THREE } from '../lib/three.js';
import { S2C } from '../../shared/protocol/messages.js';
import { cellKey } from '../../shared/world/coords.js';

export default {
  name: 'chargeView', order: 50, deps: ['net', 'renderer', 'rules', 'world', 'physics'],
  create({ net, renderer, rules, world, physics }) {
    const geo = new THREE.BoxGeometry(1.004, 1.004, 1.004);
    const mats = [0xffff66, 0x99eeff].map(c => new THREE.MeshBasicMaterial({ color: c, blending: THREE.MultiplyBlending, premultipliedAlpha: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    const charged = new Map(); let flick = 0;
    const discharge = k => { const ch = charged.get(k); if (ch) { if (ch.mesh) renderer.scene.remove(ch.mesh); charged.delete(k); } };
    net.on(S2C.CHARGE, m => {
      for (let i = 0; i < m.cells.length; i += 4) {
        const x = m.cells[i], y = m.cells[i + 1], z = m.cells[i + 2], k = cellKey(x, y, z); discharge(k);
        charged.set(k, { x, y, z, delay: m.cells[i + 3], left: rules.shock.glowSeconds, mesh: null });
      }
    });
    world.onEdit((x, y, z) => discharge(cellKey(x, y, z)));
    return {
      update(dt) {
        if (!charged.size) return;
        const re = (flick += dt) > .12; if (re) flick = 0;
        for (const [k, ch] of charged) {
          ch.delay -= dt; if (ch.delay > 0) continue;
          if (!ch.mesh) {
            ch.mesh = new THREE.Mesh(geo, mats[0]);
            const info = physics.infoAt(ch.x, ch.y, ch.z), h = Math.max(info ? info.top : 0, physics.liquidHeight(ch.x, ch.y, ch.z)) || 1;
            ch.mesh.scale.y = h; ch.mesh.position.set(ch.x + .5, ch.y + h / 2, ch.z + .5); renderer.scene.add(ch.mesh);
          }
          if (re) ch.mesh.material = mats[Math.random() < .5 ? 0 : 1];
          if ((ch.left -= dt) <= 0) discharge(k);
        }
        renderer.bump();
      },
    };
  },
};
