// Using items (Project 2's tools.js). Tap = use(): tap an entity (picks up an apple), place a block, pour water,
// scoop/pour with the bucket, or use a tap item (fire lights the tapped face, shock).
// Charge items (bow, throw) act on release(power) after a hold, aimed at the screen centre. Every world change is a
// request to the server; item behaviour on the server is looked up by the item's "action" (items.json).
import { count } from '../inventory.js';
import { resolvePlacement } from '../../../shared/world/placement.js';

export default {
  name: 'tools', order: 64, deps: ['hotbar', 'net', 'events', 'ui', 'system:outline', 'system:entityPicker', 'ecs', 'player', 'items', 'world', 'registry', 'atlas'],
  create({ hotbar, net, events, ui, world, registry, atlas, 'system:outline': sel, 'system:entityPicker': picker, ecs, player, items }) {
    const rposOf = id => { for (const [e, n] of ecs.c.net) if (n.id === id) return ecs.c.rpos.get(e); };
    const hitMsg = h => h && { x: h.x, y: h.y, z: h.z, face: h.face, px: h.px, py: h.py, pz: h.pz, prev: h.prev, sub: h.sub || 0 };
    return {
      use(sx, sy) {
        const h = sel.pick(sx, sy), it = hotbar.current(), a = picker.pick(sel.ray.ray, h ? h.t : 10);
        const q = { ray: sel.ray.ray, t: h ? h.t : 40, used: false }; events.emit('tap', q); if (q.used) return;   // somebody else wants this tap (the figures of the zoo)
        if (h && !a && registry.def(h.id)?.tap) return events.emit(registry.def(h.id).tap, h);   // levers and buttons, whatever one holds (game/switches)
        if (h && !a && it.kind !== 'tap' && registry.def(h.id)?.rotor === 'crank') return events.emit('crank', h);   // a hand crank is turned, whatever one holds (tools do what they do; game/rotation)
        if (h && !a && it.kind !== 'tap' && it.kind !== 'block' && registry.def(h.id)?.rotor === 'windmill') return events.emit('windmill', h);   // it is started and stopped (game/windmill)
        if (it.kind === 'sword') return events.emit('attack', 'tap');
        if (it.action === 'shock') {   // a bolt at whatever is under the finger: somebody, water, a block
          const r = a && rposOf(a), lh = sel.pickLiquid(sx, sy), wet = lh && (!h || lh.t < h.t); if (h && h.onUse && !r) return h.onUse(it); if (!r && !h && !wet) return;
          return net.send('action', { item: it.id, hit: r || wet ? undefined : hitMsg(h), liquidHit: r || !wet ? undefined : { x: lh.x, y: lh.y, z: lh.z }, power: 1, ...(r ? { target: [r.x, r.y + .7, r.z] } : {}) });
        }
        if (a) return net.send('interact', { id: a });
        if (it.kind === 'charge') return;
        if (h && h.onUse) {   // a block of a moving grid (game/physics) handles itself
          if (it.kind === 'block') h.onPlace(it); else h.onUse(it);
          return events.emit('use');
        }
        if (it.kind === 'bucket') {
          // the first liquid along the ray counts only if it is in front of the block that was hit
          const lh = sel.pickLiquid(sx, sy), liquidHit = lh && (!h || lh.t < h.t) ? { x: lh.x, y: lh.y, z: lh.z } : null;
          net.send('action', { item: it.id, hit: hitMsg(h), liquidHit });
        } else if (it.kind === 'block') {
          if (h) { const d = sel.ray.ray.direction; net.send('place', { item: it.id, hit: hitMsg(h), look: { x: d.x, y: d.y, z: d.z } }); events.emit('placing', it, resolvePlacement(registry, world, h, it.block, d, atlas.shapes), h); }
        } else net.send('action', { item: it.id, hit: hitMsg(h) });
        events.emit('use');
      },
      release(power) {
        const h = sel.pick(0, 0), it = hotbar.current(), o = sel.ray.ray.origin, d = sel.ray.ray.direction, t = h ? h.t : 40;
        if (it.consumes && !count(ecs.c.inventory.get(player), it.consumes)) ui.say(`You have no ${items.byName.get(it.consumes)?.label || it.consumes}: tap one to pick it up`);
        else net.send('action', { item: it.id, target: [o.x + d.x * t, o.y + d.y * t, o.z + d.z * t], dir: [d.x, d.y, d.z], power });
        events.emit('release', it, power);   // drives the shot/throw animations
      },
      update() {},
    };
  },
};
