// The minds of the mermaids (server). A HOME is a rock with the edges to sit on (seats, found in the world, so any flat stone over the water will do), who lives there, and how far they trust each player:
//   0..   shy       who comes fast, close or with a sword sees them jump into the water; later two eyes look out of it from afar
//   3..   curious   they stay, wave, take gifts, and begin to play tricks
//   6..   friends   swim along, leap beside you, now and then a present
// Trust grows while somebody is near and calm, with gifts and with every trick that ends well; a blow ends it for a while (`foe`).
// What one of them is doing is a JOB: { k, t, ... } (rest, swim, hide, peek, splash, steal, tug, trade, save, follow, flee); on the rock (`seat`) she combs, sings, naps. Swimming is drive(): her own physics, because a fish of
// game/critters never looks out of the water; a leap (onto the rock, off it, for fun) is a curve through the air (`hop`).
import { cellLiquid } from '../../shared/world/coords.js';
import { ST } from '../critters/states.js';
import { rnd, chance, pick, wrap, dist } from '../critters/minds.js';
import { ACTS, A, SPLASH_AT, KISS_FROM, KISS_TO, SNATCH_AT, GIFT_AT, FLOAT, PEEK, SONG } from './shared.js';
import { WANTS, bring } from './treasure.js';
const SHY = 3,
  FRIEND = 6,
  HOLD = 9; // HOLD: seconds somebody without air holds on while a mermaid is on her way

const mermaids = {
  name: 'mermaids',
  order: 57.8,
  deps: ['ecs', 'entities', 'events', 'sessions', 'world', 'registry', 'physics', 'commands', 'items',
    'system:critters', 'system:players', 'system:push', 'system:survival', 'system:minds', 'system:effects',
    'system:time', 'system:matter', 'system:status', 'system:relations', 'system:spawner', 'system:senses'
  ],
  create({
    ecs,
    entities,
    events,
    sessions,
    world,
    physics,
    commands,
    items,
    'system:critters': crit,
    'system:players': players,
    'system:push': push,
    'system:survival': survival,
    'system:minds': minds,
    'system:effects': effects,
    'system:time': time,
    'system:matter': matter,
    'system:status': status,
    'system:relations': rel,
    'system:spawner': spawner,
    'system:senses': senses
  }) {
    const c = ecs.c,
      mind = new Map(),
      homes = new Map(),
      F = Math.floor,
      at = e => c.pos.get(e);
    const night = () => time.night(.32),
      fx = (name, p, id) => effects.at(name, p, { id });
    const wet = (x, y, z) => cellLiquid(world.cell(F(x), F(y), F(z))),
      solid = (x, y, z) => physics.solidCell(F(x), F(y), F(z));
    let now = 0,
      look = 0,
      deepT = 0;
    /** height of the water surface over (or at) a point, null where there is none */
    function surf(x, y, z) {
      let h = F(y);
      if (!wet(x, h, z)) {
        if (wet(x, h - 1, z)) h--;
        else if (wet(x, h - 2, z)) h -= 2;
        else return null;
      }
      while (h < y + 40 && wet(x, h + 1, z)) h++;
      return h + .97;
    }
    const deep = (x, y, z) => {
      const s = surf(x, y, z);
      if (s === null) return 0;
      let h = F(s - .5),
        n = 0;
      while (n < 20 && wet(x, h, z)) {
        h--;
        n++;
      }
      return n;
    };
    // ---- the rock
    /** edges to sit on within r of a point: { x, y, z, yaw }: stone one block over the water, free above, water in front */
    function edges(X, Y, Z, r = 10) {
      const out = [];
      for (let x = X - r; x <= X + r; x++)
        for (let z = Z - r; z <= Z + r; z++)
          for (let y = Y; y <= Y + 1; y++) {
            if (!physics.solidCell(x, y, z) || physics.solidCell(x, y + 1, z) || physics.solidCell(x, y + 2, z))
              continue;
            for (const [i, j, yaw] of [
                [1, 0, Math.PI / 2],
                [-1, 0, -Math.PI / 2],
                [0, 1, 0],
                [0, -1, Math.PI]
              ])
              if (!physics.solidCell(x + i, y, z + j) && !physics.solidCell(x + i, y + 1, z + j) && wet(x + i, y -
                  1, z + j) && wet(x + i * 2, y - 1, z + j * 2)) out.push({ x: x + .5 + i * .24, y: y + 1, z: z + .5 + j * .24, yaw, i, j });
          }
      return out;
    }

    function home(key, x, y, z) {
      let H = homes.get(key);
      if (!H) homes.set(key, H = {
        key,
        x,
        y,
        z,
        seats: [],
        who: new Set(),
        songT: rnd(12, 30),
        song: 0,
        t: 0
      });
      H.seats = edges(F(x), F(y), F(z));
      return H;
    }
    const group = H => 'rock:' + H.key,
      trust = (H, s) => rel.points(group(H), s.e),
      like = (H, s, n, most = 9) => {
        const t = Math.max(0, trust(H, s));
        rel.like(group(H), s.e, n, { most });
        if (t < SHY && t + n >= SHY && t < most) s.say('The mermaids are not afraid of you any more');
        else if (t < FRIEND && t + n >= FRIEND && t < most) s.say('The mermaids are your friends now');
      };
    events.on('leave', session => {
      for (const mermaid of mind.values()) {
        if (mermaid.job?.s === session || mermaid.loot?.s === session) {
          cancelHop(mermaid);
          rest(mermaid);
        }
      }
    });
    // ---- one of them
    const D = u => c.mermaid.get(u.e);

    function act(u, a, who = 0) {
      const d = D(u);
      if (!d) return;
      if (u.act === a && !ACTS[a][1]) {
        if (d.who !== who) d.who = who;
        return;
      }
      u.act = a;
      u.at = 0;
      u.done = false;
      d.act = a;
      d.who = who;
      d.n = d.n + 1 & 255;
    }

    function adopt(e, H, seed = Math.floor(Math.random() * 0xffffffff)) {
      const m = crit.all.get(e),
        p = at(e);
      m.own = m.sure = true;
      c.mermaid.set(e, { look: seed >>> 0, act: 0, n: 0, who: 0, seat: 0, thing: '' });
      H ||= home('lone' + e, p.x, (surf(p.x, p.y, p.z) ?? p.y) - .9, p.z);
      const u = {
        e,
        m,
        H,
        act: 0,
        at: 0,
        job: null,
        seat: null,
        hop: null,
        v: { x: 0, y: 0, z: 0 },
        go: null,
        loot: null,
        trickT: rnd(12, 30),
        breath: 0,
        side: chance(.5) ? 1 : -1,
        fun: rnd(4, 12)
      };
      H.who.add(u);
      rel.join(e, group(H));
      mind.set(e, u);
      m.drive = dt => drive(u, dt);
      rest(u);
      return u;
    }
    ecs.onRemove('mermaid', e => {
      const u = mind.get(e);
      if (!u) return;
      cancelHop(u);
      finishJob(u, true);
      free(u);
      u.H.who.delete(u);
      mind.delete(e);
    });
    const free = u => {
        if (u.seat) {
          u.seat.by = null;
          u.seat = null;
          const d = D(u);
          if (d) d.seat = 0;
        }
      },
      face = minds.face,
      foot = u => surf(at(u.e).x, at(u.e).y, at(u.e).z);
    // Reserve the job before any animation. Every exit releases the same resources.
    function finishJob(mermaid, quiet = false) {
      const previous = mermaid.job;
      if (mermaid.loot) giveBack(mermaid, quiet);
      if (previous?.k === 'save' && previous.s.saver === mermaid) previous.s.saver = null;
      if (previous?.k === 'trade') {
        const data = D(mermaid);
        if (data) data.thing = '';
        if (previous.payment && c.inventory.has(previous.s.e)) {
          players.give(previous.s, previous.payment, 1);
          previous.payment = null;
        }
      }
      mermaid.job = null;
      mermaid.wait = null;
      mermaid.go = null;
    }

    function cancelHop(mermaid) {
      const seat = mermaid.hop?.reservedSeat;
      if (seat?.by === mermaid) seat.by = null;
      mermaid.hop = null;
    }

    function job(mermaid, kind, options = {}) {
      // A delayed callback may outlive its session, including during a hop.
      if (options.s && sessions.get(options.s.id) !== options.s) return;
      finishJob(mermaid);
      mermaid.job = {
        k: kind,
        t: 0,
        ...options
      };
      if (mermaid.act && mermaid.act !== A.none) act(mermaid, 0);
    }

    function rest(u) {
      job(u, 'rest', {
        d: rnd(8, 26)
      });
      u.want = null;
    }
    /** through the air to q in a curve h high */
    function hop(u, q, h, then) {
      const p = at(u.e),
        d = Math.hypot(q.x - p.x, q.z - p.z);
      cancelHop(u);
      free(u);
      if (surf(p.x, p.y, p.z) !== null) fx('plunge', { x: p.x, y: foot(u) ?? p.y, z: p.z });
      u.hop = {
        a: {
          ...p
        },
        b: q,
        h,
        t: 0,
        d: Math.max(.55, .35 + d * .1 + h * .1),
        then
      };
      u.m.yaw = Math.atan2(q.x - p.x, q.z - p.z);
      act(u, A.arch);
    }
    /** water to swim to beside a point: tries round about */
    function pool(p, near, far, y = null) {
      for (let i = 0; i < 22; i++) {
        const a = rnd(0, 6.283),
          r = rnd(near, far),
          x = p.x + Math.cos(a) * r,
          z = p.z + Math.sin(a) * r,
          s = surf(x, y ?? p.y, z);
        if (s !== null && deep(x, s - .5, z) >= 2 && !solid(x, s + .5, z)) return { x, y: s, z };
      }
      return null;
    }
    /** off the rock: into the water in front of her */
    function plunge(u, then) {
      const p = at(u.e),
        s = u.seat;
      if (!s) {
        then?.();
        return;
      }
      const q = { x: s.x + s.i * 1.9, y: 0, z: s.z + s.j * 1.9 };
      q.y = (surf(q.x, p.y - 1, q.z) ?? p.y) - 1.7;
      hop(u, q, .7, then);
    }
    // ---- swimming. u.go = { x, y (of her feet), z, sp }: where to, or null: she stays where she is and treads water
    function drive(u, dt) {
      const p = at(u.e),
        m = u.m,
        v = c.vel.get(u.e),
        cr = c.critter.get(u.e);
      if (u.hop) {
        const H = u.hop;
        H.t += dt;
        const k = Math.min(1, H.t / H.d),
          x = H.a.x + (H.b.x - H.a.x) * k,
          z = H.a.z + (H.b.z - H.a.z) * k,
          y = H.a.y + (H.b.y - H.a.y) * k + 4 * H.h * k * (1 - k);
        v.x = (x - p.x) / dt;
        v.y = (y - p.y) / dt;
        v.z = (z - p.z) / dt;
        p.x = x;
        p.y = y;
        p.z = z;
        cr.state = ST.move;
        m.sp = 0;
        turn(u, cr, dt, 10);
        if (k >= 1) {
          u.hop = null;
          act(u, 0);
          v.x *= .4;
          v.z *= .4;
          v.y = 0;
          if (wet(p.x, p.y + .9, p.z)) fx('plunge', { x: p.x, y: foot(u) ?? p.y, z: p.z });
          H.then?.();
        }
        return;
      }
      if (u.seat) {
        const s = u.seat;
        p.x = s.x;
        p.y = s.y;
        p.z = s.z;
        v.x = v.y = v.z = 0;
        m.yaw = s.yaw;
        cr.state = ST.idle;
        turn(u, cr, dt, 8);
        return;
      }
      const top = surf(p.x, p.y + .4, p.z),
        G = u.go;
      let wx = 0,
        wy = 0,
        wz = 0,
        sp = 0;
      if (top === null) {
        v.y -= 14 * dt;
        v.x *= 1 - 2 * dt;
        v.z *= 1 - 2 * dt;
        crit.step(p, m, v, dt);
        if (m.ground && !u.job?.back) {
          const q = pool(p, .5, 9);
          if (q) hop(u, { x: q.x, y: q.y - 1.6, z: q.z }, 1.2);
        }
        m.ground = false;
        return;
      }
      if (G) {
        const dx = G.x - p.x,
          dz = G.z - p.z,
          dy = G.y - p.y,
          d = Math.hypot(dx, dz),
          far = d > .35;
        sp = Math.min(G.sp, 1 + d * 2.2);
        if (far) {
          let a = Math.atan2(dx, dz);
          if (u.round > 0) {
            u.round -= dt;
            a += u.side * 1.25;
          }
          wx = Math.sin(a) * sp;
          wz = Math.cos(a) * sp;
          if (!G.look) m.yaw = a;
        }
        wy = Math.max(-5, Math.min(5, dy * 2.6));
      }
      const kk = Math.min(1, dt * (G ? 4.5 : 2.4));
      v.x += (wx - v.x) * kk;
      v.z += (wz - v.z) * kk;
      v.y += (wy - v.y) * Math.min(1, dt * 5);
      const high = top - (u.peek ? PEEK : FLOAT);
      if (p.y + v.y * dt > high) {
        v.y = Math.min(v.y, (high - p.y) * 6);
      }
      const x0 = p.x,
        z0 = p.z,
        y0 = p.y,
        was = {
          ...v
        };
      if (crit.step(p, m, v, dt) && G) {
        u.round = rnd(.5, 1.1);
        if (chance(.4)) u.side = -u.side;
      }
      if (!wet(p.x, p.y + .5, p.z) && wet(x0, y0 + .5, z0)) {
        p.x = x0;
        p.z = z0;
        v.x = -was.x * .3;
        v.z = -was.z * .3;
        u.round = .8;
        u.side = -u.side;
      }
      m.ground = false;
      const s2 = Math.hypot(v.x, v.z);
      m.sp = s2;
      cr.state = s2 > .5 || Math.abs(v.y) > .8 ? ST.move : ST.idle;
      turn(u, cr, dt, G && G.sp > 4 ? 9 : 6);
    }

    function turn(u, cr, dt, k) {
      const to = u.m.look ?? u.m.yaw;
      cr.yaw += wrap(to - cr.yaw) * Math.min(1, dt * k);
    }
    const swim = (u, q, y, sp, look = false) => {
      u.go = { x: q.x, y, z: q.z, sp, look };
      return dist(at(u.e), q) < .7 && Math.abs(at(u.e).y - y) < .7;
    };
    // ---- who is there
    const speed = minds.speed,
      held = s => c.avatar.get(s.e)?.held || '',
      under = s => {
        const p = at(s.e);
        return !!wet(p.x, p.y + 1.55, p.z);
      },
      afloat = s => {
        const p = at(s.e);
        return !!wet(p.x, p.y + .5, p.z) && !c.avatar.get(s.e)?.ground;
      };
    const guest = (u, r) => senses.guest(u.e, r),
      notice = (u, dt) => {
        const who = [],
          nap = u.act === A.nap;
        for (const s of sessions)
          if (!(s.v?.out > 0)) who.push(s.e);
        senses.sense(u.e, dt, { who, eyes: nap ? 0 : 1, ears: nap ? .6 : 1 });
      }; // whom she has noticed (game/senses)
    /** into the water; one jumps, all jump */
    function down(u, q) {
      if (u.seat)
        for (const o of u.H.who)
          if (o !== u && o.seat && !o.wait) o.wait = {
            t: rnd(.1, .6),
            then: () => hide(o, q)
          };
      hide(u, q);
    }
    /** something she only heard: the shy one is gone when it was loud, else she looks there. true: gone */
    function wonder(u, p) {
      const h = senses.hint(u.e),
        s = h && h.e && [...sessions].find(x => x.e === h.e);
      if (!h || s && trust(u.H, s) >= SHY) return false;
      if (h.heard < 1 && h.saw > 1 && h.n > (s ? .6 : .75)) {
        down(u, h);
        return true;
      }
      if (u.act === A.nap) act(u, 0);
      u.m.look = Math.atan2(h.x - p.x, h.z - p.z);
      return false;
    }
    const loud = v => v.d < 9 && speed(v.s) > 3.6 && !afloat(v.s) || items.byName.get(held(v.s))?.kind ===
      'sword' && v.d < 9;
    // ---- what is done to them
    events.on('critterHurt', (e, by) => {
      const u = mind.get(e);
      if (!u) return;
      const p = at(e);
      if (u.loot) giveBack(u);
      if (by) {
        const was = trust(u.H, by) < 0;
        rel.turn(group(u.H), by.e, 'fears', 120);
        if (!was) by.say('The mermaids do not trust you any more');
      }
      for (const o of u.H.who)
        if (!o.m.dead) flee(o, by && at(by.e) || p);
    });
    events.on('critterDied', (e, k, p, by) => {
      const u = mind.get(e);
      if (!u) return;
      finishJob(u, true);
      cancelHop(u);
      free(u);
      act(u, A.foam);
      u.m.dead = 1.55;
      for (const o of u.H.who)
        if (o !== u && !o.m.dead) flee(o, by && at(by.e) || p);
    });
    events.on('critterPet', (e, s) => {
      const u = mind.get(e);
      if (!u || u.m.dead || u.hop) return;
      const T = trust(u.H, s),
        h = held(s);
      if (u.loot && u.loot.s === s) {
        caught(u);
        return;
      }
      if (T < 0) {
        hide(u, at(s.e));
        return;
      }
      if (WANTS[h] && (!u.job || !['save', 'trade', 'tug'].includes(u.job.k))) {
        offer(u, s, h);
        return;
      }
      if (T < SHY) {
        hide(u, at(s.e));
        return;
      }
      if (!u.act || u.act === A.comb || u.act === A.shy) {
        act(u, A.giggle);
        fx('fond', at(e), e);
        if (!(u.told > now)) {
          u.told = now + 60;
          s.say('She would like something from the land: a flower, fruit, a lantern');
        }
      }
    });
    events.on('critterShocked', e => {
      const u = mind.get(e);
      if (u && u.loot) giveBack(u);
    });

    function flee(u, q) {
      cancelHop(u);
      rest(u);
      const p = at(u.e);
      u.peek = false;
      const run = () => {
        const a = Math.atan2(at(u.e).x - q.x, at(u.e).z - q.z),
          t = pool({ x: at(u.e).x + Math.sin(a) * 12, y: p.y, z: at(u.e).z + Math.cos(a) * 12 }, 0, 8) || pool(at(u.e), 4, 14);
        job(u, 'hide', {
          d: rnd(12, 20),
          q: t,
          sp: 7
        });
      };
      if (u.seat) plunge(u, run);
      else if (!u.hop) run();
    }
    /** away, but not far: down, and after a while two eyes look out of the water */
    function hide(u, q) {
      if (u.job?.k === 'hide' && u.job.t < u.job.d) return;
      const p = at(u.e),
        run = () => {
          const a = Math.atan2(at(u.e).x - q.x, at(u.e).z - q.z) + rnd(-.6, .6);
          job(u, 'hide', {
            d: rnd(4, 8),
            then: 'peek',
            sp: 5.5,
            q: pool({ x: at(u.e).x + Math.sin(a) * 6, y: p.y, z: at(u.e).z + Math.cos(a) * 6 }, 0, 6)
          });
        };
      if (u.seat) plunge(u, run);
      else if (!u.hop) run();
    }
    // ---- she has something of yours: catch her, or wait. In any case it comes back
    function giveBack(u, quiet = false) {
      const L = u.loot;
      u.loot = null;
      const d = D(u);
      if (d) d.thing = '';
      if (!L) return;
      c.robbed.delete(L.s.e);
      if (L.counted) players.give(L.s, L.item, 1);
      L.s.robbed = null;
      if (!quiet) L.s.say(`You have your ${items.byName.get(L.item)?.label?.toLowerCase() || 'thing'} back`);
    }

    function caught(u) {
      const s = u.loot.s;
      giveBack(u);
      like(u.H, s, 1);
      fx('fond', at(u.e), u.e);
      face(u, at(s.e));
      u.peek = false;
      job(u, 'giggle', { d: 2, s });
      act(u, A.giggle);
    }
    // ---- something from the land for something from the deep
    function offer(u, s, item) {
      if (sessions.get(s.id) !== s || u.hop || u.loot || !WANTS[item] || ['save', 'trade', 'tug'].includes(u.job?.k)) return;
      const counted = items.byName.get(item)?.kind === 'food';
      if (counted && players.take(s, item, 1) === false) return;
      const value = WANTS[item];
      fx('fond', at(u.e), u.e);
      D(u).thing = item;
      s.say('She dives for something in return');
      job(u, 'trade', { s, value, step: -1, payment: counted ? item : null });
      act(u, A.giggle);
    }

    function trade(u, p, J, dt) {
      const s = J.s,
        q = at(s.e);
      if (![...sessions].includes(s) || dist(p, q) > 50) {
        D(u).thing = '';
        rest(u);
        return;
      }
      if (J.step === -1) {
        if (J.t < 1.3) return;
        J.t = 0;
        J.step = 0;
        if (u.seat) plunge(u);
        return;
      }
      if (J.step === 0) {
        const bed = foot(u);
        u.peek = false;
        u.go = {
          x: p.x,
          y: Math.max((bed ?? p.y) - Math.max(2, deep(p.x, p.y, p.z)) + .3, p.y - 7),
          z: p.z,
          sp: 2
        };
        if (J.t > .4 && J.t - dt <= .4) act(u, A.dive);
        if (J.t > 3.2) {
          J.step = 1;
          J.t = 0;
          const g = bring(J.value, n => items.byName.has(n));
          J.g = g;
          D(u).thing = g.item;
          act(u, 0);
          J.q = null;
        }
        return;
      }
      if (J.step === 1) {
        const d = dist(p, q),
          t = J.q && dist(J.q, q) < 4.5 ? J.q : J.q = pool(q, .9, 3.2, q.y) || pool(q, 2, 7, q.y) || { x: p.x, y: foot(u) ?? p.y, z: p.z };
        if (swim(u, t, t.y - FLOAT, 5.5) || J.t > 12 || d < 1.8 && J.t > 1) {
          J.step = 2;
          u.go = null;
          face(u, q);
          act(u, A.gift, s.e + 1);
        }
        return;
      }
      u.go = null;
      face(u, q);
      if (!u.done && u.at > GIFT_AT) {
        u.done = true;
        J.payment = null;
        const previousTrust = trust(u.H, s);
        const reward = J.value * (previousTrust < SHY ? 1.5 : 1);
        like(u.H, s, Math.max(reward, SHY - previousTrust));
        D(u).thing = '';
        for (let i = 0; i < J.g.n; i++) toss({ x: p.x + Math.sin(u.m.yaw) * .5, y: p.y + 1.35, z: p.z + Math.cos(u.m.yaw) * .5 }, q, J.g.item, i);
      }
      if (u.act !== A.gift) {
        act(u, A.wave);
        rest(u);
      }
    }

    function toss(a, q, item, i = 0) {
      const T = .75,
        dx = q.x - a.x + rnd(-.3, .3) * i,
        dz = q.z - a.z + rnd(-.3, .3) * i,
        e = entities.spawn('treasure', a, {
          vel: { x: dx / T, y: (q.y + .6 - a.y) / T + 4.5 * T, z: dz / T },
          components: {
            treasure: { item },
            transient: {}
          }
        });
      c.treasure.get(e).t = 0;
      return e;
    }

    function treasures(dt) {
      for (const [e, t] of [...c.treasure]) {
        const p = at(e),
          v = c.vel.get(e);
        if (!p) continue;
        t.t = (t.t || 0) + dt;
        const h = surf(p.x, p.y, p.z);
        if (h !== null && v && p.y < h) {
          v.y += (h - .1 - p.y) * 60 * dt;
          v.y *= 1 - 6 * dt;
          v.x *= 1 - 2 * dt;
          v.z *= 1 - 2 * dt;
        }
        if (t.t < .55) continue;
        for (const s of sessions) {
          const q = at(s.e);
          if (Math.hypot(q.x - p.x, q.y + .8 - p.y, q.z - p.z) < 1.6) {
            players.give(s, t.item, 1);
            s.say(`From the mermaid: ${items.byName.get(t.item)?.label || t.item}`);
            fx('gift', p, s.e);
            entities.remove(e);
            break;
          }
        }
      }
    }
    // ---- a breath for who has none
    function helper(s, q) {
      let best = null,
        bd = 45;
      for (const u of mind.values()) {
        if (u.m.dead || u.job?.k === 'save' || trust(u.H, s) < 0) continue;
        const d = dist(at(u.e), q);
        if (d < bd) {
          bd = d;
          best = u;
        }
      }
      return best;
    }
    /** he has no air left. true: a mermaid is on her way to him, he holds on for HOLD seconds at most; false: nobody is near enough, or she did not make it. Asked every tick (game/survival) */
    function lifeline(s) {
      if (now - (s.lifeT ?? -9) > 1) s.outT = now;
      s.lifeT = now;
      const assigned = s.saver;
      const active = assigned && mind.get(assigned.e) === assigned && !assigned.m.dead &&
        assigned.job?.k === 'save' && assigned.job.s === s;
      if (now - s.outT > HOLD && !(active && assigned.job.step === 1)) {
        if (active) rest(assigned);
        s.saver = null;
        return false;
      }
      if (active) return true;
      s.saver = null;
      const q = at(s.e);
      if (!q || !under(s)) return false;
      let u = helper(s, q);
      if (!u && now > deepT && ![...homes.values()].some(H => trust(H, s) < 0) && deep(q.x, q.y, q.z) >= 5 &&
        chance(.6)) {
        const t = pool(q, 8, 13, q.y);
        if (t) {
          deepT = now + 150;
          const e = crit.add('mermaid', t.x, Math.max(t.y - 7, q.y - 3), t.z);
          if (e !== null && e !== undefined) {
            u = adopt(e);
            u.lone = true;
          }
        }
      }
      if (!u) return false;
      cancelHop(u);
      job(u, 'save', { s, step: 0 });
      s.saver = u;
      u.peek = false;
      s.say('No air left ... but something swims towards you');
      if (u.seat) plunge(u);
      return true;
    }
    survival.rescue.register('mermaids', lifeline);

    function save(u, p, J, dt) {
      const s = J.s,
        q = at(s.e),
        V = s.v;
      if (![...sessions].includes(s) || V.out > 0 || J.t > 25) {
        rest(u);
        return;
      }
      const d = Math.hypot(p.x - q.x, p.z - q.z),
        dy = q.y - p.y;
      if (J.step === 0) {
        if (!under(s) && V.air > 12) {
          rest(u);
          act(u, A.wave);
          return;
        }
        const a = Math.atan2(p.x - q.x, p.z - q.z),
          t = { x: q.x + Math.sin(a) * .7, z: q.z + Math.cos(a) * .7 };
        u.go = { x: t.x, y: q.y, z: t.z, sp: 9.5 };
        if (d < 1.15 && Math.abs(dy) < .6 || d < 1.6 && Math.abs(dy) < 1.6 && (J.stuck = (J.stuck || 0) + dt) >
          .4) {
          J.step = 1;
          J.t = 0;
          act(u, A.kiss, s.e + 1);
          fx('breath', q, s.e);
          status.apply(s.e, 'stunned', { secs: 2 });
          like(u.H, s, 2);
        }
        return;
      }
      if (J.step === 1) {
        const a = Math.atan2(p.x - q.x, p.z - q.z),
          k = Math.min(1, dt * 8);
        face(u, q);
        u.go = null;
        c.vel.get(u.e).y = 0;
        p.x += (q.x + Math.sin(a) * .66 - p.x) * k;
        p.z += (q.z + Math.cos(a) * .66 - p.z) * k;
        p.y += (q.y - p.y) * k;
        if (u.at > KISS_FROM) V.air = Math.min(100, Math.max(V.air, 4) + 130 * dt);
        if (u.at > KISS_TO + .15) {
          J.step = 2;
          J.t = 0;
          V.air = 100;
          s.say('The mermaid gave you her breath');
          push.push(s.e, { x: 0, y: 4.2, z: 0 });
        }
        return;
      }
      face(u, q);
      if (under(s) && J.t < 3) {
        u.go = {
          x: q.x + Math.sin(u.m.yaw) * -.8,
          y: q.y - 1.1,
          z: q.z - Math.cos(u.m.yaw) * .8,
          sp: 6,
          look: true
        };
        if ((J.up = (J.up || 0) - dt) < 0) {
          J.up = .5;
          push.push(s.e, { x: 0, y: 3.4, z: 0 });
        }
      } else {
        rest(u);
        act(u, A.giggle);
      }
    }
    // ---- tricks
    function trick(u, p, v) {
      const { s, q, d } = v, w = [], real = survival.on && !survival.busy(s) && !c.abilities.get(s.e)?.fly, can = held(s), it =
        items.byName.get(can);
      if (d < 6.5 && !under(s) && q.y - p.y < 3) w.push('splash', 'splash');
      if (it && !s.robbed && !['liquid', 'bucket'].includes(it.kind) && !(WANTS[can] && it.kind !== 'food') && d <
        9 && q.y < (foot(u) ?? 0) + 1.6) w.push('steal', 'steal');
      if (real && afloat(s) && s.v.air > 75 && deep(q.x, q.y, q.z) >= 4) w.push('tug', 'tug', 'tug');
      if (!w.length) return false;
      const k = pick(w.filter(x => x !== u.H.last)) || pick(w);
      u.H.last = k;
      u.peek = false;
      job(u, k, { s, step: 0 });
      if (u.seat) {
        if (k === 'splash' && d < 5 && d > 1.2 && Math.abs(wrap(Math.atan2(q.x - p.x, q.z - p.z) - u.seat.yaw)) <
          .9) {
          return true;
        }
        plunge(u);
      }
      return true;
    }

    function splash(u, p, J) {
      const s = J.s,
        q = at(s.e);
      if (!q || sessions.get(s.id) !== s || J.t > 9) return rest(u);
      const d = dist(p, q);
      if (J.step === 0) {
        if (u.seat) {
          J.step = 1;
          face(u, q);
          act(u, A.splash, s.e + 1);
          return;
        }
        const a = Math.atan2(p.x - q.x, p.z - q.z),
          t = { x: q.x + Math.sin(a) * 2.6, z: q.z + Math.cos(a) * 2.6 },
          top = foot(u) ?? p.y;
        if (!wet(t.x, top - .8, t.z)) {
          const e = pool(q, 1.6, 4.4, q.y);
          if (e) {
            t.x = e.x;
            t.z = e.z;
          }
        }
        if (swim(u, t, top - FLOAT, 5) || d < 3.4 && J.t > .6) {
          J.step = 1;
          u.go = null;
          face(u, q);
          act(u, A.splash, s.e + 1);
        }
        return;
      }
      face(u, q);
      if (!u.done && u.at > SPLASH_AT) {
        u.done = true;
        fx('soaked', { x: p.x + Math.sin(u.m.yaw), y: foot(u) ?? p.y, z: p.z + Math.cos(u.m.yaw) }, s.e);
        if (d < 6.5) {
          matter.setWet(s.e, 100);
          c.doused.set(s.e, { on: 1 });
          s.doused = 0;
          if (survival.on) push.push(s.e, { x: Math.sin(u.m.yaw) * 2.4, y: 2, z: Math.cos(u.m.yaw) * 2.4 });
          like(u.H, s, .3, 7);
        }
      }
      if (u.act !== A.splash) {
        finishTrick(u, s);
      }
    }
    /** laughs, and is gone */
    function finishTrick(mermaid, session) {
      job(mermaid, 'giggle', { d: 1.8, s: session, gone: true });
      act(mermaid, A.giggle);
    }

    function steal(u, p, J, dt) {
      const s = J.s,
        q = at(s.e);
      if (!q || sessions.get(s.id) !== s) return rest(u);
      const d = dist(p, q);
      if (J.step === 0) {
        const can = held(s),
          it = items.byName.get(can);
        if (J.t > 10 || !it || s.robbed) return rest(u);
        const top = foot(u) ?? p.y,
          a = Math.atan2(p.x - q.x, p.z - q.z),
          t = { x: q.x + Math.sin(a) * 1.2, z: q.z + Math.cos(a) * 1.2 };
        u.go = {
          x: t.x,
          y: Math.max(top - 2.2, d < 2.6 ? top - FLOAT : -99),
          z: t.z,
          sp: 6.5
        };
        if (d < 2.3 && Math.abs(q.y - p.y) < 2.6) {
          J.step = 1;
          J.item = can;
          face(u, q);
          act(u, A.snatch, s.e + 1);
        }
        return;
      }
      if (J.step === 1) {
        u.go = null;
        face(u, q);
        if (!u.done && u.at > SNATCH_AT) {
          u.done = true;
          if (!s.robbed && d < 3 && held(s) === J.item) {
            const heldItem = items.byName.get(J.item);
            const item = heldItem?.consumes || J.item;
            const counted = heldItem?.kind === 'food' || !!heldItem?.consumes;
            if (counted && !players.take(s, item, 1)) return rest(u);
            u.loot = { s, item, counted };
            s.robbed = J.item;
            c.robbed.set(s.e, { item: J.item });
            D(u).thing = J.item;
            s.say('Hey! Catch her, or wait until she is tired of it');
          }
        }
        if (u.act !== A.snatch) {
          if (!u.loot) return rest(u);
          J.step = 2;
          J.t = 0;
          J.last = rnd(14, 22);
        }
        return;
      }
      if (!u.loot) return rest(u);
      if (d < 1.75 && Math.abs(q.y - p.y) < 2 && J.t > .8) return caught(u);
      if (J.t > J.last) {
        if (d > 2.4 && J.t < J.last + 10) {
          const t = pool(q, 1, 3, q.y);
          if (t && !(J.back > 0)) {
            J.back = 1;
            u.go = { x: t.x, y: t.y - FLOAT, z: t.z, sp: 4.5 };
          }
          J.back -= dt;
          act(u, 0);
          return;
        }
        giveBack(u);
        like(u.H, s, .5);
        face(u, q);
        finishTrick(u, s);
        return;
      }
      // keeps out of reach and shows it
      if (d < 4.6) {
        if (!(J.dart > 0)) {
          J.dart = 1.1;
          const a = Math.atan2(p.x - q.x, p.z - q.z) + u.side * rnd(.2, 1.1);
          J.q = pool({ x: p.x + Math.sin(a) * 5, y: p.y, z: p.z + Math.cos(a) * 5 }, 0, 2.5) || pool(q, 5, 9, q.y);
          act(u, 0);
        }
        J.dart -= dt;
        if (J.q) swim(u, J.q, J.q.y - (d < 3 ? 2 : FLOAT), Math.min(5.2, 2.6 + J.t * -.12 + 3));
      } else if (d > 10) {
        const t = J.q = pool(q, 5, 8, q.y) || J.q;
        if (t) swim(u, t, t.y - FLOAT, 4);
      } else {
        u.go = null;
        const top = foot(u);
        if (top !== null) u.go = { x: p.x, y: top - FLOAT, z: p.z, sp: 1, look: true };
        face(u, q);
        act(u, A.taunt, s.e + 1);
      }
    }

    function tug(u, p, J, dt) {
      const s = J.s,
        q = at(s.e);
      if (![...sessions].includes(s) || J.step < 2 && (!afloat(s) || s.v.air < 60 || survival.busy(s)) || J.t > 9)
        return rest(u);
      if (J.step === 0) {
        u.go = { x: q.x, y: q.y - 2.1, z: q.z, sp: 7 };
        if (dist(p, q) < .7 && Math.abs(p.y - q.y + 2.1) < .8 || dist(p, q) < .8 && J.t > 3) {
          J.step = 1;
          J.t = 0;
          act(u, A.tug, s.e + 1);
          fx('tugged', q, s.e);
        }
        return;
      }
      if (J.step === 1) {
        u.go = { x: q.x, y: q.y - 2, z: q.z, sp: 6, look: true };
        if ((J.pull = (J.pull || 0) - dt) < 0) {
          J.pull = .3;
          push.push(s.e, { x: 0, y: -2.6, z: 0 });
        }
        if (J.t > 1.25 || s.v.air < 60) {
          J.step = 2;
          J.t = 0;
          act(u, 0);
          push.push(s.e, { x: 0, y: 5, z: 0 });
          const t = pool(q, 1.4, 2.6, q.y);
          J.q = t;
        }
        return;
      }
      const t = J.q;
      if (J.t < 2.5 && t && !swim(u, t, t.y - FLOAT, 6)) return;
      u.go = null;
      face(u, q);
      like(u.H, s, .5, 7);
      finishTrick(u, s);
    }
    // ---- on the rock and round about
    function seatFor(u) {
      const H = u.H,
        p = at(u.e),
        l = H.seats.filter(s => !s.by && !physics.solidCell(F(s.x), s.y, F(s.z)) && physics.solidCell(F(s.x), s.y - 1, F(s.z)) && ![...H.who].some(o => o.seat && dist(o.seat, s) < 1.3));
      if (!l.length) return null;
      const mates = [...H.who].filter(o => o !== u && o.seat);
      return l.sort((a, b) => (mates.length ? Math.abs(dist(a, mates[0].seat) - 1.8) : 0) + dist(a, p) * .1 - ((
        mates.length ? Math.abs(dist(b, mates[0].seat) - 1.8) : 0) + dist(b, p) * .1))[0];
    }

    function resting(u, p, J, dt) {
      const H = u.H,
        v = guest(u, 24),
        T = v ? trust(H, v.s) : 0;
      if (v && !(u.act === A.wave || u.act === A.giggle)) {
        if (T < 0 && v.d < 12) return hide(u, v.q);
        if (T < SHY && (loud(v) || v.d < 4.2)) return down(u, v.q);
      }
      if (!v && !u.wait && wonder(u, p)) return;
      if (u.wait) return;
      if (v && T >= SHY && (u.trickT -= dt) < 0 && !H.song) {
        u.trickT = rnd(26, 60);
        if (trick(u, p, v)) return;
        u.trickT = 8;
      }
      if (u.seat) { // on her rock
        if (H.song > 0) {
          act(u, A.sing);
          return;
        }
        if (v && v.d < 13 && T >= SHY && !(u.hiT > now)) {
          u.hiT = now + rnd(25, 50);
          u.m.look = Math.atan2(v.q.x - p.x, v.q.z - p.z);
          act(u, A.wave, v.s.e + 1);
          return;
        }
        if (u.act === A.wave || u.act === A.giggle) return;
        if (v || !senses.hint(u.e)) u.m.look = undefined;
        if (v && T < SHY && v.d < 11) {
          act(u, A.shy, v.s.e + 1);
          u.pose = 0;
          return;
        }
        if ((u.pose = (u.pose || 0) - dt) < 0) {
          u.pose = rnd(5, 12);
          act(u, night() && !(v && v.d < 12) && chance(.7) ? A.nap : chance(.6) ? A.comb : chance(.2) ? A.giggle :
            A.none);
        }
        if (J.t > J.d * (night() ? 3 : 1.6)) {
          plunge(u, () => job(u, 'swim', {
            d: rnd(8, 18)
          }));
        }
        return;
      }
      // home again
      const s = u.want || (u.want = seatFor(u));
      if (!s) {
        job(u, 'swim', {
          d: rnd(10, 25)
        });
        return;
      }
      const f = { x: s.x + s.i * 1.7, z: s.z + s.j * 1.7 },
        top = surf(f.x, s.y - 1.5, f.z);
      if (top === null || J.t > 25) {
        u.want = null;
        H.seats = H.seats.filter(x => x !== s);
        return;
      }
      if (swim(u, f, top - 1.9, 3.2)) {
        u.want = null;
        if (s.by) return;
        s.by = u;
        hop(u, { x: s.x, y: s.y, z: s.z }, .75, () => {
          u.seat = s;
          D(u).seat = 1;
          u.job = {
            k: 'rest',
            t: 0,
            d: rnd(14, 40)
          };
          u.pose = rnd(0, 1.5);
        });
        u.hop.reservedSeat = s;
      }
    }

    function swimming(u, p, J, dt) {
      const v = guest(u, 26),
        T = v ? trust(u.H, v.s) : 0;
      if (v && (T < 0 && v.d < 12 || T < SHY && (loud(v) || v.d < 4))) return hide(u, v.q);
      if (v && T >= SHY && (u.trickT -= dt) < 0) {
        u.trickT = rnd(26, 60);
        if (trick(u, p, v)) return;
        u.trickT = 8;
      }
      if (!v && !u.wait && wonder(u, p)) return;
      if (u.wait) return;
      const F_ = v && T >= FRIEND && v.d < 26 && (afloat(v.s) || deep(v.q.x, v.q.y - 1.2, v.q.z) >= 2);
      if (F_) {
        J.d = Math.max(J.d, J.t + 4);
        if (dist(p, u.H) > 90) J.d = 0;
      } // swims along with a friend
      if (J.t > J.d) return rest(u);
      if ((u.fun -= dt) < 0 && deep(p.x, p.y, p.z) >= 4 && u.go && u.go.sp > 1.5) {
        u.fun = rnd(5, 14);
        const a = u.m.yaw,
          q = { x: p.x + Math.sin(a) * 4.6, z: p.z + Math.cos(a) * 4.6 },
          s = surf(q.x, p.y, q.z),
          up = foot(u);
        if (s !== null && up !== null && deep(q.x, s - .5, q.z) >= 3 && !solid((p.x + q.x) / 2, s + 1, (p.z + q.z) / 2) && p.y > up - 3) {
          hop(u, { x: q.x, y: s - 2, z: q.z }, 2.6 + (up - 2 - p.y > 0 ? 1 : 0));
          return;
        }
      }
      if (F_ && v.d < 5 && speed(v.s) < 1) {
        u.go = { x: p.x, y: (foot(u) ?? p.y) - FLOAT, z: p.z, sp: 1, look: true };
        face(u, v.q);
        if (!(u.hiT > now)) {
          u.hiT = now + rnd(20, 45);
          act(u, A.wave, v.s.e + 1);
        }
        return;
      }
      if (!J.q || dist(p, J.q) < 1.2 || (J.turn = (J.turn || 0) - dt) < 0) {
        J.turn = rnd(3, 6);
        J.q = F_ ? pool({
          x: v.q.x + (c.vel.get(v.s.e)?.x || 0) * 1.4,
          y: v.q.y,
          z: v.q.z + (c.vel.get(v.s.e)?.z || 0) * 1.4
        }, 1.8, 4, v.q.y) : pool(dist(p, u.H) > 22 ? { x: u.H.x, y: u.H.y, z: u.H.z } : p, 3, 11);
        J.low = chance(.4) ? rnd(1.6, 4) : 1.5;
      }
      if (J.q) swim(u, J.q, J.q.y - J.low, F_ ? Math.min(6.2, 2.4 + v.d * .5) : 1.9);
    }

    function hiding(u, p, J) {
      const top = foot(u) ?? p.y;
      if (J.q) swim(u, J.q, top - Math.min(4.5, Math.max(2.2, deep(p.x, p.y, p.z) - .6)), J.sp || 5);
      if (J.t < J.d) return;
      if (J.then === 'peek') job(u, 'peek', {
        d: rnd(7, 13)
      });
      else rest(u);
    }

    function peeking(u, p, J, dt) {
      const v = guest(u, 30);
      u.peek = true;
      const top = foot(u) ?? p.y;
      if (!v) {
        u.peek = false;
        return rest(u);
      }
      if (v.d < 7 || trust(u.H, v.s) < 0 && v.d < 14) {
        u.peek = false;
        return hide(u, v.q);
      }
      if (v.d > 15 || J.q) {
        if (!J.q) J.q = pool(v.q, 10, 14, v.q.y);
        if (J.q && !swim(u, J.q, top - 2.4, 3) && J.t < 9) return;
        J.q = null;
      }
      u.go = { x: p.x, y: top - PEEK, z: p.z, sp: 1, look: true };
      face(u, v.q);
      act(u, A.peek, v.s.e + 1);
      if (trust(u.H, v.s) >= SHY || J.t > J.d) {
        u.peek = false;
        act(u, 0);
        rest(u);
      }
      void dt;
    }
    /** who is near and calm is trusted, slowly */
    function trusting(dt) {
      for (const H of homes.values()) {
        if (!H.who.size) continue;
        for (const s of sessions) {
          const q = at(s.e);
          if (!q || trust(H, s) < 0) continue;
          let d = 99;
          for (const u of H.who) d = Math.min(d, dist(at(u.e) || q, q));
          if (d < 18 && [...H.who].some(u => senses.aware(u.e, s.e)) && speed(s) < 3.2 && items.byName.get(held(
              s))?.kind !== 'sword') like(H, s, (d < 11 ? .11 : .06) * dt, 4.5);
        }
      }
    }
    // ---- the song
    function singing(dt) {
      for (const H of homes.values()) {
        if (!H.who.size) continue;
        if (H.song > 0) {
          H.song -= dt;
          const l = [...H.who].filter(u => u.seat && u.act === A.sing);
          if (!l.length && H.song < 13) H.song = 0;
          if (l.length && (H.lull = (H.lull || 0) - dt) < 0) {
            H.lull = 1;
            const p = at(l[0].e);
            for (const e of crit.all.keys()) {
              const q = at(e);
              if (q && dist(p, q) <= SONG) status.apply(e, 'soothed', { by: l[0].e });
            }
          }
          if (H.song <= 0) {
            H.song = 0;
            H.songT = rnd(35, 75);
            for (const u of H.who)
              if (u.act === A.sing) act(u, 0);
          }
          continue;
        }
        if ((H.songT -= dt) > 0) continue;
        H.songT = 8;
        if ([...H.who].some(u => u.seat && (!u.act || u.act === A.comb || u.act === A.shy))) H.song = rnd(15, 22);
      }
    }
    // ---- where they live
    spawner.kind('mermaid', {
      home(M, key, rule) {
        const H = homes.get(key = M.x + ',' + M.z);
        if (!H || !H.who.size && !(H.empty > now)) people(home(key, M.x, M.h, M.z), spawner.people(rule),
          true, rule.again);
      }
    }); // on a rock near a player: spawn.json (homes)
    function people(H, n, sit = true, again = 600) {
      H.empty = now + again;
      const out = [];
      for (let i = 0; i < n; i++) {
        const e = crit.add('mermaid', H.x + .5, H.y - 1, H.z + .5);
        if (e === null || e === undefined) continue;
        const u = adopt(e, H),
          s = sit && seatFor(u),
          p = at(e);
        out.push(u);
        if (s) {
          s.by = u;
          u.seat = s;
          Object.assign(p, { x: s.x, y: s.y, z: s.z });
          D(u).seat = 1;
          u.pose = rnd(0, 2);
          u.job = {
            k: 'rest',
            t: 0,
            d: rnd(15, 45)
          };
        } else {
          const q = pool({ x: H.x, y: H.y, z: H.z }, 5, 12);
          if (q) Object.assign(p, { x: q.x, y: q.y - 1.6, z: q.z });
        }
      }
      return out;
    }

    function away() {
      for (const [e, u] of [...mind]) {
        const p = at(e);
        let d = 1e9;
        for (const s of sessions) d = Math.min(d, dist(at(s.e), p));
        if (d > 120 || u.lone && u.job?.k === 'rest' && d > 26 && u.job.t > 6) {
          entities.remove(e);
          u.H.empty = 0;
        }
      }
      for (const [k, H] of homes)
        if (k.startsWith('lone') && !H.who.size) homes.delete(k);
    }
    const thing = commands.things.get('mermaid');
    if (thing) {
      thing.usage = '/mermaid [how many] [friend|shy] [splash|steal|tug|sing]';
      thing.help =
        'A mermaid in the nearest water (at most 40 blocks away). friend: she knows you; with the name of a trick she plays it right away';
      thing.make = (s, i, words) => {
        const W = ['friend', 'shy', 'splash', 'steal', 'tug', 'sing'],
          odd = words.find(w => !W.includes(w));
        if (odd) throw new Error(`I do not know "${odd}". There is: ${W.join(', ')}`);
        const p = at(s.e);
        let q = null;
        for (let r = 5; r < 44 && !q; r += 4) q = pool(p, r - 3, r, p.y) || pool({ x: p.x, y: p.y - 4, z: p.z }, r - 3, r);
        if (!q) throw new Error(
          'There is no deep water near here. /mermaid_rock takes you to one of their rocks');
        let H = [...homes.values()].find(h => h.who.size && dist(h, q) < 30);
        if (!H) H = home('call' + F(q.x) + ',' + F(q.z), q.x, q.y - .9, q.z);
        const e = crit.add('mermaid', q.x, q.y - 1.6, q.z),
          u = adopt(e, H);
        u.called = true;
        if (words.includes('friend') || words.some(w => ['splash', 'steal', 'tug'].includes(w))) {
          const t = trust(H, s);
          if (t < 0) rel.forget(group(H), s.e);
          if (t < FRIEND) rel.like(group(H), s.e, FRIEND - Math.max(0, t));
        }
        const k = words.find(w => ['splash', 'steal', 'tug'].includes(w));
        if (k) job(u, k, { s, step: 0 });
        if (words.includes('sing')) H.songT = 0;
        return 'Something moves in the water';
      };
    }
    let secT = 0;
    senses.tells('mermaid', e => {
      const u = mind.get(e),
        s = u && (u.job?.s || u.loot?.s);
      return u && {
        state: u.seat ? 'on the rock' : 'in the water',
        doing: u.act ? ACTS[u.act][0].replace('mer.', '') : u.job ? u.job.k : 'nothing',
        why: u.job && u.act ? u.job.k : s ? 'because of ' + s.name : ''
      };
    }); // over its head in the debug view (/mind)
    return {
      all: mind,
      homes,
      adopt,
      home,
      people,
      act,
      job,
      trust,
      like,
      edges,
      offer,
      giveBack,
      surf,
      robs: s => s.robbed,
      update(dt) {
        now += dt;
        for (const s of sessions)
          if (s.doused !== undefined && c.doused.has(s.e) && ((s.doused += dt) > 40 || matter.wet(s.e) < 45)) c.doused.delete(s.e);
        treasures(dt);
        singing(dt);
        if ((secT += dt) >= .5) {
          trusting(secT);
          secT = 0;
          if (++look % 10 === 0) away();
        }
        for (const e of minds.strays('mermaid')) adopt(e);
        minds.run(mind, dt, {
          before(u) {
            notice(u, dt);
            u.at += dt;
            if (u.act && ACTS[u.act][1] && u.at >= ACTS[u.act][1] && u.act !== A.foam) act(u, 0);
            if (u.wait && (u.wait.t -= dt) <= 0) {
              const f = u.wait.then;
              u.wait = null;
              f();
            }
            return !!u.hop;
          },
          stunned(u) {
            if (u.seat) plunge(u);
          },
          think(u, p) {
            const J = u.job;
            J.t += dt;
            const k = J.k;
            if (k !== 'peek') u.peek = false;
            if (!u.seat && !u.wait) u.m.look = undefined;
            if (k === 'rest') resting(u, p, J, dt);
            else if (k === 'swim') swimming(u, p, J, dt);
            else if (k === 'hide') hiding(u, p, J);
            else if (k === 'peek') peeking(u, p, J, dt);
            else if (k === 'splash') splash(u, p, J);
            else if (k === 'steal') steal(u, p, J, dt);
            else if (k === 'tug') tug(u, p, J, dt);
            else if (k === 'trade') trade(u, p, J, dt);
            else if (k === 'save') save(u, p, J, dt);
            else if (k === 'giggle') {
              u.go = u.seat ? null : { x: p.x, y: (foot(u) ?? p.y) - FLOAT, z: p.z, sp: 1, look: true };
              if (J.s && at(J.s.e)) {
                if (u.seat) u.m.look = Math.atan2(at(J.s.e).x - p.x, at(J.s.e).z - p.z);
                else face(u, at(J.s.e));
              }
              if (J.t > J.d) {
                if (J.gone && !u.seat) {
                  act(u, A.dive);
                  job(u, 'hide', {
                    d: rnd(2.5, 5),
                    sp: 4,
                    q: pool(p, 4, 9)
                  });
                  u.act = 0;
                  act(u, A.dive);
                } else rest(u);
              }
            } else rest(u);
          }
        });
      },
    };
  },
};
export default { systems: [mermaids] };
