// Using items (Project 2's tools.js). Tap = use(): pick up a tapped apple, place a block, pour water, scoop/pour with the
// bucket, or use a tap item (fire lights the tapped face, shock).
// Charge items (bow, throw) act on release(power) after a hold, aimed at the screen centre. Every world change is a
// request to the server; item behaviour on the server is looked up by the item's "action" (items.json).
import { C2S } from '../../shared/protocol/messages.js';

export default {
  name: 'tools', order: 64, deps: ['hotbar', 'net', 'events', 'system:outline', 'system:appleView', 'ecs', 'player'],
  create({ hotbar, net, events, 'system:outline': sel, 'system:appleView': apples, ecs, player }) {
    const hitMsg = h => h && { x: h.x, y: h.y, z: h.z, face: h.face, py: h.py, prev: h.prev };
    return {
      use(sx, sy) {
        const h = sel.pick(sx, sy), it = hotbar.current(), a = apples.pickApple(sel.ray);
        if (a !== undefined) return net.send(C2S.PICK_ENTITY, { id: a });
        if (it.kind === 'charge') return;
        if (it.kind === 'bucket') {
          // the first liquid along the ray counts only if it is in front of the block that was hit
          const lh = sel.pickLiquid(sx, sy), liquidHit = lh && (!h || lh.t < h.t) ? { x: lh.x, y: lh.y, z: lh.z } : null;
          net.send(C2S.ACTION, { item: it.id, hit: hitMsg(h), liquidHit });
        } else if (it.kind === 'block') {
          if (h) { const d = sel.ray.ray.direction; net.send(C2S.PLACE, { item: it.id, hit: hitMsg(h), look: { x: d.x, z: d.z } }); }
        } else net.send(C2S.ACTION, { item: it.id, hit: hitMsg(h) });
        events.emit('use');
      },
      release(power) {
        const h = sel.pick(0, 0), it = hotbar.current(), o = sel.ray.ray.origin, d = sel.ray.ray.direction, t = h ? h.t : 40;
        if (it.action === 'shoot') net.send(C2S.ACTION, { item: it.id, target: [o.x + d.x * t, o.y + d.y * t, o.z + d.z * t], power });
        else if (it.action === 'throw') {
          if (!ecs.c.inventory.get(player).raw) events.emit('say', 'Pick an apple first (tap it)');
          else net.send(C2S.ACTION, { item: it.id, dir: [d.x, d.y, d.z], power });
        }
        events.emit('release', it, power);   // drives the shot/throw animations
      },
      update() {},
    };
  },
};
