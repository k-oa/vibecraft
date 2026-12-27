// Arrow visuals (Project 2 model). vanilla/entities extrapolates flying arrows (rpos: position + velocity along the same
// ballistic path as the server); each arrow points along its velocity. (The power bar is vanilla/player's aim system.)
import { THREE } from '../../client/lib/three.js';
import { buildArrow } from '../../client/render/models/items.js';
import { tintObject } from '../../client/render/lighting/Lighting.js';
const LC = new THREE.Color();

const arrowView = {
  name: 'arrowView', order: 65, deps: ['renderer', 'ecs', 'lighting'],
  create({ renderer, ecs, lighting }) {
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
        if (meshes.size) renderer.bump();
      },
    };
  },
};

export default { systems: [arrowView] };
