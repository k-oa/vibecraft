// Spawner (server). See module.js.
import { cellLiquid } from '../../shared/world/coords.js';
import { rnd, chance, pick, dist } from '../critters/minds.js';
const spawner = {
  name: 'spawner', order: 57.95, deps: ['ecs', 'world', 'terrain', 'physics', 'sessions', 'resources', 'registry', 'system:critters', 'system:time', 'system:survival', 'system:relations'],
  create({ ecs, world, terrain, physics, sessions, resources, registry, 'system:critters': crit, 'system:time': time, 'system:survival': survival, 'system:relations': rel }) {
    const R = resources.spawn, K = new Map(resources.critters.kinds.map(k => [k.name, k])), c = ecs.c, kinds = new Map(), last = new Map(), F = Math.floor, night = () => time.night(); let now = 0, dark = false;
    for (const r of [...R.rounds.flatMap(q => q.rules), ...R.nightly, ...R.homes]) for (const n of typeof r.kind === 'string' ? [r.kind] : Object.keys(Array.isArray(r.kind) ? {} : r.kind).concat(Array.isArray(r.kind) ? r.kind : [])) if (n !== 'biome' && !K.has(n)) throw new Error(`spawn.json: there is no "${n}" in critters.json`);
    const solid = (x, y, z) => physics.solidCell(F(x), F(y), F(z)), water = (x, y, z) => cellLiquid(world.cell(F(x), F(y), F(z)));
    function floorAt(x, y, z, down) { let h = F(y); for (let i = 0; i < down; i++, h--) if (solid(x, h, z) || water(x, h, z)) return h + 1; return -1; }
    const count = ok => { let n = 0; for (const [e, m] of crit.all) if (ok(m, e)) n++; return n; }, close = (kind, p, r) => { for (const [e, m] of crit.all) if (m.k.name === kind && c.pos.has(e) && dist(c.pos.get(e), p) < r) return true; return false; };
    const landmark = (X, Z) => { const L = terrain.landmarkCell; return L && terrain.landmark && terrain.landmark(F(X / L), F(Z / L)); };
    const weighted = o => { const l = Object.entries(o); let r = Math.random() * l.reduce((n, x) => n + x[1], 0); for (const [k, w] of l) if ((r -= w) <= 0) return k; return l[0][0]; };
    const make = (kind, spot, rule) => { const f = kinds.get(kind)?.make; return f ? f(spot, rule) : crit.add(kind, spot.x, spot.y, spot.z, spot.variant); };

    // ---- rounds
    /** what a rule wants for a place S: the name of a kind, or null. The dice are asked last but for the limits */
    function wants(r, S) {
      if (r.in === 'wild' ? S.cave || !S.b || S.b.nogoblins || S.h <= terrain.SEA + 1 : r.in === 'water' ? !(S.h < S.level - 3) || S.b?.snow || S.b?.temp < -9 : r.in === 'land' ? S.h < S.level - 3 : false) return null; if (r.survival && !survival.on || r.when && r.when !== (night() ? 'night' : 'day')) return null; if (r.biomes && !(S.v = r.biomes.find(([n]) => S.b && new RegExp(n).test(S.b.name))?.[1])) return null;
      let k = r.kind; if (k === 'biome') { const l = S.b?.critters; if (!l?.length || S.h < S.level - 3) return null; k = l[F(Math.random() * l.length)]; } else if (Array.isArray(k)) k = k[Math.random() * k.length | 0]; else if (typeof k === 'object') k = weighted(k);
      const C = r.chance; if (C !== undefined && !(Math.random() < (typeof C === 'number' ? C : night() ? C.night ?? 0 : C.day ?? (C.landmark && r.landmarks.includes(landmark(S.X, S.Z)?.name) ? C.landmark : 0)))) return null;
      return last.get(r) > now || r.atMost && count(m => m.k.name === k) >= r.atMost ? null : k;
    }
    /** a place with even ground and air above it */
    function flat(X, Z, h, up) { for (const [i, j] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) { if (Math.abs(terrain.height(X + i, Z + j) - h) > 1) return false; for (let y = 2; y <= up; y++) if (solid(X + i, h + y, Z + j)) return false; } return true; }
    function round(Q, s) {
      const p = sessions.pos(s), rules = Q.rules.filter(r => !(r.apart && close([r.kind].flat()[0], p, r.apart))); if (!rules.length) return; const a = Math.random() * 6.283, d = rnd(...Q.away), x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, X = F(x), Z = F(z); if (!world.isLoaded(X, Z)) return;
      const cave = terrain.under && terrain.under(p.x, p.y, p.z), hall = cave && terrain.caves.at(X, Z); if (cave && !hall) return; const S = { X, Z, cave, h: hall ? hall.f : terrain.height(X, Z), b: hall ? hall.b : terrain.biome && terrain.biome(X, Z), level: hall ? terrain.caves.waterLevel : terrain.SEA, v: null };
      let name = null, rule = null, variant = null; for (const r of rules) { const n = wants(r, S); if (n) { name = n; rule = r; variant = S.v; } } const k = name && K.get(name); if (!k || k.day && !cave && night() || k.bite && Q.crowd && count(m => m.k.bite && !m.camp) >= R.biters) return;
      const spot = (x, y, z) => ({ x, y, z, yaw: Math.atan2(p.x - x, p.z - z), variant, cave: !!cave }); let made = 0;
      if (rule.flat) { if (cave || S.h < terrain.SEA + 2 || !flat(X, Z, S.h, rule.flat)) return; if (make(name, spot(X + .5, S.h + 1.1, Z + .5), rule) !== null) made++; }
      else {
        const n = Math.ceil(Math.random() * (rule.group || k.group || 1)); if (k.move === 'swim') variant = F(Math.random() * k.variants);
        for (let i = 0; i < n; i++) {
          const gx = x + rnd(-2.5, 2.5), gz = z + rnd(-2.5, 2.5); let y;
          if (k.move === 'swim') { y = rnd((hall ? S.h : terrain.height(F(gx), F(gz))) + 1.5, S.level - .5); if (!water(gx, y, gz)) continue; }
          else { y = hall ? floorAt(gx, S.h + 5, gz, 14) : floorAt(gx, Math.min(p.y + 30, S.h + 14), gz, 60); if (y < 0 || Math.abs(y - p.y) > 60 || water(gx, y - 1, gz) && k.move !== 'float' && k.move !== 'fly' || solid(gx, y + .5, gz)) continue; if (k.alt) y += rnd(...k.alt); }
          if (make(name, { ...spot(gx, y, gz), variant: variant ?? undefined }, rule) !== null) made++;
        }
      }
      if (made && rule.pause) last.set(rule, now + rule.pause);
    }

    // ---- once a night
    /** ground to stand on near this height, with room above it and dry */
    function ground(x, y, z, up = 2) { let h = null; for (let i = 0, f = F(y + 7); i < 18; i++, f--) if (solid(x, f, z)) { h = f + 1; break; } if (h === null || physics.overlaps(x - .4, h + .05, z - .4, x + .4, h + up, z + .4) || registry.def(world.id(F(x), h, F(z)))?.liquid) return null; return h; }
    function come(r, s) {
      const p = sessions.pos(s); if (terrain.under && terrain.under(p.x, p.y, p.z) || close(r.kind, p, r.apart) || terrain.biome && terrain.biome(F(p.x), F(p.z))?.nogoblins) return false;
      const spots = [p]; if (r.near) for (const e of crit.all.keys()) if (rel.is(e, 'person') && dist(c.pos.get(e), p) < r.near.people) spots.push(c.pos.get(e), c.pos.get(e)); const o = pick(spots);
      for (let i = 0; i < 24; i++) { const a = rnd(0, 6.283), d = rnd(...o === p ? r.away : r.near.away), x = o.x + Math.cos(a) * d, z = o.z + Math.sin(a) * d; if (!world.isLoaded(F(x), F(z)) || dist({ x, z }, p) < r.free) continue; const y = ground(x, o.y, z); if (y === null) continue; make(r.kind, { x, y, z, yaw: Math.atan2(p.x - x, p.z - z), cave: false }, r); return true; } return false;
    }
    function nights(dt) {
      const n = time.night(.3); if (n && !dark) for (const s of sessions) { s.due = {}; for (const r of R.nightly) s.due[r.kind] = chance(r.chance) ? rnd(r.hour[0], time.cycle * r.hour[1]) : null; } dark = n;
      if (n) for (const s of sessions) if (s.due) for (const r of R.nightly) if ((survival.on || !r.survival) && s.due[r.kind] && (s.due[r.kind] -= dt) <= 0) s.due[r.kind] = come(r, s) ? null : r.again;
    }

    // ---- homes
    function homes(r, dt) {
      const C = terrain.landmarkCell, f = kinds.get(r.kind)?.home; if (!C || !terrain.landmark || !f) return; const o = r.loaded;
      for (const s of sessions) { const p = c.pos.get(s.e); if (!p) continue; const X = F(p.x / C), Z = F(p.z / C); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const L = terrain.landmark(X + i, Z + j); if (!L || !L.name.startsWith(r.landmark)) continue; const d = dist(L, p); if (d > r.within || !world.isLoaded(L.x, L.z) || !world.isLoaded(L.x + o, L.z + o) || !world.isLoaded(L.x - o, L.z - o)) continue; f(L, `${X + i},${Z + j}`, r, { d, dt }); } }
    }
    const clocks = [...R.rounds, ...R.homes].map(r => ({ r, t: r.every })), turn = (Q, dice) => { if (Q.crowd && crit.all.size >= Math.min(R.most, R.perPlayer * [...sessions].length)) return; for (const s of sessions) { const C = Q.chance; if (dice && C && !(terrain.biome && chance(night() ? C.night : C.day))) continue; round(Q, s); } };
    return {
      kind(name, D) { kinds.set(name, D); }, come, ground, people: r => r.people[0] + F(Math.random() * (r.people[1] - r.people[0] + 1)), rule: kind => R.nightly.find(r => r.kind === kind), round: name => turn(R.rounds.find(q => q.name === name), false),
      update(dt) { now += dt; for (const q of clocks) if ((q.t -= dt) <= 0) { q.t = q.r.every; if (q.r.landmark) homes(q.r, q.r.every); else turn(q.r, true); } nights(dt); },
    };
  },
};
export default { systems: [spawner] };
