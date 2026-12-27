// Falling blocks (vanilla/structure): drawn as small block models at their smoothed position (vanilla/entities rpos).
import { THREE } from '../../client/lib/three.js';
import { tintObject } from '../../client/render/lighting/Lighting.js';

const fallingBlockView = {
  name: 'fallingBlockView', order: 61, deps: ['ecs', 'renderer', 'atlas', 'lighting'],
  create({ ecs, renderer, atlas, lighting }) {
    const c = ecs.c, models = new Map(), col = new THREE.Color();
    ecs.onRemove('fallingBlock', e => { const m = models.get(e); if (m) { renderer.scene.remove(m); m.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); models.delete(e); renderer.bump(); } });
    return {
      update() {
        for (const [e, fb, r] of ecs.query('fallingBlock', 'rpos')) {
          let m = models.get(e);
          if (!m) { m = atlas.blockModel(fb.id, 1, fb.state); renderer.scene.add(m); models.set(e, m); }
          m.position.set(r.x, r.y, r.z); tintObject(m, lighting.lightColor(r.x, r.y, r.z, col));
        }
        if (models.size) renderer.bump();
      },
    };
  },
};
export default { systems: [fallingBlockView] };
