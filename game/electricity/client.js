// Shock glow (Project 2): charged cells (replicated `charge` cell-state layer: the server charges each cell of the wave
// in turn and discharges it after rules.shock.glowSeconds) flicker yellow/cyan with a tinted overlay (multiply
// blending, like Project 2's vertex tint).
import { THREE } from '../../client/lib/three.js';
import { cellKey } from '../../shared/world/coords.js';

const chargeView = {
  name: 'chargeView', order: 50, deps: ['cellStates', 'renderer', 'physics'],
  create({ cellStates, renderer, physics }) {
    const geo = new THREE.BoxGeometry(1.004, 1.004, 1.004);
    const mats = [0xffff66, 0x99eeff].map(c => new THREE.MeshBasicMaterial({ color: c, blending: THREE.MultiplyBlending, premultipliedAlpha: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    const charged = new Map(); let flick = 0;
    const discharge = k => { const ch = charged.get(k); if (ch) { if (ch.mesh) renderer.scene.remove(ch.mesh); charged.delete(k); } };
    cellStates.layer('charge').onChange((x, y, z, v, old) => {
      const k = cellKey(x, y, z); if (!v) return discharge(k);
      if (!old) charged.set(k, { x, y, z, mesh: null });
    });
    return {
      update(dt) {
        if (!charged.size) return;
        const re = (flick += dt) > .12; if (re) flick = 0;
        for (const ch of charged.values()) {
          if (!ch.mesh) {
            ch.mesh = new THREE.Mesh(geo, mats[0]);
            const info = physics.infoAt(ch.x, ch.y, ch.z), h = Math.max(info ? info.top : 0, physics.liquidHeight(ch.x, ch.y, ch.z)) || 1;
            ch.mesh.scale.y = h; ch.mesh.position.set(ch.x + .5, ch.y + h / 2, ch.z + .5); renderer.scene.add(ch.mesh);
          }
          if (re) ch.mesh.material = mats[Math.random() < .5 ? 0 : 1];
        }
        renderer.bump();
      },
    };
  },
};

export default { systems: [chargeView] };
