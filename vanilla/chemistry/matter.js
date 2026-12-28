// Matter (server, system:matter): what everything is made of, and what it touches. The three kinds of things that take part in chemistry:
//   blocks of the world    cells; elements live in cell-state layers (cellStates 'fire', 'charge'...)
//   blocks of bodies       machines, falling trees, floating logs (vanilla/physics): `matter.grids`, set by that module (GRIDS below)
//   entities               anything with a `matter` component {props, w, h, y0, alive, immune}: Entities.spawn makes it from the prefab
//                          (entities.json material), critters from their kind, players from the prefab "player"
// An element is declared once and then exists for all of them:
//   matter.element('fire', { layer: 'fire', body: 'burning', cell: v => level })
//       layer = its cell-state layer (world cells and body blocks), body = the component an entity has while it carries the element,
//       stays = it goes along with a block that comes loose (fire does, electricity does not)
//       cell = other cells that count as this element (magma is fire) -> level or 0
//       fits / holds = is the part of the cell that carries it really at the body? (small blocks: vanilla/electricity)
//   matter.touching(e, 'fire')      strongest contact of an entity with the element: cells, body blocks, other entities. -> value (0 = none)
//   matter.near('fire', x, y, z, r) is there any within r blocks of a point?
// What one holds and wears belongs to one's matter: matter.wears(e => [props, ...]) adds a source of such things.
import { cellLiquid, cellId, liqType } from '../../shared/world/coords.js';
import { blockMoisture } from './moisture.js';
import { HEAT } from '../../shared/registry/BlockRegistry.js';

/** stands in until vanilla/physics brings the real one; also the list of what it must offer */
const NO_GRIDS = {
  size: 0,
  at: () => null,                 // (x, y, z) -> {e, k, id, state} the body block at a point
  near() {},                      // (x, y, z, r, fn({e, k, id, state, x, y, z, d})) body blocks whose middle is within r of a point
  cell: () => null,               // (e, k) -> {id, state} or null, without asking where it is
  spot: () => ({ x: 0, y: 0, z: 0 }),   // (e, k, {x, y, z: 0..1}) -> where that point of a block is in the world
  shift: () => 0,                 // (e) -> how far its cells have moved up since it was made (x | y << 8 | z << 16)
  block: () => null,              // (e, k) -> {e, k, id, state, x, y, z} or null when it is gone
  neighbours: () => [],           // (e, k) -> keys of the six blocks around it that exist
  put() {},                       // (e, k, {id, state} | null) change or remove a block (done at the next tick)
  get: () => undefined,           // (e, layer, k) -> value object of an element on a block
  set() {},                       // (e, layer, k, value | null)
  any: () => false,               // (layer) is there any block with this element?
  *with() {},                     // (layer) -> [e, k, value] of all of them
  *bodies() {},                   // -> [e, Map(k -> {id, state})]
};

const matter = {
  name: 'matter', order: 34, deps: ['ecs', 'world', 'registry', 'liquids', 'cellStates', 'events', 'sessions', 'items', 'prefabs', 'rules', 'physics', 'wind', 'terrain'],
  create({ ecs, world, registry, liquids, cellStates, events, sessions, items, prefabs, rules, physics, wind, terrain }) {
    const c = ecs.c, W = rules.wet, elements = new Map(), worn = [], soak = new Map(), F = Math.floor, NONE = Object.freeze([]); let rain = () => 0, tick = 0;
    ecs.onRemove('matter', e => soak.delete(e));
    events.on('join', s => { const p = prefabs.get('player'); c.matter.set(s.e, { props: p.props, w: p.size[0], h: p.size[1], y0: p.size[2], alive: true }); c.wet.set(s.e, { v: 0 }); });
    const props = e => c.matter.get(e)?.props || null;
    /** what an entity carries (held items, clothes, a goblin's weapon): material properties */
    function gear(e) { if (!worn.length) return NONE; const out = []; for (const f of worn) { const l = f(e); if (l) for (const p of l) if (p) out.push(p); } return out; }
    worn.push(e => { const a = c.avatar.get(e); return a && a.held ? [items.byName.get(a.held)?.props] : null; });
    const wet = e => soak.get(e) || 0;

    // ---- contact: points around a body, a little (margin) outside of it. fn(x, y, z, under) in cells; stops at the first true
    function contact(e, margin, fn) {
      const m = c.matter.get(e), p = c.pos.get(e); if (!m || !p) return false; const y = p.y + (m.y0 || 0), r = m.w + margin, top = y + m.h;
      if (fn(F(p.x), F(y - .15), F(p.z), true)) return true;
      for (let h = y + Math.min(.05, m.h / 2); ; h = Math.min(h + .8, top)) {
        const Y = F(h); if (fn(F(p.x), Y, F(p.z), false) || fn(F(p.x + r), Y, F(p.z), false) || fn(F(p.x - r), Y, F(p.z), false) || fn(F(p.x), Y, F(p.z + r), false) || fn(F(p.x), Y, F(p.z - r), false)) return true;
        if (h >= top) return false;
      }
    }
    /** do two bodies touch (within margin)? */
    function meet(a, b, margin) {
      const m = c.matter.get(a), n = c.matter.get(b), p = c.pos.get(a), q = c.pos.get(b); if (!m || !n || !p || !q) return false;
      const y = p.y + (m.y0 || 0), z = q.y + (n.y0 || 0), r = m.w + n.w + margin; return Math.abs(p.x - q.x) < r && Math.abs(p.z - q.z) < r && y < z + n.h + margin && z < y + m.h + margin;
    }
    function element(name, def) { if (elements.has(name)) throw new Error('Two elements named ' + name); elements.set(name, { name, cell: null, body: null, ...def, layer: def.layer ? cellStates.layer(def.layer) : null, key: def.layer || name }); }
    const el = name => { const E = elements.get(name); if (!E) throw new Error(`No element "${name}" (module missing?)`); return E; };
    /** an element at a point of the world: its layer, blocks that are it, blocks of bodies. under = below somebody's feet */
    function at(E, x, y, z, under = true) {
      let v = E.layer && E.layer.size ? E.layer.get(x, y, z) : 0; if (v) return E.level ? E.level : v;
      if (E.cell) v = E.cell(world.cell(x, y, z), under);
      return v || 0;
    }
    function atBody(E, x, y, z) { const b = api.grids.at(x, y, z); if (!b) return 0; const s = api.grids.get(b.e, E.key, b.k); if (s && E.holds && !E.holds(b, s)) return 0; return s ? E.level || s.v || 1 : E.cell ? E.cell(b.id | b.state << 12, true) : 0; }
    /** the element carried by somebody e touches (value, 0 = nobody) */
    function touchingBody(e, name, margin = .11) { const E = el(name); if (E.body) for (const [o, s] of c[E.body]) if (o !== e && meet(e, o, margin)) return E.level || s.v || 1; return 0; }
    function touching(e, name, margin = .22, bodies = true) {
      const E = el(name); let best = 0;
      contact(e, margin, (x, y, z, under) => { const v = at(E, x, y, z, under); if (v > best && (!E.fits || E.fits(e, x, y, z, v, margin))) best = v; return E.max && best >= E.max; });
      if (best && best >= (E.max || 1)) return best;
      if (api.grids.size) { const m = c.matter.get(e), p = c.pos.get(e), y = p.y + (m.y0 || 0), r = m.w + margin; for (const [i, j, k] of [[0, -.2, 0], [0, .1, 0], [r, .1, 0], [-r, .1, 0], [0, .1, r], [0, .1, -r], [0, m.h * .8, 0]]) best = Math.max(best, atBody(E, p.x + i, y + j, p.z + k)); if (best) return best; }
      return best || (bodies ? touchingBody(e, name, margin * .5) : 0);
    }
    function near(name, x, y, z, r = 1.9) {
      const E = el(name), R = Math.ceil(r - .5), X = F(x), Y = F(y), Z = F(z);
      for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (let k = -R; k <= R; k++) if (Math.hypot(i, j, k) <= r && at(E, X + i, Y + j, Z + k) >= (E.min || 1)) return true;
      let hit = false; if (api.grids.size) api.grids.near(x, y, z, r, b => { if (!hit && (api.grids.get(b.e, E.key, b.k) || (E.cell && E.cell(b.id | b.state << 12, true) >= (E.min || 1)))) hit = true; }); if (hit) return true;
      if (E.body) for (const e of c[E.body].keys()) { const p = c.pos.get(e); if (p && Math.hypot(p.x - x, p.y - y, p.z - z) <= r) return true; }
      return false;
    }

    // ---- wet
    /** the liquid a body stands or floats in (type, 0 = none) */
    function liquidOf(e) { const m = c.matter.get(e), p = c.pos.get(e); if (!m || !p) return 0; const y = p.y + (m.y0 || 0) + Math.min(.4, m.h * .5), Y = F(y), h = physics.liquidHeight(F(p.x), Y, F(p.z)); return h && y - Y <= h + .02 ? liqType(cellLiquid(world.cell(F(p.x), Y, F(p.z)))) : 0; }
    const rainOn = e => { const m = c.matter.get(e), p = c.pos.get(e); return m && p ? rain(p.x, p.y + (m.y0 || 0) + m.h, p.z) : 0; };
    /** does something put fires out on this body right now? */
    const quenched = e => { const l = liquidOf(e); return !!(l && liquids.extinguishes[l]) || rainOn(e) > W.rainOut || wet(e) >= W.out; };
    function setWet(e, v) {
      v = Math.max(0, Math.min(100, v)); const was = wet(e); if (v) soak.set(e, v); else soak.delete(e); const shown = Math.round(v / 4) * 4, w = c.wet.get(e);
      if (w) { if (!shown && !c.owner.has(e)) c.wet.delete(e); else if (w.v !== shown) w.v = shown; } else if (shown) c.wet.set(e, { v: shown });
      if (v >= W.noFire && was < W.noFire) events.emit('soaked', e);
    }
    const FIRE = [HEAT.EMBERS];
    function dampen(e, dt) {
      const p = c.pos.get(e); if (!world.isLoaded(p.x, p.z)) return; const now = wet(e), l = liquidOf(e); if (l) return now < 100 && setWet(e, now + W.water * dt);
      const r = rainOn(e), x = F(p.x), y = F(p.y), z = F(p.z), biome = terrain.biome && (now || r) ? terrain.biome(x, z) : null;
      if (r > .05) return setWet(e, now + 100 / W.soak * r * (biome?.snow ? .4 : 1) * dt); if (!now) return;
      const hot = registry.heat(world.cell(x, F(p.y - .1), z)) >= FIRE[0], warm = hot || wind.at(p.x, p.y + 1, p.z).y > .5 || elements.has('fire') && near('fire', p.x, p.y + .5, p.z, 2.6);
      setWet(e, now - 100 / W.dry * (hot ? W.hot : warm ? W.fire : biome?.dry ? W.dryAir : 1) * dt);
    }

    const moisture = blockMoisture(cellStates.layer('moisture'), world, events, W);
    const api = {
      moisture,
      grids: NO_GRIDS, props, gear, wet, setWet,
      /** does this layer's element go along when a block comes loose or floats away? which ones does an entity carry? */
      stays: name => !!elements.get(name)?.stays, carried: e => [...elements.values()].filter(E => E.stays && E.body && c[E.body].has(e)).map(E => E.key),
      element, touching, touchingBody, near, contact, meet, liquidOf, rainOn, quenched,
      /** a source of what entities carry: fn(e) -> [material props...] or null */
      wears: fn => { worn.push(fn); },
      /** who knows about the weather: fn(x, y, z) -> how hard it rains on a point, 0..1 */
      sky: fn => { rain = fn; }, rainAt: (x, y, z) => rain(x, y, z),
      /** an element right at a world cell (blocks of the world only) */
      at: (name, x, y, z) => at(el(name), x, y, z),
      /** metal (anything that conducts) in the hand or on the body? */
      metal: e => gear(e).some(p => p.conducts),
      /** rubber: nothing gets through. It beats metal and water */
      insulated: e => !!props(e)?.insulates || gear(e).some(p => p.insulates),
      /** does electricity go through it? made of something that conducts, or wet; not when insulated */
      conducts: e => { const p = props(e); return !!p && !api.insulated(e) && (!!p.conducts || wet(e) >= W.conducts || gear(e).some(q => q.conducts)); },
      /** the level of heat in a world cell */
      heat: (x, y, z) => registry.heat(world.cell(x, y, z)),
      /** may elements hurt it? (creative mode, just woken up: the owner sets matter.immune) */
      immune: e => !!c.matter.get(e)?.immune,
      session: e => { const o = c.owner.get(e); return o ? sessions.get(o.session) : null; },
      cellId,
      update(dt) { moisture.update(dt); tick++; for (const [e] of c.matter) if ((e + tick) % 4 === 0 && c.pos.has(e) && !c.anchor.has(e)) dampen(e, dt * 4); },
    };
    return api;
  },
};
export default matter;
