// Per frame: the sun fade (render/lighting/Lighting.js), dynamic light sources (players holding a light-emitting item:
// render/lighting/DynamicLight.js) and the light colour of everything three.js draws - characters, the first-person arms
// and held items - so they darken at night and take the colour of nearby torches like the terrain does.
// (Apples and arrows tint themselves the same way in their own systems; torches and fire are fullbright.)
import { THREE } from '../lib/three.js';
import { tintObject } from '../render/lighting/Lighting.js';

export default {
  name: 'lighting', order: 95, deps: ['ecs', 'player', 'lighting', 'terrainRenderer', 'hotbar', 'renderer', 'options', 'items', 'system:viewmodel'],
  create({ ecs, player, lighting, terrainRenderer, hotbar, renderer, options, items, 'system:viewmodel': viewmodel }) {
    const c = ecs.c, col = new THREE.Color(), src = [], cam = renderer.cam;
    const hand = (pos, yaw, out) => { out.push(pos.x + Math.sin(yaw) * .35, pos.y + 1.25, pos.z + Math.cos(yaw) * .35); };
    return {
      update(dt) {
        lighting.update(dt);
        // dynamic light sources
        src.length = 0;
        const me = c.transform.get(player), e0 = lighting.emitOf(hotbar.current());
        if (e0) { const v = c.view.get(player), first = v && v.cur <= .8; if (first) src.push(cam.position.x, cam.position.y - .25, cam.position.z); else hand(me.pos, me.yaw, src); src.push(...e0); }
        for (const [e, r] of c.remote) {
          const em = r.held && lighting.emitOf(items.byName.get(r.held)); if (!em) continue;
          const t = c.transform.get(e); if (t.pos.distanceTo(cam.position) > 40) continue;
          hand(t.pos, t.yaw, src); src.push(...em);
        }
        terrainRenderer.dyn.update(src, cam.position, options.values.dynLight);
        // characters and first-person arms
        for (const [e, m] of c.model) { const p = c.transform.get(e).pos; tintObject(m.root, lighting.lightColor(p.x, p.y + 1.2, p.z, col)); }
        tintObject(viewmodel.root, lighting.lightColor(cam.position.x, cam.position.y - .3, cam.position.z, col));
      },
    };
  },
};
