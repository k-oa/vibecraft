// Goblin minds (server). Bodies, health and being pushed around belong to game/critters; every goblin animal is adopted here (m.own) and
// decides 20 times a second what its body does:
//   idle   a job at a time, alone (sit, eat, sleep, stroll, whittle, juggle, fish, patrol, shoot at the straw man, show off...), in pairs
//          (chat, arm wrestling, sparring, pranks) or all together (dances with a drummer, stories by the fire, ball games)
//   alert  has seen somebody: a hop, a '!' and everybody near is told
//   more   gifts, mercy, comfort, and what they do about trolls: bonds.js
//   fight  with what it holds (WEAPONS in shared.js). Bare hands: the weapon stash or a dropped weapon if there is one, else pebbles from far
//          away and fists close by. Some light their weapon at the fire first.   flee  the last one standing may lose heart
// What they hold follows the same chemistry as everything else: wood catches fire from flames, embers and burning goblins, burns down,
// goes out in water and rain and sets fire to what it hits; food roasts; a shock makes everybody drop everything, metal draws it. What is wet, burning or
// live is decided by game/chemistry, fire and electricity; here is only what a goblin does about it.
// Camps (landmark goblin_camp, shared/worldgen/goblincamp.js) keep their people and the stash while nobody is there.
import { ACT, BARE, SPEAR, BOW, CLUB, TORCH, ROD, STICK, LEG, PAN, STOWED, LIT, DONE, WEAPONS, kind, gest, S, TALK, isFemale } from './shared.js';
import { GESTURES } from '../../client/anim/clips/gestures.js';
import { GOBLIN } from '../critters/path.js';
import { rnd, chance, pick, wrap, dist } from '../critters/minds.js';
import { bonds } from './bonds.js';
import { PLANS, bed } from '../../shared/worldgen/goblincamp.js';
import { ST } from '../critters/states.js';
import { HEAT } from '../../shared/registry/BlockRegistry.js';
const LOSE = 34, NEAR = 3.1, BACK = 5.6, FAR = 9.5, STASH = 28;
const COMMON = [[SPEAR, 5], [CLUB, 4], [BOW, 4], [TORCH, 2.5], [STICK, 3], [ROD, 2], [LEG, 2.5], [PAN, 2]];

const goblins = {
  name: 'goblins', order: 57, deps: ['ecs', 'entities', 'events', 'sessions', 'terrain', 'world', 'registry', 'materials', 'physics', 'system:critters', 'system:players', 'system:survival', 'system:harm', 'system:use', 'system:minds', 'system:effects', 'system:time', 'system:fire', 'system:weather', 'system:matter', 'system:status', 'system:relations', 'system:spawner', 'system:senses', 'commands'],
  create({ ecs, entities, events, sessions, terrain, world, registry, materials, physics, 'system:critters': crit, 'system:players': players, 'system:survival': survival, 'system:harm': harm, 'system:use': use, 'system:minds': minds, 'system:effects': effects, 'system:time': time, 'system:fire': fire, 'system:weather': weather, 'system:matter': matter, 'system:status': status, 'system:relations': rel, 'system:spawner': spawner, 'system:senses': senses, commands }) {
    const c = ecs.c, mind = new Map(), camps = new Map(), MADE = WEAPONS.map(w => w.material ? materials.props(w) : null);
    const weighted = l => { let r = Math.random() * l.reduce((n, x) => n + x[1], 0); for (const [k, w] of l) if ((r -= w) <= 0) return k; return l[0][0]; };
    const night = () => time.night(), raining = p => weather.state.fallAt(p.x, p.y, p.z) > .25 && ['rain', 'snow'].includes(weather.state.local(p.x, p.y, p.z));
    const P_ = k => PLANS[k && k.plan || 0];   // the plan of a camp
    let campT = 0, chemT = 0, now = 0;
    // ---- camps
    function camp(L, key, rule) {
      const n = spawner.people(rule), items = new Uint8Array(WEAPONS.length); for (let i = 0; i < 4 + Math.random() * 2; i++) items[weighted(COMMON)]++;
      const k = { key, plan: L.vi || 0, x: L.x, y: L.h + 1, z: L.z, size: n, pop: n, grow: rule.again, items, stash: null, people: new Set(), party: rnd(12, 40), ball: null, shore: undefined }; camps.set(key, k); return k;
    }
    const at = (k, x, z) => { const X = k.x + x, Z = k.z + z; for (let y = k.y + 4; y > k.y - 6; y--) if (physics.solidCell(Math.floor(X), y - 1, Math.floor(Z)) && !physics.solidCell(Math.floor(X), y, Math.floor(Z)) && !physics.solidCell(Math.floor(X), y + 1, Math.floor(Z))) return { x: X, y, z: Z }; return { x: X, y: k.y, z: Z }; };
    /* there is a camp near a player: spawn.json (homes) */
    spawner.kind('goblin', { home(L, key, rule, { d, dt }) { const k = camps.get(key) || camp(L, key, rule); settle(k); if (d > 44 && k.pop < k.size && (k.grow -= dt) < 0) { k.pop++; k.grow = rule.again; } } });
    function settle(k) {
      if (k.stash === null || !c.stash.has(k.stash)) k.stash = entities.spawn('goblin_stash', at(k, .5, .5), { components: { stash: { items: Uint8Array.from(k.items), plan: k.plan || 0 }, transient: {} } });
      if (k.ball === null || !c.prefab.has(k.ball)) { const q = at(k, ...P_(k).field); q.y += .4; k.ball = entities.spawn('goblin_ball', q, { components: { transient: {} } }); }
      for (const e of k.people) if (!c.goblin.has(e)) k.people.delete(e);
      while (k.people.size < k.pop) { const a = Math.random() * 6.283, r = rnd(3, 9), q = at(k, .5 + Math.cos(a) * r, .5 + Math.sin(a) * r), e = crit.add('goblin', q.x, q.y, q.z); if (e === null) break; adopt(e, k, chance(.45) ? fresh(weighted(COMMON)) : BARE); }
      if (k.shore === undefined) k.shore = shore(k);
    }
    /** a dry place next to water near the camp, for fishing: {x, z, yaw} or null */
    function shore(k) { for (let r = 6; r <= 24; r += 2) for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, x = Math.floor(k.x + Math.cos(a) * r), z = Math.floor(k.z + Math.sin(a) * r); if (!world.isLoaded(x, z)) continue; for (let y = k.y + 2; y > k.y - 4; y--) if (world.liquid(x, y, z) && !world.liquid(x, y + 1, z)) { for (let b = r - 1; b > 3; b--) { const X = k.x + Math.cos(a) * b, Z = k.z + Math.sin(a) * b, g = floorOf(X, y + 2, Z); if (g > 0 && !world.liquid(Math.floor(X), Math.floor(g), Math.floor(Z)) && Math.abs(g - y) < 3) return { x: X, z: Z, yaw: Math.atan2(Math.cos(a), Math.sin(a)) }; } return null; } } return null; }
    const floorOf = (x, y, z) => { for (let h = Math.floor(y); h > y - 6; h--) if (physics.solidCell(Math.floor(x), h, Math.floor(z))) return h + 1; return -1; };
    const fresh = w => w === TORCH ? TORCH | LIT : w;
    // ---- goblins
    function adopt(e, k, weapon) {
      const m = crit.all.get(e); m.own = m.sure = true; m.camp = k; const look = Math.floor(Math.random() * 0x7fffffff) * 2 + (chance(.5) ? 1 : 0);
      c.goblin.set(e, { look: look >>> 0, weapon, act: 0, say: 0 }); const p = c.pos.get(e);
      const g = { e, m, camp: k, mode: 'idle', job: null, do: null, sayT: 0, lost: 0, cool: rnd(.2, 1.4), bump: 0, side: chance(.5) ? 1 : -1, home: { x: p.x, z: p.z }, notice: rnd(0, .5), female: isFemale(look), greet: rnd(2, 9), litT: 99, zap: 0, brave: Math.random(), clumsy: chance(.08) }; mind.set(e, g); if (k) { k.people.add(e); rel.join(e, 'camp:' + k.key); } hold(g, weapon); return g;
    }
    const G_ = g => c.goblin.get(g.e);
    /** change what it holds */
    function hold(g, w) { const G = G_(g); if (G.weapon !== w) G.weapon = w; const W = WEAPONS[kind(w)]; g.m.deflect = kind(w) === PAN; if (w & LIT && !(g.was & LIT)) g.litT = W.burns * rnd(.8, 1.2); g.was = w; }
    matter.wears(e => { const G = c.goblin.get(e); return G && kind(G.weapon) ? [MADE[kind(G.weapon)]] : null; });
    events.on('mobPlaced', (e, p) => { const g = mind.get(e); if (!g) return; const k = g.camp; if (k && Math.hypot(p.x - k.x, p.z - k.z) > 40) { k.people.delete(e); k.pop = Math.max(0, k.pop - 1); g.camp = g.m.camp = null; } g.home = { x: p.x, z: p.z }; g.nav = g.job = g.do = g.want = null; if (g.mode === 'idle') act(g, 0); });   // taken far from its camp it lives there now
    ecs.onRemove('goblin', e => { const g = mind.get(e); if (g && g.camp) g.camp.people.delete(e); mind.delete(e); });
    events.on('critterDied', (e, k, p, by) => {
      const g = mind.get(e), G = c.goblin.get(e); if (!G) return; if (kind(G.weapon)) { drop(c.pos.get(e), G.weapon); G.weapon = 0; } G.act = 0; G.say = 0; if (g && g.camp) { g.camp.pop = Math.max(0, g.camp.pop - 1); g.camp.people.delete(e); }
      // the others see it: some cry out, the last one may run for its life
      const near = [...mind.values()].filter(o => o !== g && !o.m.dead && dist(c.pos.get(o.e), p) < 13); for (const o of near) if (chance(.5)) { say(o, chance(.5) ? S.skull : S.tear, 1.5); if (!o.do && o.mode === 'fight' && chance(.6)) play(o, 'flinch'); }
      if (near.length === 1 && by && near[0].mode === 'fight' && near[0].brave >= .6 && B.yields(near[0], by)) return; if (near.length === 1 && by && near[0].brave < .6 && near[0].mode === 'fight') { near[0].mode = 'flee'; near[0].fleeT = 9; near[0].do = null; say(near[0], S.tear, 3); }
    });
    events.on('critterHurt', (e, by, opt) => { const g = mind.get(e); if (!g) return; if (opt && opt.kind === 'shock') return; g.do = null; g.cool = Math.max(g.cool, .5); if (g.mode === 'troll') { g.back = .8; return; } B.struck(g, by); if (g.mode === 'flee' && g.target === by && g.yieldT <= 0) { g.yieldT = 1; return; } if (by && survival.on && g.m.hp > 0 && g.m.hp < g.m.k.hp * .4 && g.mode === 'fight' && B.yields(g, by)) return; if (by && survival.on) { rouse(g, by); panic(g, by); } else if (g.mode === 'idle') g.job = null; });
    /** badly hurt: a bit less than half of them lose heart, drop what they carry and run, calling the others */
    function panic(g, s) {
      const m = g.m; if (g.brave > .45 || m.hp <= 0 || m.hp > m.k.hp * .38) return; const first = g.mode !== 'flee'; g.mode = 'flee'; g.fleeT = rnd(8, 13); g.scared = 35; g.do = null; g.job = null; g.target = s; if (!first) return;
      say(g, S.tear, 2.6); const G = G_(g), p = c.pos.get(g.e); if (kind(G.weapon) && chance(.6)) { drop(p, G.weapon); hold(g, BARE); g.lootT = 12; } for (const o of mind.values()) if (o !== g && o.mode === 'idle' && !o.m.dead && dist(c.pos.get(o.e), p) < 20) { o.hear = rnd(.2, .8); o.hearOf = s; }
    }
    // a shock: rigid, and whatever was in the hands falls down
    events.on('critterShocked', (e, by) => { const g = mind.get(e), G = c.goblin.get(e); if (!g || !G) return; if (kind(G.weapon)) { drop(c.pos.get(e), G.weapon); hold(g, BARE); } g.do = null; g.job = null; g.zap = 1.2; say(g, S.bolt, 1.4); g.lootT = 1.6; if (by && survival.on) rouse(g, by); });
    events.on('critterPet', (e, s) => { const g = mind.get(e); if (!g || B.pet(g, s) || g.mode !== 'idle') return; g.job = null; face(g, sessions.pos(s)); play(g, pick(['joy', 'laugh', 'hum', 'spinaround', 'flex'])); say(g, S.heart, 2.2); g.fan = { s, t: 14 }; effects.play('hearts', e); });
    // thunder and explosions: everybody ducks
    for (const ev of ['lightning', 'explosion']) events.on(ev, (x, y, z) => { for (const g of mind.values()) { const p = c.pos.get(g.e); if (p && g.mode === 'idle' && Math.hypot(p.x - x, p.z - z) < (ev === 'lightning' ? 30 : 22)) { g.job = null; g.do = null; play(g, 'cower', rnd(1.2, 2.6)); say(g, S.alert, 1.2); } } });
    // somebody was knocked out: they celebrate
    events.on('fainted', (s, k) => { if (harm.kinds[k].cause !== harm.kinds.blow.cause) return;   /* knocked out, by whomever: they cheer */ const q = sessions.pos(s); let n = 0; for (const g of mind.values()) { const p = c.pos.get(g.e); if (!p || g.m.dead || dist(p, q) > 16) continue; calm(g); g.notice = 12; g.job = null; play(g, ['joy', 'flex', 'cartwheel', 'laugh', 'spinaround', 'taunt'][n++ % 6]); g.next = ['laugh', 'joy', 'clap'][n % 3]; say(g, pick([S.star, S.laugh, S.music, S.thumb]), 2.4); } });
    /** a weapon falls to the ground: made of what it is made of, still burning if it was */
    function drop(p, w) { const e = entities.spawn('goblin_loot', { x: p.x, y: p.y + .8, z: p.z }, { vel: { x: rnd(-2, 2), y: 3.5, z: rnd(-2, 2) }, matter: { props: MADE[kind(w)] }, components: { loot: { k: w & ~(STOWED | LIT) }, transient: {} } }); if (w & LIT) fire.igniteBody(e); return e; }
    function say(g, what, t) { const G = G_(g); G.say = what; g.sayT = t; }
    const act = (g, a) => { const G = G_(g); if (G.act !== a) G.act = a; }, face = (g, q) => { const p = c.pos.get(g.e); if (q && p) g.m.yaw = Math.atan2(q.x - p.x, q.z - p.z); };
    /** play a gesture once (or for t seconds) */
    function play(g, name, t = GESTURES[name].dur, more = {}) { g.do = { k: 'play', name, t: 0, d: t, ...more }; g.m.sp = 0; act(g, gest(name)); }
    /** somebody is seen: this one turns on them, the others hear of it a moment later */
    function rouse(g, s, quiet) {
      if (g.mode !== 'idle') { if (g.mode !== 'flee') { g.target = s; g.lost = 0; } return; } g.mode = 'alert'; g.target = s; g.lost = 0; g.job = null; g.next = null; g.heat = undefined; g.do = { k: 'alert', t: 0, d: quiet ? rnd(.35, .8) : .5 }; say(g, S.alert, 1.1); effects.play('startled', g.e);
      const p = c.pos.get(g.e); if (!quiet) for (const o of mind.values()) if (o !== g && o.mode === 'idle') { const q = c.pos.get(o.e); if (q && dist(q, p) < 18) { o.hear = rnd(.15, .7); o.hearOf = s; } }
    }
    // ---- getting about: straight on where that is possible, else along a way that was searched for (system:minds legs, with a goblin's measures). Two searches a tick are
    // enough for everybody. Where there is no way at all they say so (g.noway, seconds) and do something else instead of pushing against a wall.
    let home = null; const hot = (x, y, z) => { if (home) { const a = x - home.x - P_(home).fire[0], b = z - home.z - P_(home).fire[1]; if (a * a + b * b < 3.2) return 6; } return burnsAt(x + .5, y, z + .5) ? 6 : 0; };
    const legs = minds.legs(GOBLIN, { avoid: hot, searches: 2 }), walker = legs.walker;
    /** the ground at x, z nearest to the height y */
    function groundAt(x, z, y) { const X = Math.floor(x), Z = Math.floor(z), b = Math.floor(y + .1); for (let i = 0; i < 9; i++) for (const h of [b - i, b + i]) if (physics.solidCell(X, h - 1, Z) && !physics.solidCell(X, h, Z)) return h; return y; }
    function go(g, p, tx, tz, sp, dt, near = .45, ty = null) {
      const m = g.m, d = Math.hypot(tx - p.x, tz - p.z); if (d < near) { m.sp = 0; return true; } const cr = c.critter.get(g.e); cr.state = sp > 2.4 && g.mode !== 'idle' ? ST.hunt : ST.move; m.sp = Math.min(sp, Math.max(.8, d * 4)); m.bump = 0;
      if (legs.aside(g, dt)) return false;
      if (sp > 3 && d > 5 && chance(dt * .035)) { play(g, 'trip', 1.9, { slide: 3 }); say(g, S.swirl, 1.6); return false; }   // too fast for short legs
      home = g.camp; const q = legs.way(g, p, { x: tx, y: ty ?? groundAt(tx, tz, p.y), z: tz }, near, dt); if (!q) { m.sp = 0; cr.state = g.mode === 'idle' ? ST.idle : ST.hunt; m.yaw = Math.atan2(tx - p.x, tz - p.z); g.noway = Math.max(g.noway || 0, 1.5); return false; }
      m.yaw = Math.atan2(q.x - p.x, q.z - p.z); g.onWay = g.nav && !g.nav.direct ? now : 0; if (legs.jammed(g, p, dt)) g.noway = 2; return false;
    }
    /** walks roughly that way (round somebody, away from somebody), wherever there is ground to walk on; stands still where there is none */
    function drift(g, p, yaw, sp, dt) {
      const m = g.m; if ((g.feelT = (g.feelT || 0) - dt) <= 0) { g.feelT = .15; home = g.camp; g.off = null; for (const o of [0, .45, -.45, .9, -.9, 1.4, -1.4, 2, -2]) { const a = yaw + o * g.side; if (walker.straight(p, { x: p.x + Math.sin(a) * 1.3, y: p.y, z: p.z + Math.cos(a) * 1.3 })) { g.off = o * g.side; break; } } if (g.off !== null && Math.abs(g.off) > .8 && now > (g.turned || 0)) { g.side = -g.side; g.turned = now + 1.2; } }
      m.bump = 0; if (g.off === null || g.off === undefined) { m.sp = 0; return false; } m.yaw = yaw + g.off; m.sp = sp; return true;
    }
    // ---- room for everybody
    const fixed = o => o.job && o.job.there && (o.job.slot || o.job.sit || o.job.k === 'sleep');   // sits, lies or stands where it has to
    /** nobody stands there or is on the way there */
    function clear(g, x, z, r = 1.5) { for (const o of mind.values()) { if (o === g || o.m.dead) continue; const q = c.pos.get(o.e); if (q && Math.hypot(q.x - x, q.z - z) < r) return false; if (o.mode === 'idle' && o.job && o.job.x !== undefined && Math.hypot(o.job.x - x, o.job.z - z) < r) return false; } return true; }
    const spare = (g, make, r) => { let q = make(); for (let i = 0; i < 8 && !clear(g, q.x, q.z, r); i++) q = make(); return q; };
    /** those who come too close shuffle apart; who sits or sleeps stays, the other makes way */
    function apart(g, p, dt) {
      if (fixed(g)) return; let ax = 0, az = 0; const R = g.mode === 'idle' ? 1.05 : .85;
      for (const o of mind.values()) { if (o === g || o.m.dead) continue; const q = c.pos.get(o.e); if (!q || Math.abs(q.y - p.y) > 1.6) continue; let dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz); if (d >= R) continue; if (d < .05) { dx = Math.sin(g.e * 2.4); dz = Math.cos(g.e * 2.4); d = 1; ax += dx; az += dz; continue; } const k = (1 - d / R) * (fixed(o) ? 2 : 1.2); ax += dx / d * k; az += dz / d * k; }
      if (g.camp) { const dx = p.x - g.camp.x - P_(g.camp).fire[0] - .5, dz = p.z - g.camp.z - P_(g.camp).fire[1] - .5, d = Math.hypot(dx, dz) || 1; if (d < 1.9) { ax += dx / d * (1.9 - d) * 1.6; az += dz / d * (1.9 - d) * 1.6; } }
      const l = Math.hypot(ax, az); if (l < .04) return; const v = c.vel.get(g.e), k = Math.min(1, 1.4 / l) * 17 * dt; v.x += ax * k; v.z += az * k;
    }
    // ---- fire is hot. All but the clumsiest look where they walk.
    const burnsAt = (x, y, z) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); for (let h = -1; h <= 1; h++) if (matter.at('fire', X, Y + h, Z) >= HEAT.EMBERS && (h < 0 || !registry.hot[world.id(X, Y + h, Z)])) return true; const b = matter.grids.at(x, y + .3, z); return !!b && !!matter.grids.get(b.e, 'fire', b.k); };
    const risky = (x, y, z, me) => { for (const [i, j] of [[0, 0], [.8, 0], [-.8, 0], [0, .8], [0, -.8], [.55, .55], [-.55, .55], [.55, -.55], [-.55, -.55]]) if (burnsAt(x + i, y, z + j)) return true; for (const e of c.burning.keys()) { if (e === me) continue; const q = c.pos.get(e); if (q && Math.hypot(q.x - x, q.z - z) < .8 && Math.abs(q.y - y) < 1.5) return true; } return false; };
    function wary(g, p, cr, dt) {
      if (g.clumsy) return; const m = g.m, fighting = g.mode === 'fight';
      if ((g.heatT = (g.heatT || 0) - dt) <= 0) {   // too close? which way is out?
        g.heatT = .1; g.out = null; if (risky(p.x, p.y, p.z, g.e)) { let best = null, bs = -1; for (let i = 0; i < 12; i++) { const a = i * .5236 + g.e, s = (risky(p.x + Math.sin(a) * 1.2, p.y, p.z + Math.cos(a) * 1.2, g.e) ? 0 : 2) + (risky(p.x + Math.sin(a) * 2.4, p.y, p.z + Math.cos(a) * 2.4, g.e) ? 0 : 1); if (s > bs) { bs = s; best = a; } } g.out = best; }
      }
      if (g.out !== null && g.out !== undefined) { if (g.mode === 'idle') { if (g.job && g.job.there) g.job = null; g.do = null; act(g, 0); if (!(g.ouch > 0)) { g.ouch = 6; say(g, pick([S.fire, S.alert]), 1.2); } } else if (g.do && g.do.k !== 'play') return; m.yaw = g.out; m.sp = 3.2; cr.state = fighting ? ST.hunt : ST.move; return; }
      if (![ST.move, ST.hunt, ST.flee].includes(cr.state) || !(m.sp > 0)) return;
      if (g.onWay === now) { if (burnsAt(p.x + Math.sin(m.yaw) * .7, p.y, p.z + Math.cos(m.yaw) * .7)) { m.sp = 0; g.nav = null; } return; }   // the way it follows goes round fires
      const bad = a => risky(p.x + Math.sin(a) * .9, p.y, p.z + Math.cos(a) * .9, g.e) || risky(p.x + Math.sin(a) * 1.8, p.y, p.z + Math.cos(a) * 1.8, g.e); if (!bad(m.yaw)) return;
      for (const o of [.5, .95, 1.4, 1.9]) for (const s of [g.side, -g.side]) if (!bad(m.yaw + o * s)) { g.side = s; m.yaw += o * s; return; } m.sp = 0;
    }
    // ---- idle life
    const mates = k => [...(k ? k.people : [])].map(e => mind.get(e)).filter(o => o && !o.m.dead);
    const taken = (k, slot) => mates(k).some(o => o.job && o.job.slot === slot), free = o => o.mode === 'idle' && !o.do && !o.want && (!o.job || ['stroll', 'stand', 'sit', 'solo'].includes(o.job.k));
    const spot = (k, q, more) => ({ x: k.x + q[0], z: k.z + q[1], ...more }), fireYaw = (q, k) => Math.atan2(P_(k).fire[0] + .5 - q[0], P_(k).fire[1] + .5 - q[1]);
    function seatFor(k) { const i = Math.floor(Math.random() * 6); for (let n = 0; n < 6; n++) { const b = (i + n) % 6; if (!taken(k, 'seat' + b)) return b; } return -1; }
    /** everybody who has nothing better to do joins in */
    function gathering(k, dt) {
      if ((k.party -= dt) > 0 || night() && chance(.5) || raining(k)) return; k.party = rnd(35, 80); const who = mates(k).filter(o => o.mode === 'idle' && !o.do && (!o.job || ['stroll', 'stand', 'sit', 'solo', 'eat', 'chat', 'patrol'].includes(o.job.k))).sort(() => Math.random() - .5); if (who.length < 3) { k.party = 12; return; }
      const f = [P_(k).fire[0] + .5, P_(k).fire[1] + .5], ring = (i, n, r) => { const a = i / n * 6.283; return [f[0] + Math.cos(a) * r, f[1] + Math.sin(a) * r]; }, T = rnd(16, 26), kind = pick(['dance', 'dance', 'story', 'ball', 'ball', 'workout', 'spar']);
      if (kind === 'dance') who.forEach((g, i) => { const b = i === 0 ? seatFor(k) : -1, q = b >= 0 ? P_(k).seats[b] : ring(i, who.length, 3.7); g.job = i === 0 && b >= 0 ? { k: 'solo', g: 'drum', sit: true, slot: 'seat' + b, t: T, yaw: fireYaw(q, k), ...spot(k, q), talk: S.music } : i % 4 === 3 ? { k: 'solo', g: 'clap', t: T, yaw: fireYaw(q, k), ...spot(k, ring(i, who.length, 5.2)) } : { k: 'ring', t: T, a: Math.atan2(q[1] - f[1], q[0] - f[0]), ...spot(k, q) }; });
      if (kind === 'story') { const q = ring(0, 1, 3.1), teller = who[0]; teller.job = { k: 'tell', t: T, yaw: fireYaw(q, k), ...spot(k, q), crowd: who.slice(1) }; who.slice(1, 6).forEach(g => { const b = seatFor(k); if (b < 0) return; g.job = { k: 'solo', g: null, sit: true, slot: 'seat' + b, t: T + 1.5, yaw: fireYaw(P_(k).seats[b], k), ...spot(k, P_(k).seats[b]), listen: teller }; }); }
      if (kind === 'ball' && k.ball !== null) who.slice(0, 4).forEach((g, i) => { g.job = { k: 'ball', t: T + rnd(0, 3), i }; });
      if (kind === 'workout') who.slice(0, 4).forEach((g, i) => { g.job = { k: 'solo', g: 'pushup', t: 12, yaw: Math.PI / 2, ...spot(k, [P_(k).show[0] - 2 + i * 1.7, P_(k).show[1] - .4 * (i & 1)]), then: i === 0 ? 'flex' : 'wipe' }; });
      if (kind === 'spar') { const [a, b, ...rest] = who; duel(k, a, b, T); rest.slice(0, 3).forEach((g, i) => { g.job = { k: 'solo', g: 'clap', t: T, look: a, ...spot(k, [P_(k).show[0] + 2.7, P_(k).show[1] - 1.3 + i * 1.3]) }; }); }
    }
    function duel(k, a, b, T) { const x = k.x + P_(k).show[0], z = k.z + P_(k).show[1]; a.job = { k: 'spar', t: T, with: b, x: x - .85, z, lead: true, next: 1 }; b.job = { k: 'spar', t: T + .3, with: a, x: x + .85, z }; }
    function chat(g, p, k) { let o = null; for (const x of mind.values()) if (x !== g && x.camp === k && free(x) && dist(c.pos.get(x.e), p) < 15) { o = x; break; } if (!o) return false; const t = rnd(11, 22), first = chance(.5); g.job = { k: 'chat', t, with: o, next: rnd(.4, 1), turn: first }; o.job = { k: 'chat', t: t + .2, with: g, next: rnd(1.6, 2.6), wait: true, turn: !first }; return true; }
    function newJob(g, p) {
      const k = g.camp, W = kind(G_(g).weapon); g.job = null; const solo = (n, more = {}) => { g.job = { k: 'solo', g: n, t: GESTURES[n].loop ? rnd(7, 14) : GESTURES[n].dur, ...more }; }, cold = (terrain.biomeAt ? terrain.biome(Math.floor(p.x), Math.floor(p.z)).temp : 18) < 4;
      if (g.fan && (g.fan.t -= 3) > 0) { g.job = { k: 'follow', t: 6, s: g.fan.s }; return; } g.fan = null;
      if (raining(p) && k) { let i = Math.floor(Math.random() * 9), n = 0; while (n++ < 9 && taken(k, 'dry' + i)) i = (i + 1) % 9; const t = P_(k).tents[i % 3], b = bed(P_(k), i % 3, i > 5), w = i < 3 ? -1.5 : i < 6 ? 0 : 1.5, u = i < 3 || i > 5 ? .6 : -.6; g.job = { k: 'solo', slot: 'dry' + i, g: chance(.4) ? 'rub' : 'hum', t: rnd(8, 18), ...spot(k, [t.x + .5 + t.dx * u + t.dz * w, t.z + .5 + t.dz * u + t.dx * w]), yaw: b.yaw, rush: 3.4, cover: true, talk: S.rain }; return; }
      if (!k) { if (chance(.32) && chat(g, p, k)) return; if (chance(.35)) return solo(pick(['look', 'scratch', 'itch', 'yawn', 'hum', 'kick', 'sneeze', 'stretch', 'hips', cold ? 'rub' : 'bored'])); g.job = { k: 'stroll', t: rnd(4, 9), ...spare(g, () => ({ x: g.home.x + rnd(-9, 9), z: g.home.z + rnd(-9, 9) })) }; g.home = { x: g.job.x, z: g.job.z }; return; }
      const dark = night(), guard = W && W !== LEG && W !== ROD;
      if (chance(dark ? (guard ? .3 : .62) : .045)) { const i = Math.floor(Math.random() * 6); for (let n = 0; n < 6; n++) { const b = (i + n) % 6; if (!taken(k, 'bed' + b)) { const q = bed(P_(k), b >> 1, b & 1); g.job = { k: 'sleep', slot: 'bed' + b, t: rnd(26, 70), ...spot(k, [q.x, q.z]), yaw: q.yaw }; return; } } }
      if (guard && chance(dark ? .7 : .2)) { g.job = { k: 'patrol', t: rnd(20, 40), a: Math.atan2(p.z - k.z, p.x - k.x), dir: chance(.5) ? 1 : -1 }; return; }
      if (W === BOW && chance(.35) && !taken(k, 'range')) { const q = P_(k).range; g.job = { k: 'shoot', slot: 'range', t: rnd(12, 22), ...spot(k, q), next: .8 }; return; }
      if (W === ROD && k.shore && chance(.6)) { g.job = { k: 'fish', t: rnd(18, 34), x: k.shore.x + rnd(-.6, .6), z: k.shore.z + rnd(-.6, .6), yaw: k.shore.yaw, next: rnd(5, 11) }; return; }
      const others = mates(k).filter(o => o !== g && free(o)), victim = mates(k).find(o => o !== g && o.job && o.job.there && (o.job.sit || ['sleep', 'sit'].includes(o.job.k)) && o.mode === 'idle');
      if (victim && chance(.09)) { g.job = { k: 'prank', t: 14, on: victim }; return; }
      if (others.length && chance(.1) && !taken(k, 'stump')) { const o = others[0], [x, z] = P_(k).stump, T = rnd(7, 12); g.job = { k: 'solo', g: 'wrestle', slot: 'stump', t: T, ...spot(k, [x - .55, z + .5]), yaw: Math.PI / 2, duel: o, then: 'joy' }; o.job = { k: 'solo', g: 'wrestle', slot: 'stump', t: T + .1, ...spot(k, [x + 1.55, z + .5]), yaw: -Math.PI / 2, then: 'cry' }; return; }
      if (others.length && chance(.07)) return duel(k, g, others[0], rnd(8, 14));
      if (chance(.24) && chat(g, p, k)) return;
      if (chance(.42)) {   // by the fire
        const b = seatFor(k); if (b >= 0) { const q = P_(k).seats[b], what = weighted([['eat', 4], ['sit', 2], ['whittle', W === SPEAR || W === STICK || W === CLUB || !W ? 2 : .2], ['drum', .8], ['warm', cold ? 4 : 1], ['stir', 1.3], ['nap', .5]]), B = { slot: 'seat' + b, t: rnd(9, 20), yaw: fireYaw(q, k), ...spot(k, q) };
          g.job = what === 'eat' || what === 'sit' ? { k: what, ...B } : what === 'warm' || what === 'stir' ? { k: 'solo', g: what, ...B } : what === 'nap' ? { k: 'solo', g: 'bored', sit: true, ...B, t: 4 } : { k: 'solo', g: what, sit: true, ...B, talk: what === 'drum' ? S.music : 0 }; return; }
      }
      if (chance(.45) && clear(g, p.x, p.z, 1.3)) { const show = chance(.3), n = show ? pick(['headstand', 'cartwheel', 'spinaround', 'flex', 'juggle', 'pushup']) : pick(['stretch', 'yawn', 'scratch', 'itch', 'look', 'hips', 'tap', 'sneeze', 'kick', 'dust', 'hum', 'bored', 'salute', 'shrug', cold ? 'rub' : 'fan', 'juggle']); solo(n); if (show && others.length) { const o = others[0]; o.job = { k: 'solo', g: pick(['clap', 'laugh', 'clap', 'shrug']), t: 2.4, look: g, wait: .9 }; } return; }
      if (chance(.1)) { g.job = { k: 'dance', t: rnd(5, 9), ...spare(g, () => { const a = Math.random() * 6.283; return spot(k, [P_(k).fire[0] + .5 + Math.cos(a) * 4.3, P_(k).fire[1] + .5 + Math.sin(a) * 4.3]); }) }; return; }
      g.job = { k: 'stroll', t: rnd(5, 11), ...spare(g, () => { const a = Math.random() * 6.283, q = rnd(2.5, 10.5); return spot(k, [.5 + Math.cos(a) * q, .5 + Math.sin(a) * q]); }, 1.8) };
    }
    function idle(g, p, cr, dt) {
      const m = g.m, G = G_(g), W = kind(G.weapon);
      if (g.next) { const n = g.next; g.next = null; play(g, n); return; } if (B.idle(g, p, dt)) return;
      if ((g.eye = (g.eye || 0) - dt) < 0) {   // a weapon lying about is not left there; friends are greeted
        g.eye = 1; const busy = g.job && ['sleep', 'spar', 'ball', 'follow', 'comfort'].includes(g.job.k); g.want = !W && !busy ? loot(p, 11, g) : null;
        if (!g.want && !busy && (g.greet -= 1) < 0 && g.job && g.job.k === 'stroll') for (const o of mind.values()) if (o !== g && o.greet < 3 && o.job && ['stroll', 'solo', 'stand', 'sit', 'patrol'].includes(o.job.k) && !o.do) { const q = c.pos.get(o.e), d = dist(p, q); if (d < 3.4 && d > .8) { g.greet = o.greet = rnd(14, 34); face(g, q); play(g, pick(['wave', 'nod', 'salute', 'wave']), undefined, { keep: true }); if (!o.job.sit) { face(o, p); play(o, pick(['wave', 'nod', 'wave']), undefined, { keep: true }); } if (chance(.4)) say(g, pick([S.thumb, S.sun, S.heart, S.star]), 1.5); return; } }
      }
      if (g.want) { const l = g.want; if (!c.loot.has(l.e) || W) g.want = null; else if (Math.hypot(l.x - p.x, l.z - p.z) < .9) { g.want = null; g.job = null; start(g, 'loot', .6, ACT.pick, { e: l.e }); return; } else { act(g, 0); if (go(g, p, l.x, l.z, 1.9, dt, .6)) g.want = null; return; } }
      const j = g.job; if (!j) { act(g, 0); newJob(g, p); return; } j.t -= dt; const rest = a => { cr.state = ST.idle; m.sp = 0; act(g, a); };
      if (j.t < 0) { if (g.sayT > 0) say(g, 0, 0); g.job = null; act(g, 0); if (j.k === 'eat' && W === LEG) { hold(g, BARE); play(g, 'itch'); say(g, S.thumb, 1.6); } if (j.k === 'sleep') g.next = pick(['yawn', 'stretch']); else if (j.then) { g.next = j.then; if (j.then === 'joy') say(g, S.star, 1.8); if (j.then === 'cry') say(g, S.tear, 2); } return; }
      if (j.k === 'chat') {
        const o = j.with, q = c.pos.get(o.e); if (!q || !o.job || o.job.with !== g || o.mode !== 'idle') { g.job = null; return; } const d = dist(q, p);
        if (d > 1.75 && !j.wait) { act(g, 0); j.t += dt; o.job.t += dt; if ((j.walk = (j.walk || 0) + dt) > 14) g.job = null; else go(g, p, q.x, q.z, 1.5, dt, 1.6); return; } face(g, q); if (d > 2) return rest(0); if (g.do) return; rest(ACT.chat);
        if ((j.next -= dt) < 0) { const w = chance(.16) ? S.laugh : pick(TALK); j.next = rnd(2.9, 4.4); say(g, w, rnd(1.6, 2.2)); if (w === S.laugh) { play(g, 'laugh', undefined, { keep: true }); if (chance(.7) && !o.do) { play(o, 'laugh', undefined, { keep: true }); say(o, S.laugh, 1.6); } } else if (chance(.2) && !o.do) play(o, pick(['nod', 'shrug', 'nod', 'clap']), undefined, { keep: true }); else if (chance(.12)) play(g, pick(['point', 'flex', 'shrug']), undefined, { keep: true }); } return;
      }
      if (j.k === 'follow') { const q = [...sessions].includes(j.s) && sessions.pos(j.s); if (!q) { g.job = null; return; } if (dist(q, p) > 2.6) { act(g, 0); go(g, p, q.x, q.z, Math.min(g.m.k.run * 1.1, 2.2 + dist(q, p) * .4), dt, 2.3); } else { face(g, q); rest(gest('hum')); } return; }
      if (j.k === 'search') return searching(g, j, p, cr, dt);
      if (j.k === 'comfort') return B.comfort(g, j, p, cr, dt);
      if (j.k === 'patrol') { const k = g.camp, r = P_(k).radius - 2.2; if (j.stop > 0) { j.stop -= dt; rest(gest('look')); return; } act(g, 0); const x = k.x + .5 + Math.cos(j.a) * r, z = k.z + .5 + Math.sin(j.a) * r; j.walk = (j.walk || 0) + dt; if (go(g, p, x, z, 1.4, dt, .8) || j.walk > 9) { j.walk = 0; j.a += j.dir * .75; if (chance(.4)) { j.stop = 3.2; m.yaw = Math.atan2(x - k.x, z - k.z); } } return; }
      if (j.k === 'ring') { const k = g.camp, r = 3.7, fx = k.x + P_(k).fire[0] + .5, fz = k.z + P_(k).fire[1] + .5; if (!j.there) { act(g, 0); j.a += dt * .42; if (go(g, p, fx + Math.cos(j.a) * r, fz + Math.sin(j.a) * r, 2, dt, .5) || (j.walk = (j.walk || 0) + dt) > 9) j.there = true; return; } j.a += dt * .42; const x = fx + Math.cos(j.a) * r, z = fz + Math.sin(j.a) * r; cr.state = ST.move; m.sp = Math.min(2.4, Math.hypot(x - p.x, z - p.z) * 3); m.yaw = Math.atan2(x - p.x, z - p.z); act(g, ACT.dance); if (chance(dt * .1)) say(g, pick([S.music, S.star, S.laugh]), 1.6); return; }
      if (j.k === 'ball') return ballGame(g, j, p, cr, dt);
      if (j.k === 'prank') return prank(g, j, p, cr, dt);
      if (j.k === 'chase' || j.k === 'scoot') { const q = c.pos.get(j.o.e); if (!q || j.o.m.dead) { g.job = null; return; } act(g, 0); if (j.k === 'chase') { if (go(g, p, q.x, q.z, m.k.run * .92, dt, .9)) { g.job = null; if (j.o.job && j.o.job.k === 'scoot') { j.o.job = null; play(j.o, 'laugh'); say(j.o, S.laugh, 1.8); } play(g, 'laugh'); say(g, S.laugh, 1.8); } } else { const k = g.camp; if (!j.x || Math.hypot(j.x - p.x, j.z - p.z) < 1) { const a = Math.random() * 6.283; j.x = k.x + Math.cos(a) * 8.5; j.z = k.z + Math.sin(a) * 8.5; } go(g, p, j.x, j.z, m.k.run, dt, .6); if (chance(dt * .4)) say(g, S.laugh, 1); } return; }
      if (j.wait > 0) { j.wait -= dt; j.t += dt; if (j.look) face(g, c.pos.get(j.look.e) || p); return rest(0); }
      if (j.x !== undefined && !j.there) { act(g, j.cover && raining(p) ? gest('shelter') : 0); if ((j.walk = (j.walk || 0) + dt) > 18) { g.job = null; return; } j.t += dt; if (j.with) j.with.job && (j.with.job.t += 0); if (go(g, p, j.x, j.z, j.rush || (j.k === 'stroll' ? 1.35 : 1.7), dt, j.k === 'sleep' ? .3 : .35)) j.there = true; return; }
      if (j.yaw !== undefined) m.yaw = j.yaw; else if (j.look && c.pos.get(j.look.e)) face(g, c.pos.get(j.look.e));
      if (j.k === 'stroll' || j.k === 'stand') return rest(0);
      if (j.k === 'dance') { rest(ACT.dance); m.yaw += dt * 1.6; if (chance(dt * .22)) say(g, S.music, 1.8); return; }
      if (j.k === 'solo') { if (j.duel && !(j.duel.job && j.duel.job.g === 'wrestle')) { g.job = null; return; } if (j.duel && !j.duel.job.there) j.t += dt; if (j.listen && !(j.listen.job && j.listen.job.k === 'tell')) j.listen = null; rest(j.g ? gest(j.g, j.sit) : ACT.sit); if (j.talk && chance(dt * .16)) say(g, j.talk, 1.8); if (j.g === 'sneeze' && !j.done && j.t < .8) { j.done = true; for (const o of mates(g.camp)) if (o !== g && !o.do && o.mode === 'idle' && !(o.job && o.job.k === 'sleep') && dist(c.pos.get(o.e), p) < 3 && chance(.6)) { play(o, 'flinch', undefined, { keep: true }); say(o, S.what, 1.2); break; } } return; }
      if (j.k === 'tell') { if ((j.next = (j.next ?? .5) - dt) < 0) { j.next = rnd(2.2, 3.4); const w = pick(TALK), end = j.t < 3; say(g, end ? S.star : w, 1.9); play(g, pick(['point', 'flex', 'shrug', 'look', 'spinaround', 'joy', 'cower', 'taunt']), undefined, { keep: true }); for (const o of j.crowd) if (o.mode === 'idle' && o.job && o.job.listen === g && o.job.there && chance(.4)) say(o, pick([S.alert, S.laugh, S.what, S.star, S.heart]), 1.4); } else if (!g.do) rest(ACT.chat); return; }
      if (j.k === 'spar') { const o = j.with; if (!o.job || o.job.with !== g || o.mode !== 'idle') { g.job = null; return; } face(g, c.pos.get(o.e)); if (g.do) return; if (!o.job.there) { rest(0); return; } cr.state = ST.idle; m.sp = 0; act(g, gest('taunt') && 0); if (j.lead && (j.next -= dt) < 0) { j.next = rnd(1.1, 1.8); const [a, b] = chance(.5) ? [g, o] : [o, g]; start(a, 'mock', .34, ACT.wind); start(b, 'wait', .42, 0); b.do.then = pick(['flinch', 'flinch', 'cartwheel', 'laugh']); if (chance(.3)) say(b, pick([S.laugh, S.angry, S.star]), 1.2); } return; }
      if (j.k === 'shoot') { const k = g.camp, dx = k.x + P_(k).dummy[0] + .5, dz = k.z + P_(k).dummy[1] + .5; m.yaw = Math.atan2(dx - p.x, dz - p.z); if (g.do) return; rest(0); if ((j.next -= dt) < 0) { j.next = rnd(1.6, 3); start(g, 'practice', .95, ACT.draw, { at: { x: dx, y: k.y + 1.2 + rnd(-.3, .4), z: dz } }); } return; }
      if (j.k === 'fish') { rest(gest('fish')); if ((j.next -= dt) < 0) { j.next = rnd(6, 13); g.job.t -= 2; if (chance(.6)) { say(g, S.fish, 2.4); play(g, 'joy', undefined, { keep: true, fish: true }); } else { say(g, S.angry, 1.6); play(g, 'shrug', undefined, { keep: true }); } } return; }
      rest({ sit: ACT.sit, eat: ACT.eat, sleep: ACT.sleep }[j.k] ?? 0); if (j.k === 'sleep') cr.state = ST.rest; else if (chance(dt * .06)) say(g, j.k === 'eat' ? S.meat : pick(TALK), 1.9);
    }
    /** a kick-about: whoever is nearest runs after the ball, the others keep around */
    function ballGame(g, j, p, cr, dt) {
      const k = g.camp, b = k.ball !== null && c.pos.get(k.ball), v = b && c.vel.get(k.ball); if (!b) { g.job = null; return; } const team = mates(k).filter(o => o.job && o.job.k === 'ball'); if (team.length < 2) { g.job = null; return; }
      if (dist(b, k) > 17 || b.y < k.y - 5) { const q = at(k, ...P_(k).field); Object.assign(b, { x: q.x, y: q.y + 1, z: q.z }); v.x = v.y = v.z = 0; }
      const first = team.reduce((a, o) => dist(c.pos.get(o.e), b) < dist(c.pos.get(a.e), b) ? o : a); act(g, 0);
      if (first === g) { const near = dist(p, b) < .75 && b.y < p.y + 1; if (!near) { go(g, p, b.x, b.z, 3.6, dt, .3); return; } const to = pick(team.filter(o => o !== g)), q = chance(.2) ? at(k, 0, 0) : c.pos.get(to.e), a = Math.atan2(q.x - p.x, q.z - p.z) + rnd(-.35, .35), d = Math.min(9, dist(p, q)); g.m.yaw = a; v.x = Math.sin(a) * (3 + d * .55); v.z = Math.cos(a) * (3 + d * .55); v.y = rnd(3, 6); play(g, 'kick', .75, { keep: true }); if (chance(.3)) say(g, S.ball, 1.3); return; }
      const f = at(k, ...P_(k).field), a = j.i * 1.9 + 1, x = f.x + Math.cos(a) * 4, z = f.z + Math.sin(a) * 3; if (Math.hypot(x - p.x, z - p.z) > 1.2) go(g, p, x, z, 2.2, dt, .8); else { face(g, b); cr.state = ST.idle; g.m.sp = 0; act(g, 0); if (!g.do && chance(dt * .25)) play(g, pick(['joy', 'clap', 'wave']), undefined, { keep: true }); }
    }
    /** sneak up, poke, run */
    function prank(g, j, p, cr, dt) {
      const o = j.on, q = c.pos.get(o.e); if (!q || !o.job || !o.job.there || o.mode !== 'idle') { g.job = null; return; } act(g, gest('nod') && 0);
      if (dist(p, q) > 1.15) { go(g, p, q.x - Math.sin(o.job.yaw || 0) * .7, q.z - Math.cos(o.job.yaw || 0) * .7, .95, dt, .5); if (j.t < 1) g.job = null; if (dist(p, q) > 1.35) return; }
      face(g, q); g.job = { k: 'scoot', t: 6.5, o }; start(g, 'poke', .3, ACT.punch); o.job = null; say(o, S.alert, 1); o.do = { k: 'play', t: 0, d: .5 }; act(o, ACT.alert); o.after = { k: 'chase', t: 6, o: g }; say(g, S.laugh, 1.6);
    }
    // ---- fights
    const visible = (p, q) => { const dx = q.x - p.x, dy = q.y + 1 - p.y - 1.1, dz = q.z - p.z, d = Math.hypot(dx, dy, dz) || 1; return !physics.raycast(p.x, p.y + 1.1, p.z, dx / d, dy / d, dz / d, d - .3); };
    const start = (g, k, d, a, more) => { g.do = { k, t: 0, d, ...more }; g.m.sp = 0; act(g, a); };
    function launch(g, p, q, v, name, speed, gravity, dmg, spread, flame) {
      const y0 = p.y + 1.15, yaw = Math.atan2(q.x - p.x, q.z - p.z), x0 = p.x + Math.sin(yaw) * .5, z0 = p.z + Math.cos(yaw) * .5, t = Math.max(.1, Math.hypot(q.x - x0, q.z - z0) / speed), dx = q.x + v.x * t * .5 - x0 + rnd(-spread, spread), dz = q.z + v.z * t * .5 - z0 + rnd(-spread, spread);
      const e = entities.spawn(name, { x: x0, y: y0, z: z0 }, { vel: { x: dx / t, y: (q.y + 1.05 - y0) / t + gravity * t / 2 + rnd(-.2, .2), z: dz / t } }); if (flame) fire.igniteBody(e); shots.set(e, { dmg, x: x0, y: y0, z: z0, by: g.e });
    }
    const throwAt = (g, p, s, ...a) => launch(g, p, sessions.pos(s), c.vel.get(s.e) || { x: 0, z: 0 }, ...a);
    const shots = new Map();
    /** pebbles and goblin arrows against players */
    function fly() {
      for (const [e, b] of shots) {
        const p = c.pos.get(e), v = c.vel.get(e); if (!p || !v || c.stuck.has(e) || Math.hypot(v.x, v.y, v.z) < 4.5) { shots.delete(e); continue; } let hit = null; const n = Math.max(1, Math.ceil(Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z) / .2));
        for (const s of sessions) { const q = sessions.pos(s); if (survival.busy(s) || !survival.on) continue; for (let i = 0; i <= n && !hit; i++) { const x = b.x + (p.x - b.x) * i / n, y = b.y + (p.y - b.y) * i / n, z = b.z + (p.z - b.z) * i / n; if (Math.abs(x - q.x) < .38 && Math.abs(z - q.z) < .38 && y > q.y && y < q.y + 1.75) hit = s; } }
        b.x = p.x; b.y = p.y; b.z = p.z; if (!hit) continue; const d = Math.hypot(v.x, v.z) || 1; if (harm.attack(null, hit, { n: b.dmg, kind: 'arrow', thrown: { x: v.x / d * 3.2, y: 2.2, z: v.z / d * 3.2 }, heat: fire.burns(e) ? 22 : 0 }) !== 'hit') continue; shots.delete(e); entities.remove(e);
      }
    }
    /** the moment of a blow */
    function strike(g, p, cr) {
      const G = G_(g), W = WEAPONS[g.do && g.do.fists ? 0 : kind(G.weapon)], m = g.m, v = c.vel.get(g.e), f = cr.yaw, lit = !!(G.weapon & LIT), dmg = W.dmg + (lit ? 1 : 0), reach = W.reach + .25; v.x = Math.sin(f) * 5.4; v.z = Math.cos(f) * 5.4; effects.play('strike', g.e);
      if (lit) { const x = Math.floor(p.x + Math.sin(f) * 2.1), z = Math.floor(p.z + Math.cos(f) * 2.1); for (let y = Math.floor(p.y) + 1; y >= Math.floor(p.y) - 1; y--) if (chance(.2) && fire.ignite(x, y, z, 2)) break; }
      for (const s of sessions) {
        const q = sessions.pos(s), dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz); if (d > reach || Math.abs(q.y - p.y) > 1.9 || (d > .8 && Math.abs(wrap(Math.atan2(dx, dz) - f)) > (W.move === 'swing' ? 1.15 : .8)) || crit.cover?.({ x: p.x, y: p.y + .8, z: p.z }, { x: q.x, y: q.y + 1, z: q.z })) continue;
        if (harm.attack(g.e, s, { n: dmg, thrown: { x: dx / (d || 1) * W.kb, y: 3.2 + W.kb * .12, z: dz / (d || 1) * W.kb }, heat: lit ? 26 : 0 }) === 'dodged') { g.cool = 2.4; g.do = null; }
      }
    }
    /** the nearest weapon lying about (a burning one is left to burn) */
    /** the nearest weapon on the ground that nobody closer is after */
    function loot(p, r, me) { let best = null, bd = r; for (const [e, l] of c.loot) { const q = c.pos.get(e); if (q && [...mind.values()].some(o => o !== me && !o.m.dead && o.claim === e && now - o.claimT < 1 && dist(c.pos.get(o.e), q) < dist(p, q))) continue; if (!q || Math.abs(q.y - p.y) > 3 || (fire.burns(e) && kind(l.k) !== TORCH)) continue; const d = dist(q, p); if (d < bd) { bd = d; best = { e, x: q.x, z: q.z, d }; } } if (best && me) { me.claim = best.e; me.claimT = now; } return best; }
    function doing(g, p, cr, dt) {   // a timed action; its moments: g.do.t passes a mark
      const a = g.do, G = G_(g), s = g.target, was = a.t; a.t += dt; const at = x => was < x && a.t >= x, q = s && g.mode !== 'idle' && sessions.pos(s), calmly = g.mode === 'idle'; g.m.sp = 0;
      if (q && !['take', 'loot', 'light', 'play'].includes(a.k)) g.m.yaw = Math.atan2(q.x - p.x, q.z - p.z); cr.state = a.k === 'wind' ? ST.wind : calmly ? ST.idle : ST.hunt; if (a.slide && a.t < .5) { cr.state = ST.move; g.m.sp = a.slide * (1 - a.t * 2); }
      if (a.k === 'take' && at(.32)) { const k = g.camp, T = k && c.stash.get(k.stash); if (T) { const have = []; k.items.forEach((n, i) => { if (n) have.push([i, n * (i === LEG ? .5 : 1)]); }); if (have.length) { const w = weighted(have); k.items[w]--; T.items = Uint8Array.from(k.items); hold(g, fresh(w)); } } }
      if (a.k === 'loot' && at(.35) && c.loot.has(a.e)) { hold(g, c.loot.get(a.e).k | (fire.burns(a.e) ? LIT : 0)); entities.remove(a.e); }
      if (a.k === 'light' && at(.45) && kind(G.weapon) && WEAPONS[kind(G.weapon)].burns) hold(g, G.weapon | LIT);
      if (a.k === 'throw' && at(.26) && q) throwAt(g, p, s, 'pebble', 13, 14, 1, .4);
      if (a.k === 'cast' && at(.42) && q) { const d = dist(p, q); if (d < 9.5 && visible(p, q) && harm.attack(null, s, { n: 1, thrown: { x: (p.x - q.x) / d * (4 + d * 1.1), y: 4, z: (p.z - q.z) / d * (4 + d * 1.1) } }) === 'hit') { a.hooked = true; say(g, S.fish, 1.4); } }
      if (a.t < a.d) return; g.do = null; act(g, 0);
      if (a.k === 'alert') { g.mode = 'fight'; g.cool = rnd(.1, .7); }
      else if (a.k === 'play' && g.after) { g.job = g.after; g.after = null; }
      else if (a.k === 'mock') start(g, 'swing', .36, ACT.stab); else if (a.k === 'wait' && a.then) play(g, a.then);
      else if (a.k === 'practice') { if (kind(G.weapon) === BOW) launch(g, p, a.at, { x: 0, z: 0 }, 'goblin_arrow', 18, 7, 0, .25, !!(G.weapon & LIT)); start(g, 'loose', .4, ACT.loose); if (chance(.3)) { g.next = pick(['joy', 'shrug', 'flex']); } }
      else if (a.k === 'pick' && q) start(g, 'throw', .5, ACT.throw);
      else if (a.k === 'draw' && q) { if (kind(G.weapon) === BOW) throwAt(g, p, s, 'goblin_arrow', 18, 7, 1, .45, !!(G.weapon & LIT)); start(g, 'loose', .4, ACT.loose); g.cool = rnd(.7, 1.6); }
      else if (a.k === 'cast') { start(g, 'reel', .5, ACT.crank); g.cool = rnd(.5, 1); g.castT = rnd(3.5, 6); }
      else if (a.k === 'wind') { const W = WEAPONS[a.fists ? 0 : kind(G.weapon)]; g.do = a; strike(g, p, cr); g.cool = Math.max(g.cool, rnd(...W.rest)); if (g.do === a) start(g, 'hit', W.move === 'smash' ? .55 : .38, !W.move ? ACT.punch : W.move === 'swing' ? ACT.whip : ACT.stab); }
    }
    const jeer = g => { say(g, pick([S.angry, S.laugh, S.skull]), 1.3); play(g, 'taunt', 1.4); };
    function fight(g, p, cr, dt) {
      const s = g.target, q = s && [...sessions].includes(s) && sessions.pos(s), G = G_(g), m = g.m, k = m.k, run = k.run * (g.female ? 1.05 : 1); g.cool -= dt; g.castT = (g.castT || 0) - dt;
      if (!q || !survival.on || survival.busy(s) || c.abilities.get(s.e)?.fly) { calm(g); g.notice = 12; return; }
      const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz), look = Math.atan2(dx, dz); g.lost = d > 22 || Math.abs(q.y - p.y) > 9 ? g.lost + dt : 0; if (d > LOSE || g.lost > 7) { calm(g); say(g, S.what, 1.6); g.next = pick(['shrug', 'look', 'scratch']); return; }
      cr.state = ST.hunt; const w = kind(G.weapon), W = WEAPONS[w], lit = !!(G.weapon & LIT); act(g, 0);
      if (w === BOW) {   // out of arm's reach it is an archer, closer it puts the bow on its back
        const st = !!(G.weapon & STOWED); if (!st && d < NEAR) hold(g, G.weapon | STOWED); else if (st && d > BACK) hold(g, G.weapon & ~STOWED); if (!(G.weapon & STOWED)) {
          if ((g.look = (g.look || 0) - dt) < 0) { g.look = .3; g.sees = visible(p, q); }
          if (g.sees && d < 20 && g.cool <= 0 && !(s.shotT > 0)) { s.shotT = 1.5; return start(g, 'draw', .95, ACT.draw); } if (d < 6.5) { if (!drift(g, p, look + Math.PI + g.side * .5, k.speed * 1.9, dt)) m.yaw = look; } else if (d > 15 || !g.sees) { if (g.noway > 0) { m.yaw = look; m.sp = 0; if (chance(dt * .5)) return jeer(g); } else go(g, p, q.x, q.z, run * .85, dt, .45, q.y); } else { if (!drift(g, p, look + g.side * 1.5, k.speed * .8, dt)) m.yaw = look; if (chance(dt * .4)) g.side = -g.side; } return;
        }
      }
      if (w === BARE) {
        const T = g.camp && c.stash.get(g.camp.stash), full = T && T.items.some(n => n > 0), sx = g.camp ? g.camp.x + .5 : 0, sz = g.camp ? g.camp.z + .5 : 0, sd = full ? Math.hypot(sx - p.x, sz - p.z) : 1e9, l = (g.lootT = (g.lootT || 0) - dt) < 0 ? loot(p, 19, g) : null;
        if (l && l.d < sd && l.d < d + 13) { if (l.d < .9) { m.yaw = Math.atan2(l.x - p.x, l.z - p.z); return start(g, 'loot', .6, ACT.pick, { e: l.e }); } go(g, p, l.x, l.z, run * 1.05, dt, .6); return; }
        if (sd < STASH) { if (sd < 1.45) { m.yaw = Math.atan2(sx - p.x, sz - p.z); return start(g, 'take', .6, ACT.take); } go(g, p, sx, sz, run * 1.1, dt, 1.2, g.camp.y); return; }
        if (d > FAR && g.cool <= 0 && !(s.shotT > 0) && visible(p, q)) { s.shotT = 1.2; g.cool = rnd(1.4, 2.6); return start(g, 'pick', .62, ACT.pick); }
      } else if (W.burns && !lit && !W.food && g.camp && matter.wet(g.e) < 40) {   // the camp fire makes a good stick a better one
        g.heat ??= chance(.4); const fx = g.camp.x + P_(g.camp).fire[0] + .5, fz = g.camp.z + P_(g.camp).fire[1] + .5, fd = Math.hypot(fx - p.x, fz - p.z); if (g.heat && fd < 13 && d > 5.5 && !raining(p)) { if (fd < 2.5) { g.heat = false; m.yaw = Math.atan2(fx - p.x, fz - p.z); say(g, S.fire, 1.2); return start(g, 'light', .85, ACT.light); } go(g, p, fx, fz, run, dt, 2.4, g.camp.y); if (g.noway > 0) g.heat = false; return; }
      }
      if (w === ROD && g.castT <= 0 && d > 3.2 && d < 8.5 && g.cool <= 0 && visible(p, q)) return start(g, 'cast', .62, ACT.cast);
      const fists = w === BOW, R = fists ? WEAPONS[0] : W, reach = R.reach; if (g.cool <= 0 && (s.turn || 0) > 0 && s.turnOf !== g.e) g.cool = .35;   // one at a time
      if (g.cool > 0 && d < 5) { if (d > 3 && g.cool > .8 && chance(dt * .22)) { say(g, pick([S.laugh, S.angry, S.skull]), 1.2); return play(g, 'taunt', 1.5); } const gap = d - reach; if (!drift(g, p, look + (gap < .4 ? Math.PI * .72 : gap < 1.7 ? 1.5 : .45) * g.side, k.speed * 1.35, dt)) m.yaw = look; if (chance(dt * .3)) g.side = -g.side; return; }
      if (d > reach || Math.abs(q.y - p.y) > 1.9) {
        if (g.noway > 0) {   // out of reach: stones, bad words, and now and then another try
          m.yaw = look; m.sp = 0; if (g.cool <= 0 && !(s.shotT > 0) && d < 16 && visible(p, q)) { s.shotT = 1.2; g.cool = rnd(1.4, 2.8); return start(g, 'pick', .62, ACT.pick); } if (chance(dt * .35)) jeer(g); return;
        }
        go(g, p, q.x, q.z, run, dt, .2, q.y); return;
      }
      s.turn = 1.8; s.turnOf = g.e; m.yaw = look; start(g, 'wind', R.wind, ACT.wind, { fists });
    }
    /** nobody left: run, look back, hide behind the hands */
    function flee(g, p, cr, dt) { const s = g.target, q = s && [...sessions].includes(s) && sessions.pos(s); if ((g.fleeT -= dt) < 0 || !q || !survival.on) { calm(g); return; } const d = dist(p, q); if (d > 13) { cr.state = ST.idle; g.m.sp = 0; act(g, gest('cower')); face(g, q); return; } cr.state = ST.hunt; act(g, 0); if (!drift(g, p, Math.atan2(p.x - q.x, p.z - q.z) + Math.sin(g.fleeT * 2.2) * .35, g.m.k.run * 1.12, dt)) { cr.state = ST.idle; act(g, gest('cower')); face(g, q); return; } if (chance(dt * .5)) say(g, S.tear, 1.2); }
    events.on('status', (e, name) => { const g = name === 'soothed' && mind.get(e); if (!g || g.m.dead) return; if (['fight', 'alert', 'troll', 'flee'].includes(g.mode)) { calm(g); say(g, S.music, 2.4); g.notice = 6; } g.notice = Math.max(g.notice, 2.5); g.trollT = Math.max(g.trollT || 0, 3); });
    function calm(g) { g.mode = 'idle'; g.target = null; g.do = null; g.job = null; g.next = null; act(g, 0); g.notice = 1.5; if (g.camp) { const a = Math.random() * 6.283; g.job = { k: 'stroll', t: 2, x: g.camp.x + .5 + Math.cos(a) * 4, z: g.camp.z + .5 + Math.sin(a) * 4 }; } }
    /** has it noticed somebody (game/senses)? Who dances or waves is welcome; a sleeper only hears; who works, eats or talks sees and hears less. Unsure: it goes and looks (searching). Sure: a friend is greeted, anybody else is a fight */
    function notice(g, p, dt) {
      const j = g.job, asleep = j && j.k === 'sleep' && j.there, near = sessions.nearest(p.x, p.y, p.z), s = near && near.session, q = s && sessions.pos(s); if (!q) return; const d = dist(p, q), fly = c.abilities.get(s.e)?.fly, anim = c.avatar.get(s.e)?.anim ?? -1;
      if (!fly && anim >= 0 && d < 11 && (!survival.on || anim === 3 || g.pal > 0) && !asleep) { if ((g.hail = (g.hail || 0) - dt) > 0) return; g.hail = .3; if (!g.do) { face(g, q); if (anim === 3) { g.job = { k: 'dance', t: 1.2 }; g.pal = 2.5; if (chance(.2)) say(g, pick([S.music, S.star, S.heart]), 1.6); } else { g.job = null; play(g, ['wave', 'joy', 'salute'][anim] || 'wave'); say(g, S.heart, 1.4); } } return; }
      if (!fly && survival.on && !survival.busy(s) && !(g.pal > 0) && g.scared > 0) { if (d < 10) { g.mode = 'flee'; g.fleeT = rnd(4, 7); g.target = s; g.do = null; g.job = null; say(g, S.tear, 1.4); } return; }   // still has the fright in its bones
      if (g.notice > 0 || g.pal > 0) { senses.forget(g.e); senses.sense(g.e, dt); return; } const who = []; if (survival.on) for (const o of sessions) if (!survival.busy(o) && !c.abilities.get(o.e)?.fly) who.push(o.e);
      const busy = j && ['chat', 'eat', 'ring', 'ball', 'spar', 'fish'].includes(j.k) ? .75 : j && j.k === 'patrol' ? 1.15 : 1, r = senses.sense(g.e, dt, { who, eyes: asleep ? 0 : busy, ears: asleep ? .5 : Math.min(1, busy), wide: G_(g).act === gest('look') ? 60 : 0 }); if (!r || r.n < senses.curious) return;
      const o = r.e && [...sessions].find(x => x.e === r.e); if (o && B.peace(g, o)) { if (r.saw < 1) { if ((g.hail = (g.hail || 0) - dt) > 0) return; g.hail = .3; B.greet(g, p, o, sessions.pos(o)); } return; }   // steps of a friend: nothing to wonder about
      if (o && r.n >= 1) { senses.forget(g.e); if (j && j.k === 'search') g.job = null; rouse(g, o); return; }
      if (!j || j.k !== 'search') { g.do = null; g.want = null; g.next = null; g.job = { k: 'search', t: 99, stage: asleep ? 'wake' : 'look', at: 0, r, yaw0: 0 }; act(g, 0); say(g, S.what, 1.4); }
    }
    /** something was there: it stands and looks at the place, goes there if there is more of it (two of a camp at most, the others keep watch), looks round, shrugs and forgets it */
    function searching(g, j, p, cr, dt) {
      const r = j.r, know = senses.knows(g.e).get(r.e) === r; j.at += dt; const to = stage => { j.stage = stage; j.at = 0; }, stand = a => { cr.state = ST.idle; g.m.sp = 0; act(g, a); };
      if (j.stage === 'wake') { stand(0); if (j.at > .7) to('look'); return; }
      if (j.stage === 'look') { stand(0); if (dist(r, p) > .4) face(g, r); const more = r.n > .5 || r.saw < .5, others = [...mind.values()].filter(o => o !== g && o.job && o.job.k === 'search' && o.job.stage === 'go' && dist(c.pos.get(o.e) || p, p) < 24).length; if (j.at > 1.3 && more && others < 2) { say(g, S.what, 1.2); to('go'); } else if (j.at > 3.5) to(others && know ? 'look' : 'end'); if (j.stage === 'look' && !know) to('end'); return; }
      if (j.stage === 'go') { act(g, 0); if (go(g, p, r.x, r.z, 1.9, dt, 1.1) || j.at > 12) { j.yaw0 = g.m.yaw; to('round'); } return; }
      if (j.stage === 'round') { if (r.saw < .4 || r.heard < .4) { if (dist(r, p) > 1.6) return to('go'); face(g, r); return; } stand(gest('look')); g.m.yaw = j.yaw0 + Math.sin(j.at * 1.5) * 1.5; if (j.at > 4.4) to('end'); return; }
      senses.forget(g.e, r.e); g.job = null; act(g, 0); play(g, pick(['shrug', 'scratch', 'shrug'])); say(g, pick([S.dots, S.what]), 1.4);
    }
    // ---- what they hold is held into the fire, rained on, burnt down: twice a second
    function handheld(dt) {
      for (const g of mind.values()) {
        const G = G_(g), w = G.weapon, K = kind(w), W = WEAPONS[K]; if (!K || g.m.dead || !c.pos.has(g.e)) continue; const wet = matter.quenched(g.e);
        if (w & LIT) {
          if (wet) { hold(g, w & ~LIT); effects.play('snuffed', g.e); continue; } if ((g.litT -= dt) > 0) continue;
          effects.play('burnt.out', g.e); if (W.food) hold(g, LEG | DONE); else if (K === TORCH) { if (g.camp && g.mode === 'idle') g.litT = 60; else hold(g, STICK); } else { hold(g, BARE); if (g.mode === 'fight') { say(g, S.what, 1.2); if (!g.do) play(g, 'shrug', .8); } }   // burnt down to the hand
        } else if (MADE[K].flammable && !wet && !(w & DONE) && (fire.burns(g.e) || matter.touching(g.e, 'fire') >= HEAT.EMBERS)) hold(g, w | LIT); else if (K === TORCH && !wet && g.camp && g.mode === 'idle' && chance(.03)) hold(g, w | LIT);
      }
    }
    // a chicken leg on the ground does not burn down either: it is roasted
    for (const ev of ['cooked', 'burntOut']) events.on(ev, e => { const l = c.loot.get(e); if (!l || kind(l.k) !== LEG) return; l.k = LEG | DONE; const m = c.matter.get(e); m.props = { ...m.props, flammable: null }; });
    /** players can kick the ball too */
    function balls() { for (const k of camps.values()) { const b = k.ball !== null && c.pos.get(k.ball); if (!b) continue; for (const s of sessions) { const q = sessions.pos(s), v = c.vel.get(s.e), d = dist(b, q); if (d < .75 && Math.abs(b.y - q.y) < 1.2) { const u = c.vel.get(k.ball), sp = Math.hypot(v.x, v.z); if (sp > .8 && Math.hypot(u.x, u.z) < sp + 1) { u.x = (b.x - q.x) / (d || 1) * (2 + sp * 1.25); u.z = (b.z - q.z) / (d || 1) * (2 + sp * 1.25); u.y = 2 + sp * .45; } } } } }
    commands.register('sneak', { usage: '/sneak', help: 'to try the senses: a goblin ten blocks in front of you, its back to you. With /eyes, /ears and /mind you see what it notices', op: true, run(s) {
      const p = sessions.pos(s), yaw = c.avatar.get(s.e).yaw; for (const d of [10, 9, 11, 8, 12, 7, 6]) for (const o of [0, .3, -.3, .6, -.6]) { const x = p.x + Math.sin(yaw + o) * d, z = p.z + Math.cos(yaw + o) * d, y = floorOf(x, p.y + 3, z); if (y < 0 || physics.overlaps(x - .35, y + .01, z - .35, x + .35, y + 1.5, z + .35)) continue; const e = crit.add('goblin', x, y + .02, z); if (e === null) break; const g = adopt(e, null, CLUB); c.critter.get(e).yaw = g.m.yaw = yaw + o; g.notice = 0; g.job = { k: 'stand', t: 12, there: true }; return `A goblin, ${d} blocks ahead. It has not seen you${survival.on ? '' : ' (and does not care: survival is off)'}`; }
      throw new Error('no level ground in front of you'); } });
    /* what the debug view shows over its head (/mind) */
    const DOES = { sit: 'sits', eat: 'eats', sleep: 'sleeps', stroll: 'strolls', stand: 'stands about', chat: 'chats', follow: 'follows', patrol: 'is on patrol', ring: 'dances round the fire', ball: 'plays ball', prank: 'plans a prank', chase: 'runs after a friend', scoot: 'runs from a friend', dance: 'dances', tell: 'tells a story', spar: 'spars', shoot: 'shoots at the straw man', fish: 'fishes', comfort: 'comforts somebody', beg: 'begs' }, STAGE = { wake: 'wakes up', look: 'stops and looks', go: 'goes to look', round: 'looks round', end: 'gives up' };
    senses.tells('goblin', e => {
      const g = mind.get(e); if (!g) return null; const j = g.job, a = g.do, W = WEAPONS[kind(G_(g).weapon)]; if (g.mode !== 'idle') return { state: g.mode, doing: a ? a.name || a.k : { fight: 'goes for him', flee: 'runs away', yield: 'gives up', troll: 'faces something big', alert: 'has seen somebody' }[g.mode] || '', why: g.mode === 'fight' ? g.lost > 0 ? `loses him (${g.lost.toFixed(1)} s)` : 'with ' + (W?.name || W?.id || 'bare hands') : g.mode === 'flee' ? 'lost heart' : '' };
      return { state: j && j.k === 'search' ? 'searching' : g.scared > 0 ? 'shaken' : 'calm', doing: j && j.k === 'search' ? STAGE[j.stage] : a ? a.name || a.k : j ? DOES[j.k] || (j.k === 'solo' ? j.g || 'sits' : j.k) : 'thinks', why: g.pal > 0 ? 'likes you' : '' };
    });
    const B = bonds({ c, status, rel, crit, harm, use, effects, mind, sessions, players, say, play, act, face, go, drift, hold, drop, start, calm });
    return {
      camps, all: mind, bonds: B, adopt, rouse, hold, play,
      update(dt) {
        now += dt; B.tick(dt); if ((campT -= dt) <= 0) { campT = 1; for (const k of camps.values()) if (k.people.size) gathering(k, 1); } if ((chemT -= dt) <= 0) { chemT = .5; handheld(.5); }
        for (const e of minds.strays('goblin')) adopt(e, null, chance(.25) ? BARE : fresh(weighted(COMMON)));
        fly(); balls(); for (const s of sessions) if (s.shotT > 0) s.shotT -= dt;
        minds.run(mind, dt, {
         before(g) { if (g.sayT > 0 && (g.sayT -= dt) <= 0) G_(g).say = 0; g.pal = (g.pal || 0) - dt; if (!(g.zap > 0)) return false; g.zap -= dt; act(g, gest('shock')); if (g.zap <= 0) { act(g, 0); play(g, 'trip', 1.1); } return true; },
         led(g) { if (G_(g).act) act(g, 0); g.do = null; g.job = null; g.next = null; }, stunned(g) { if (G_(g).act) act(g, 0); },
         think(g, p, cr) {
          const e = g.e, m = g.m;
          if (B.watch(g, p, dt)) act(g, 0); if (g.hear > 0 && (g.hear -= dt) <= 0 && g.mode === 'idle' && !B.peace(g, g.hearOf)) rouse(g, g.hearOf, true); g.notice -= dt; if (g.mode === 'idle') notice(g, p, dt); else senses.sense(g.e, dt, { who: g.target ? [g.target.e] : [] });   /* in a fight it only keeps its eyes on him: how it loses him is in fight() */
          if (g.scared > 0) { g.scared -= dt; if (g.mode === 'idle' && m.hp < m.k.hp * .7) { m.hp += dt * .7; const h = Math.round(m.hp / m.k.hp * 100); if (h !== cr.hp) cr.hp = h; } }   // catching its breath
          if (g.ouch > 0) g.ouch -= dt; if (g.noway > 0) { g.noway -= dt; if (g.mode === 'idle' && g.job && (g.job.x !== undefined && !g.job.there || g.want)) { g.want = null; g.job = { k: 'solo', g: pick(['look', 'scratch', 'shrug']), t: rnd(2, 4) }; } } apart(g, p, dt);
          if (fire.burns(e) && g.mode !== 'fight') { cr.state = ST.hunt; minds.ablaze(g, dt); act(g, 0); g.job = g.do = null; if (chance(dt)) say(g, S.fire, 1); wary(g, p, cr, dt); return; }
          if (g.do) doing(g, p, cr, dt); else if (g.mode === 'troll') B.facing(g, p, cr, dt); else if (g.mode === 'yield') B.yielding(g, p, cr, dt); else if (g.mode === 'fight') fight(g, p, cr, dt); else if (g.mode === 'flee') flee(g, p, cr, dt); else idle(g, p, cr, dt);
          wary(g, p, cr, dt);
         },
        });
      },
    };
  },
};
export default { systems: [goblins] };
