// Light from held items (torches): the local player's and other players' held light-emitting blocks are dynamic
// light sources (client/systems/lighting.js), and the first-person arms take the light at the camera.
import { THREE } from '../../../client/lib/three.js';
import { tintObject } from '../../../client/render/lighting/Lighting.js';

export default {
  name: 'heldLight', order: 94, deps: ['ecs', 'player', 'lighting', 'hotbar', 'renderer', 'items', 'system:lighting', 'system:viewmodel'],
  create({ ecs, player, lighting, hotbar, renderer, items, 'system:lighting': light, 'system:viewmodel': viewmodel }) {
    const c = ecs.c, cam = renderer.cam, col = new THREE.Color();
    /** a torch does not burn while its bearer is drenched (a mermaid's splash, game/mermaids), nor when it is not in the hand just now */
    const out = (e, it) => !!it && (c.robbed?.get(e)?.item === it.name || !!c.doused?.has(e) && !!it.block && /torch|lantern/.test(it.name));
    const hand = (pos, yaw, emit) => light.addSource(pos.x + Math.sin(yaw) * .35, pos.y + 1.25, pos.z + Math.cos(yaw) * .35, emit);
    return {
      update() {
        const me = c.transform.get(player), e0 = out(player, hotbar.current()) ? 0 : lighting.emitOf(hotbar.current());
        if (e0) { const v = c.view.get(player); if (v && v.cur <= .8) light.addSource(cam.position.x, cam.position.y - .25, cam.position.z, e0); else hand(me.pos, me.yaw, e0); }
        for (const [e, r, t] of ecs.query('remote', 'transform')) {
          const em = r.held && lighting.emitOf(items.byName.get(r.held)); if (!em || out(e, items.byName.get(r.held)) || t.pos.distanceTo(cam.position) > 40) continue;
          hand(t.pos, t.yaw, em);
        }
        tintObject(viewmodel.root, lighting.lightColor(cam.position.x, cam.position.y - .3, cam.position.z, col));
      },
    };
  },
};
