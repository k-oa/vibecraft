// Windmill (server). See module.js. rotation asks `drive` what the wind does to the axle; every tick the sails follow the axle's speed.
import { cellId, cellState } from '../../shared/world/coords.js';
import { AXLE, COORD } from '../../shared/world/rotors.js';
import { key, kx, ky, kz, N6, qrot, qmul, qinv } from '../physics/cells.js';
const TAU = Math.PI * 2, F = Math.floor, wrap = a => a - TAU * Math.round(a / TAU), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], clamp = (v, m) => Math.max(-m, Math.min(m, v)), cell = k => [kx(k), ky(k), kz(k)];

const windmill = {
  name: 'windmill', order: 55.56, deps: ['world', 'registry', 'rules', 'events', 'sessions', 'wind', 'ecs', 'entities', 'system:weather', 'system:matter', 'system:physicsWorld', 'system:rotation'],
  create({ world, registry, rules, events, sessions, wind, ecs, entities, 'system:weather': weather, 'system:matter': matter, 'system:physicsWorld': ph, 'system:rotation': rotation }) {
    const R = rules.rotation.windmill, MILL = registry.id('windmill'), HUB = registry.id('windmill_hub'), c = ecs.c, V = { x: 0, y: 0, z: 0 };
    const mills = new Map();   // node id (game/rotation) -> {e: the sails, k: the hub's cell in them, axis, a: their angle, w, way, stop, on: machine it is on (0 = world), at: its cell there, ...}
    const idOf = (e, x, y, z) => { if (!e) return 'w' + [x, y, z]; const s = matter.grids.shift(e); return 'g' + e + ':' + [x - (s & 255), y - (s >> 8 & 255), z - (s >> 16 & 255)]; };
    const cellOf = m => m.on ? m.at + matter.grids.shift(m.on) : -1;   // its cell in the machine now (cells are renumbered when a machine grows)
    const solid = (x, y, z) => !!registry.collision[world.id(x, y, z)];

    // ---- the sails: every block that holds on to one of the four sides, directly or through others, in the plane of the windmill
    /** get([x, y, z]) -> {id, state} of a cell; free(q): is it part of the ground? -> [[x, y, z], ...] */
    function sails(hub, axis, get, ground) {
      const n = COORD[axis], seen = new Set([hub.join()]), list = [hub], out = [];
      for (let i = 0; i < list.length; i++) for (let f = 0; f < 6; f++) {
        const d = N6[f]; if (d[n]) continue; const q = [0, 1, 2].map(j => list[i][j] + d[j]), s = q.join(); if (seen.has(s) || q.some((v, j) => Math.abs(v - hub[j]) > R.reach)) continue;
        const b = get(q); if (!b?.id || !registry.collision[b.id] || registry.flows[b.id] || registry.def(b.id).holds || ground(q) || !ph.linked(i ? get(list[i]) : { id: MILL, state: axis }, b, f)) continue; seen.add(s); list.push(q); out.push(q);
      }
      return out;
    }
    /** the edge of the sails as points from the hub: [[along the axle, u, w], ...] */
    function outline(cells, axis) {
      const { a, u, w } = AXLE[axis], have = new Set(cells.map(q => q.join())), out = [];
      for (const q of cells) { if ([u, w].every(d => [1, -1].every(s => have.has(q.map((v, i) => v + d[i] * s).join())))) continue; for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) out.push([dot(q, a), dot(q, u) + i * .42, dot(q, w) + j * .42]); }
      return out;
    }
    /** which cell do they hit at angle t? is(x, y, z): something solid, hub = [x, y, z]; -> the cell or null */
    function hit(points, axis, hub, t, is) {
      const { a, u, w } = AXLE[axis], C = Math.cos(t), S = Math.sin(t);
      for (const [n, p, q] of points) { const i = p * C - q * S, j = p * S + q * C, r = [0, 1, 2].map(m => F(hub[m] + .5 + a[m] * n + u[m] * i + w[m] * j)); if ((r[0] !== hub[0] || r[1] !== hub[1] || r[2] !== hub[2]) && is(...r)) return r; }
      return null;
    }

    function start(s, on, x, y, z, way) {
      const body = on ? ph.bodies.get(on) : null, hub = [x, y, z], k = on ? key(x, y, z) : 0, at = q => { if (on) return q.some(v => v < 0 || v > 255) ? null : body.cells.get(key(...q)); const v = world.cell(...q); return { id: cellId(v), state: cellState(v) }; }, axis = at(hub).state % 3;
      const list = sails(hub, axis, at, q => !on && world.isNatural(...q)); if (!list.length) return s.say('Attach blocks to its four turning sides first');
      if (c.grid.size >= rules.physics.maxGrids) return s.say('Too many machines in the world');
      const own = new Set(list.map(q => q.join())), points = outline(list.map(q => q.map((v, i) => v - hub[i])), axis), is = (X, Y, Z) => { if (own.has([X, Y, Z].join())) return false; const b = at([X, Y, Z]); return !!b && !!registry.collision[b.id]; };
      for (let t = 0; t < TAU; t += .06) { const h = hit(points, axis, hub, t, is); if (h) return s.say(`The sails would hit something: ${registry.def(at(h).id).label}`); }
      const blocks = Object.fromEntries(list.map(q => [q.join(), { ...at(q) }])), m = { on, at: on ? k - matter.grids.shift(on) : 0, hub, axis, a: 0, w: 0, way, stop: false, s, open: 1, look: 0, slow: 0 };
      if (on) { const keys = list.map(q => key(...q)); const r = ph.takeOff(on, keys, [[k, HUB, axis]]); m.e = r.e; m.k = k - r.off; }
      else { m.e = ph.gridFromWorld(list, { also: [[...hub, HUB, axis]] }); const p = c.pos.get(m.e); m.k = key(x - Math.round(p.x), y - Math.round(p.y), z - Math.round(p.z)); }
      m.k -= matter.grids.shift(m.e); mills.set(idOf(on, x, y, z), m);
      const worth = list.reduce((n, q) => n + catches(blocks[q.join()]), 0), one = list.length === 1; s.say(`${list.length} block${one ? '' : 's'} catch${one ? 'es' : ''} the wind like ${Math.max(.1, worth) < 10 ? worth.toFixed(1) : Math.round(worth)} of cotton${worth >= R.blocks ? ': as strong as it gets' : worth < list.length * .35 ? '. Lighter blocks work much better' : ''}`);
    }
    sessions.on('windmill', (s, q) => {
      const b = q.e ? ph.bodies.get(q.e) : null; if (q.e && (!b || !b.cells)) return; if ((b ? b.cells.get(key(q.x, q.y, q.z))?.id : world.id(q.x, q.y, q.z)) !== MILL) return;
      const p = sessions.pos(s), w = b ? ph.cellWorld(b, key(q.x, q.y, q.z)) : { x: q.x + .5, y: q.y + .5, z: q.z + .5 }; if (Math.hypot(p.x - w.x, p.y + 1.5 - w.y, p.z - w.z) > rules.player.reach + 2) return;
      const m = mills.get(idOf(q.e, q.x, q.y, q.z)); if (!m) return start(s, q.e, q.x, q.y, q.z, q.back ? -1 : 1);
      m.s = s; m.stop = !m.stop; m.far = false; m.told = false; if (!m.stop) m.way = q.back ? -1 : 1; s.say(m.stop ? 'The sails turn back upright and stop' : 'The sails turn again');
    });
    ph.locks.push(q => { for (const m of mills.values()) if (q.e ? m.on === q.e || m.e === q.e : !m.on && q.list.some(([x, y, z]) => x === m.hub[0] && y === m.hub[1] && z === m.hub[2])) return 'Stop the windmill first'; return null; });

    // ---- attaching blocks while they turn: only where they could be when it starts, in its plane and at most `reach` out
    ph.placing.push((e, x, y, z) => { for (const m of mills.values()) if (m.e === e) { const h = cell(m.k + matter.grids.shift(e)), d = [x - h[0], y - h[1], z - h[2]]; if (d[COORD[m.axis]]) return 'Sails are flat: only blocks beside them turn along'; if (d.some(v => Math.abs(v) > R.reach)) return `At most ${R.reach} blocks out`; } return null; });
    events.on('beforePlace', q => { const m = q.hit && mills.get('w' + [q.hit.x, q.hit.y, q.hit.z]); if (m && N6[q.hit.face]?.[COORD[m.axis]] === 0) q.why = 'Attach it to a sail, or stop the windmill first'; });

    /** nothing holds them any more: they fall */
    function loose(e, joint) { const b = ph.bodies.get(e); if (!b) return; ph.unhinge(b, joint); b.hinged = false; b.anchor = -1; const map = new Map(b.cells); for (const [k, q] of map) if (q.id === HUB) map.delete(k); ph.setCells(e, map); }
    /** how well a block catches the wind, 1 = cotton: from the weight of what it is made of (materials.json density) and how much of its cell it fills, so new blocks need nothing here */
    const catches = q => ph.bulk(q).v / (1 + (ph.density(q.id) / R.halfWeight) ** 1.5);
    const hubOf = m => m.k + matter.grids.shift(m.e);   // the hub's cell among the sails now: they are renumbered when a block is attached beyond their edge
    function shape(m, b) {   // how much wind they catch, how heavy they are, their edge: once for every change of the blocks
      if (m.cells === b.cells) return; m.cells = b.cells; m.n = m.count = m.mass = m.weight = 0; m.set = false; const h = cell(hubOf(m)), list = [];
      for (const [k, q] of b.cells) { if (q.id === HUB || !registry.collision[q.id]) continue; m.count++; m.n += catches(q); const kg = ph.density(q.id) * ph.bulk(q).v; m.weight += kg; m.mass += (.5 + kg) * R.mass; list.push([kx(k) - h[0], ky(k) - h[1], kz(k) - h[2]]); } m.points = outline(list, m.axis); m.far_ = Math.max(1, ...list.map(q => Math.hypot(...q)));
    }
    /** how much of the wind gets there, 0..1: five places of its sails; each is in the wind when there is open sky above it or a few blocks in front of or behind it, with no wall in between */
    function openTo(n, m) {
      const { a, u, w } = AXLE[m.axis], A = rotation.turned(n, a), U = rotation.turned(n, u), W = rotation.turned(n, w), r = m.far_ * .6; let open = 0;
      for (const [i, j] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
        const p = d => [F(n.at.x + U.x * i + W.x * j + A.x * d), F(n.at.y + U.y * i + W.y * j + A.y * d), F(n.at.z + U.z * i + W.z * j + A.z * d)]; let there = weather.openSky(...p(0));
        for (const way of [1, -1]) for (let d = 1; d <= 5 && !there; d++) { const q = p(way * d); if (solid(...q)) break; there = weather.openSky(...q); } if (there) open++;
      }
      return Math.max(R.indoors, open / 5);
    }
    // The rule, after Create's: 8 blocks of cotton make one turn a minute, 128 make 16, and no more. Create stops there; here the wind decides how much of it one gets: speed and strength both
    // follow it, so twice the wind is about four times the power
    /** the wind at a windmill: 1 = a fresh wind */
    function windAt(n, m) {
      wind.at(n.at.x, n.at.y, n.at.z, V); if (n.body) { const v = n.body.body.linvel(); V.x -= v.x; V.y -= v.y; V.z -= v.z; } const up = rotation.turned(n, AXLE[m.axis].a).y;
      return Math.min(R.mostWind, Math.hypot(Math.hypot(V.x, V.z) * m.open, V.y * up * R.hotAir) / R.freshWind);   // hot air only pushes sails that lie flat over it, and not much
    }
    let now = 0;
    rotation.before = all => {   // sails without a windmill (their column was loaded again): is there one where their hub is?
      for (const n of all.values()) {
        if (n.kind !== 'sails') continue; let mine = false; for (const m of mills.values()) if (m.e === n.e) mine = true; if (mine) continue; if (!world.isLoaded(F(n.at.x), F(n.at.z))) continue;
        const o = [...all.values()].find(o => o.kind === 'windmill' && !mills.has(o.id) && o.e !== n.e && Math.hypot(o.at.x - n.at.x, o.at.y - n.at.y, o.at.z - n.at.z) < .6 && o.axis % 3 === n.axis % 3); if (!o) { loose(n.e); continue; }
        const q = n.body.body.rotation(), i = COORD[n.axis % 3]; mills.set(o.id, { on: o.e || 0, at: o.e ? o.k - matter.grids.shift(o.e) : 0, hub: [o.x, o.y, o.z], axis: n.axis % 3, a: o.e ? 0 : 2 * Math.atan2([q.x, q.y, q.z][i], q.w), w: 0, way: 1, stop: false, open: 1, look: 0, slow: 0, e: n.e, k: n.k - matter.grids.shift(n.e) });
      }
    };
    rotation.drives.set('windmill', n => {
      const m = mills.get(n.id), b = m && ph.bodies.get(m.e); if (!b || !m.cells) return null;
      if (m.stop) {   // back to where the blocks fit into the world again: the short way, or the long one when something is in it
        let rest = -wrap(m.a); if (m.far) rest -= Math.sign(rest) * TAU; const v = clamp(rest * 1.5, 1), hold = 200 + (m.mass + .5) * 12; if (m.blocked) m.blocked = blockedAt(m, Math.sign(v)); return { push: v * hold, hold, mass: m.mass, limit: R.maxSpeed, stuck: !!m.blocked };
      }
      if (now > m.look) { m.look = now + 2; m.open = openTo(n, m); }
      const f = m.wind = windAt(n, m), v = Math.min(1, m.n / R.blocks * f) * R.topSpeed, hold = Math.min(m.n, R.blocks) * R.strength * f; if (m.blocked) m.blocked = blockedAt(m, m.way);
      return { push: v * hold * m.way, hold: hold + m.weight * R.drag, mass: m.mass, limit: R.maxSpeed, stuck: !!m.blocked };   // heavy sails also rub on their axle
    });
    const blockedAt = (m, way) => m.on ? now < m.until : !!hit(m.points, m.axis, m.hub, m.a + way * .05, solid);

    /** upright again: the sails are blocks of the world, or of the machine, once more */
    function finish(id, m, b) {
      const hk = hubOf(m), h = cell(hk);
      if (m.on) {
        const p = cell(cellOf(m)); ph.unhinge(b, m.joint); b.cells = new Map(b.cells); b.cells.delete(hk); mills.delete(id); if (!b.cells.size) return entities.remove(m.e);
        return ph.intoGrid(b, 0, { x: p[0] - h[0], y: p[1] - h[1], z: p[2] - h[2] }, m.on);
      }
      const cells = [...b.cells].filter(([k]) => k !== hk).map(([k, q]) => [m.hub[0] + kx(k) - h[0], m.hub[1] + ky(k) - h[1], m.hub[2] + kz(k) - h[2], q.id, q.state, k]);
      if (cells.some(([x, y, z]) => { const id = world.id(x, y, z); return id && !registry.replaceable[id]; })) { if (!m.told) { m.told = true; m.s?.say('Something is in the way of the sails'); } return; }
      mills.delete(id); ph.intoWorld(b, cells);
    }
    function turn(id, m, dt) {
      const b = ph.bodies.get(m.e); if (!b) { if (!c.grid.has(m.e)) mills.delete(id); return; }
      if (!m.on && !world.isLoaded(m.hub[0], m.hub[2])) return; const on = m.on ? ph.bodies.get(m.on) : null, k = cellOf(m);
      if (m.on ? on?.cells.get(k)?.id !== MILL : world.id(...m.hub) !== MILL) { mills.delete(id); return loose(m.e, m.joint); }
      const hk = hubOf(m); if (!b.cells.has(hk)) { mills.delete(id); return loose(m.e, m.joint); } if (b.cells.size === 1) { mills.delete(id); return entities.remove(m.e); }
      const h = cell(hk), { a } = AXLE[m.axis], mid = { x: h[0] + .5, y: h[1] + .5, z: h[2] + .5 }; shape(m, b); b.anchor = hk;
      const want = m.on ? rotation.speedOn(m.on, k) : rotation.speed(...m.hub);
      if (on) {
        const sh = matter.grids.shift(m.on); if (!m.joint?.isValid() || m.sh !== sh || m.hk !== hk) { m.hk = hk; ph.unhinge(b, m.joint); m.joint = ph.hinge(b, on, mid, { x: kx(k) + .5, y: ky(k) + .5, z: kz(k) + .5 }, { x: a[0], y: a[1], z: a[2] }); m.sh = sh; }
        const r = qmul(qinv(on.body.rotation()), b.body.rotation()), t = 2 * Math.atan2(r.x * a[0] + r.y * a[1] + r.z * a[2], r.w), da = wrap(t - m.a); m.a += da; m.w = want;
        m.slow = !m.blocked && Math.abs(want) > .2 && Math.abs(da / dt) < Math.abs(want) * .2 ? m.slow + dt : 0; if (m.slow > 1) { m.blocked = true; m.until = now + 2; m.slow = 0; if (m.stop) m.far = !m.far; }   // something holds it: the axle stands too
        m.joint.configureMotorVelocity(want, 12 * b.body.mass() * (1 + m.far_ * m.far_ / 3)); if (want) { b.body.wakeUp(); on.body.wakeUp(); }
      } else {
        if (!b.hinged) { b.hinged = true; ph.hinge(b, null); }
        m.w += (want - m.w) * Math.min(1, dt * 8); if (Math.abs(m.w) < .004 && !want) m.w = 0; const t = m.a + m.w * dt;
        if (m.w && hit(m.points, m.axis, m.hub, t + Math.sign(m.w) * .02, solid)) { m.w = 0; if (m.stop && !m.blocked) m.far = !m.far; m.blocked = true; } else m.a = t % TAU;
        const s = Math.sin(m.a / 2), q = { x: a[0] * s, y: a[1] * s, z: a[2] * s, w: Math.cos(m.a / 2) }, o = qrot(q, mid), T = { x: m.hub[0] + .5 - o.x, y: m.hub[1] + .5 - o.y, z: m.hub[2] + .5 - o.z };
        if (m.w || !m.set) { m.set = !m.w; b.body.setNextKinematicTranslation(T); b.body.setNextKinematicRotation(q); b.body.wakeUp(); }
      }
      if (m.stop && Math.abs(wrap(m.a)) < .04) finish(id, m, b);
    }
    return {
      mills, /** {n: blocks, w: rad/s, a, open} of a running windmill */ at: (x, y, z) => mills.get('w' + [x, y, z]) || null, onMachine: (e, x, y, z) => mills.get(idOf(e, x, y, z)) || null, start,
      update(dt) { now += dt; for (const [id, m] of [...mills]) turn(id, m, dt); },
    };
  },
};
export default { systems: [windmill] };
