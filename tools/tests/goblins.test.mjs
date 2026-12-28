// Goblins: camps, idle life, noticing, the stash, weapons that change hands, pebbles, bows (node tools/tests/goblins.test.mjs).
import { makeLiq } from '../../shared/world/coords.js';
import { arena, check, shared, quick } from './kit.mjs';
import {
  ACT,
  SPEAR,
  BOW,
  CLUB,
  TORCH,
  ROD,
  STICK,
  LEG,
  PAN,
  LIT,
  DONE,
  STOWED,
  BARE,
  GEST,
  gest,
  actOf,
  kind,
  isFemale
} from '../../vanilla/goblins/shared.js';
const { ok, end } = check('goblin');
const {
  server,
  k,
  get,
  cl: client,
  c,
  world,
  items,
  id,
  ticks,
  s: session,
  p: playerPosition,
  a,
  X,
  Y,
  Z,
  status,
} = await arena({ bare: true });
{
  let n = 0;
  const tick = server.tick.bind(server);
  server.tick = (...a) => {
    if (n++ % 400 === 60) get('system:weather').set('clear', true);
    return tick(...a);
  };
} // no rain: it would put out what the tests light
const crit = get('system:critters'),
  harm = get('system:harm'),
  survival = get('system:survival'),
  goblins = get('system:goblins');
get('system:structure').enabled = false;
get('system:weather').set('clear', true);
for (let i = -34; i <= 34; i++)
  for (let j = -34; j <= 34; j++) {
    world.set(X + i, Y - 1, Z + j, id('stone'));
    for (let y = 0; y < 5; y++) world.set(X + i, Y + y, Z + j, 0);
  }
const stand = (dx = 0, dz = 0) => Object.assign(playerPosition, { x: X + .5 + dx, y: Y, z: Z + .5 + dz });
stand();
survival.on = false;
ticks(5);
for (const [e] of [...c.critter]) get('entities').remove(e);
const camp = (spears, bows, party = 1e9) => {
  const items = new Uint8Array(9);
  items[SPEAR] = spears;
  items[BOW] = bows;
  return {
    key: 't',
    x: X,
    y: Y,
    z: Z + 14,
    size: 9,
    pop: 0,
    grow: 1e9,
    items,
    party,
    ball: get('entities').spawn('goblin_ball', { x: X, y: Y + 1, z: Z + 21 }, {
      components: {
        transient: {}
      }
    }),
    shore: null,
    stash: get('entities').spawn('goblin_stash', { x: X + .5, y: Y, z: Z + 14.5 }, {
      components: {
        stash: { items: Uint8Array.from(items) },
        transient: {}
      }
    }),
    people: new Set()
  };
};
const put = (K, w, dx, dz) => {
    const e = crit.add('goblin', X + .5 + dx, Y + .02, Z + .5 + dz);
    goblins.adopt(e, K, w);
    return e;
  },
  clear = () => {
    for (const [e] of [...c.critter]) get('entities').remove(e);
    for (const [e] of [...c.loot]) get('entities').remove(e);
    for (const [e, f] of [...c.prefab])
      if (['pebble', 'goblin_arrow', 'goblin_stash', 'goblin_ball', 'arrow'].includes(f.name)) get('entities')
        .remove(e);
  };
const G = e => c.goblin.get(e),
  heal = () => {
    session.v.hp = 10;
    status.clear(session.e, 'safe');
    session.v.out = 0;
  };

// every kind of camp, turned every way: nobody gets stuck on a walk, every place can be stood on
{
  const { way, sees } = await import('./campsight.mjs'), { PLANS } = await import('../../shared/worldgen/goblincamp.js'), { features, LANDMARKS } = await import('../../shared/worldgen/features.js');
  let stuck = 0;
  const R = () => (Math.random() * 2 - 1) * 19,
    odd = [];
  for (const P of PLANS)
    for (let i = 0; i < (quick ? 25 : 130); i++) {
      const q = { x: R(), z: R() },
        t = [R(), R()];
      let there = false;
      for (let j = 0; j < 520 && !there; j++) {
        const d = Math.hypot(t[0] - q.x, t[1] - q.z);
        if (d < .6) {
          there = true;
          break;
        }
        const [x, z] = d > 2.6 ? way(q.x, q.z, ...t, P) : t, l = Math.hypot(x - q.x, z - q.z) || 1;
        q.x += (x - q.x) / l * .2;
        q.z += (z - q.z) / l * .2;
      }
      if (!there) stuck++;
    }
  ok(stuck === 0, `every walk through ${PLANS.length} camp plans arrives (${stuck} did not)`);
  const names = [null],
    pk = n => {
      let i = names.indexOf(n);
      if (i < 0) i = names.push(n) - 1;
      return i;
    };
  pk.holds = () => false;
  const V = features(LANDMARKS, pk)('goblin_camp');
  PLANS.forEach((P, v) => {
    const full = (x, z) => [1, 2].some(y => V[v].at.has(Math.floor(x) + 64 + (Math.floor(z) + 64) * 128 + (y +
      40) * 16384));
    for (const [n, l] of [
        ['seat', P.seats],
        ['range', [P.range]],
        ['field', [P.field]],
        ['show', [P.show, [P.show[0] - .85, P.show[1]],
          [P.show[0] + .85, P.show[1]]
        ]],
        ['stash', [
          [.5, .5]
        ]],
        ['fire', [
          [P.fire[0] + .5, P.fire[1] + .5]
        ]]
      ])
      for (const q of l)
        if (full(...q)) odd.push(P.name + P.q + ' ' + n);
    if (!sees(P.range[0], P.range[1], P.dummy[0] + .5, P.dummy[1] + .5, P)) odd.push(P.name + P.q +
      ' range blocked');
  });
  ok(!odd.length, 'every seat, field and range is free ' + odd.join(', '));
}

// eight of them dropped on one spot spread out, and stay apart
{
  const K = camp(0, 0);
  for (let i = 0; i < 8; i++) put(K, BARE, 0, 8);
  stand(-20, -16);
  ticks(60);
  let close = 0,
    n = 0;
  for (let i = 0; i < 20 * 90; i++) {
    server.tick();
    const L = [...K.people].map(e => c.pos.get(e));
    for (let a = 0; a < L.length; a++)
      for (let b = a + 1; b < L.length; b++) {
        n++;
        if (Math.hypot(L[a].x - L[b].x, L[a].z - L[b].z) < .55) close++;
      }
  }
  ok(close / n < .008,
    `goblins keep their distance (two in one place ${(100 * close / n).toFixed(2)}% of the time)`);
  clear();
}

// a patch of flames in the middle of the camp: they walk around it
{
  const L = get('cellStates').layer('fire'),
    run = clumsy => {
      const K = camp(0, 0);
      for (let i = 0; i < 6; i++) goblins.all.get(put(K, BARE, i + 1, 16)).clumsy = clumsy;
      stand(-20, -16);
      let t = 0;
      const cells = [];
      for (let x = -2; x < 3; x++)
        for (const z of [18, 19, 23]) cells.push([X + x - 5, Y, Z + z]);
      for (let i = 0; i < 20 * 60; i++) {
        for (const q of cells) L.set(...q, 63);
        for (const e of K.people) crit.all.get(e).hp = 24;
        server.tick();
        for (const e of K.people)
          if (c.burning.has(e)) t++;
      }
      for (const q of cells) L.set(...q, 0);
      clear();
      return t / (20 * 60 * 6);
    };
  const wary = run(false),
    blind = run(true);
  ok(wary < .02,
    `they keep out of the fire (alight ${(wary * 100).toFixed(1)}% of the time, ${(blind * 100).toFixed(1)}% if they do not look)`
    );
}

// a quiet life
{
  const K = camp(0, 0);
  for (let i = 0; i < 6; i++) put(K, BARE, i - 3, 12 + (i & 1) * 3);
  const seen = new Set(),
    said = new Set();
  let faced = 0;
  stand(-20, -16);
  for (let i = 0; i < 20 * 300; i++) {
    server.tick();
    for (const e of K.people) {
      seen.add(G(e).act);
      if (G(e).say) said.add(G(e).say);
      if (G(e).act === ACT.chat) {
        const g = goblins.all.get(e),
          o = g.job && g.job.with;
        if (o && G(o.e)?.act === ACT.chat) faced++;
      }
    }
  }
  ok([ACT.chat].every(a => seen.has(a)) && [...seen].filter(a => (a & 127) >= GEST).length > 7,
    `they eat, chat and do ${[...seen].filter(a => (a & 127) >= GEST).length} kinds of small things`);
  ok(faced > 100 && said.size > 6, `two at a time, about ${said.size} different things`);
  const looks = [...K.people].map(e => G(e).look);
  ok(new Set(looks).size === looks.length, 'no two look the same');
  clear();
}
survival.on = true;
heal();

// the stash
{
  stand();
  const K = camp(1, 1),
    a = put(K, BARE, -1, 12),
    b = put(K, BARE, 1, 12),
    d = put(K, BARE, 0, 13);
  goblins.rouse(goblins.all.get(a), session);
  const got = new Set();
  let first = null;
  for (let i = 0; i < 20 * 14; i++) {
    stand();
    heal();
    server.tick();
    for (const e of [a, b, d])
      if (G(e) && G(e).weapon) {
        got.add(e);
        first ??= i;
      }
  }
  ok(got.size === 2 && c.stash.get(K.stash).items.every(n => !n),
    `unarmed, they run to the stash; two of three find a weapon (${(first / 20).toFixed(1)} s)`);
  const armed = [a, b].concat(d).find(e => G(e) && kind(G(e).weapon)),
    w = kind(G(armed).weapon),
    other = [a, b, d].find(e => G(e) && !G(e).weapon);
  G(armed).weapon = w;
  stand(-30, -30);
  harm.hurt(armed, 99);
  ticks(24);
  ok(!c.critter.has(armed) && ([...c.loot.values()].some(l => kind(l.k) === w) || kind(G(other).weapon) === w),
    'who dies drops its weapon');
  stand();
  goblins.rouse(goblins.all.get(other), session);
  const took = () => [a, b, d].some(x => x !== armed && G(x) && kind(G(x).weapon) === w);
  for (let i = 0; i < 20 * 30 && !(took() && !c.loot.size); i++) {
    stand();
    heal();
    server.tick();
  }
  ok(took() && !c.loot.size, 'and another one picks it up');
  clear();
}

// spear at once
{
  stand();
  heal();
  const e = put(null, SPEAR, 0, 7);
  goblins.rouse(goblins.all.get(e), session);
  let wind = false,
    hurt = 0;
  for (let i = 0; i < 20 * 12 && !hurt; i++) {
    stand();
    server.tick();
    if (G(e).act === ACT.wind) wind = true;
    hurt = 10 - session.v.hp;
  }
  ok(wind && hurt > 0, `a spear goes straight for you (${hurt} half hearts)`);
  clear();
}

// bow: shoots from afar, fists close by
{
  stand();
  heal();
  const e = put(null, BOW, 0, 12);
  goblins.rouse(goblins.all.get(e), session);
  let shot = 0,
    hurt = 0;
  for (let i = 0; i < 20 * 16 && !hurt; i++) {
    stand();
    server.tick();
    for (const f of c.prefab.values())
      if (f.name === 'goblin_arrow') shot = 1;
    hurt = 10 - session.v.hp;
  }
  ok(shot && hurt > 0, `an archer shoots (${hurt} half hearts)`);
  heal();
  let fists = false,
    punched = false;
  for (let i = 0; i < 20 * 9; i++) {
    const q = c.pos.get(e);
    Object.assign(playerPosition, { x: q.x + 1.3, y: Y, z: q.z });
    heal();
    server.tick();
    if (G(e).weapon === (BOW | STOWED)) fists = true;
    if (G(e).act === ACT.punch) punched = true;
  }
  ok(fists && punched, 'right in front of it the bow goes on the back and the fists come up');
  for (let i = 0; i < 60; i++) {
    const q = c.pos.get(e);
    Object.assign(playerPosition, { x: q.x + 9, y: Y, z: q.z });
    heal();
    server.tick();
  }
  ok(G(e).weapon === BOW, 'and out again when you are away');
  clear();
}

// pebbles
{
  stand();
  heal();
  const e = put(null, BARE, 0, 13);
  goblins.rouse(goblins.all.get(e), session);
  let picks = 0,
    stones = 0,
    hurt = 0,
    was = 0;
  for (let i = 0; i < 20 * 14; i++) {
    const q = c.pos.get(e);
    stand();
    if (Math.hypot(q.x - playerPosition.x, q.z - playerPosition.z) < 11) Object.assign(q, { x: X + .5, z: Z + 13.5 });
    server.tick();
    if (G(e).act === ACT.pick && was !== ACT.pick) picks++;
    was = G(e).act;
    if ([...c.prefab.values()].some(f => f.name === 'pebble')) stones++;
    hurt = Math.max(hurt, 10 - session.v.hp);
  }
  ok(picks >= 2 && stones && hurt > 0,
    `empty-handed and far away: ${picks} pebbles picked up and thrown (${hurt} half hearts)`);
  clear();
}

// chemistry in their hands
{
  heal();
  stand(30, 30);
  const fire = get('system:fire'),
    e = put(null, CLUB, 4, 4),
    q = c.pos.get(e),
    _ = goblins.all.get(e).clumsy = true,
    hold = (w) => goblins.hold(goblins.all.get(e), w),
    still = () => {
      goblins.all.get(e).job = { k: 'stand', t: 9 };
      status.clear(e, 'stunned');
    },
    sit = n => {
      for (let i = 0; i < n; i++) {
        still();
        server.tick();
      }
    };
  const bx = Math.floor(q.x) + 1,
    bz = Math.floor(q.z);
  world.set(bx, Y, bz, id('wood'));
  fire.ignite(bx, Y, bz, 1);
  for (let i = 0; i < 30 && !(G(e).weapon & LIT); i++) {
    q.x = bx - .4;
    q.z = bz + .5;
    still();
    server.tick();
  }
  ok(G(e).weapon === (CLUB | LIT), 'a club held into a fire burns');
  world.set(bx, Y, bz, 0);
  get('system:fire').putOut(e);
  Object.assign(q, { x: X - 6.5, z: Z - 6.5 });
  goblins.all.get(e).litT = .4;
  sit(30);
  ok(G(e).weapon === BARE, 'until there is nothing left of it');
  hold(TORCH | LIT);
  for (let i = 0; i < 60 && G(e).weapon & LIT; i++) {
    world.setLiquid(Math.floor(q.x), Y, Math.floor(q.z), makeLiq(get('liquids').id('water'), 240));
    sit(1);
  }
  ok(G(e).weapon === TORCH, 'water puts a torch out');
  for (let i = -4; i <= 4; i++)
    for (let k = -4; k <= 4; k++) world.setLiquid(X - 7 + i, Y, Z - 7 + k, 0);
  get('system:matter').setWet(e, 0);
  sit(8);
  hold(LEG | LIT);
  goblins.all.get(e).litT = .3;
  sit(24);
  ok(G(e).weapon === (LEG | DONE), 'a chicken leg does not burn down, it is roasted');
  hold(PAN);
  const h0 = crit.all.get(e).hp;
  ok(get('system:matter').metal(e) && crit.all.get(e).deflect, 'a pan is metal');
  get('system:shock').chain(q.x, Y + .7, q.z);
  server.tick();
  ok(G(e).weapon === BARE && [...c.loot.values()].some(l => l.k === PAN) && G(e).act === gest('shock') && crit.all.get(e).hp < h0, 'a shock makes it drop what it holds');
  clear();
  const a = put(null, STICK, -8, -8),
    b = put(null, PAN, -8, -6.2),
    far = put(null, STICK, 8, 8),
    pts = [];
  const A = c.pos.get(a);
  get('system:shock').chain(A.x, Y + .7, A.z, 4.5, null, [], pts);
  ok(pts.length === 6 && get('system:shock').resting(b) > 0 && !get('system:shock').resting(far),
    'the bolt leaps on to the next one, not across the field');
  clear();
  world.set(X + 5, Y, Z + 5, id('iron'));
  world.set(X + 6, Y, Z + 5, id('iron'));
  const f = put(null, CLUB, 6, 5);
  c.pos.get(f).y = Y + 1.02;
  get('system:shock').discharge(X + 5.5, Y + 1.02, Z + 5.5, [X + 5, Y, Z + 5], null, 0);
  for (let i = 0; i < 16; i++) {
    goblins.all.get(f) && (goblins.all.get(f).job = { k: 'stand', t: 9 });
    server.tick();
  }
  ok(!kind(G(f).weapon), 'metal carries it to whoever stands on it');
  world.set(X + 5, Y, Z + 5, 0);
  world.set(X + 6, Y, Z + 5, 0);
  clear();
  world.set(X + 3, Y, Z + 9, id('wood'));
  fire.ignite(X + 3, Y, Z + 9, 2);
  world.set(X + 3, Y, Z + 13, id('wood'));
  const ar = get('entities').spawn('arrow', { x: X + 3.5, y: Y + 1.35, z: Z + 7 }, {
    vel: { x: 0, y: 0, z: 18 }
  });
  let lit = false;
  for (let i = 0; i < 20; i++) {
    server.tick();
    if (c.burning.has(ar)) lit = true;
  }
  ok(lit && fire.isBurning(X + 3, Y, Z + 13), 'an arrow through a fire burns and lights what it hits');
  world.set(X + 3, Y, Z + 9, 0);
  world.set(X + 3, Y, Z + 13, 0);
  clear();
}

// a rod reels you in; a taste of every weapon
{
  survival.on = true;
  stand();
  heal();
  const e = put(null, ROD, 0, 6.5);
  goblins.rouse(goblins.all.get(e), session);
  let cast = 0,
    pull = 0;
  for (let i = 0; i < 20 * 12 && !pull; i++) {
    stand();
    heal();
    const n = client.of('correct').length;
    server.tick();
    if (G(e).act === ACT.cast) cast = 1;
    for (const m of client.of('correct').slice(n))
      if (m.vz > 6) pull = m.vz;
  }
  ok(cast && pull > 6, `the fishing rod pulls you over (${pull.toFixed(1)})`);
  clear();
  let hot = 0;
  const did = [];
  for (const w of [CLUB, TORCH | LIT, STICK, LEG, PAN]) {
    stand();
    heal();
    const e = put(null, w, 0, 2.4);
    let hp = 10;
    goblins.rouse(goblins.all.get(e), session);
    for (let i = 0; i < 20 * 8 && hp === 10; i++) {
      stand();
      server.tick();
      hp = session.v.hp;
      hot = Math.max(hot, session.v.exp);
    }
    if (hp < 10) did.push(kind(w));
    clear();
  }
  ok(did.length === 5, `club, torch, stick, chicken leg and pan all hurt (${did.join(' ')})`);
  ok(hot > 10, 'and the torch makes it hot');
  session.v.exp = 0;
}

// all together
{
  survival.on = false;
  stand(-30, -30);
  const K = camp(0, 0, 0),
    seen = new Set();
  let kick = 0;
  for (let i = 0; i < 7; i++) put(K, BARE, i - 3, 9 + (i & 1) * 3);
  goblins.camps.set('t', K);
  for (let i = 0; i < 20 * 260; i++) {
    server.tick();
    if (i % 20 === 0 && K.party > 30) K.party = 18;
    for (const x of K.people) {
      const j = goblins.all.get(x)?.job;
      if (j) seen.add(j.k);
    }
    const v = c.vel.get(K.ball);
    if (v && Math.hypot(v.x, v.z) > 2) kick = 1;
  }
  goblins.camps.delete('t');
  ok(['ring', 'ball', 'tell', 'spar'].filter(k => seen.has(k)).length >= 1 && seen.size >= 8,
    `what a camp does in four minutes: ${[...seen].join(', ')}${kick ? ', and the ball flies' : ''}`);
  clear();
}

// head and body, both halves of the rule
{
  survival.on = false;
  const e = put(null, BARE, 0, 6),
    q = c.pos.get(e),
    m = crit.all.get(e);
  const shoot = y => {
    m.hp = 100;
    status.apply(e, 'stunned', { secs: 9 });
    c.critter.get(e).yaw = Math.PI;
    Object.assign(q, { x: X + .5, y: Y, z: Z + 6.5 });
    Object.assign(c.vel.get(e), { x: 0, y: 0, z: 0 });
    get('entities').spawn('arrow', { x: X + .5, y: Y + y, z: Z + 4.5 }, {
      vel: { x: 0, y: 0, z: 20 }
    });
    ticks(6);
    return 100 - m.hp;
  };
  const body = shoot(.45),
    head = shoot(1.13);
  ok(body > 2 && head > body * 1.8 && head < body * 2.2,
    `an arrow: body ${body.toFixed(1)}, head ${head.toFixed(1)}`);
  ok(client.fx('hurt.head').length > 0, 'a hit on the head is shown');
  clear();
}

{
  const S = await shared(),
    T = S.terrain;
  let n = 0;
  for (let i = -20; i < 20; i++)
    for (let j = -20; j < 20; j++) {
      const L = T.landmark(i, j);
      if (L && L.name === 'goblin_camp') n++;
    }
  ok(n > 20 && n < 160, `${n} camps in 2560 x 2560 blocks`);
  void isFemale;
}

// badly hurt, some run and some fight to the end
{
  survival.on = true;
  heal();
  stand();
  const e = put(null, CLUB, 0, 4),
    f = put(null, CLUB, 3, 4),
    g = goblins.all.get(e),
    h = goblins.all.get(f);
  g.brave = .1;
  h.brave = .9;
  g.clumsy = h.clumsy = false;
  for (const [x, w] of [
      [e, g],
      [f, h]
    ]) {
    goblins.rouse(w, session);
    crit.all.get(x).hp = 9;
    harm.hurt(x, 2, {
      from: { x: playerPosition.x, z: playerPosition.z },
      by: session
    });
  }
  ok(g.mode === 'flee' && h.mode !== 'flee', 'a coward loses heart, a brave one does not');
  const q = c.pos.get(e),
    d0 = Math.hypot(q.x - playerPosition.x, q.z - playerPosition.z);
  for (let i = 0; i < 80; i++) {
    heal();
    stand();
    server.tick();
  }
  const r = c.pos.get(e);
  ok(r && Math.hypot(r.x - playerPosition.x, r.z - playerPosition.z) > d0 + 4, 'and runs away');
  clear();
  survival.on = false;
}
end();
