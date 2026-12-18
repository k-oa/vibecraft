// Apple visuals (Project 2 model). The server simulates apples; this system draws them, smooths movement between server
// updates, and lets taps pick an apple (pickApple, used by tools).
import { buildApple } from '../render/models/items.js';

export default {
  name: 'appleView', order: 60, deps: ['entities', 'renderer'],
  create({ entities, renderer }) {
    const scene = renderer.scene, meshes = new Map();
    entities.on('apple', {
      spawn(e) { const m = buildApple(e.data.baked); m.rotation.y = e.data.rot || 0; m.position.set(e.x, e.y, e.z); scene.add(m); meshes.set(e.id, m); },
      data(e) { const m = meshes.get(e.id); if (m && e.data.baked) m.userData.bake(); },
      remove(e) { const m = meshes.get(e.id); if (m) { scene.remove(m); meshes.delete(e.id); } },
    });
    return {
      /** apple entity id hit by a THREE.Raycaster within 10 m, or undefined */
      pickApple(ray) { for (const [id, m] of meshes) { const h = ray.intersectObject(m)[0]; if (h && h.distance < 10) return id; } },
      update(dt) {
        const k = Math.min(1, dt * 15);
        for (const e of entities.ofKind('apple')) {
          const m = meshes.get(e.id); if (!m) continue;
          m.position.x += (e.x - m.position.x) * k; m.position.y += (e.y - m.position.y) * k; m.position.z += (e.z - m.position.z) * k;
        }
        if (meshes.size) renderer.bump();
      },
    };
  },
};
