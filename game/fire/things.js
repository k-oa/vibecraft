// Fire on everything that is not a block of the world (server; part of system:fire).
//   blocks of machines, logs and falling trees   burn one by one (matter.grids, element 'fire'): a block is used up after flammable.time x
//                                     rules.physics.burnScale; it lights its neighbours, whatever else it touches, and melts, cooks, sets off
//                                     TNT like any other fire
//   things (arrows, clubs, balls)     component `burning`: used up after flammable.time x rules.fire.things.scale, then gone ('burntOut' first, so that a
//                                     module can make something else of them); what is not `consumed` just goes out
//   creatures (matter.alive)          burn for flammable.time seconds after they last touched fire. Every harmEvery seconds 'burns' (e, seconds): whoever
//                                     knows about their health takes it from there
// All of them catch fire by touching it (matter.touching), pass it on, and go out in water, in the rain or when soaked ('quenched').
import { cellLiquid, liqType } from '../../shared/world/coords.js';
import { HEAT } from '../../shared/registry/BlockRegistry.js';

export function fireOnThings({ world, registry, liquids, events, rules, ecs, 'system:matter': matter, 'system:chemistry': chemistry, igniteAny }) {
  const c = ecs.c, R = rules.fire, T = R.things, W = rules.wet, F = Math.floor, state = new Map(), last = new Map(), struck = []; let tick = 0;
  const jitter = () => R.tickSeconds * (1 - R.jitter + Math.random() * 2 * R.jitter), N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

  // ---- things and creatures
  const burns = e => c.burning.has(e);
  function ignite(e) {
    const m = c.matter.get(e), f = m && m.props.flammable; if (!f || m.immune || c.anchor.has(e) || !c.pos.has(e) || matter.wet(e) >= W.noFire || matter.quenched(e)) return false;
    const s = state.get(e); if (s) { if (m.alive) s.left = Math.max(s.left, f.time); return true; }
    state.set(e, { left: f.time * (m.alive ? 1 : T.scale), harm: T.harmEvery / 2, next: .1 }); c.burning.set(e, {}); events.emit('caughtFire', e); return true;
  }
  function putOut(e) { if (c.burning.has(e)) c.burning.delete(e); }
  ecs.onRemove('burning', e => state.delete(e)); ecs.onRemove('matter', e => last.delete(e));
  ecs.onAdd('stuck', e => { if (burns(e)) struck.push(e); });
  /** may this heat light it? Small flames (torches) only light dead wood and the like, not creatures */
  const enough = (m, level) => level >= HEAT.EMBERS || level > 0 && !m.alive;
  /** did something that moves fast fly through a flame since the last tick? (flames stand almost a block high) */
  function flewThrough(e, p) {
    const o = last.get(e); last.set(e, { x: p.x, y: p.y, z: p.z }); if (!o) return 0; const d = Math.hypot(p.x - o.x, p.y - o.y, p.z - o.z); if (d < .2 || d > 8) return 0;
    for (let i = 0, n = Math.ceil(d / .4); i <= n; i++) { const x = F(o.x + (p.x - o.x) * i / n), y = o.y + (p.y - o.y) * i / n, z = F(o.z + (p.z - o.z) * i / n), h = Math.max(matter.at('fire', x, F(y), z), matter.at('fire', x, F(y - .9), z) >= HEAT.EMBERS ? HEAT.EMBERS : 0); if (h) return h; }
    return 0;
  }
  const within = (x, y, z, r) => { const out = []; for (const [e, m] of c.matter) { const p = c.pos.get(e); if (p && Math.hypot(p.x - x, p.y + (m.y0 || 0) + m.h / 2 - y, p.z - z) <= r) out.push(e); } return out; };
  /** a burning arrow bites: it lights what it hit */
  function bite(e) {
    const p = c.pos.get(e); if (!p) return; const x = F(p.x), y = F(p.y), z = F(p.z); chemistry.emit('fire', x, y, z);
    const b = matter.grids.at(p.x, p.y, p.z); if (b && igniteBlock(b.e, b.k, 1)) return; for (const d of [[0, 0, 0], [0, -1, 0], [0, 1, 0], ...N6]) if (igniteAny(x + d[0], y + d[1], z + d[2], 1)) return;
  }
  function burnThing(e, s, dt) {
    const m = c.matter.get(e), p = c.pos.get(e); if (!m || !p) return putOut(e);
    if (m.immune || (e + tick) % 2 && matter.quenched(e)) { putOut(e); events.emit('quenched', e); return; }
    if (m.alive && (s.harm -= dt) <= 0) { s.harm += T.harmEvery; events.emit('burns', e, T.harmEvery); if (!burns(e)) return; }
    const f = m.props.flammable;
    if (Math.random() < (f.spread ?? T.lightBlocks) * dt) { const y = p.y + (m.y0 || 0); igniteAny(F(p.x), F(y - .15), F(p.z), 2) || igniteAny(F(p.x), F(y + .1), F(p.z), 2); const b = matter.grids.at(p.x, y - .15, p.z); if (b) igniteBlock(b.e, b.k, 2); }
    if ((s.next -= dt) <= 0) { s.next = jitter(); const y = p.y + (m.y0 || 0) + Math.min(.5, m.h / 2); chemistry.emitAt('fire', p.x, y, p.z); }
    if ((s.left -= dt) > 0) return;
    putOut(e); events.emit('burntOut', e); if (!m.alive && !burns(e) && c.matter.get(e)?.props.flammable?.consumed) chemistry.turn({ kind: 'entity', e, props: m.props }, 0);
  }

  // ---- blocks of bodies
  const G = () => matter.grids;
  const drowned = b => { const l = cellLiquid(world.cell(F(b.x), F(b.y), F(b.z))); return !!(l && liquids.extinguishes[liqType(l)]); };
  function igniteBlock(e, k, needs = 2) {
    const g = G(), b = g.block(e, k); if (!b || registry.flammable[b.id] < needs || g.get(e, 'fire', k) || drowned(b) || matter.rainAt(b.x, b.y + .6, b.z) > W.rainOut) return false;
    g.set(e, 'fire', k, { t: 0, next: jitter() * .5 }); return true;
  }
  function burnBlock(e, k, s, dt) {
    const g = G(), b = g.block(e, k), f = b && registry.props(b.id).flammable; if (!f || drowned(b)) return g.set(e, 'fire', k, null);
    if ((s.t += dt) > f.time * rules.physics.burnScale) { g.set(e, 'fire', k, null); if (f.consumed) g.put(e, k, null); return; }
    for (const n of g.neighbours(e, k)) if (Math.random() < rules.physics.fireSpread * dt / 6) igniteBlock(e, n, 2);
    if ((s.next -= dt) > 0) return; s.next = jitter();
    const rain = matter.rainAt(b.x, b.y + .6, b.z); if (rain > .1 && Math.random() < R.rain * rain) return g.set(e, 'fire', k, null);
    chemistry.emitAt('fire', b.x, b.y, b.z);
    for (const d of N6) if (Math.random() < R.spread.touching) igniteAny(F(b.x + d[0] * .9), F(b.y + d[1] * .9), F(b.z + d[2] * .9), 2);
    g.near(b.x, b.y, b.z, 1.3, o => { if (o.e !== e && Math.random() < R.spread.touching) igniteBlock(o.e, o.k, 2); });
  }
  /** machines feel hot ground, and hot blocks aboard warm what is around them: a few blocks of each are looked at every tick */
  function feel(e, blocks) {
    if ((e + tick) % 5) return; const ks = blocks.keys(), n = blocks.size, skip = Math.random() * n | 0; let i = 0;
    for (const k of ks) { if (i++ < skip) continue; if (i > skip + 3) break; const b = G().block(e, k); if (!b) continue; const h = registry.heat(b.id | b.state << 12); if (h) { chemistry.glow(h, b.x, b.y, b.z); continue; } for (const d of N6) { const w = matter.heat(F(b.x + d[0] * .9), F(b.y + d[1] * .9), F(b.z + d[2] * .9)); if (w >= HEAT.STOVE) { const t = chemistry.gridAt(b); chemistry.emitTo('heat', t); if (w >= HEAT.EMBERS) chemistry.emitTo('embers', t); break; } } }
  }

  return {
    ignite, putOut, burns, igniteBlock, within,
    update(dt) {
      tick++; for (const e of struck.splice(0)) bite(e);
      for (const [e, m] of c.matter) {   // who touches fire?
        if (!m.props.flammable || c.anchor.has(e)) continue; const p = c.pos.get(e); if (!p || !world.isLoaded(p.x, p.z)) continue;
        const fast = !m.alive && !c.stuck.has(e) ? flewThrough(e, p) : 0; if (fast && enough(m, fast)) { ignite(e); continue; }
        if ((e + tick) % 5 || c.burning.has(e) && !m.alive) continue;
        // flames of the world light at once; from body to body it takes a moment
        if (enough(m, matter.touching(e, 'fire', T.margin, false)) || c.burning.size && Math.random() < T.lightOthers * dt * 5 && matter.touchingBody(e, 'fire', T.margin * .5)) ignite(e);
      }
      for (const [e, s] of [...state]) burnThing(e, s, dt);
      if (!G().size) return; for (const [e, k, s] of [...G().with('fire')]) burnBlock(e, k, s, dt); for (const [e, blocks] of G().bodies()) feel(e, blocks);
    },
  };
}
