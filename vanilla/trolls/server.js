// The mind of a troll (server). The body belongs to vanilla/critters (kind 'troll'); every one is adopted here. How it finds its way: vanilla/critters/path.js.
// Tempers (what kind of day it has):
//   hungry   goes for whoever it sees, players first, then animals and goblins. Grabs, lifts to its mouth, eats. Faster than running, slower than sprinting.
//            Three apples or a meal, and it is neutral
//   neutral  minds its own business. Climbing on it once: it wonders, then shakes and slaps. Twice: it is angry
//   playful  waves, dances, comes along; may be climbed as often as one likes, and an apple makes it a friend (only this one)
// Moods (how things stand right now): calm, angry (after a blow), friend. Stone: wild ones freeze in the first sunlight and wake at dusk.
// Fighting something so big: its hide takes little from the ground, but blows on the legs add up until it topples over and lies open; on its body one
// place glows, and a sword raised and driven in there goes deep (troll_stab). It throws boulders at who stands where it cannot go.
import { ACT, NAMES, DUR, HIT, MOOD, KINDS, TEMPER, TEMPERS, SAY, SPOTS, STAB, ROCK, WRIGGLE } from './shared.js';
import { ST } from '../critters/states.js';
import { TROLL } from '../critters/path.js';
import { rnd, chance, pick, wrap, dist, toward as to, ahead as front } from '../critters/minds.js';
const LEGS = 62;

const trolls = {
  name: 'trolls', order: 57.5, deps: ['ecs', 'events', 'sessions', 'physics', 'entities', 'commands', 'system:critters', 'system:players', 'system:survival', 'system:harm', 'system:use', 'system:minds', 'system:effects', 'system:time', 'system:weather', 'system:status', 'system:relations', 'system:spawner', 'system:senses'],
  create({ ecs, events, sessions, physics, entities, commands, 'system:critters': crit, 'system:players': players, 'system:survival': survival, 'system:harm': harm, 'system:use': use, 'system:minds': minds, 'system:effects': effects, 'system:time': time, 'system:weather': weather, 'system:status': status, 'system:relations': rel, 'system:spawner': spawner, 'system:senses': senses }) {
    const c = ecs.c, mind = new Map(), walker = minds.legs(TROLL).walker, rocks = []; let searched = false;
    const night = () => time.night(.27), solid = (x, y, z) => physics.solidCell(Math.floor(x), Math.floor(y), Math.floor(z));
    /** make the animal e a troll. wild: the sun turns it to stone */
    function adopt(e, { kind = Math.floor(Math.random() * 3), wild = false, stone = false, mood = MOOD.calm, temper = pick([0, 0, 1, 1, 2]) } = {}) {
      const m = crit.all.get(e); m.own = m.sure = true; c.troll.set(e, { look: (Math.floor(Math.random() * 1.4e9) * 3 + kind) >>> 0, act: 0, n: 0, mood, temper, say: 0, spot: 1 + Math.floor(Math.random() * SPOTS), held: 0 }); const p = c.pos.get(e);
      const T = { e, m, wild, t: 0, act: 0, home: { x: p.x, z: p.z }, wait: rnd(1, 3), angry: 0, target: null, riders: new Map(), felt: 0, cool: 1, stare: 0, friend: null, stoneT: 0, climbs: 0, climbT: 0, left: 9, apples: 0, leg: 0, sayT: 0, held: null, wrig: 0, prey: null, way: null, wayT: 0, slow: 0, stuck: 0, rockT: 3, belly: rnd(240, 420), lost: 0, stabT: 0 }; mind.set(e, T); m.yaw = c.critter.get(e).yaw; if (stone) petrify(T);
      // the hide: from the ground a blade only scratches it, but the legs feel every blow
      m.guard = (n, opt) => { if (opt.kind === 'stab' || opt.kind === 'fire' || opt.kind === 'fall') return n; if (T.act === ACT.topple) return n * 1.15; if (!T.riders.has(opt.by)) T.leg += opt.kind === 'sword' ? n : opt.kind === 'blast' ? 45 : n * .4; return n * (opt.kind === 'sword' ? .45 : .7); }; return T;
    }
    events.on('mobPlaced', (e, p) => { const T = mind.get(e); if (T) { T.home = { x: p.x, z: p.z }; T.way = null; T.round = 0; } });
    ecs.onRemove('troll', e => { const T = mind.get(e); if (T) { drop(T, 0, 3, 0); mind.delete(e); } });
    const D = T => c.troll.get(T.e), P = T => c.pos.get(T.e), still = T => { T.m.sp = 0; const cr = c.critter.get(T.e); if (cr.state !== ST.dead) cr.state = T.angry > 0 || T.prey ? ST.hunt : ST.idle; };
    const say = (T, what, secs = 3) => { T.sayT = secs; const d = D(T); if (d && d.say !== what) d.say = what; }, temper = (T, t) => { if (t !== undefined) D(T).temper = t; return D(T).temper; }, hungry = T => temper(T) === TEMPER.hungry && !status.stops(T.e, 'anger'), playful = T => temper(T) === TEMPER.playful;
    /** begin something; seconds for the ones that go on until told otherwise */
    function act(T, a, secs = DUR[a]) { const d = D(T); d.act = a; d.n = d.n + 1 & 255; T.act = a; T.t = 0; T.dur = secs || 1e9; T.hit = false; if (a) still(T); }
    function petrify(T) { drop(T, 0, 3, 0); act(T, ACT.stone, 1e9); status.apply(T.e, 'safe', { secs: Infinity }); T.angry = 0; T.target = T.prey = null; say(T, 0); D(T).mood = T.friend ? MOOD.friend : MOOD.calm; }
    function befriend(T, s) { rel.like(T.e, s.e); T.friend = s; D(T).mood = MOOD.friend; }
    const calmDown = T => { T.angry = 0; T.target = null; D(T).mood = MOOD.calm; };
    function anger(T, s) { if (T.act === ACT.stone || T.friend === s || !survival.on) return; const first = T.angry <= 0; if (rel.feels(T.e, s.e) === 'likes') return; senses.reveal(T.e, s.e); T.angry = 26; T.target = s; T.friend = T.prey = null; D(T).mood = MOOD.angry; if (first) { if (playful(T)) temper(T, TEMPER.neutral); say(T, SAY.angry, 3); if (![ACT.wake, ACT.topple, ACT.eat].includes(T.act)) { act(T, ACT.roar); T.cool = .4; } } }
    function topple(T) { T.leg = 0; drop(T, 0, 4, 0); act(T, ACT.topple); say(T, SAY.star, 5); T.cool = 1; }
    /** opens its hand */
    function drop(T, vx, vy, vz) { const s = T.held; if (!s) return; T.held = null; T.wrig = 0; const d = D(T); if (d) d.held = 0; off(s, .15, vx, vy, vz); }
    /** he flies off it, and has no say in it for a moment */
    function off(s, secs, vx, vy, vz) { status.apply(s.e, 'stunned', { secs }); s.send('troll_off', { vx, vy, vz }); }
    function take(T, s) { T.held = s; T.wrig = 0; T.riders.delete(s); D(T).held = s.e; const eat = hungry(T); act(T, eat ? ACT.eat : ACT.toss); if (eat) say(T, SAY.meat, 3); s.say('Tap jump to wriggle free!'); }
    events.on('critterHurt', (e, by, opt) => {
      const T = mind.get(e); if (!T) return; if ([ACT.sit, ACT.sleep, ACT.scratch, ACT.yawn, ACT.pick, ACT.dance, ACT.wave, ACT.belly].includes(T.act)) act(T, 0); if (by) anger(T, by); else if (opt?.src !== undefined && T.act !== ACT.stone && !(T.friend && T.riders.has(T.friend))) { if (typeof T.prey !== 'number' && !(typeof T.prey === 'object' && T.prey)) { T.prey = opt.src; T.lost = 0; say(T, SAY.angry, 2); } } if (T.held && by && by !== T.held && opt?.kind === 'sword') T.wrig += 2;
      if (T.leg >= LEGS && T.act !== ACT.topple && T.act !== ACT.wake) topple(T);
    });
    events.on('perfectDodge', (s, e) => { const T = mind.get(e); if (T) T.leg += 22; });
    events.on('critterDied', e => { const T = mind.get(e); if (T) { drop(T, 0, 4, 0); const d = D(T); if (d) { d.act = 0; d.say = 0; d.spot = 0; d.n = d.n + 1 & 255; } T.m.dead = 4.6; } });
    // an apple: a friend for a playful one, a truce with a neutral one, and a third of a meal for a hungry one
    events.on('critterPet', (e, s) => {
      const T = mind.get(e); if (!T || T.act === ACT.stone || T.held) return; const food = use.food(s); if (T.angry > 0 && !food) return;
      if (food && ![ACT.topple, ACT.chew].includes(T.act) && use.feed(s)) {
        effects.play('hearts', e);
        if (hungry(T)) { act(T, ACT.chew); T.cool = 1; if (++T.apples >= 3) { fed(T); s.say('The troll is not hungry any more'); } else { say(T, SAY.apple, 3); s.say(T.apples === 1 ? 'It is still hungry' : 'Almost full'); } }
        else if (playful(T)) { calmDown(T); befriend(T, s); act(T, ACT.happy); say(T, SAY.heart, 4); s.say('The troll likes you! It follows you and carries you'); }
        else { calmDown(T); T.climbs = 0; act(T, ACT.chew); say(T, SAY.apple, 3); s.say('It takes the apple. It is calm, but it does not want a friend'); }
      } else if (!T.act) { act(T, playful(T) ? ACT.happy : pick([ACT.sniff, ACT.puzzled])); say(T, playful(T) ? SAY.laugh : SAY.what); }
    });
    const likes = (T, s) => rel.feels(T.e, s.e) === 'likes';
    rel.moods('troll', e => { const T = mind.get(e); return T ? [...hungry(T) ? ['hungry'] : [], ...T.angry > 0 ? ['angry'] : []] : []; });
    function fed(T) { T.apples = 0; T.belly = rnd(300, 500); T.prey = null; calmDown(T); if (hungry(T)) temper(T, TEMPER.neutral); T.climbs = 0; T.wait = 1; T.full = 20; }
    for (const ev of ['explosion', 'lightning']) events.on(ev, (x, y, z) => { for (const T of mind.values()) { const p = P(T), d = Math.hypot(p.x - x, p.z - z); if ((T.act === ACT.sleep || T.act === ACT.sit) && d < 30) { act(T, ACT.puzzled); say(T, SAY.alert); } } });
    /* a mermaid sings (vanilla/mermaids): anger and hunger are forgotten while it is heard. Who is held is put down */
    events.on('status', (e, name) => { const T = name === 'soothed' && mind.get(e); if (!T || T.m.dead || T.act === ACT.stone) return; if (T.held && ![ACT.eat, ACT.toss].includes(T.act)) drop(T, 0, 1, 0); if (T.angry > 0) { calmDown(T); say(T, SAY.music, 3); } T.prey = null; T.cool = Math.max(T.cool || 0, 1); });
    const forget = s => { for (const T of mind.values()) { T.riders.delete(s); if (T.held === s) { T.held = null; D(T).held = 0; } if (T.friend === s) { T.friend = null; D(T).mood = MOOD.calm; } if (T.target === s) T.target = null; if (T.prey === s) T.prey = null; } }; events.on('leave', forget);
    events.on('fainted', s => { for (const T of mind.values()) { T.riders.delete(s); if (T.held === s && T.act !== ACT.eat) drop(T, 0, 2, 0); } });
    sessions.on('troll_ride', (s, m) => {
      for (const T of mind.values()) if ((T.e !== m.id || !m.on) && T.riders.delete(s)) T.left = 0; const T = mind.get(m.id), p = T && P(T), q = sessions.pos(s); if (!m.on || !p || T.held === s || Math.hypot(p.x - q.x, p.z - q.z) > 7) return; T.riders.set(s, true);
      if (T.friend || playful(T) || T.act === ACT.stone) return; if (T.left > 1.5) { T.climbs++; T.felt = 0; T.climbT = 0; if (T.climbs > 1 && T.angry <= 0) T.fed_up = .5; }   // falling off and catching hold again at once is one climb
    });
    sessions.on('troll_wriggle', (s, m) => { for (const T of mind.values()) if (T.held === s) T.wrig += Math.min(2, m.n || 1); });
    sessions.on('troll_steer', (s, m) => { for (const T of mind.values()) if (T.friend === s && T.riders.has(s) && Number.isFinite(m.x + m.z)) { const l = Math.min(1, Math.hypot(m.x, m.z)); T.steer = { a: Math.atan2(m.x, m.z), l, run: m.run, t: .6 }; if (m.hit && !T.act && T.m.ground !== false) { act(T, T.strikes = T.strikes === ACT.smash ? ACT.stomp : ACT.smash); say(T, SAY.laugh, 2); } } });
    /** its friend on its shoulders says where to: true while it does */
    function steered(T, p, dt) {
      const S = T.steer; if (!S || (S.t -= dt) <= 0 || !T.riders.has(T.friend)) { T.steer = null; return false; } T.wait = 2; T.stroll2 = null; if (S.l < .15) { T.way = null; still(T); return true; } const sp = (S.run ? T.m.k.run : 2.6) * S.l;
      let a = S.a, ok = false; for (const o of [0, .35, -.35, .75, -.75]) if (walker.straight(p, front(p, S.a + o, 1.6))) { a = S.a + o; ok = true; break; } if (ok && !(T.round > 0)) { T.way = null; head(T, p, front(p, a, 2), sp); return true; }
      // something large in the way: round it, to a place further on. At an edge: down it goes, it is sturdy
      if (!(T.round > 0) || Math.abs(wrap(S.a - T.roundA)) > .6) { T.roundA = S.a; T.round = 0; for (const far of [6, 9]) { const g = front(p, S.a, far), f = walker.find(p, g, 1.6, 500); if (f && f.whole && f.pts.length < far * 2.6) { T.round = 3; T.goal = { ...g, y: f.pts[f.pts.length - 1].y }; T.way = { q: { ...T.goal }, pts: f.pts, i: 1, whole: true }; T.wayT = 1; break; } } }
      if (T.round > 0) { T.round -= dt; if (walk(T, p, T.goal, sp, 1.4, dt) !== 'on') T.round = 0; return true; }
      const e = front(p, S.a, 1.9); let drop = true; for (let y = p.y + .2; y < p.y + 4 && drop; y++) for (const o of [-1, 0, 1]) if (solid(e.x + Math.cos(S.a) * o, y, e.z - Math.sin(S.a) * o)) { drop = false; break; }
      for (const o of [1.2, -1.2, 1.5, -1.5]) if (walker.straight(p, front(p, S.a + o, 1.6))) { head(T, p, front(p, S.a + o, 2), sp * .8); return true; }   // along the wall
      if (drop && T.m.hp > 25) { head(T, p, e, Math.max(2, sp)); return true; } T.m.yaw = S.a; still(T); if (T.sayT <= 0) say(T, SAY.what, 1.5); return true;
    }
    sessions.on('troll_stab', (s, m) => {
      const T = mind.get(m.id), d = T && D(T); if (!T || !T.riders.has(s) || T.act === ACT.stone || T.friend === s || c.avatar.get(s.e)?.held !== 'sword' || T.stabT > 0 || !Number.isFinite(m.k)) return; T.stabT = .3; const k = Math.max(0, Math.min(1, m.k)), weak = d.spot > 0 && m.spot === d.spot; let n = STAB.least + (STAB.most - STAB.least) * k; if (weak) n *= STAB.weak;
      harm.hurt(T.e, n, { from: sessions.pos(s), by: s, kind: 'stab', head: weak && k > .5 }); if (T.m.hp <= 0) return; if (weak) { d.spot = 1 + (d.spot - 1 + 1 + Math.floor(Math.random() * (SPOTS - 1))) % SPOTS; if (k > .5 && T.act !== ACT.topple) { act(T, ACT.shake); T.lastShake = true; T.cool = rnd(1.6, 2.6); } } if (k > .5) say(T, SAY.tear, 2);
    });

    // ---- blows
    const struck = (T, s, dmg, dx, dz, k, up) => { const d = Math.hypot(dx, dz) || 1; return harm.attack(T.e, s, { n: dmg, kind: 'troll', thrown: { x: dx / d * k, y: up, z: dz / d * k }, quiet: true }) === 'hit'; };
    function strike(T) {
      const p = P(T), a = T.act, yaw = c.critter.get(T.e).yaw, fx = Math.sin(yaw), fz = Math.cos(yaw);
      if (a === ACT.eat) return swallow(T); if (a === ACT.throw) return hurl(T, p, yaw); if (a === ACT.toss) { const s = T.held; if (s) { drop(T, fx * 15, 12, fz * 15); harm.hurt(s.e, 1, { kind: 'troll', src: T.e }); } return; }
      if (a === ACT.topple) { for (const s of sessions) { const q = sessions.pos(s), b = front(p, yaw, -1); if (!T.riders.has(s) && Math.hypot(q.x - b.x, q.z - b.z) < 2 && Math.abs(q.y - p.y) < 1.5) struck(T, s, 2, q.x - b.x, q.z - b.z, 7, 5); } walker.trample(front(p, yaw, -1), 2, 3); return; }
      if (a === ACT.swat) { for (const s of [...T.riders.keys()]) { const q = sessions.pos(s); if (T.mark && T.mark.s === s && Math.hypot(q.x - p.x - T.mark.x, q.y - p.y - T.mark.y, q.z - p.z - T.mark.z) < .85) { if (hungry(T) && !survival.busy(s)) { take(T, s); return; } const d = Math.hypot(q.x - p.x, q.z - p.z) || 1; harm.hurt(s.e, 2, { kind: 'troll', src: T.e }); off(s, .5, (q.x - p.x) / d * 8 + fx, 6, (q.z - p.z) / d * 8 + fz); } } return; }
      if (a === ACT.grab) {
        const inFront = (q, reach) => { const dx = q.x - p.x, dz = q.z - p.z; return Math.hypot(dx, dz) < reach && q.y - p.y > -2.8 && q.y - p.y < 4.3 && Math.abs(wrap(Math.atan2(dx, dz) - yaw)) < .62; };
        for (const s of sessions) { const q = sessions.pos(s); if (T.riders.has(s) || likes(T, s) || c.abilities.get(s.e)?.fly || survival.busy(s) || !inFront(q, 4.1)) continue; if (harm.evades(T.e, s, true)) return; if (c.abilities.get(s.e)?.god) continue; take(T, s); return; }
        const e = T.prey; if (typeof e === 'number' && c.pos.has(e) && inFront(c.pos.get(e), 4.6)) { effects.play('puff', e); entities.remove(e); T.prey = null; act(T, ACT.chew); say(T, SAY.meat, 3); T.meal = true; } return;
      }
      if (a === ACT.smash) walker.trample(front(p, yaw, 3), 1.6, 4); if (a === ACT.sweep) walker.trample(front(p, yaw, 1.6), 3, 3.4, 90);
      for (const s of sessions) {
        const q = sessions.pos(s), dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz), dy = q.y - p.y; if (T.riders.has(s) || likes(T, s) || c.abilities.get(s.e)?.fly) continue;
        if (a === ACT.stomp && d < 5.2 && Math.abs(dy) < .7 && c.avatar.get(s.e).ground) struck(T, s, d < 2.4 ? 3 : 2, dx, dz, 6, 6);
        if (a === ACT.smash) { const hx = dx - fx * 3.1, hz = dz - fz * 3.1; if (Math.hypot(hx, hz) < 1.6 && dy > -2 && dy < 2.6) struck(T, s, 4, dx, dz, 8, 5); }
        if (a === ACT.sweep && d < 4.5 && dy > -2 && dy < 2.2 && Math.abs(wrap(Math.atan2(dx, dz) - yaw)) < 1.5) struck(T, s, 3, dx + fz * 2, dz - fx * 2, 10, 4);
      }
      if (a === ACT.smash || a === ACT.sweep) for (const [e, m] of crit.all) { const q = c.pos.get(e); if (e === T.e || m.k.sky || m.hp <= 0 || !q || Math.abs(q.y - p.y) > 2.4) continue; const h = a === ACT.smash ? front(p, yaw, 3.1) : p, d = Math.hypot(q.x - h.x, q.z - h.z); if (d < (a === ACT.smash ? 1.9 : 4.4) && (a === ACT.smash || Math.abs(wrap(Math.atan2(q.x - p.x, q.z - p.z) - yaw)) < 1.5)) harm.hurt(e, a === ACT.smash ? 16 : 9, { from: p, kb: 11, up: 6, by: T.friend && T.riders.has(T.friend) ? T.friend : null, kind: 'troll' }); }   // whoever is in the way of the club
      if (a === ACT.stomp) for (const [e, m] of crit.all) { if (e === T.e || m.k.mass > 5 || m.k.sky || m.hp <= 0) continue; const q = c.pos.get(e); if (q && Math.hypot(q.x - p.x, q.z - p.z) < 4 && Math.abs(q.y - p.y) < 1) harm.hurt(e, 5, { from: p, kb: 6, up: 5, kind: 'troll' }); }   // small things fly
    }
    /** the end of whoever is in its hand */
    function swallow(T) { const s = T.held; if (!s) return; T.held = null; D(T).held = 0; harm.hurt(s.e, 20, { kind: 'eaten', src: T.e }); if (!survival.busy(s)) { off(s, .15, 0, 5, 0); return; } T.meal = true; T.next = ACT.chew; events.emit('eaten', s, T.e); }
    function hurl(T, p, yaw) {
      const s = T.target || T.prey, q = s && (typeof s === 'number' ? c.pos.get(s) : sessions.pos(s)); if (!q) return; const x = p.x + Math.sin(yaw) * 1.2, y = p.y + 4.7, z = p.z + Math.cos(yaw) * 1.2, v = typeof s === 'number' ? { x: 0, z: 0 } : c.vel.get(s.e) || { x: 0, z: 0 }, t = Math.max(.5, Math.hypot(q.x - x, q.z - z) / ROCK.speed), tx = q.x + v.x * t * .7, tz = q.z + v.z * t * .7;
      const r = { x, y, z, vx: (tx - x) / t, vy: (q.y + .6 - y) / t + ROCK.g * t / 2, vz: (tz - z) / t, t: 0, by: T }; rocks.push(r); sessions.broadcast('troll_rock', { x, y, z, vx: r.vx, vy: r.vy, vz: r.vz, look: D(T).look % 3 });
    }
    function flyRocks(dt) {
      for (let i = rocks.length; i--;) {
        const r = rocks[i]; r.t += dt; let hit = r.t > 6; for (let k = 0; k < 3 && !hit; k++) { const h = dt / 3; r.vy -= ROCK.g * h; r.x += r.vx * h; r.y += r.vy * h; r.z += r.vz * h; if (solid(r.x, r.y, r.z)) { if (walker.trample({ x: r.x, y: r.y - .7, z: r.z }, .8, 1.4)) continue; hit = true; } for (const s of sessions) { const q = sessions.pos(s); if (!r.by.riders.has(s) && Math.hypot(q.x - r.x, q.y + .9 - r.y, q.z - r.z) < 1.25) hit = true; } }
        if (!hit) continue; rocks.splice(i, 1); for (const s of sessions) { const q = sessions.pos(s), d = Math.hypot(q.x - r.x, q.y + .9 - r.y, q.z - r.z); if (d < 2.3 && !c.abilities.get(s.e)?.fly && !r.by.riders.has(s)) struck(r.by, s, d < 1.3 ? 4 : 2, q.x - r.x, q.z - r.z, 7, 5); }
      }
    }
    // ---- walking: straight on where that is possible, else along a way that was searched for. It turns on the spot before it goes, and what is soft gives way
    function head(T, p, q, sp) { const a = to(p, q), off = Math.abs(wrap(a - c.critter.get(T.e).yaw)); T.m.yaw = a; T.m.sp = sp * (off > 1.1 ? .12 : off > .5 ? .55 : 1); c.critter.get(T.e).state = T.angry > 0 || T.prey ? ST.hunt : ST.move; }
    /** one step on the way to q. Returns 'there', 'on' or 'no' (cannot get closer than it is) */
    function walk(T, p, q, sp, near, dt) {
      if (dist(p, q) <= near && Math.abs(q.y - p.y) < 3.5) { T.way = null; still(T); return 'there'; }
      T.wayT -= dt; const w = T.way, moved = w && Math.hypot(w.q.x - q.x, w.q.z - q.z) > Math.max(1.5, dist(p, q) * .2);
      if (!w || moved && T.wayT <= 0 || T.wayT < -4 || w.i >= w.pts.length && !w.whole && T.wayT <= 0) {
        if (searched && w) { /* one search a tick is enough for the whole world */ } else if (!w || T.wayT <= 0) { T.wayT = .7; if (Math.abs(q.y - p.y) < 1.6 && walker.straight(p, q)) T.way = { q: { ...q }, pts: [{ ...q }], i: 0, whole: true, direct: true }; else { searched = true; const f = walker.find(p, q, near); T.way = f ? { q: { ...q }, pts: f.pts, i: 0, whole: f.whole } : { q: { ...q }, pts: [], i: 0, whole: false }; } }
      }
      const W = T.way; if (!W) return 'no'; if (W.direct) W.pts[0] = { ...q };
      if ((T.look = (T.look || 0) - dt) <= 0 && W.pts.length - W.i > 1) { T.look = .2; for (let k = Math.min(W.pts.length - 1, W.i + 7); k > W.i; k--) if (walker.straight(p, W.pts[k])) { W.i = k; break; } }   // the corners of the way are cut where there is room
      while (W.i < W.pts.length && dist(p, W.pts[W.i]) < (W.direct ? .1 : .7)) W.i++; if (W.i >= W.pts.length) { still(T); if (W.whole) T.way = null; return W.whole ? 'there' : 'no'; }
      head(T, p, W.pts[W.i], sp); unstick(T, p, dt); return 'on';
    }
    /** big things get caught: first the way is looked for again, then it backs out sideways, then it finds the nearest place with room */
    function unstick(T, p, dt) {
      const l = T.last || (T.last = { x: p.x, z: p.z, t: 0 }); l.t += dt; if (l.t < .8) return; const got = Math.hypot(p.x - l.x, p.z - l.z), want = Math.min(T.m.sp, 2) * l.t * .3; T.last = { x: p.x, z: p.z, t: 0 }; if (T.m.sp < .5) return; if (got > want) { T.stuck = 0; return; }
      T.stuck++; T.way = null; T.wayT = 0; walker.trample(p, 1.9, 5.2, 80); if (T.stuck === 2 || T.stuck === 3) { const a = T.m.yaw + (T.stuck === 2 ? 1.8 : -1.8), q = front(p, a, 2.5); T.way = { q: { ...q }, pts: [q], i: 0, whole: true }; T.wayT = 1; }
      if (T.stuck > 3) { T.stuck = 0; const r = walker.room(p, T.m.k.w, T.m.k.h), f = walker.find(p, front(p, rnd(0, 6.28), 6), 1); if (r) Object.assign(p, r); if (f && f.pts.length > 1) { T.way = { q: f.pts[f.pts.length - 1], pts: f.pts, i: 1, whole: true }; T.wayT = 2; } else T.wait = 0; }
    }

    /** somebody is on it. Returns true when that is all it can think about now */
    function ridden(T, p, dt) {
      const [s] = T.riders.keys(); T.felt += dt; if (T.friend) { calmDown(T); D(T).mood = MOOD.friend; return false; }
      if (playful(T)) { T.angry = 0; if ((T.cool -= dt) <= 0) { T.cool = rnd(6, 11); act(T, pick([ACT.happy, ACT.dance])); say(T, pick([SAY.laugh, SAY.music])); } return !!T.act; }
      const mad = T.angry > 0 || hungry(T); if (T.act || (T.cool -= dt) > 0) return true; T.mark = null; if (!mad && T.felt < 5) { if (T.felt > 1.8 && !T.wonder) { T.wonder = true; act(T, ACT.puzzled); say(T, SAY.what); } return false; }
      still(T); const q = sessions.pos(s), swat = T.lastShake || (mad && chance(.4)); T.lastShake = !swat; if (!mad) say(T, SAY.shoo); if (swat) { T.mark = { s, x: q.x - p.x, y: q.y - p.y, z: q.z - p.z }; act(T, ACT.swat); } else act(T, ACT.shake); T.cool = mad ? rnd(1.2, 2.4) : rnd(2.6, 4.2); return true;
    }
    /** eyes and ears (vanilla/senses): players, and while it is hungry whatever it hunts. Asleep it only hears, as a stone nothing at all */
    function notice(T, p, dt) {
      if ((T.whoT = (T.whoT || 0) - dt) < 0) { T.whoT = .5; T.who = []; for (const s of sessions) if (!c.abilities.get(s.e)?.fly) T.who.push(s.e); if (hungry(T) && !T.friend) for (const { e, m } of rel.all(T.e, 'hunts')) if (m && m.hp > 0 && c.pos.has(e) && dist(c.pos.get(e), p) < 26) T.who.push(e); }
      const stone = T.act === ACT.stone, asleep = T.act === ACT.sleep; senses.sense(T.e, dt, { who: T.who || [], eyes: stone || asleep ? 0 : 1, ears: stone ? 0 : asleep ? .4 : 1 });
    }
    const gone = (T, s, p) => { const q = s && [...sessions].includes(s) && sessions.pos(s); return !q || !survival.on || survival.busy(s) || dist(p, q) > 44 || c.abilities.get(s.e)?.fly; };
    /** after a player: s. Both the angry and the hungry one */
    function fight(T, p, s, dt) {
      const q = sessions.pos(s), d = dist(p, q), dy = q.y - p.y, a = to(p, q), off = Math.abs(wrap(a - c.critter.get(T.e).yaw)), hun = hungry(T); T.cool -= dt; T.rockT -= dt; const flat = Math.abs(dy) < 2.6;
      if (T.cool <= 0 && flat && d < 5) {
        if (off < .55 && d < 3.9 && chance(hun ? .62 : .25)) { act(T, ACT.grab); T.cool = rnd(.7, 1.3); return; } if (d < 2.6 && chance(.55)) { act(T, ACT.stomp); T.cool = rnd(.8, 1.6); return; }
        if (off < .55) { act(T, d < 4 ? chance(.55) ? ACT.smash : ACT.sweep : ACT.stomp); T.cool = rnd(.9, 2); return; }
      }
      if (T.cool <= 0 && !flat && dy > 0 && dy < 4.3 && d < 3.9 && off < .55) { act(T, ACT.grab); T.cool = 1; return; }   // its arms are long: up on a wall is not out of reach
      if (d < 3 && flat) { T.m.yaw = a; still(T); return; }
      if (T.pace && (T.pace.t -= dt) > 0) { if (walk(T, p, T.pace, T.m.k.run * .55, 1.2, dt) === 'on') return; T.pace = null; }   // no way up to him: it does not stand and stare, it goes round looking for one
      const r = walk(T, p, q, T.m.k.run * (hun ? 1 : .82), 2.7, dt);
      if ((r === 'no' || !flat && d < 9 || d > 8) && T.rockT <= 0 && T.cool <= 0 && (d > 3.4 || !flat) && d < 26) { if (off < .5) { T.rockT = r === 'no' || !flat ? rnd(2, 3.5) : rnd(6, 10); T.cool = .5; act(T, ACT.throw); } else { T.m.yaw = a; still(T); } }
      else if (r === 'no') { T.m.yaw = a; still(T); if ((T.noT = (T.noT || 0) + dt) > 1.6) { T.noT = 0; const g = front(p, a + pick([-1, 1]) * rnd(.8, 1.7), rnd(5, 9)); T.pace = { ...g, t: 3 }; T.way = null; T.wayT = 0; } }
    }
    function hunt(T, p, dt) {   // hungry: looks for somebody. Players first
      const s = T.prey; if (s && typeof s !== 'number') { if (gone(T, s, p) || (T.lost = senses.where(T.e, s.e)?.fresh ? 0 : T.lost + dt) > 7) { T.prey = null; still(T); T.way = null; T.lost = 0; act(T, ACT.puzzled); say(T, SAY.belly); return true; } if (T.sayT <= 0 && chance(dt * .35)) say(T, pick([SAY.prey, SAY.meat]), 2.4);
        if (T.lost > 1) { const q = senses.where(T.e, s.e); if (!q || walk(T, p, q, T.m.k.run * .6, 2, dt) !== 'on') { still(T); if (T.sayT <= 0) say(T, SAY.what, 1.6); T.m.yaw += Math.sin(T.lost * 1.6) * dt * 1.6; T.lost += dt * .5; } return true; }   // where did he go? To the last place it knew, and a look round there
        fight(T, p, s, dt); return true; }
      let best = null, bs = 1e9; if (hungry(T)) for (const { s: o } of rel.all(T.e, 'hunts')) { if (!o || gone(T, o, p) || T.riders.has(o) || !senses.aware(T.e, o.e)) continue; const q = sessions.pos(o), d = dist(p, q); if (d < bs && Math.abs(q.y - p.y) < 14) { bs = d; best = o; } }
      if (best) { T.prey = best; T.way = null; T.lost = 0; act(T, ACT.roar); T.cool = .3; T.rockT = 3; say(T, SAY.prey, 5); return true; }
      if (typeof s === 'number') { const q = c.pos.get(s); if (!q || dist(p, q) > 24 || (T.lost += dt) > 14) { T.prey = null; T.lost = 0; return false; } const a = Math.abs(wrap(to(p, q) - c.critter.get(T.e).yaw)); T.cool -= dt; if (dist(p, q) < 4.6 && T.cool <= 0) { let n = 0; for (const [o, m] of crit.all) { const w = c.pos.get(o); if (o !== T.e && m.hp > 0 && (m.k.mass || 1) < 5 && w && dist(p, w) < 4.2 && Math.abs(w.y - p.y) < 2) n++; } if (n > 1) { act(T, chance(.5) ? ACT.stomp : ACT.sweep); T.cool = rnd(1.4, 2.6); return true; } }   // several of them: it lashes out
        if (dist(p, q) < 3.2) { if (a < .5) { act(T, ACT.grab); T.cool = 1; } else { T.m.yaw = to(p, q); still(T); } } else if (walk(T, p, q, T.m.k.run * .8, 2.4, dt) === 'no') T.prey = null; return true; }
      if (!hungry(T)) return false; if ((T.sniffT = (T.sniffT || 0) - dt) <= 0) { T.sniffT = 1.5; let e = null, bd = 13; for (const { e: o, m } of rel.all(T.e, 'hunts')) { if (!m || m.hp <= 0 || !senses.aware(T.e, o)) continue; const q = c.pos.get(o), d = q ? dist(p, q) : 99; if (d < bd && Math.abs(q.y - p.y) < 3) { bd = d; e = o; } } if (e !== null) { T.prey = e; T.lost = 0; say(T, SAY.meat); return true; } }
      return false;
    }
    /** nothing special: it strolls, sits, sleeps, scratches */
    function calm(T, p, dt) {
      if (T.friend && steered(T, p, dt)) return;
      const v = senses.guest(T.e, 44), s = v?.s, q = v?.q, d = v ? v.d : 99, play = playful(T), hun = hungry(T);
      if (T.friend) { const f = sessions.pos(T.friend), on = T.riders.has(T.friend); if (on) { /* carries you where it likes: slowly on */ } else if (f && dist(p, f) > 5) { walk(T, p, f, Math.min(T.m.k.run * .8, 1.2 + (dist(p, f) - 5) * .3), 4.5, dt); return; } }
      else if (play && d < 16 && !T.riders.size && !c.abilities.get(s.e)?.fly) {   // glad to see somebody: waves, comes closer, dances
        if (!T.greeted) { T.greeted = true; T.m.yaw = to(p, q); act(T, ACT.wave); say(T, pick([SAY.music, SAY.laugh])); return; } if ((T.fun = (T.fun ?? 3) - dt) <= 0) { T.fun = rnd(5, 10); T.m.yaw = to(p, q); act(T, pick([ACT.dance, ACT.happy, ACT.wave, ACT.dance])); say(T, pick([SAY.music, SAY.laugh, SAY.apple, SAY.apple])); return; }
        if (d > 5.5 && (T.stroll = (T.stroll || 0) + dt) < 14) { walk(T, p, q, T.m.k.speed * 1.35, 4.8, dt); return; } if (T.stroll > 14) T.stroll = d > 5.5 ? T.stroll : 0; if (d <= 5.5) { T.stroll = 0; T.m.yaw = to(p, q); still(T); return; }
      } else if (!play && d < 7 && survival.on && !c.abilities.get(s.e)?.fly) { T.stare += dt; if (T.stare > .6 && !T.riders.size) { still(T); T.m.yaw = to(p, q); if (!T.greeted) { T.greeted = true; act(T, ACT.sniff); say(T, SAY.what); return; } if (d < 4.2 && c.avatar.get(s.e)?.held === 'sword' && T.stare > 7) { T.stare = 0; anger(T, s); return; } if (T.stare < 14) return; } } else { T.stare = Math.max(0, T.stare - dt * .5); if (d > 18) T.greeted = false; }
      // something was there: it turns to it and wonders, and if it is hungry it goes and looks
      T.hintT = (T.hintT || 0) - dt; const h = !v && !T.friend && !T.riders.size && T.hintT < 0 && senses.hint(T.e); if (h) { T.hintT = 5; T.way = null; still(T); T.m.yaw = to(p, h); say(T, SAY.what, 1.8); T.wait = 2; T.stroll2 = null; T.follow = hun ? { x: h.x, y: h.y, z: h.z } : null; return; }
      if (T.follow && T.wait < .3) { T.stroll2 = T.follow; T.follow = null; T.wait = 9; }
      if ((T.wait -= dt) > 0) { if (T.stroll2) { const r = walk(T, p, T.stroll2, T.m.k.speed * (hun ? 1.4 : 1), 1.6, dt); if (r !== 'on') { T.stroll2 = null; T.wait = Math.min(T.wait, 1); } } return; } T.stroll2 = null; T.way = null; still(T); T.wait = rnd(1, 3);
      const r = Math.random(), dark = night(); if (T.riders.size && !T.friend) return; if (r < (hun ? .7 : .42) && !(T.full > 0)) { T.wait = rnd(7, 14); const a = dist(p, T.home) > 26 ? to(p, T.home) : c.critter.get(T.e).yaw + rnd(-1.5, 1.5), g = front(p, a, rnd(6, 14)); T.stroll2 = g; }
      else if (hun) { act(T, pick([ACT.belly, ACT.sniff, ACT.belly])); say(T, SAY.belly); } else if (r < .58 || T.full > 0) act(T, ACT.sit, rnd(9, 18)); else if (r < (dark ? .62 : .7)) { act(T, ACT.sleep, rnd(16, 34)); say(T, SAY.sleep, 12); } else act(T, pick(play ? [ACT.dance, ACT.sniff, ACT.happy, ACT.pick] : [ACT.scratch, ACT.sniff, ACT.yawn, ACT.pick]));
    }
    // ---- where they live: spawn.json. By day they stand about as stones
    spawner.kind('troll', { make({ x, y, z, variant, cave }) { const e = crit.add('troll', x, y, z); if (e !== null) adopt(e, { kind: KINDS.indexOf(variant), wild: true, stone: !night() && !cave }); return e; } });
    const WORDS = [...KINDS, ...TEMPERS, 'stone', 'angry', 'friend'];
    commands.thing('troll', { usage: '/troll [forest|rock|frost] [hungry|neutral|playful] [stone|angry|friend]', help: 'stone = one that sleeps as a stone until night', make(s, i, a) {
      const kind = a.map(x => KINDS.indexOf(x)).find(i => i >= 0), bad = a.find(x => !WORDS.includes(x)); if (bad) throw new Error('usage: /troll [forest|rock|frost] [hungry|neutral|playful] [stone|angry|friend]'); const p = sessions.pos(s), v = c.avatar.get(s.e).yaw; let q = null;
      for (const d of a.includes('hungry') ? [14, 12, 16, 10, 7, 5] : [5.5, 7, 4.5, 9]) {   // the hungry one leaves a head start
        for (const o of [0, .5, -.5, 1, -1, 2, -2, 3.1]) { const x = Math.floor(p.x + Math.sin(v + o) * d) + .5, z = Math.floor(p.z + Math.cos(v + o) * d) + .5; for (let y = Math.floor(p.y) + 6; y > p.y - 9; y--) { if (!physics.overlaps(x - 1.1, y, z - 1.1, x + 1.1, y + 4, z + 1.1)) { if ([[0, 0], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([i, j]) => solid(x + i, y - 1, z + j))) { q = { x, y, z }; break; } } } if (q) break; } if (q) break; }
      if (!q) throw new Error('no room for a troll here'); const t = a.map(x => TEMPERS.indexOf(x)).find(i => i >= 0), friend = a.includes('friend'), e = crit.add('troll', q.x, q.y + .02, q.z), T = adopt(e, { kind, wild: a.includes('stone'), stone: a.includes('stone'), temper: friend ? TEMPER.playful : t }); c.critter.get(e).yaw = T.m.yaw = to(q, p); if (a.includes('angry')) anger(T, s); if (friend) befriend(T, s);
      return `A ${TEMPERS[temper(T)]} ${KINDS[D(T).look % 3]} troll${a.includes('stone') ? ', turned to stone' : ''}. ${hungry(T) ? 'Run!' : 'Jump at it, or walk against it, to climb up'}`;
    } });
    senses.sneak('troll', e => { adopt(e, { temper: TEMPER.hungry }).wait = 12; });
    senses.tells('troll', e => { const T = mind.get(e); if (!T) return null; const s = T.target || T.prey, who = !s ? '' : typeof s === 'number' ? rel.kindOf(s) : s.name; return { state: T.angry > 0 ? 'angry' : T.friend ? 'friend' : hungry(T) ? 'hungry' : playful(T) ? 'playful' : 'calm', doing: T.act ? NAMES[T.act] : T.m.sp > .3 ? who ? 'goes for ' + who : 'walks' : 'stands', why: T.riders.size ? 'somebody is on it' : who && T.act ? 'because of ' + who : '' }; });   // over its head in the debug view (/mind)
    return {
      all: mind, adopt, anger, act, petrify, topple, take, temper, walker, rocks,
      update(dt) {
        searched = false;
        for (const e of minds.strays('troll')) adopt(e); if (rocks.length) flyRocks(dt);
        minds.run(mind, dt, { stunned: false, think(T, p, cr) {
          notice(T, p, dt); const m = T.m; T.t += dt; T.left += dt; T.stabT -= dt; T.full = Math.max(0, (T.full || 0) - dt); T.leg = Math.max(0, T.leg - dt * 1.2); if (T.riders.size) T.left = 0; else { T.felt = 0; T.wonder = false; if (T.climbs && (T.climbT += dt) > 90) T.climbs = 0; } if (T.sayT > 0 && (T.sayT -= dt) <= 0) say(T, 0, 0);
          if (T.act === ACT.stone) { still(T); status.clear(T.e, 'stunned'); m.yaw = cr.yaw; if (T.wild && night()) { T.stoneT += dt; if (T.stoneT > 3) { status.clear(T.e, 'safe'); act(T, ACT.wake); T.stoneT = 0; } } return; }
          if (T.wild && !night() && T.act !== ACT.wake && weather.openSky(Math.floor(p.x), Math.floor(p.y + 4), Math.floor(p.z))) { if ((T.stoneT += dt) > 4) { T.stoneT = 0; petrify(T); return; } }
          if (temper(T) === TEMPER.neutral && T.wild && (T.belly -= dt) <= 0 && !T.riders.size && !T.angry) { temper(T, TEMPER.hungry); say(T, SAY.belly); }
          if (m.sp > .3) { const f = front(p, cr.yaw, .5); walker.trample(f, 1.35, 4.9); if (m.bump > 0) { m.bump = 0; walker.trample(p, 1.7, 7.6, 120); } }   // treetops, bushes, pumpkins: gone (more above it when it could not step up)
          if (T.held) { if (survival.busy(T.held) && T.act !== ACT.eat) drop(T, 0, 3, 0); else if ((T.wrig = Math.max(0, T.wrig - dt * 1.1)) >= WRIGGLE) { const f = { x: Math.sin(cr.yaw), z: Math.cos(cr.yaw) }; drop(T, f.x * 9, 7, f.z * 9); act(T, ACT.ouch); say(T, SAY.tear, 2); T.cool = 1.6; return; } }
          if (T.fed_up > 0 && ![ACT.wake, ACT.topple].includes(T.act) && (T.fed_up -= dt) <= 0 && T.riders.size) { anger(T, [...T.riders.keys()][0]); return; }   // climbed once too often: whatever it was doing
          if (T.act) {
            const hit = HIT[T.act]; if (hit && !T.hit && T.t >= hit) { const a = T.act; T.hit = true; strike(T); if (T.act !== a) return; } still(T); const foe = T.target || (typeof T.prey === 'object' ? T.prey : null);
            if ([ACT.smash, ACT.sweep, ACT.grab, ACT.throw].includes(T.act) && T.t < hit * .6) { const q = foe ? sessions.pos(foe) : typeof T.prey === 'number' ? c.pos.get(T.prey) : null; if (q) m.yaw = to(p, q); }
            if ((T.act === ACT.sit || T.act === ACT.sleep) && T.riders.size && !T.friend && !playful(T) && T.felt > (T.act === ACT.sleep ? 7 : 4)) { act(T, ACT.puzzled); say(T, SAY.what); return; }
            if (hungry(T) && T.act === ACT.sit) { act(T, 0); return; } if ((T.act === ACT.sit || T.act === ACT.sleep) && !T.friend && !T.riders.size && senses.hint(T.e)?.n > (T.act === ACT.sleep ? .5 : 0)) { act(T, 0); T.hintT = 0; return; }   // a noise: up, and see what it was
            if (T.t >= T.dur) { const n = T.next; T.next = null; if (T.act === ACT.chew && T.meal) { T.meal = false; fed(T); say(T, SAY.heart, 3); } act(T, n || 0); } return;
          }
          if (!T.friend && !(T.angry > 0) && (T.missT = (T.missT ?? 1) - dt) < 0) { T.missT = 1; const s = rel.friend(T.e); if (s && dist(p, sessions.pos(s)) < 40) { befriend(T, s); say(T, SAY.heart, 3); } }   // a friend is back, or it has got over what made it angry
          if (T.riders.size && ridden(T, p, dt)) return;
          if (T.angry > 0) { T.angry -= dt; const s = T.target; if (T.angry <= 0 || gone(T, s, p)) { calmDown(T); act(T, ACT.puzzled); T.wait = 2; T.way = null; return; } if (dist(p, sessions.pos(s)) < 9) T.angry = Math.max(T.angry, 8); if (T.riders.has(s)) { still(T); return; } fight(T, p, s, dt); }
          else if ((hungry(T) || typeof T.prey === 'number') && survival.on && !T.riders.size && hunt(T, p, dt)) return; else if (T.riders.size && !T.friend && !playful(T)) still(T); else calm(T, p, dt);
        } });
      },
    };
  },
};
export default { systems: [trolls] };
