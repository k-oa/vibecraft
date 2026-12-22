// Arrow visuals (Project 2 model). game/entities extrapolates flying arrows (rpos: position + velocity along the same
// ballistic path as the server); each arrow points along its velocity. (The power bar is game/player's aim system.)
import { THREE } from '../../client/lib/three.js';
import { buildArrow } from '../../client/render/models/items.js';
import { tintObject } from '../../client/render/lighting/Lighting.js';
const LC = new THREE.Color();

const arrowView = {
  name: 'arrowView', order: 65, deps: ['renderer', 'ecs', 'lighting', 'particles', 'system:lighting'],
  create({ renderer, ecs, lighting, particles: P, 'system:lighting': light }) {
    const scene = renderer.scene, meshes = new Map(), c = ecs.c;
    ecs.onAdd('prefab', (e, pf) => { if (pf.name === 'arrow') { const m = buildArrow(); scene.add(m); meshes.set(e, m); } });
    ecs.onRemove('prefab', e => { const m = meshes.get(e); if (m) { scene.remove(m); meshes.delete(e); } });
    return {
      update() {
        for (const [e, m] of meshes) {
          const r = c.rpos.get(e); if (!r) continue;
          m.position.set(r.x, r.y, r.z);
          if (!c.stuck.has(e) && (r.vx || r.vy || r.vz)) m.lookAt(r.x + r.vx, r.y + r.vy, r.z + r.vz);
          tintObject(m, lighting.lightColor(r.x, r.y, r.z, LC));
        }
        // burning ones (goblin arrows too)
        for (const [e] of c.flame) { const r = c.rpos.get(e); if (!r) continue; light.addSource(r.x, r.y, r.z, [13, 8, 3]); for (let i = 0; i < 2; i++) P.add({ x: r.x - r.vx * .01 * i, y: r.y, z: r.z - r.vz * .01 * i, vy: 1.2, vx: r.vx * .04, vz: r.vz * .04, color: [0xfbff86, 0xf9c22b, 0xfb6b1d, 0xe83b3b][Math.random() * 4 | 0], size: .24, size2: .04, life: .35, kind: 0, a: .95 }); }
        if (meshes.size) renderer.bump();
      },
    };
  },
};

export default { systems: [arrowView] };
