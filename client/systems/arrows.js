// Arrow visuals + the bow/throw power bar (Project 2). Flying arrows are extrapolated between server updates
// (position + velocity, same gravity as the server) and point along their velocity.
import { THREE } from '../lib/three.js';
import { buildArrow } from '../render/models/items.js';
import { tintObject } from '../render/lighting/Lighting.js';
const LC = new THREE.Color();

export default {
  name: 'arrowView', order: 65, deps: ['entities', 'renderer', 'ecs', 'player', 'rules', 'lighting'],
  create({ entities, renderer, ecs, player, rules, lighting }) {
    const scene = renderer.scene, meshes = new Map(), g = rules.arrows.gravity, pw = document.getElementById('power');
    entities.on('arrow', {
      spawn(e) { const m = buildArrow(); m.position.set(e.x, e.y, e.z); m.lookAt(e.x + e.vx, e.y + e.vy, e.z + e.vz); scene.add(m); meshes.set(e.id, m); },
      remove(e) { const m = meshes.get(e.id); if (m) { scene.remove(m); meshes.delete(e.id); } },
    });
    return {
      update(dt) {
        const d = ecs.c.drawing.get(player); pw.style.display = d ? 'block' : 'none';
        if (d) { d.t += dt; pw.firstChild.style.width = Math.min(100, (.25 + d.t * .75) * 100) + '%'; }
        for (const e of entities.ofKind('arrow')) {
          const m = meshes.get(e.id); if (!m) continue;
          tintObject(m, lighting.lightColor(m.position.x, m.position.y, m.position.z, LC));
          if (e.data.stuck) { m.position.set(e.x, e.y, e.z); continue; }
          e.age += dt; const a = e.age, vy = e.vy - g * a;
          m.position.set(e.x + e.vx * a, e.y + e.vy * a - g * a * a / 2, e.z + e.vz * a);
          m.lookAt(m.position.x + e.vx, m.position.y + vy, m.position.z + e.vz);
        }
        if (meshes.size) renderer.bump();
      },
    };
  },
};
