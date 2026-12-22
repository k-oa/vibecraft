// Per frame: the sun fade and the day (render/lighting/Lighting.js), dynamic light sources and the light colour of
// every character model, so they darken at night and take the colour of nearby torches like the terrain does.
// Dynamic lights: any system adds sources for this frame before this one runs (order < 95):
//   system:lighting.addSource(x, y, z, [r, g, b])          (game/player: held torches)
// (Apples and arrows tint themselves in their own systems; torches and fire are fullbright.)
import { THREE } from '../lib/three.js';
import { tintObject } from '../render/lighting/Lighting.js';

export default {
  name: 'lighting', order: 95, deps: ['ecs', 'lighting', 'terrainRenderer', 'renderer', 'options'],
  create({ ecs, lighting, terrainRenderer, renderer, options }) {
    const c = ecs.c, col = new THREE.Color(), src = [], cam = renderer.cam;
    return {
      addSource(x, y, z, emit) { src.push(x, y, z, emit[0], emit[1], emit[2]); },
      update(dt) {
        lighting.update(dt);
        terrainRenderer.dyn.update(src, cam.position, options.values.dynLight);
        src.length = 0;
        for (const [e, m] of c.model) { const t = c.transform.get(e); if (t && !c.studio.has(e)) { lighting.lightColor(t.pos.x, t.pos.y + 1.2, t.pos.z, col); const w = m.wetness || 0; if (w) { col.r *= 1 - .3 * w; col.g *= 1 - .22 * w; col.b *= 1 - .14 * w; } tintObject(m.root, col); } }   // wet clothes are darker (game/weather)
      },
    };
  },
};
