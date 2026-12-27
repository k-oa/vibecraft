// What goblins feel about others (server; used by server.js, which owns their bodies and jobs):
// Who likes, hates and fears whom is kept in vanilla/relations: a camp is a group there ('camp:' and its key), and one that likes a player itself stays out of it when its camp goes for him.
//   gifts      somebody with an apple in the hand and no fight behind him is not an enemy: they come and look. A gift makes a goblin follow you, two make you
//              welcome in its camp: nobody attacks, they wave back and dance along. One blow, and it is over for a minute, and the camp starts again from nothing
//   mercy      the last one left may throw its weapon away and kneel (mode 'yield'). Spare it, and it remembers
//   friends    somebody badly hurt is comforted when the fight is over
//   succubus   one of them is in her arms: the others come at her together (rally), and any blow makes her let go
//   trolls     a troll near by: the first to see it blows the horn. An angry or hungry one is attacked if enough of them are armed (blows on the legs bring it
//              down, just as yours do), else they run (mode 'troll'); a peaceful one is only watched from a distance
import { ACT, BARE, BOW, WEAPONS, kind, gest, S } from './shared.js';
import { ST } from '../critters/states.js';
import { rnd, pick, chance, dist } from '../critters/minds.js';
import { ACT as TROLL } from '../trolls/shared.js';

export function bonds({ c, senses, status, rel, crit, harm, use, effects, mind, sessions, players, say, play, act, face, go, drift, hold, drop, start, calm }) {
  let now = 0; const held = s => c.avatar.get(s.e)?.held, /** whom it belongs to: its camp, or nobody but itself */ ours = g => rel.group(g.e) || g.e, trust = (g, s) => rel.points(g.e, s.e) > 0 ? 9 : Math.max(0, rel.points(ours(g), s.e)),
    /** he has struck one of them, and it is not forgotten */ foe = (g, s) => { const r = rel.of(g.e, s.e); return r.from !== 'kind' && r.feel === 'hates'; }, alive = g => g && !g.m.dead && g.m.hp > 0, near = (g, r) => { const p = c.pos.get(g.e); return [...mind.values()].filter(o => o !== g && alive(o) && dist(c.pos.get(o.e), p) < r); };
  const enemy = (g, e) => ['hates', 'fears', 'hunts'].includes(rel.feels(g.e, e));
  const B = {
    trust, friend: g => rel.friend(g.e),
    /** does this goblin let that player come near? */
    peace: (g, s) => rel.feels(g.e, s.e) !== 'hates' || !foe(g, s) && use.food(s),
    /** it looks at a friend, or at the apple */
    greet(g, p, s, q) {
      g.notice = .8; if (g.do || g.job && ['sleep', 'beg', 'follow', 'dance', 'comfort'].includes(g.job.k)) return; const T = trust(g, s), d = dist(p, q);
      if (T < 2) { if (d < 9 && chance(.3)) { g.job = { k: 'follow', t: rnd(3, 6), s }; say(g, pick([S.meat, S.what, S.heart]), 1.8); } return; }
      if (d < 10 && !(g.hi > now)) { g.hi = now + rnd(40, 90); face(g, q); play(g, pick(['wave', 'joy', 'salute', 'wave'])); say(g, pick([S.heart, S.sun, S.thumb]), 2); }
    },
    /** an apple, or a pat */
    pet(g, s) {
      if (g.mode === 'troll') return true; if (!use.food(s) || foe(g, s) || !use.feed(s)) return false; const k = g.camp, first = rel.points(g.e, s.e) <= 0; rel.like(g.e, s.e, 1, { secs: 240 }); g.job = null; g.do = null; const n = k ? rel.like(ours(g), s.e) : 9;
      face(g, sessions.pos(s)); play(g, first ? 'joy' : pick(['spinaround', 'laugh', 'cartwheel'])); g.next = 'hum'; say(g, S.heart, 3); effects.play('hearts', g.e); g.m.hp = Math.min(g.m.k.hp, g.m.hp + 8);
      s.say(first && n < 2 ? 'The goblin likes you and comes along' : n === 2 ? 'You are welcome in this goblin camp now' : 'The goblin is happy'); if (n === 2) for (const o of near(g, 24)) if (o.camp === k && o.mode !== 'troll') { if (o.mode !== 'idle') calm(o); o.next = pick(['clap', 'joy', 'wave']); say(o, pick([S.heart, S.star, S.thumb]), 2.2); } return true;
    },
    /** struck by a player: its friendship ends and that of its camp, a kneeling one runs. Another one who likes him keeps out of it */
    struck(g, s) { if (!s) return; const was = trust(g, s) >= 2; rel.forget(g.e, s.e); rel.turn(ours(g), s.e, 'hates', 60); if (was) s.say('The goblins do not trust you any more'); if (g.mode === 'yield') { g.mode = 'flee'; g.fleeT = 9; g.target = s; } },
    /** alone against somebody: gives up? */
    yields(g, s, p) { if (!s || g.gaveUp || near(g, 16).length || !chance(.6)) return false; g.gaveUp = true; g.mode = 'yield'; g.yieldT = 7; g.target = s; g.do = null; g.job = null; const G = c.goblin.get(g.e); if (kind(G.weapon)) { drop(c.pos.get(g.e), G.weapon); hold(g, BARE); g.lootT = 15; } say(g, S.flag, 6.5); void p; return true; },
    yielding(g, p, cr, dt) {
      const s = g.target, q = s && [...sessions].includes(s) && sessions.pos(s); cr.state = ST.idle; g.m.sp = 0; act(g, gest('cower')); if (q) face(g, q); if ((g.yieldT -= dt) > 0) return; calm(g); g.notice = 25; act(g, 0); if (!q || dist(p, q) > 20) return;
      play(g, 'salute'); g.next = 'joy'; say(g, S.heart, 3); if (rel.points(ours(g), s.e) < 1) { rel.forget(ours(g), s.e); if (g.camp) rel.like(ours(g), s.e); } rel.like(g.e, s.e, 1, { secs: 90 }); s.say('It is grateful that you spared it');
    },
    // ---- trolls, and whoever else they fear or hate
    /** looks round for one now and then; true when it now has other things on its mind */
    watch(g, p, dt) {
      if (g.mode === 'troll' || g.mode === 'yield' || (g.trollT = (g.trollT ?? rnd(0, .8)) - dt) > 0) return false; g.trollT = .8; let e = null, bd = g.job?.k === 'sleep' && g.job.there ? 7 : 18; for (const [i, m] of crit.all) { const q = c.pos.get(i); if (i === g.e || m.hp <= 0 || !q || Math.abs(q.y - p.y) > 8) continue; const d = dist(p, q); if (d >= bd || !(enemy(g, i) || rel.is(i, 'giant')) || status.stops(i, 'harm') || !senses.finds(g.e, i, 7)) continue; bd = d; e = i; } if (e === null) return false;
      if (!enemy(g, e)) { if (g.mode === 'idle' && !g.do && bd < 12 && !(g.stareT > now)) { g.stareT = now + rnd(14, 30); face(g, c.pos.get(e)); g.job = null; play(g, bd < 6 ? 'cower' : pick(['look', 'point'])); say(g, S.alert, 1.6); } return false; }
      const all = [g, ...near(g, 24)].filter(o => ['idle', 'fight', 'alert'].includes(o.mode)), armed = all.filter(o => kind(c.goblin.get(o.e).weapon)), gang = armed.length >= 3; let i = 0; say(g, S.horn, 2.4); face(g, c.pos.get(e));
      for (const o of all) { o.mode = 'troll'; o.foe = e; o.job = o.do = null; o.next = null; o.gang = gang && (o.brave > .2 || !!kind(c.goblin.get(o.e).weapon)); o.ring = i++ / all.length * 6.283; o.cool = rnd(.6, 2.2); o.wait = o === g ? 1.4 : rnd(.3, 1); o.back = 0; } return true;
    },
    /** somebody (foe) has hold of `of`, one of them: everybody near by goes at her. of itself, once it is free, too */
    rally(of, foe) { const p = c.pos.get(foe); if (!p) return; rel.turn(rel.group(of) || of, foe, 'hates', 60); let i = 0; for (const o of mind.values()) if (alive(o) && !status.captive(o.e) && !['troll', 'yield'].includes(o.mode) && dist(c.pos.get(o.e), p) < 20) { o.mode = 'troll'; o.foe = foe; o.job = o.do = null; o.next = null; o.gang = true; o.ring = i++ * 2.4; o.cool = rnd(.3, 1); o.wait = o.e === of ? .8 : rnd(.2, .7); o.back = 0; say(o, pick([S.angry, S.alert, S.horn]), 1.6); } },
    facing(g, p, cr, dt) {   // the shock is short when it is close already
      const e = g.foe, m = crit.all.get(e), q = c.pos.get(e); if (!m || !q || m.hp <= 0 || m.dead) { const won = !!q; calm(g); g.notice = 6; g.job = null; if (won && g.gang) { play(g, pick(['joy', 'cartwheel', 'flex', 'spinaround'])); g.next = pick(['laugh', 'clap', 'joy']); say(g, pick([S.star, S.laugh, S.music]), 3); } return; }
      const d = dist(p, q), G = c.goblin.get(g.e), W = WEAPONS[kind(G.weapon)], a = Math.atan2(p.x - q.x, p.z - q.z), run = g.m.k.run; if (status.stops(g.foe, 'harm') || d > 34 || !g.gang && !enemy(g, e)) { calm(g); say(g, S.what, 1.4); return; }
      if (g.wait > 0) { g.wait -= dt * (d < 8 ? 2.6 : 1); cr.state = ST.idle; g.m.sp = 0; face(g, q); act(g, ACT.alert); return; } g.cool -= dt; g.back -= dt;
      if (!g.gang || g.m.hp < g.m.k.hp * .3) {   // away from here
        if (d > 19) { cr.state = ST.idle; g.m.sp = 0; act(g, gest('cower')); face(g, q); if ((g.calmT = (g.calmT || 0) + dt) > 9) { g.calmT = 0; calm(g); g.trollT = 4; } return; } cr.state = ST.hunt; act(g, 0); if (!drift(g, p, a + Math.sin(now * 2 + g.ring) * .35, run * 1.1, dt)) { cr.state = ST.idle; act(g, gest('cower')); face(g, q); return; } if (chance(dt * .4)) say(g, pick([S.skull, S.tear, S.alert]), 1.3); return;
      }
      const down = c.troll.get(e)?.act === TROLL.topple, reach = (kind(G.weapon) === BOW ? 1.55 : W.reach) + 1.3; if (g.cool <= 0 && d < reach && Math.abs(q.y - p.y) < 2) { face(g, q); g.cool = rnd(1.2, 2.2) * (down ? .6 : 1); g.back = down ? 0 : rnd(.5, 1); start(g, 'hit', .4, !W.move ? ACT.punch : W.move === 'swing' ? ACT.whip : ACT.stab); harm.hurt(e, 1.5 + W.dmg * .8, { from: p, kind: 'sword', src: g.e }); return; }
      act(g, 0); if (g.back > 0 && d < 5.5) { cr.state = ST.hunt; if (!drift(g, p, a + g.side * .7, run * .9, dt)) face(g, q); return; } const R = g.cool <= .4 ? reach * .8 : 4.6; g.ring += dt * .25 * g.side; const x = q.x + Math.sin(g.ring) * R, z = q.z + Math.cos(g.ring) * R; if (Math.hypot(x - p.x, z - p.z) < .7) { cr.state = ST.hunt; g.m.sp = 0; face(g, q); if (!g.do && chance(dt * .3)) { play(g, 'taunt', 1.1); say(g, S.angry, 1.2); } } else go(g, p, x, z, run, dt, .5);
    },
    // ---- small kindnesses, called while idle; true when there is something to do
    idle(g, p, dt) {
      if ((g.kindT = (g.kindT ?? rnd(0, 1)) - dt) > 0) return false; g.kindT = 1; if (g.do) return false; const jk = g.job?.k; const bond = rel.friend(g.e); if (jk === 'comfort' || jk === 'sleep' && !bond) return false;
      for (const s of sessions) { const a = c.avatar.get(s.e), q = sessions.pos(s); if (!a || foe(g, s) || dist(p, q) > 11 || Math.abs(q.y - p.y) > 4 || trust(g, s) < 1) continue; if (a.anim === 3) { if (jk !== 'dance') { g.job = { k: 'dance', t: 3 }; say(g, S.music, 2); } else g.job.t = 3; return true; } if ((a.anim === 0 || a.anim === 1) && !(g.backT > now)) { g.backT = now + 5; face(g, q); play(g, a.anim ? 'joy' : 'wave'); say(g, S.heart, 1.6); return true; } }
      if (bond && jk !== 'follow') { const q = sessions.pos(bond), d = dist(p, q); if (d > 4.5 && d < 45) { g.job = { k: 'follow', t: 10, s: bond }; return true; } }
      if (!g.want && chance(.4)) for (const o of near(g, 9)) if (o.mode === 'idle' && o.m.hp < o.m.k.hp * .65 && !(o.kissed > now) && !(o.job?.k === 'sleep')) { o.kissed = now + 25; g.job = { k: 'comfort', t: 7, o }; o.job = null; play(o, 'cry', 2.8); return true; } return false;
    },
    comfort(g, j, p, cr, dt) { const o = j.o, q = c.pos.get(o.e); if (!alive(o) || o.mode !== 'idle' || !q) { g.job = null; return; } if (dist(p, q) > 1.3) { act(g, 0); go(g, p, q.x, q.z, 1.9, dt, 1.1); return; } face(g, q); face(o, p); cr.state = ST.idle; g.m.sp = 0; act(g, gest('rub')); o.job = null; if (!j.did) { j.did = true; j.t = 3.2; say(g, S.heart, 2.4); say(o, S.tear, 1.6); play(o, 'cry', 2.2); o.next = 'joy'; } o.m.hp = Math.min(o.m.k.hp, o.m.hp + dt * 3); c.critter.get(o.e).hp = Math.round(o.m.hp / o.m.k.hp * 100); },
    tick(dt) {
      now += dt; for (const g of mind.values()) { const s = g.do && g.mode === 'idle' && rel.friend(g.e); if (!s) continue; const d = dist(c.pos.get(g.e), sessions.pos(s)); if (d > 8 && d < 45) { g.do = null; g.next = null; g.kindT = 0; } }   // a friend walks away: enough of dancing
    },
  };
  return B;
}
