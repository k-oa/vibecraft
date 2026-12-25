// Critter brains (server). Each animal thinks ~4 times a second (staggered) and moves every tick:
//   idle -> wander -> idle...; bolt from a player who comes running, from explosions and fire; follow an apple; sit or
//   sleep; happy after being petted. Walkers avoid water and drops, hop over single steps; fliers keep a height over the
//   What fire, water and electricity do to their bodies is the same as for everybody else (game/chemistry, fire, electricity): the events 'burns' and
//   'shocked' arrive here and cost health. What an animal is made of: critters.json material / props.
//   Health: all harm comes through system:harm (game/harm); take() is what it does to an animal. It is knocked back and staggers, then flees or, if it has teeth, turns on the attacker. Hunters wind up before they
//   strike (state wind): whoever dodges in that moment leaves them stunned.
//   ground and perch; swimmers stay in water; floaters drift with the wind.
import { cellLiquid } from '../../shared/world/coords.js';
import { BODY, HEAD, headOf } from '../combat/shared.js';
import { ST } from './states.js';
import minds, { rnd } from './minds.js';

const critters = {
  name: 'critters', order: 58, deps: ['ecs', 'world', 'terrain', 'physics', 'sessions', 'entities', 'events', 'resources', 'registry', 'wind', 'current', 'carry', 'commands', 'system:players', 'system:time', 'system:survival', 'items', 'materials', 'system:matter', 'system:fire', 'system:harm', 'system:push', 'system:use', 'system:effects', 'system:status'],
  create({ ecs, world, terrain, physics, sessions, entities, events, resources, registry, wind, current, carry, commands, 'system:players': players, 'system:time': time, 'system:survival': survival, items, materials, 'system:matter': matter, 'system:fire': fire, 'system:harm': harm, 'system:push': push, 'system:use': use, 'system:effects': effects, 'system:status': status }) {
    const cfg = resources.critters, K = cfg.kinds, byName = new Map(K.map((k, i) => [k.name, i])), c = ecs.c, mind = new Map(), min = [0, 0, 0], max = [0, 0, 0], AX = ['x', 'y', 'z'], air = { x: 0, y: 0, z: 0 }, belt = { x: 0, y: 0, z: 0, top: 0, slope: false }, made = K.map(k => materials.props({ material: k.material || 'flesh', props: k.props })); let spawnT = 0, frame = 0;
    const water = (x, y, z) => cellLiquid(world.cell(Math.floor(x), Math.floor(y), Math.floor(z))), solid = (x, y, z) => physics.solidCell(Math.floor(x), Math.floor(y), Math.floor(z));
    const night = () => time.night();
    function floorAt(x, y, z, down = 24) { let h = Math.floor(y); for (let i = 0; i < down; i++, h--) if (solid(x, h, z) || water(x, h, z)) return h + 1; return -1; }
    function add(name, x, y, z, variant) {
      const i = byName.get(name), k = K[i]; if (i === undefined) return null;
      const e = entities.spawn('critter', { x, y, z }, { matter: { props: made[i], w: k.w, h: k.h }, components: { critter: { kind: i, variant: variant ?? Math.floor(Math.random() * (k.variants || 1)), state: 0, yaw: Math.random() * 6.28, hp: 100 }, transient: {} } });
      mind.set(e, { k, think: Math.random() * .3, t: rnd(1, 4), yaw: Math.random() * 6.28, sp: 0, ty: y, ground: false, friend: null, friendT: 0, away: 0, hp: k.hp || 10, wind: 0, safe: 0 }); return e;
    }
    ecs.onRemove('critter', e => mind.delete(e));
    // sky whales: rare, high up, seen from far away; more of them where the sky is the place to be
    let whaleT = 6; const WH = byName.get('skywhale');
    function whales(s) {
      if (WH === undefined) return;   // no sky whales in critters.json
      const p = sessions.pos(s); if (terrain.under && terrain.under(p.x, p.y, p.z)) return; for (const [e, m] of mind) if (m.k.sky) { const q = c.pos.get(e); if (q && Math.hypot(q.x - p.x, q.z - p.z) < 260) return; }
      const b = terrain.biome && terrain.biome(Math.floor(p.x), Math.floor(p.z)); if (Math.random() > (b && (b.open || b.name === 'ocean') || terrain.height(Math.floor(p.x), Math.floor(p.z)) < terrain.SEA ? .5 : .16)) return;
      const a = Math.random() * 6.283, r = rnd(95, 140), x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, y = skyAt(x, z) + rnd(...K[WH].alt), yaw = Math.atan2(p.x - x, p.z - z) + rnd(-.7, .7), v = Math.floor(Math.random() * 3); for (let i = 0, n = Math.random() < .4 ? 2 : 1; i < n; i++) { const e = add('skywhale', x + i * 11, Math.min(225, y - i * 5), z + i * 9, v), m = mind.get(e); m.yaw = yaw; c.critter.get(e).yaw = yaw; c.critter.get(e).state = ST.move; m.sp = K[WH].speed; m.ty = c.pos.get(e).y; m.t = rnd(8, 20); }
    }
    const skyAt = (x, z) => { let h = 0; for (const [i, j] of [[0, 0], [20, 0], [-20, 0], [0, 20], [0, -20]]) { const X = Math.floor(x + i), Z = Math.floor(z + j), t = terrain.roofAt && terrain.roofAt(X, Z); h = Math.max(h, terrain.height(X, Z), t ? t.top : 0); } return Math.max(h, terrain.SEA + 12); };
    let mimeT = 0;
    function trySpawn(s) {
      const p = sessions.pos(s), a = Math.random() * 6.283, r = rnd(cfg.near, cfg.far), x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, X = Math.floor(x), Z = Math.floor(z); if (!world.isLoaded(X, Z)) return;
      const cave = terrain.under && terrain.under(p.x, p.y, p.z), hall = cave && terrain.caves.at(X, Z); if (cave && !hall) return; const h = hall ? hall.f : terrain.height(X, Z), b = hall ? hall.b : terrain.biome && terrain.biome(X, Z), level = hall ? terrain.caves.waterLevel : terrain.SEA; let name;
      if (h < level - 3) name = b?.snow || b?.temp < -9 ? null : Math.random() < .8 ? 'fish' : 'jellyfish'; else if (b) { if (!b.critters?.length) return; name = b.critters[Math.floor(Math.random() * b.critters.length)]; } else name = ['sheep', 'rabbit', 'bird', 'butterfly', 'chicken'][Math.random() * 5 | 0];
      if (!cave && survival.on && b && !b.nogoblins && h > terrain.SEA + 1) { const L = terrain.landmark && terrain.landmarkCell && terrain.landmark(Math.floor(X / terrain.landmarkCell), Math.floor(Z / terrain.landmarkCell)); if (Math.random() < (night() ? .2 : L && ['camp', 'ruin', 'watchtower', 'desert_ruin', 'broken_bridge', 'aqueduct', 'castle'].includes(L.name) ? .16 : 0)) name = 'goblin'; }
      if (!cave && b && !b.nogoblins && h > terrain.SEA + 1 && !night() && Math.random() < .025 && !(performance.now() < mimeT)) { let q = 0; for (const [, m] of mind) if (m.k.name === 'mime') q++; if (q < 2) { name = 'mime'; mimeT = performance.now() + 9e4; } }   // mimes: somewhere in the daylight, now and then
      const k = name && K[byName.get(name)]; if (!k || (k.day && !cave && night())) return; if (k.bite) { let q = 0; for (const [, m] of mind) if (m.k.bite && !m.camp) q++; if (q >= 5) return; }
      const n = Math.ceil(Math.random() * (k.group || 1)), variant = k.move === 'swim' || name === 'skyfish' ? Math.floor(Math.random() * k.variants) : undefined;
      for (let i = 0; i < n; i++) {
        const gx = x + rnd(-2.5, 2.5), gz = z + rnd(-2.5, 2.5); let y;
        if (k.move === 'swim') { y = rnd((hall ? h : terrain.height(Math.floor(gx), Math.floor(gz))) + 1.5, level - .5); if (!water(gx, y, gz)) continue; }
        else { y = hall ? floorAt(gx, h + 5, gz, 14) : floorAt(gx, Math.min(p.y + 30, h + 14), gz, 60); if (y < 0 || Math.abs(y - p.y) > 60 || (water(gx, y - 1, gz) && k.move !== 'float' && k.move !== 'fly') || solid(gx, y + .5, gz)) continue; if (k.alt) y += rnd(...k.alt); }
        add(name, gx, y, gz, variant);
      }
    }
    const scare = (x, y, z, r) => { for (const [e, m] of mind) { const p = c.pos.get(e); if (p && Math.hypot(p.x - x, p.y - y, p.z - z) < r) flee(e, m, p, x, z); } };
    function flee(e, m, p, x, z, quiet) { const cr = c.critter.get(e); if (m.k.sky || m.own || m.hp <= 0) return; if (cr.state !== ST.flee && !quiet) effects.play('startled', e); cr.state = ST.flee; m.t = rnd(1.6, 3); m.yaw = Math.atan2(p.x - x, p.z - z) + rnd(-.5, .5); m.friend = null; if (m.k.alt) m.ty = p.y + 5; }
    /* what somebody has been put under (game/status): a longer daze ends a strike before it falls, a song (mermaids) every hunt */
    events.on('status', (e, name, { secs }) => {
      const m = mind.get(e); if (!m || m.hp <= 0) return; if (name === 'stunned' && secs > .2) m.wind = 0; if (name !== 'soothed' || m.own) return;
      const cr = c.critter.get(e); if ([ST.hunt, ST.wind, ST.flee].includes(cr.state)) { cr.state = ST.idle; m.sp = 0; m.t = 3; m.wind = 0; } m.bite = Math.max(m.bite || 0, 3);
    });
    events.on('explosion', (x, y, z, pw) => scare(x, y, z, pw * 6)); events.on('lightning', (x, y, z) => scare(x, y, z, 22));
    /** how heavy a kind is (critters.json mass). strong: up to which weight a body is thrown like a light one */
    const heft = (k, strong) => { const w = k.mass || 1; return strong && w <= strong ? Math.min(1.8, w) : w; };
    push.kind('creature', {
      has: e => mind.has(e), all: () => mind.keys(),
      take(e, v, { knock = 0, strong = 0, stun = 0 }) {
        const m = mind.get(e), u = c.vel.get(e), w = heft(m.k, strong); if (!m || !u) return false; if (knock ? knock / w < 1 : w > 1 && Math.hypot(v.x, v.y, v.z) / w < 1) return false;   // too weak for something so heavy: it does not budge
        if (knock) { u.x = v.x / w; u.z = v.z / w; if (w < 3) u.y = Math.max(u.y, v.y); } else { if (m.k.sky || m.dead) return false; u.x += v.x / w; u.y = Math.max(u.y, v.y / w); u.z += v.z / w; }
        if (stun) status.apply(e, 'stunned', { secs: stun }); return true;
      },
    });
    /**
     * How an animal takes harm (harm.hurt). opt: {from: {x, z} (knockback away from it), kb, up, by: session, src: entity, kind, silent: life ebbs away unseen, the last bit stays}
     * head: true = it was struck on the head (shown to everybody; the caller did the sum), push: up to which mass a body is thrown like a light one
     * -> the damage done (0 = none: just hurt, dead or proof against it)
     */
    function take(e, n, opt) {
      const from = opt.from || null, m = mind.get(e), cr = c.critter.get(e), p = c.pos.get(e); if (!m || !cr || !p || m.hp <= 0) return 0; if (status.stops(e, 'harm')) { if (opt.by) effects.play('clang', e); return 0; } if (m.guard) n = m.guard(n, opt); const k = m.k, dot = opt.kind === 'fire'; if (dot && !matter.props(e)?.flammable) return 0;
      if (opt.silent) { m.hp = Math.max(.01, m.hp - n); cr.hp = Math.max(1, Math.round(m.hp / (k.hp || 10) * 100)); return n; }
      m.hp -= n; cr.hp = Math.max(0, Math.round(m.hp / (k.hp || 10) * 100)); if (m.hp > 0 && !cr.hp) cr.hp = 1; const mass = heft(k, opt.push);
      if (from && opt.kb) push.push(e, push.away(from, p, opt.kb, opt.up ?? 2.4), { knock: Math.abs(opt.kb), strong: opt.push });
      if (!dot) { status.apply(e, 'stunned', { secs: mass > 3 ? .08 : opt.stun ?? .3 }); if (opt.heavy) m.wind = 0; }
      effects.play(opt.head ? 'hurt.head' : 'hurt', e); m.friend = null; m.age2 = 0;
      if (m.hp <= 0) { cr.state = ST.dead; m.dead = m.own ? .9 : .55; m.sp = 0; events.emit('critterDied', e, k, p, opt.by || null); return n; }
      if (m.own) { events.emit('critterHurt', e, opt.by || null, opt); return n; }
      if (k.sky) { m.ty = Math.min(235, p.y + 14); m.sp = k.run; m.t = 10; cr.state = ST.move; }
      else if (k.bite && opt.by && survival.on) { cr.state = ST.hunt; m.chase = 14; m.t = 0; if (m.bite > .3) m.bite = .3; }
      else if (from || dot) { const a = m.yaw; flee(e, m, p, from ? from.x : p.x - Math.sin(a), from ? from.z : p.z - Math.cos(a), true); m.t = rnd(3, 5); }
      // the others of its kind notice
      if (k.bite && opt.by) for (const [o, w] of mind) if (o !== e && w.k === k && w.hp > 0) { const q = c.pos.get(o), oc = c.critter.get(o); if (q && Math.hypot(q.x - p.x, q.z - p.z) < 11 && oc.state !== ST.hunt && oc.state !== ST.wind && survival.on) { oc.state = ST.hunt; w.chase = 10; } }
      return n;
    }
    /** arrows: where one flew during this tick it hits the first animal on the way */
    const seen = new Map();
    function arrows() {
      for (const [e, pf] of c.prefab) {
        if (pf.name !== 'arrow') continue; const p = c.pos.get(e), v = c.vel.get(e), o = seen.get(e); seen.set(e, { x: p.x, y: p.y, z: p.z }); if (!o || c.stuck.has(e)) continue;
        const dx = p.x - o.x, dy = p.y - o.y, dz = p.z - o.z, len = Math.hypot(dx, dy, dz), n = Math.max(1, Math.ceil(len / .22)); let hit = null, head = false; const HD = { x: 0, y: 0, z: 0, r: 0 };
        for (const [m, w] of mind) { const q = c.pos.get(m), k = w.k; if (!q || w.hp <= 0 || Math.hypot(q.x - p.x, q.z - p.z) > len + Math.max(k.w, Math.abs(k.head?.[0] || 0) + (k.head?.[2] || 0)) + 1) continue; const H = k.head && headOf(k, q, c.critter.get(m).yaw, HD); for (let i = 0; i <= n; i++) { const x = o.x + dx * i / n, y = o.y + dy * i / n, z = o.z + dz * i / n; if (H && Math.hypot(x - H.x, y - H.y, z - H.z) < H.r + .1) { hit = m; head = true; break; } if (Math.abs(x - q.x) < k.w + .22 && Math.abs(z - q.z) < k.w + .22 && y > q.y - .15 && y < q.y + k.h + .2) { hit = m; for (let j = i; j <= n + 4 && H && !head; j++) if (Math.hypot(o.x + dx * j / n - H.x, o.y + dy * j / n - H.y, o.z + dz * j / n - H.z) < H.r + .06) head = true; break; } } if (hit !== null) break; }
        if (hit === null) continue; const sp = Math.hypot(v.x, v.y, v.z), near = sessions.nearest(p.x, p.y, p.z); const lit = fire.burns(e); const W = mind.get(hit); if (W.deflect && !head && !status.has(hit, 'stunned') && Math.random() < .65 && Math.sin(c.critter.get(hit).yaw) * v.x + Math.cos(c.critter.get(hit).yaw) * v.z < -sp * .5) { v.x *= -.25; v.z *= -.25; v.y = 4; Object.assign(p, { x: o.x, y: o.y, z: o.z }); seen.set(e, { x: o.x, y: o.y, z: o.z }); W.deflected = .4; effects.play('clang', hit); continue; } harm.hurt(hit, (3 + sp * .27) * (head ? HEAD : BODY), { from: { x: p.x - dx * 9, z: p.z - dz * 9 }, kb: 3 + sp * .06, up: 2, by: near && near.session, kind: 'arrow', head }); if (lit) fire.igniteBody(hit); entities.remove(e); seen.delete(e);
      }
      if (seen.size > 40) for (const e of seen.keys()) if (!c.prefab.has(e)) seen.delete(e);
    }
    /** the moment a hunter strikes: hits whoever is still there and not dodging */
    function strike(e, m, p, cr) {
      const k = m.k; cr.state = ST.hunt; m.bite = 1.3 + Math.random() * .7; effects.play('strike', e); m.lunge = .12; const v = c.vel.get(e); v.x = Math.sin(cr.yaw) * 5; v.z = Math.cos(cr.yaw) * 5;
      for (const s of sessions) {
        const q = sessions.pos(s), dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz); if (d > k.w + 1.75 || Math.abs(q.y - p.y) > 1.9 || (d > .8 && Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - cr.yaw), Math.cos(Math.atan2(dx, dz) - cr.yaw))) > 1.1) || api.cover?.({ x: p.x, y: p.y + k.h * .6, z: p.z }, { x: q.x, y: q.y + 1, z: q.z })) continue;
        const f = 4 + k.bite * 1.6; if (harm.attack(e, s, { n: k.bite, under: k.web && { silk: k.web }, thrown: push.away(p, q, f, 3.4) }) === 'dodged') m.bite = 2.4;
      }
    }
    harm.group('creature', {
      has: e => mind.has(e), all: () => [...mind.keys()], spot: (e, to) => { const p = c.pos.get(e); return p && to === 'middle' ? { x: p.x, y: p.y + mind.get(e).k.h / 2, z: p.z } : p; }, take,
      // electricity went through it: rigid for a moment, whatever it held falls down (game/goblins)
      shocked(e, by) { if (mind.get(e).hp <= 0) return false; events.emit('critterShocked', e, by); return true; }, beside: e => { const p = c.pos.get(e); return { x: p.x + rnd(-1, 1), z: p.z + rnd(-1, 1) }; }, jolted: e => effects.play('shocked', e),
    });
    const holding = s => !!use.food(s);

    const lit = s => { const it = items.byName.get(c.avatar.get(s.e)?.held); return !!(it && it.block && registry.lightEmit[it.block] >> 8 > 9); };
    /** hunters: run at the player, bite, back off for a moment, again. Light keeps some away; survival off = everyone is friendly */
    function hunt(e, m, p, cr, s, q, d) {
      if (status.stops(e, 'anger')) return false; const k = m.k, fast = Math.hypot(c.vel.get(s.e)?.x || 0, c.vel.get(s.e)?.z || 0); m.bite = (m.bite || 0) - m.dt; if (!survival.on || survival.busy(s) || c.abilities.get(s.e)?.fly || Math.abs(q.y - p.y) > 5 || m.friend) { if (cr.state === ST.hunt) { cr.state = ST.idle; m.t = 1; m.sp = 0; } return false; }
      if (k.fears === 'light' && d < 9 && lit(s)) { if (d < 6) { flee(e, m, p, q.x, q.z); return true; } if (cr.state === ST.hunt) cr.state = ST.idle; m.yaw = Math.atan2(q.x - p.x, q.z - p.z); m.sp = 0; return true; }
      if (cr.state !== ST.hunt) { if (!(k.hunt ? d < k.hunt : d < k.guard && fast > 3.5)) return false; cr.state = ST.hunt; m.chase = 9; m.bite = Math.max(m.bite, .7); effects.play('startled', e); }
      if ((m.chase -= m.dt) < 0 || d > (k.hunt || 9) * 1.7) { cr.state = ST.idle; m.t = 5; m.sp = 0; m.bite = 5; return true; }
      // between two attacks: circle around at a few steps' distance, each to its own side
      const face = Math.atan2(q.x - p.x, q.z - p.z), gap = d - k.w; m.yaw = m.bite > 0 ? face + (gap < 2.2 ? Math.PI * .75 : gap < 4 ? 1.5 : .5) * (e & 1 ? 1 : -1) : face; m.sp = m.bite > 0 ? k.speed * 1.2 : k.run;
      if (m.bite <= 0 && (s.turn || 0) > 0 && s.turnOf !== e) m.bite = .45;   // one at a time: the others wait for their turn
      if (m.bite <= 0 && d < k.w + 1.5) { s.turn = (k.wind || .45) + .55; s.turnOf = e; cr.state = ST.wind; m.wind = k.wind || .45; m.sp = 0; m.yaw = face; }
      return true;
    }
    function think(e, m, p, cr) {
      if (m.k.sky) { m.t -= m.dt; const near = sessions.nearest(p.x, p.y, p.z), q = near && sessions.pos(near.session); m.away = q ? Math.hypot(q.x - p.x, q.z - p.z) : 999; if (m.t <= 0) { m.t = rnd(9, 22); m.yaw += rnd(-.9, .9); m.sp = m.k.speed * rnd(.8, 1.15); m.ty = Math.min(228, skyAt(p.x, p.z) + rnd(...m.k.alt)); } const g = skyAt(p.x + Math.sin(cr.yaw) * 34, p.z + Math.cos(cr.yaw) * 34) + 24; if (m.ty < g) m.ty = Math.min(238, g); cr.state = ST.move; return; }
      if (cr.state === ST.wind) return;
      const k = m.k, near = sessions.nearest(p.x, p.y, p.z); if (!near) return; const s = near.session, q = sessions.pos(s), d = Math.sqrt(near.d2 ?? ((q.x - p.x) ** 2 + (q.y - p.y) ** 2 + (q.z - p.z) ** 2)), v = c.vel.get(s.e), fast = v ? Math.hypot(v.x, v.z) : 0;
      m.away = d; m.friendT -= m.dt; if (m.friendT <= 0) m.friend = null;
      if (k.shy && cr.state !== ST.flee && !m.friend && d < k.shy && fast > 3 && !holding(s)) return flee(e, m, p, q.x, q.z);
      if (k.bite && cr.state !== ST.flee && cr.state !== ST.happy && hunt(e, m, p, cr, s, q, d)) return;
      m.t -= m.dt;
      const lead = m.friend && sessions.pos(m.friend) ? m.friend : k.food && d < 9 && holding(s) ? s : null;
      if (lead && cr.state !== ST.flee && cr.state !== ST.happy) { const l = sessions.pos(lead), dd = Math.hypot(l.x - p.x, l.z - p.z); cr.state = dd > 2.2 ? ST.follow : ST.idle; m.yaw = Math.atan2(l.x - p.x, l.z - p.z); m.sp = dd > 2.2 ? Math.min(k.run, k.speed * 1.4 + Math.max(0, dd - 5) * .5) : 0; m.ty = l.y + 1.6; if (dd > 26 && m.friend) m.friend = null; return; }
      if (m.t > 0) return;
      // now and then one gets the zoomies, or two of a kind play tag
      if (cr.state !== ST.flee && !night() && k.move !== 'swim' && k.move !== 'float' && !k.bite && k.speed > .7 && d < 34 && Math.random() < .05) { let mate = null; for (const [o, w] of mind) if (o !== e && w.k === k && w.hp > 0 && !w.tag) { const a = c.pos.get(o); if (Math.hypot(a.x - p.x, a.z - p.z) < 9) { mate = [o, w]; break; } } m.zoom = rnd(2.5, 4.5); if (mate) { m.tag = mate[0]; m.zoom += 2; mate[1].zoom = m.zoom; mate[1].tag = -e; mate[1].t = m.zoom; } }
      if (m.zoom > 0) { m.zoom -= .5; const o = m.tag && c.pos.get(Math.abs(m.tag)); cr.state = ST.move; m.t = .5; m.sp = k.run * (m.tag > 0 ? .8 : .72); m.yaw = o ? Math.atan2(o.x - p.x, o.z - p.z) + (m.tag < 0 ? Math.PI + rnd(-.6, .6) : 0) : m.yaw + (e & 1 ? 1.1 : -1.1) + rnd(-.3, .3); if (m.zoom <= 0) { m.tag = 0; cr.state = ST.happy; m.t = 1; m.sp = 0; } return; }
      // choose what to do next
      const sleepy = night() && !k.glow && k.move !== 'swim', r = Math.random();
      if (r < (sleepy ? .8 : .42)) { cr.state = (k.sits && r < .22) || sleepy ? ST.rest : ST.idle; m.sp = 0; m.t = rnd(2, sleepy ? 12 : 6); if (k.perch) m.ty = floorAt(p.x, p.y, p.z) + .02; }
      else { cr.state = ST.move; m.yaw += rnd(-1.6, 1.6); m.sp = k.speed * rnd(.7, 1.1); m.t = rnd(1.5, 5); if (k.alt) { const g = floorAt(p.x, p.y, p.z); m.ty = (g > 0 ? g : p.y) + rnd(...k.alt); } else if (k.move === 'swim') m.ty = p.y + rnd(-1.5, 1.5); }
      if (cr.state === ST.move && d > 40 && Math.random() < .5) m.yaw = Math.atan2(q.x - p.x, q.z - p.z);   // drift back towards players
    }
    function step(p, m, v, dt) {   // axis by axis against the real block shapes; true when something was in the way sideways
      const k = m.k; let hit = false; physics.noGlass = !!m.noGlass;   // balloon animals: the glass of the mimes is nothing to them (game/mimes)
      for (const [a, d] of [[0, v.x * dt], [2, v.z * dt], [1, v.y * dt]]) {
        if (!d) continue; min[0] = p.x - k.w; min[1] = p.y; min[2] = p.z - k.w; max[0] = p.x + k.w; max[1] = p.y + k.h; max[2] = p.z + k.w;
        const mv = physics.sweep(min, max, a, d); p[AX[a]] += mv; if (Math.abs(mv - d) > 1e-6) { if (a === 1) { if (d < 0) m.ground = true; v.y = 0; } else hit = true; }
      }
      physics.noGlass = false; return hit;
    }
    /** somebody without a will of his own: he walks to whoever leads him, else he stands */
    function led(e, m, p, cr) {
      const by = status.leader(e), q = by !== null && c.pos.get(by), d = q ? Math.hypot(q.x - p.x, q.z - p.z) : 0; if (q) { m.yaw = Math.atan2(q.x - p.x, q.z - p.z); m.look = undefined; if (m.k.alt) m.ty = q.y + m.k.alt[0]; } else if (status.stops(e, 'think') === 'stunned') return;
      m.sp = d > .6 && !status.has(e, 'stunned') ? status.table[status.stops(e, 'think')].leads || 0 : 0; cr.state = m.sp ? ST.move : ST.idle;
    }
    function move(e, m, p, cr, dt) {
      if (m.k.sky) { const v = c.vel.get(e), sp = m.dead ? 0 : m.sp, d = Math.atan2(Math.sin(m.yaw - cr.yaw), Math.cos(m.yaw - cr.yaw)); cr.yaw += Math.max(-.16 * dt, Math.min(.16 * dt, d)); v.x += (Math.sin(cr.yaw) * sp - v.x) * Math.min(1, dt * .8); v.z += (Math.cos(cr.yaw) * sp - v.z) * Math.min(1, dt * .8); v.y += ((m.dead ? -6 : Math.max(-1.1, Math.min(1.5, (m.ty - p.y) * .12)) + Math.sin(m.age * .5) * .3) - v.y) * Math.min(1, dt); p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt; return; }
      if (status.has(e, 'stunned') || m.dead) {   // knocked back: no steering, only momentum and gravity
        const v = c.vel.get(e); if (['fly', 'swim', 'float'].includes(m.k.move) && !m.dead) { v.x *= 1 - 3 * dt; v.y *= 1 - 3 * dt; v.z *= 1 - 3 * dt; } else { v.y -= 20 * dt; if (m.was) { v.x *= Math.max(0, 1 - 7 * dt); v.z *= Math.max(0, 1 - 7 * dt); } } m.ground = false; const vy = v.y; step(p, m, v, dt); m.was = m.ground; if (m.ground && !m.dead) harm.fell(e, -vy); return;
      }
      if (m.drive && status.leader(e) === null) return m.drive(dt);   // its own mind moves the body (mermaids: out of the water and onto a rock)
      const k = m.k, v = c.vel.get(e), fx = Math.sin(m.yaw), fz = Math.cos(m.yaw), sp = (cr.state === ST.flee ? k.run : [ST.move, ST.follow, ST.hunt].includes(cr.state) ? m.sp : 0) * status.slow(e);
      if (k.move === 'swim' || k.move === 'fly' || k.move === 'float') {
        const kk = Math.min(1, dt * (k.move === 'float' ? 1.2 : 3)); v.x += (fx * sp - v.x) * kk; v.z += (fz * sp - v.z) * kk;
        if (k.move === 'float') { wind.at(p.x, p.y, p.z, air); v.x += air.x * .06 * kk; v.z += air.z * .06 * kk; }
        const perched = k.perch && sp === 0 && Math.abs(p.y - m.ty) < .3 && solid(p.x, p.y - .1, p.z); let vy = perched ? 0 : Math.max(-3, Math.min(3, (m.ty - p.y) * 1.4)); if (k.move === 'float' || (k.move === 'fly' && !perched)) vy += Math.sin(m.age * 2.1 + e) * .35;
        if (k.move === 'swim' && !water(p.x, p.y + k.h + vy * dt + .1, p.z)) vy = Math.min(vy, -.4);
        v.y += (vy - v.y) * Math.min(1, dt * 4); if (k.move === 'swim' && !water(p.x, p.y, p.z)) v.y -= 14 * dt;
        const x0 = p.x, z0 = p.z; if (k.move === 'swim') { current.at(p.x, p.y, p.z, air); v.x += air.x * .3 * kk; v.z += air.z * .3 * kk; }   // fish mostly hold their place
        if (step(p, m, v, dt)) { m.yaw += rnd(1.2, 2.4); if (k.alt) m.ty += 1.2; }
        if (k.move === 'swim' && water(x0, p.y, z0) && !water(p.x, p.y, p.z)) { p.x = x0; p.z = z0; m.yaw += Math.PI * rnd(.7, 1.3); }
      } else {
        const wet = water(p.x, p.y + (k.wades || .2), p.z); m.ground = false; if (m.lift !== undefined) v.y += (m.lift - v.y) * Math.min(1, dt * 2.5); else v.y -= (wet ? 6 : 20) * dt; if (wet) v.y = Math.min(2, v.y + 14 * dt);
        const onG = m.was, hop = k.move === 'hop'; let want = sp;
        if (sp > 0 && onG && !wet && !m.sure) {   // look ahead (m.sure: its own mind has done that): no jumping off cliffs, no walking into water unless it swims
          const ax = p.x + fx * (k.w + .7), az = p.z + fz * (k.w + .7), g = floorAt(ax, p.y + 1.2, az, 6);
          if (g < 0 || p.y - g > (cr.state === ST.flee ? 5 : 2.2) || (!k.swims && water(ax, g - 1, az))) { m.yaw += rnd(1.5, 2.8) * (e & 1 ? 1 : -1); want = 0; }
        }
        if (hop && !wet) { if (onG) { m.hop = (m.hop || 0) - dt; want = 0; v.x *= .6; v.z *= .6; if (sp > 0 && m.hop <= 0) { m.hop = rnd(.12, .45) * (cr.state === ST.flee ? .3 : 1); v.y = cr.state === ST.flee ? 6 : 4.6; v.x = fx * sp * 1.5; v.z = fz * sp * 1.5; } } }
        else { const kk = Math.min(1, dt * (m.lift === undefined ? 9 : 1.4)); if (wet) current.at(p.x, p.y + .2, p.z, air); else air.x = air.z = 0; v.x += (fx * want + air.x * .8 - v.x) * kk; v.z += (fz * want + air.z * .8 - v.z) * kk; }
        const fell = v.y, blocked = step(p, m, v, dt); if (m.ground && !wet) harm.fell(e, -fell);
        if (blocked && (onG || wet) && k.climbs && sp > 0) { const x0 = p.x, y0 = p.y, z0 = p.z; let up = false; for (const h of wet ? [.55, 1.05, 2.05, 3.05, 4.05] : [.55, 1.05, 2.05, 3.05]) if (!physics.overlaps(p.x - k.w, y0 + h, p.z - k.w, p.x + k.w, y0 + h + k.h, p.z + k.w)) { p.y = y0 + h; v.x = fx * want; v.z = fz * want; const vy = v.y; v.y = 0; step(p, m, v, dt); v.y = vy; if (Math.hypot(p.x - x0, p.z - z0) > want * dt * .5) { up = true; m.ground = true; break; } Object.assign(p, { x: x0, y: y0, z: z0 }); } if (!up) m.bump = .3; } else if (blocked && (onG || wet) && sp > 0) { const X = p.x + fx * (k.w + .4), Z = p.z + fz * (k.w + .4), up = h => !solid(X, p.y + h, Z) && !solid(X, p.y + h + 1, Z) && !solid(p.x, p.y + h + 1, p.z); if (up(1.3) || !k.vaults && !solid(X, p.y + 1.3, Z)) v.y = k.jump || 7.2; else if (k.vaults && up(2.3)) v.y = 9.9; else if (m.sure) m.bump = .3; else m.yaw += rnd(1, 2.4) * (e & 1 ? 1 : -1); }
        if (!wet && v.y < 1 && carry.under(p.x, p.y, p.z, belt) && (onG || belt.slope)) {   // a belt takes it along, up its slope too
          const { x, z, slope } = belt, was = m.ground; if (slope && carry.under(p.x + x * dt, p.y, p.z + z * dt, belt)) p.y = Math.max(p.y, belt.top + Math.min(.5, k.w) + .07); step(p, m, { x, y: 0, z }, dt); m.ground = was;
        }
        m.was = m.ground;
      }
      const to = m.look ?? m.yaw; cr.yaw += Math.atan2(Math.sin(to - cr.yaw), Math.cos(to - cr.yaw)) * Math.min(1, dt * (k.turn || 7));   // m.look: it faces somewhere else than it walks
    }
    players.onInteract((s, e) => {
      const m = mind.get(e), p = c.pos.get(e), q = sessions.pos(s); if (!m || !p || Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) > 7) return false;
      const cr = c.critter.get(e); if (m.hp <= 0 || cr.state === ST.hunt || cr.state === ST.wind || m.k.sky) return true; if (m.own) { events.emit('critterPet', e, s); return true; } cr.state = ST.happy; m.t = 2.2; m.sp = 0;
      if (m.k.food && use.feed(s)) { m.friend = s; m.friendT = 150; s.say(`The ${m.k.label.toLowerCase()} likes you: it follows you now`); }
      effects.play('hearts', e); return true;
    });
    // ---- kinds of mobs as things of commands (server/services/Commands.js): /goblin makes one, /list goblin, /tp goblin, /kill goblin 20
    const listed = (s, ok) => { const p = sessions.pos(s), out = []; for (const [e, m] of mind) { const q = c.pos.get(e); if (q && !m.dead && ok(m)) out.push({ e, x: q.x, y: q.y, z: q.z, d: Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z), label: m.k.label || m.k.name, beside: m.k.w + 1, w: m.k.w, h: m.k.h, swims: m.k.move === 'swim' }); } return out.sort((a, b) => a.d - b.d); };
    for (const k of K) commands.thing(k.name, { kind: 'mob', list: s => listed(s, m => m.k === k), make(s, i, words) { if (words.length) throw new Error(`I do not know "${words[0]}" for a ${k.name}`); const p = sessions.pos(s), v = c.avatar.get(s.e).yaw, side = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (k.w * 2 + .5); add(k.name, p.x + Math.sin(v) * (2.5 + k.w) + Math.cos(v) * side, p.y + .5, p.z + Math.cos(v) * (2.5 + k.w) - Math.sin(v) * side); } });
    commands.thing('mobs', { kind: 'mob', many: true, list: s => listed(s, () => true), hidden: true });
    for (const n of commands.names('mob')) { const t = commands.things.get(n); t.spawn = (s, words) => { const n = words.find(w => /^\d+$/.test(w)), rest = words.filter(w => w !== n), many = n === undefined ? 1 : Math.max(1, Math.min(20, +n)), was = new Set(mind.keys()); let text; for (let i = 0; i < many; i++) text = t.make(s, i, rest); return { text: many > 1 || !text ? `${many} x ${t.label}` : text, list: commands.things.get('mobs').list(s).filter(q => !was.has(q.e)) }; }; }
    const within = (l, r) => r === undefined ? l : l.filter(q => q.d <= r), count = commands.count = l => { const n = {}; for (const q of l) n[q.label] = (n[q.label] || 0) + 1; return Object.entries(n).map(([k, v]) => k === 'You' ? 'You' : `${v} ${k}`).join(', ') || 'none'; };
    commands.register('spawn', { usage: '/spawn mob [how many] [options]', help: 'makes mobs in front of you. The name is enough: /goblin 3. Alone: the names of all mobs', op: true, args: ['thing?', 'number?', 'rest'], run(s, [t, many, words]) { if (many !== undefined) words = [String(Math.round(many)), ...words]; if (!t && !words.length) return commands.names('mob').join(', '); if (!t) throw new Error(`I do not know "${words[0]}". /spawn lists the mobs`); if (!t.spawn) throw new Error(`${t.label} cannot be made`); return t.spawn(s, words); } });
    commands.register('list', { usage: '/list mobs [radius]', help: 'which ones there are and where, the nearest first: /list goblin, /list mobs (all kinds). Sends them on, too: /list goblin /go me', op: true, args: ['mobs', 'number?'], run(s, [l, r]) { l = within(l, r); return { list: l, text: count(l) + l.slice(0, 12).map(q => `\n${q.label} at ${Math.floor(q.x)} ${Math.floor(q.y)} ${Math.floor(q.z)}, ${Math.round(q.d)} blocks away`).join('') + (l.length > 12 ? `\nand ${l.length - 12} more` : '') }; } });
    commands.register('kill', { usage: '/kill mobs [radius]', help: 'kills them: /kill goblin, /kill goblin 20 (within 20 blocks), /kill goblin.nearest, /kill mobs-troll (all but trolls)', op: true, args: ['mobs', 'number?'], run(s, [l, r]) { l = within(l, r); for (const q of l) if (q.player) harm.hurt(q.player.e, 99, { kind: 'command' }); else if (harm.hurt(q.e, 1e6, { kind: 'command' }) <= 0 || !mind.get(q.e)?.dead) entities.remove(q.e); return `Killed: ${count(l)}`; } });
    commands.register('clear', { usage: '/clear [mobs] [radius]', help: 'takes them away without a trace; alone: all of them', op: true, args: ['mobs?', 'number?'], run(s, [l, r]) { l = within(l || commands.things.get('mobs').list(s), r); l = l.filter(q => !q.player); for (const q of l) entities.remove(q.e); return `Removed: ${count(l)}`; } });
    const api = {   step, // cover(a, b): is something in the way of a blow from a to b? (game/mimes: glass)
      add, count: () => mind.size,
      /** puts one somewhere else at once, however far; for a moment it is not forgotten there although nobody has arrived yet. Event 'mobPlaced' (e, pos): minds forget where they lived */
      place(e, x, y, z) { const m = mind.get(e), p = c.pos.get(e), v = c.vel.get(e); if (!m || !p) return; Object.assign(p, { x, y, z }); v.x = v.y = v.z = 0; m.ty = m.k.alt ? y + m.k.alt[0] : y; m.keep = 6; m.sp = 0; m.was = false; const cr = c.critter.get(e); if (cr.state !== ST.dead) cr.state = ST.idle; events.emit('mobPlaced', e, p); }, all: mind, kindOf: e => mind.get(e)?.k,
      update(dt) {
        frame++; const n = [...sessions].length;
        if ((spawnT += dt) > .4 && n) { spawnT = 0; if (mind.size < Math.min(cfg.max, cfg.perPlayer * n)) for (const s of sessions) trySpawn(s); }
        if ((whaleT -= dt) <= 0 && n) { whaleT = 14; for (const s of sessions) if (terrain.biomeAt) whales(s); }
        arrows(); for (const s of sessions) if (s.turn > 0) s.turn -= dt;
        for (const [e, m] of mind) {
          const p = c.pos.get(e), cr = c.critter.get(e); if (!p || !cr) continue; m.age = (m.age || 0) + dt;
          if (m.dead) { if ((m.dead -= dt) <= 0) { effects.play(m.k.sky ? 'puff.huge' : 'puff', e); entities.remove(e); continue; } move(e, m, p, cr, dt); continue; }
          if (m.keep > 0) { m.keep -= dt; m.away = 0; if (!world.isLoaded(p.x, p.z)) continue; } else if (!m.k.sky && !world.isLoaded(p.x, p.z)) { entities.remove(e); continue; }
          if (m.own) { /* game/goblins moves it by its own mind */ } else if (cr.state === ST.wind && (m.wind -= dt) <= 0 && !status.has(e, 'stunned')) strike(e, m, p, cr); else if (cr.state === ST.wind && status.has(e, 'stunned')) cr.state = ST.hunt;
          if ((m.think -= dt) <= 0) { m.dt = .25; m.think += .25; if (m.own || status.stops(e, 'think') && !status.has(e, 'stunned')) { const near = sessions.nearest(p.x, p.y, p.z), q = near && sessions.pos(near.session); m.away = q ? Math.hypot(q.x - p.x, q.z - p.z) : 999; } else if (cr.state === ST.flee || cr.state === ST.happy) { m.t -= .25; if (m.t <= 0) { cr.state = ST.idle; m.t = rnd(.5, 2); m.sp = 0; } const near = sessions.nearest(p.x, p.y, p.z), q = near && sessions.pos(near.session); m.away = q ? Math.hypot(q.x - p.x, q.z - p.z) : 999; } else think(e, m, p, cr); if (!(m.keep > 0) && m.away > (m.k.far || 95) || p.y < -5) { entities.remove(e); continue; } }
          if (status.stops(e, 'think')) led(e, m, p, cr);
          if (m.away > 48 && (frame + e) % 3) continue;                       // far ones move in bigger, rarer steps
          move(e, m, p, cr, m.away > 48 ? Math.min(.1, dt * 3) : dt);
        }
        void registry;
      },
    };
    return api;
  },
};
export default { systems: [critters, minds] };
