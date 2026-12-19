// Client requests that change the world. Block actions (break/place) and item actions are looked up by name, so a new
// item only needs an "action" in items.json and a handler here.
import { resolvePlacement } from '../../shared/world/placement.js';
import { C2S } from '../../shared/protocol/messages.js';
import { cellId, cellState, cellLiquid, liqAmount, liqType, makeLiq, LIQ_FULL } from '../../shared/world/coords.js';

export function createActions(ctx) {
  const { world, registry, liquids, items, shapes, sessions, validator, rules, ecs, movement } = ctx;
  const fire = ctx['system:fire'], shock = ctx['system:shock'], arrows = ctx['system:arrows'], apples = ctx['system:apples'];
  const P = rules.player;
  // would a block with this shape at (x,y,z) overlap any player?
  function blocksPlayer(x, y, z, id, state) {
    if (!registry.hasCollision(id)) return false;
    const boxes = shapes.info(id, state).boxes;
    for (const s of sessions) {
      const p = sessions.pos(s);
      for (const b of boxes) if (p.x + P.halfWidth > x + b[0] && p.x - P.halfWidth < x + b[3] && p.y + P.height > y + b[1] && p.y < y + b[4] && p.z + P.halfWidth > z + b[2] && p.z - P.halfWidth < z + b[5]) return true;
    }
    return false;
  }
  // add up to `amount` units (LIQ_FULL = a whole cell) of liquid type T to a cell (only into its free room); returns how much went in
  function addLiquid(x, y, z, T, amount) {
    if (y < 0 || y >= world.H || !world.isLoaded(x, z)) return 0;
    const v = world.cell(x, y, z), l = cellLiquid(v); if (l && liqType(l) !== T) return 0;
    const room = shapes.liquidFit(cellId(v), cellState(v)).cap - liqAmount(l), m = Math.max(0, Math.min(room, amount));
    if (m) world.setLiquid(x, y, z, makeLiq(T, liqAmount(l) + m));
    return m;
  }
  const itemActions = {
    ignite(s, m) { if (!m.hit || !fire.ignite(m.hit.x, m.hit.y, m.hit.z, m.hit.face)) s.say('Nothing to burn here (or it is wet)'); },
    // infinite liquid item (creative/debug): a full cell into the cell in front of the tapped face
    pour(s, m, it) { if (!m.hit) return; const [x, y, z] = m.hit.prev; if (!addLiquid(x, y, z, liquids.id(it.liquid), LIQ_FULL)) s.say('No room for water here'); },
    // bucket (holds LIQ_FULL = one cell): tap water to scoop, tap a block to pour into the cell in front of it
    bucket(s, m) {
      const inv = ecs.c.inventory.get(s.e), W = liquids.WATER, lh = m.liquidHit;
      if (lh && inv.bucket < LIQ_FULL) {
        const l = world.liquid(lh.x, lh.y, lh.z); if (!l || liqType(l) !== W) return;
        const take = Math.min(LIQ_FULL - inv.bucket, liqAmount(l));
        world.setLiquid(lh.x, lh.y, lh.z, makeLiq(W, liqAmount(l) - take)); inv.bucket += take;
      } else if (inv.bucket > 0 && (lh || m.hit)) {
        const [x, y, z] = lh ? [lh.x, lh.y, lh.z] : m.hit.prev;
        let put = addLiquid(x, y, z, W, inv.bucket); if (!put && lh) put = addLiquid(x, y + 1, z, W, inv.bucket);
        if (!put) return s.say('No room for water here');
        inv.bucket -= put;
      } else return s.say(inv.bucket ? 'Tap a block to pour' : 'Tap water to fill the bucket');
      sessions.sendInventory(s);
    },
    shock(s, m) { if (!m.hit || !shock.shock(m.hit.x, m.hit.y, m.hit.z)) s.say('Only water and iron conduct'); },
    shoot(s, m) { const p = sessions.pos(s); arrows.shoot([p.x, p.y + 1.4, p.z], m.target, clamp01(m.power)); },
    throw(s, m) {
      const inv = ecs.c.inventory.get(s.e); if (!inv.raw) return s.say('Pick an apple first (tap it)');
      inv.raw--; sessions.sendInventory(s);
      const p = sessions.pos(s), d = norm(m.dir), T = rules.throw, sp = T.speedMin + (T.speedMax - T.speedMin) * clamp01(m.power);
      apples.spawn(p.x + d[0] * .6, p.y + 1.5 + d[1] * .6, p.z + d[2] * .6, { vel: { x: d[0] * sp, y: d[1] * sp + T.lift, z: d[2] * sp } });
    },
  };
  return {
    [C2S.BREAK](s, m) {
      const { x, y, z } = m;
      if (y <= rules.bedrockY || !validator.canReach(s, x, y, z) || !validator.canBreak(s, x, y, z)) return;
      world.set(x, y, z, 0);
    },
    [C2S.PLACE](s, m) {
      const it = items.get(m.item); if (!it || it.kind !== 'block' || !m.hit) return;
      if (!validator.canReach(s, m.hit.x, m.hit.y, m.hit.z) || !validator.canUse(s, it)) return;
      const ch = resolvePlacement(registry, world, m.hit, it.block, m.look || { x: 0, z: 1 }, shapes);
      if (!ch || ch.y < 0 || ch.y >= world.H || blocksPlayer(ch.x, ch.y, ch.z, ch.id, ch.state)) return;
      world.set(ch.x, ch.y, ch.z, ch.id, ch.state);
    },
    [C2S.ACTION](s, m) {
      const it = items.get(m.item); if (!it || !it.action || !validator.canUse(s, it)) return;
      const fn = itemActions[it.action]; if (fn) fn(s, m, it);
    },
    [C2S.PICK_ENTITY](s, m) {
      const p = ecs.c.pos.get(m.id), me = sessions.pos(s);
      if (!p || !ecs.c.apple.has(m.id) || Math.hypot(p.x - me.x, p.y - me.y - 1.5, p.z - me.z) > rules.apples.tapReach + 1) return;
      apples.take(m.id, s);
    },
  };
}
const clamp01 = v => Math.max(0, Math.min(1, +v || 0));
const norm = d => { const l = Math.hypot(d[0], d[1], d[2]) || 1; return [d[0] / l, d[1] / l, d[2] / l]; };
