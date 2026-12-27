// Per frame: the sun fade and the day (render/lighting/Lighting.js), dynamic light sources and the light colour of
// every character model, so they darken at night and take the colour of nearby torches like the terrain does.
// Dynamic lights: any system adds sources for this frame before this one runs (order < 95):
//   system:lighting.addSource(x, y, z, [r, g, b], owner)   (vanilla/player: held torches; vanilla/physics: glowing blocks of machines, owner = the machine)
// (Apples and arrows tint themselves in their own systems; torches and fire are fullbright.)
import { THREE } from '../lib/three.js';
import { tintObject, greyObject } from '../render/lighting/Lighting.js';

export default {
  name: 'lighting', order: 95, deps: ['ecs', 'lighting', 'terrainRenderer', 'renderer', 'options'],
  create({ ecs, lighting, terrainRenderer, renderer, options }) {
    let src0 = [], own0 = [], own = [], src = [];
    const c = ecs.c, col = new THREE.Color(), cam = renderer.cam;
    return {
      addSource(x, y, z, emit, owner = -1) { src.push(x, y, z, emit[0], emit[1], emit[2]); own.push(owner); },
      /** the most light (levels) the sources of others than `owner` can give at a point (last frame's, walls not counted) */
      others(owner, x, y, z, out) {
        out[0] = out[1] = out[2] = 0;
        for (let i = 0; i < own0.length; i++) if (own0[i] !== owner) { const j = i * 6, d = Math.abs(src0[j] - x) + Math.abs(src0[j + 1] - y) + Math.abs(src0[j + 2] - z); for (let k = 0; k < 3; k++) out[k] = Math.max(out[k], src0[j + 3 + k] - d); }
        return out;
      },
      update(dt) {
        lighting.update(dt);
        terrainRenderer.dyn.update(src, cam.position, options.values.dynLight, own.some(o => o >= 0));   // machines are large: their light reaches further
        [src0, src] = [src, src0]; [own0, own] = [own, own0]; src.length = own.length = 0;
        for (const [e, m] of c.model) { const t = c.transform.get(e); if (t && !c.studio.has(e)) { lighting.lightColor(t.pos.x, t.pos.y + 1.2, t.pos.z, col); const w = m.wetness || 0, so = m.soot || 0; if (so) { col.r *= 1 - .74 * so; col.g *= 1 - .77 * so; col.b *= 1 - .76 * so; } if (w) { col.r *= 1 - .3 * w; col.g *= 1 - .22 * w; col.b *= 1 - .14 * w; } if (m.flash > 0) { const f = Math.min(1, m.flash * 1.3); col.r += (2.6 - col.r) * f; col.g += (2.4 - col.g) * f; col.b += (2.4 - col.b) * f; } tintObject(m.root, col); if (m.grey > 0 || m.greyed) { greyObject(m.root, m.grey || 0); m.greyed = m.grey > 0; } } }   // wet clothes are darker (vanilla/weather)
      },
    };
  },
};
