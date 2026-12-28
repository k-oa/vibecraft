// Mimes: glass that is really there, numbers, the copycat, the trickster, what happens when you hit one, friends (node tools/tests/mimes.test.mjs).
import { arena, check } from './kit.mjs';
import { ACTS, A, NAMES, GEST, WALL, BOX, kindOf, panes, through } from '../../vanilla/mimes/shared.js';
const { ok, end } = check('mimes');
const {
  server,
  k,
  get,
  cl: client,
  c: components,
  world,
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
const crit = get('system:critters'),
  harm = get('system:harm'),
  survival = get('system:survival'),
  mimes = get('system:mimes'),
  phys = get('physics');
get('system:structure').enabled = false;
get('system:weather').set('clear', true);
for (let i = -34; i <= 34; i++)
  for (let j = -34; j <= 34; j++) {
    world.set(X + i, Y - 1, Z + j, id('stone'));
    for (let y = 0; y < 6; y++) world.set(X + i, Y + y, Z + j, 0);
  }
const av = () => components.avatar.get(session.e),
  stand = (dx = 0, dz = 0, yaw = 0) => {
    Object.assign(playerPosition, { x: X + .5 + dx, y: Y, z: Z + .5 + dz });
    av().yaw = yaw;
  };
const clear = () => {
  for (const [e] of [...components.critter]) get('entities').remove(e);
  for (const [e] of [...components.glass]) get('entities').remove(e);
  for (const [e, f] of [...components.prefab])
    if (['arrow', 'apple', 'pebble'].includes(f.name)) get('entities').remove(e);
};
const put = (K, dx, dz) => {
    let look;
    do look = Math.floor(Math.random() * 0xffffffff); while (kindOf(look) !== K);
    const e = crit.add('mime', X + .5 + dx, Y + .02, Z + .5 + dz);
    mimes.adopt(e, look);
    return e;
  },
  at = e => components.pos.get(e),
  D = e => components.mime.get(e),
  g = e => mimes.all.get(e),
  name = e => D(e).act >= GEST ? 'gesture' : NAMES[D(e).act];
const hit = (e, n) => harm.hurt(e, n, { from: playerPosition, by: session, kind: 'sword' }),
  heal = () => {
    session.v.hp = 10;
    status.clear(session.e, 'safe');
    session.v.out = 0;
  },
  near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
survival.on = false;
stand();
ticks(3);
clear();

// glass stops a body, whichever way the wall faces, and does not hold what already stands in it
{
  mimes.put(0, X + 3.5, Y, Z + .5, 1, 99);
  mimes.put(0, X + .5, Y, Z + 3.5, 0, 99);
  const go = (o, d) => {
    const q = { x: X + .5, y: Y, z: Z + .5 },
      v = [q.x - .3, q.y, q.z - .3],
      w = [q.x + .3, q.y + 1.8, q.z + .3];
    void o;
    return phys.sweep(v, w, d[0] ? 0 : 2, d[0] || d[1]);
  };
  ok(Math.abs(go(0, [6, 0]) - (3 - WALL.d - .3)) < .02 && Math.abs(go(0, [0, 6]) - (3 - WALL.d - .3)) < .02 && go(0,
    [-6, 0]) === -6, 'a wall of glass stops you, the other ways are free');
  clear();
  mimes.put(1, X + .5, Y, Z + .5, 0, 99);
  ok(go(0, [6, 0]) < .8 && go(0, [0, -6]) > -.8 && [...components.glass].length === 1, 'a box holds you on all sides');
  ok(BOX.r > .8 && through(components, e => at(e), { x: X + 4, y: Y + 1, z: Z + .5 }, { x: X + .5, y: Y + 1, z: Z + .5 }).t > .5, 'and a line of sight finds it');
  clear();
}

// goblins too
{
  const w = mimes.put(0, X + 3.5, Y, Z + .5, 1, 99),
    e = crit.add('goblin', X + 1.5, Y + .02, Z + .5),
    m = crit.all.get(e);
  m.own = m.sure = true;
  let most = 0;
  for (let i = 0; i < 60; i++) {
    m.yaw = Math.PI / 2;
    m.sp = 3;
    components.critter.get(e).state = 3;
    server.tick();
    most = Math.max(most, at(e).x);
  }
  ok(components.glass.has(w) && most < X + 3.5 && most > X + 2.4, 'a goblin runs into it as well');
  clear();
}

// arrows bounce, three of them break it; a sword and TNT do too
{
  const w = mimes.put(0, X + .5, Y, Z + 4.5, 0, 99);
  let past = 0,
    shot = () => {
      const a = get('entities').spawn('arrow', { x: X + .5, y: Y + 1.4, z: Z + 1 }, {
        vel: { x: 0, y: 1, z: 22 }
      });
      for (let i = 0; i < 14; i++) {
        server.tick();
        if (components.pos.get(a) && components.pos.get(a).z > Z + 4.7) past++;
      }
    };
  shot();
  const hp = components.glass.get(w)?.hp;
  shot();
  ok(!past && hp === 2, 'an arrow bounces off and leaves a crack');
  shot();
  ok(!components.glass.has(w), 'the third one breaks it');
  clear();
  const u = mimes.put(0, X + .5, Y, Z + 2, 0, 99);
  get('events').emit('explosion', X + .5, Y, Z + 5, 4);
  ok(!components.glass.has(u), 'an explosion breaks it');
  const z = mimes.put(0, X + .5, Y, Z + 2, 0, .5);
  ticks(14);
  ok(!components.glass.has(z), 'it does not stay forever');
}

// out of a box: with a sword, or because something heavy comes by
{
  const { MOVES } = await import('../../vanilla/combat/shared.js');
  stand(0, 0, 0);
  let w = mimes.put(1, X + .5, Y, Z + .5, 0, 99),
    n = 0;
  for (; n < 9 && components.glass.has(w); n++) get('events').emit('blow', session, playerPosition, 0, MOVES[0], 1);
  ok(n === 3, `three blows from inside and you are out (${n})`);
  w = mimes.put(0, X + 8.5, Y, Z + 8.5, 0, 99);
  crit.add('troll', X + 8.5, Y + .1, Z + 10.5);
  ticks(3);
  ok(!components.glass.has(w), 'a troll walks through it as if it was not there');
  clear();
}

// alone: a good many numbers, two together, never a word
{
  clear();
  stand(-28, -28);
  const L = [put(0, 0, 0), put(0, 5, 1), put(2, -4, 3)],
    seen = new Set();
  let pair = 0,
    glass = 0;
  for (let i = 0; i < 20 * 420; i++) {
    if (i % 300 === 0) get('system:weather').set('clear', true);
    server.tick();
    for (const e of L) {
      seen.add(name(e));
      if (['tug', 'catch'].includes(name(e))) pair++;
    }
    if (components.glass.size) glass++;
  }
  ok([...seen].filter(n => n in ACTS).length > 12,
    `they play ${[...seen].length} different things: ${[...seen].join(' ')}`);
  ok(pair > 40 && glass > 40, 'pairs play together, their walls are real');
  ok(L.every(e => components.critter.has(e)), 'and nobody gets lost');
  clear();
}

// props: a thing of the world, for all of them, that nobody else can use, and gone a while after the last one left
{
  const { PROP, KP, NEEDS, LINGER, slotAt } = await import('../../vanilla/mimes/shared.js');
  clear();
  for (const [o] of [...components.mimeprop]) get('entities').remove(o);
  stand(-28, -28);
  get('system:weather').set('clear', true);
  ok(PROP.every(q => q.slots.every(x => ACTS[x[3]] || x[3] === 'hush')) && ['rope', 'ladder', 'bed', 'chair',
    'lean', 'floor'
  ].every(n => NEEDS[n]), 'every thing has places to use it from');
  const e = put(0, 4, 4);
  mimes.perform(g(e), null, 'chair');
  for (let i = 0; i < 200 && name(e) !== 'chair'; i++) server.tick();
  const w = [...mimes.props.keys()][0],
    q = components.mimeprop.get(w),
    at0 = {
      ...components.pos.get(w)
    },
    sl = slotAt(q, at0, D(e).slot);
  ok(w !== undefined && KP.chair === q.k && near(at(e), sl) < .1, 'it sits on the chair, not beside it');
  const yaw0 = q.q;
  g(e).m.yaw += 1.5;
  ticks(10);
  ok(near(components.pos.get(w), at0) < 1e-6 && components.mimeprop.get(w).q === yaw0,
    'the chair stays where it is when the mime turns');
  const hp = session.v.hp;
  stand(4, 5);
  client.send?.('interact', { id: components.net?.get(w)?.id || 0 });
  ticks(5);
  ok(!D(e) || name(e) === 'chair', 'a player who touches the chair changes nothing');
  ok(session.v.hp === hp, 'and gets nothing for it');
  stand(-28, -28);
  const left = w => {
    let t = 0;
    for (; t < 20 * 20 && components.mimeprop.has(w); t++) {
      for (const x of mimes.all.values()) x.idle = 9;
      server.tick();
    }
    return t / 20;
  };
  mimes.stop(g(e));
  ok(left(w) <= .1, 'nobody else is near: the chair is gone the moment he is done with it');
  const f = put(0, 9, 4);
  g(f).idle = 9;
  mimes.perform(g(e), null, 'chair');
  for (let i = 0; i < 200 && name(e) !== 'chair'; i++) {
    g(f).idle = 9;
    server.tick();
  }
  const w2 = [...mimes.props.keys()][0];
  mimes.stop(g(e));
  const t2 = left(w2);
  ok(Math.abs(t2 - LINGER) < 1.2, `another mime is near and could use it: it stays for ${t2.toFixed(1)} s`);
  clear();
}

// three parts: the clips and the server agree about them
{
  const { createRequire } = await import('node:module');
  globalThis.THREE ??= createRequire(import.meta.url)('../../client/lib/three.min.js');
  const { CLIPS } = await import('../../client/anim/index.js'), off = NAMES.filter(n => {
    const q = ACTS[n],
      C = CLIPS.get(n),
      E = CLIPS.get(n + '.end');
    return (q.start || q.end) && ((C.start || 0) !== (q.start || 0) || !E || E.dur !== q.end);
  });
  ok(!off.length, 'beginning, round and end are as long in the clips as on the server ' + off);
}

// what the weather or the hour asks for is begun once and goes on until the reason is gone; then it is brought to an end
{
  const W = get('system:weather'),
    cmd = x => get('commands').run(session, x),
    calm = e => {
      g(e).windy = -1e9;
    },
    watch = (e, n, secs, each = () => {}) => {
      let begun = 0,
        last = D(e).n,
        on = 0;
      for (let i = 0; i < secs * 20; i++) {
        each(i);
        calm(e);
        server.tick();
        if (D(e).n !== last) {
          last = D(e).n;
          if (name(e) === n) begun++;
        }
        if (name(e) === n) on++;
      }
      return { begun, on: on / 20 };
    },
    finish = (e, n, secs = 8) => {
      let over = 0,
        i = 0;
      for (; i < secs * 20 && name(e) === n; i++) {
        if (D(e).over) over++;
        server.tick();
      }
      return { over: over / 20, i: i / 20 };
    };
  clear();
  stand(-28, -28);
  W.set('rain', true);
  const e = put(0, 0, 0);
  g(e).idle = 0;
  const r = watch(e, 'umbrella', 90, () => W.set('rain', true));
  ok(r.begun === 1 && r.on > 70,
    `ninety seconds of rain, one umbrella (opened ${r.begun} times, up for ${r.on.toFixed(0)} s)`);
  stand(0, 5, Math.PI);
  get('system:senses').reveal(e, session.e);
  av().anim = 0;
  let bowed = false;
  for (let i = 0; i < 100 && !bowed; i++) {
    get('system:senses').reveal(e, session.e);
    server.tick();
    bowed = name(e) === 'bow';
  }
  av().anim = -1;
  ok(bowed, 'he shuts it to bow to somebody who waves');
  stand(-28, -28);
  watch(e, 'umbrella', 12, () => W.set('rain', true));
  ok(name(e) === 'umbrella', 'and opens it again');
  W.set('clear', true);
  let i = 0;
  for (; i < 1200 && !D(e).over && name(e) === 'umbrella'; i++) server.tick();
  const f = finish(e, 'umbrella');
  ok(D(e).over === 0 && Math.abs(f.over - ACTS.umbrella.end) < .15,
    `the rain stops: he shuts it (${f.over.toFixed(1)} s) and does something else`);
  clear();
  cmd('cycle 1200');
  cmd('time 0:00');
  stand(-28, -28);
  const b = put(0, 0, 0);
  mimes.perform(g(b), null, 'bed');
  if (get('system:time').night()) {
    const q = watch(b, 'bed', 120, () => W.set('clear', true));
    ok(q.begun === 1 && q.on > 110 && name(b) === 'bed',
      `at night he goes to bed once and sleeps (${q.on.toFixed(0)} s)`);
    cmd('time 12:00');
    for (let j = 0; j < 40 && !D(b).over; j++) server.tick();
    const m = finish(b, 'bed');
    ticks(2);
    ok(m.over > 2.3 && ![...mimes.props].length, 'in the morning he gets up, and the bed is gone');
  } else ok(false, 'it is not night');
  clear();
}

// the balloon can be shot: he comes down with a bump, in the wind he floats down
{
  const { balloonAt } = await import('../../vanilla/mimes/shared.js');
  clear();
  for (const [o] of [...components.mimeprop]) get('entities').remove(o);
  stand(-28, -28);
  get('system:weather').set('clear', true);
  const e = put(0, 4, 4);
  g(e).idle = 9;
  mimes.say(g(e), 'balloon', 7.5);
  ticks(80);
  const b = balloonAt('balloon', g(e).t),
    q = at(e);
  ok(b && name(e) === 'balloon', 'a mime in the air on his balloon');
  get('entities').spawn('arrow', { x: q.x, y: q.y + b[0], z: q.z - 2 }, {
    vel: { x: 0, y: .3, z: 24 }
  });
  let hit = 0;
  for (let i = 0; i < 12 && !hit; i++) {
    server.tick();
    if (['plop', 'float'].includes(name(e))) hit = i + 1;
  }
  ok(hit > 0, `an arrow bursts it and he falls (${name(e)}, after ${hit} ticks)`);
  clear();
}

// walking on air: up the steps nobody sees, across, down on solid ground
{
  stand(-28, -28);
  const e = put(0, 0, -6);
  mimes.perform(g(e), null, 'floor');
  let top = 0;
  for (let i = 0; i < 20 * 70 && (i < 200 || g(e).air); i++) {
    get('system:weather').set('clear', true);
    server.tick();
    if (g(e).air) top = Math.max(top, at(e).y - Y);
  }
  mimes.stop(g(e));
  g(e).idle = 9;
  ticks(20);
  ok(top > .6 && at(e).y - Y < .1, `on the floor in the air he is ${top.toFixed(1)} up, and he gets down again`);
  clear();
}

// the copycat in front: where your mirror image would be, and it follows
{
  get('system:weather').set('clear', true);
  stand(0, 0, 0);
  const e = put(1, 0, 4);
  get('system:senses').reveal(e, session.e);
  let off = 0,
    n = 0;
  for (let i = 0; i < 20 * 8; i++) {
    stand(Math.sin(i / 25) * 2.5, 0, 0);
    server.tick();
    if (i > 40) {
      n++;
      off += Math.abs(at(e).x - playerPosition.x);
    }
  }
  ok(off / n < .9 && name(e) === 'mirror' && D(e).who === session.e + 1,
    `the copycat is your mirror (${(off / n).toFixed(2)} blocks behind)`);
  g(e).copying = null;
  g(e).copyT = 0;
  mimes.stop(g(e));
  stand(0, 0, 0);
  Object.assign(at(e), { x: X + .5, z: Z - 5 });
  for (let i = 0; i < 60; i++) {
    stand(0, i * .1, 0);
    server.tick();
  }
  const behind = playerPosition.z - at(e).z;
  ok(name(e) === 'shadow' && behind > 1 && behind < 4,
    `behind your back it is your shadow (${behind.toFixed(1)} blocks)`);
  av().yaw = Math.PI;
  ticks(3);
  const q = {
    ...at(e)
  };
  ticks(20);
  ok(name(e) === 'freeze' && near(q, at(e)) < .4, 'and a statue when you turn round');
  clear();
}

// the trickster puts a wall in front of a runner and has a laugh
{
  heal();
  survival.on = false;
  stand(-6, 0, Math.PI / 2);
  const e = put(2, 5, 1);
  g(e).trick = 0;
  get('system:senses').reveal(e, session.e);
  let wall = null,
    laughed = false;
  for (let i = 0; i < 60; i++) {
    const v = components.vel.get(session.e);
    if (!wall || playerPosition.x < components.pos.get(wall)?.x - .45) {
      playerPosition.x += .28;
    }
    v.x = 5.6;
    v.z = v.y = 0;
    av().yaw = Math.PI / 2;
    server.tick();
    wall ??= [...components.glass.keys()][0];
    if (name(e) === 'point') laughed = true;
  }
  ok(wall && laughed, 'the trickster puts up a wall where you run, and points');
  components.vel.get(session.e).x = 0;
  clear();
}

// struck: once a finger wags, twice and it is war; a box, a lasso, a mallet; a wave and it is over
{
  survival.on = true;
  heal();
  stand(0, 0, 0);
  const e = put(0, 0, 4);
  hit(e, 1);
  ticks(2);
  ok(name(e) === 'nono' && g(e).mode === 'idle', 'the first blow is forgiven');
  ticks(40);
  hit(e, 1);
  ticks(2);
  ok(g(e).mode === 'cross', 'the second one is not');
  const seen = new Set();
  let boxed = 0,
    hurt = 0;
  for (let i = 0; i < 20 * 70; i++) {
    g(e).twistT = 99;
    stand(0, 0, 0);
    if (i > 800)
      for (const [w, q] of [...components.glass])
        if (q.k === 0) get('entities').remove(w);
    if (i > 800 && !g(e).act) Object.assign(at(e), { x: X + .5, z: Z + 2.3 });
    status.clear(session.e, 'safe');
    const h = session.v.hp;
    server.tick();
    if (session.v.hp < h) hurt++;
    if (session.v.hp < 6) heal();
    seen.add(name(e));
    for (const [w, G] of components.glass)
      if (G.k === 1 && near(components.pos.get(w), playerPosition) < .6) boxed++;
    g(e).mode === 'idle' && (g(e).mode = 'cross', g(e).target = session);
  }
  ok(seen.has('boxin') && boxed > 20, `it puts you in a box (${boxed} ticks)`);
  ok(seen.has('lasso') && seen.has('hammer') && hurt > 0, `it swings a mallet nobody sees (${hurt} hits)`);
  g(e).mode = 'cross';
  g(e).target = session;
  mimes.stop(g(e));
  av().anim = 0;
  let calm = false;
  for (let i = 0; i < 80 && !calm; i++) {
    stand();
    status.clear(session.e, 'safe');
    server.tick();
    calm = g(e).mode !== 'cross';
  }
  ok(calm, 'a wave, and it bows');
  av().anim = -1;
  clear();
}
const { MOVES, M: MV } = await import('../../vanilla/combat/shared.js'), slash = (ids, yaw = 0, mv = MV.slash) => {
  av().held = 'sword';
  client.send('swing', { move: mv, yaw });
  client.send('blow', { move: mv, yaw, n: 0, ids: Int32Array.from(ids) });
  ticks(2);
};

// the balloon animals of a mime go through its glass, and so do their blows; a goblin does not
{
  survival.on = true;
  heal();
  clear();
  stand(0, 0, 0);
  const e = put(0, 0, 9),
    G = g(e);
  G.mode = 'cross';
  G.target = session;
  G.cool = 50;
  const box = mimes.put(1, X + .5, Y, Z + .5, 0, 99, e);
  const hp = session.v.hp;
  mimes.pets.make(G, 0, 1, X + .5, Y + .1, Z + 5);
  let near = 9;
  for (let i = 0; i < 160 && session.v.hp === hp; i++) {
    G.cool = 50;
    G.twistT = 99;
    if (G.act) mimes.stop(G);
    stand(0, 0, 0);
    server.tick();
    for (const b of mimes.pets.all.keys())
      if (at(b)) near = Math.min(near, Math.hypot(at(b).x - playerPosition.x, at(b).z - playerPosition.z));
  }
  ok(components.glass.has(box) && session.v.hp < hp,
    `a balloon dog bites him inside the box (it came as near as ${near.toFixed(1)}), the glass is whole`);
  clear();
}

// glass in between takes the blow, a box, a shield or a door alike; nobody behind it feels anything
{
  survival.on = true;
  heal();
  stand(0, 0, 0);
  const e = put(0, 0, 2.2),
    G = g(e),
    h = () => crit.all.get(e)?.hp;
  G.mode = 'cross';
  G.target = session;
  G.cool = 50;
  const w = mimes.put(0, X + .5, Y, Z + 1.7, 0, 99, e),
    h0 = h();
  slash([e]);
  ok(h() === h0 && components.glass.get(w)?.hp === 2,
    `a sword hits the wall, not the mime behind it (${h()} of ${h0}, glass ${components.glass.get(w)?.hp})`);
  get('entities').remove(w);
  ticks(20);
  for (const [x] of [...components.glass]) get('entities').remove(x);
  Object.assign(at(e), { x: X + .5, z: Z + 2.2 });
  stand(0, 0, 0);
  slash([e]);
  ok(h() < h0, 'without a wall it does');
  clear();
  const f = crit.add('goblin', X + .5, Y + .02, Z + 2.5),
    gob = get('system:goblins');
  gob.adopt(f, null, 0);
  gob.rouse(gob.all.get(f), session);
  mimes.put(1, X + .5, Y, Z + .5, 0, 99);
  session.v.hp = 10;
  let hurt = 0;
  for (let i = 0; i < 200; i++) {
    stand(0, 0, 0);
    status.clear(session.e, 'safe');
    const b = session.v.hp;
    server.tick();
    if (session.v.hp < b) hurt++;
  }
  ok(!hurt, 'a goblin cannot reach you in a box either');
  clear();
}

// in a fight the glass stays: a shield is left standing, a box holds ten seconds
{
  heal();
  stand(0, 0);
  const e = put(0, 0, 3),
    G = g(e);
  G.mode = 'cross';
  G.target = session;
  G.cool = 9;
  G.twistT = 99;
  mimes.say(G, 'shield', 1);
  G.glass = mimes.put(0, X + .5, Y, Z + 2.7, 0, 6, e);
  const w = G.glass;
  mimes.stop(G);
  ticks(20 * 4);
  ok(components.glass.has(w), 'a pane once held up as a shield stays behind');
  clear();
  heal();
  const a = put(0, 0, 4),
    H = g(a);
  H.mode = 'cross';
  H.target = session;
  H.twistT = 99;
  mimes.say(H, 'boxin');
  let t = 0;
  for (let i = 0; i < 400; i++) {
    stand(0, 0);
    status.clear(session.e, 'safe');
    server.tick();
    if (session.box && components.glass.has(session.box)) t++;
    if (session.v.hp < 6) heal();
    if (t && !components.glass.has(session.box)) break;
  }
  ok(t > 190 && t < 210, `the box holds for ${(t / 20).toFixed(1)} s`);
  clear();
}

// balloon animals: made while you sit in the box, three at most, they bite, pop, push, and go with the mime
{
  heal();
  stand(0, 0);
  const e = put(0, 0, 4),
    G = g(e),
    P = mimes.pets;
  G.mode = 'cross';
  G.target = session;
  mimes.say(G, 'boxin');
  let most = 0;
  for (let i = 0; i < 20 * 11; i++) {
    stand(0, 0);
    status.clear(session.e, 'safe');
    heal();
    server.tick();
    most = Math.max(most, P.of(G));
  }
  ok(most >= 2 && most <= 3, `it makes animals of balloons while you sit in the box (${most})`);
  let hurt = 0;
  G.cool = 1e3;
  G.twistT = 1e3;
  for (let i = 0; i < 20 * 14; i++) {
    stand(0, 0);
    G.cool = 1e3;
    G.flee = 0;
    status.clear(session.e, 'safe');
    const b = session.v.hp;
    server.tick();
    if (session.v.hp < b) hurt++;
    if (session.v.hp < 6) heal();
  }
  ok(hurt > 2, `out of the box they come for you (${hurt} bites)`);
  for (const [b] of [...P.all]) get('entities').remove(b);
  ticks(1);
  const kinds = [0, 1, 2, 3].map(k => {
    const b = P.make(G, k, k, X + 1.6, Y + .1, Z + .5);
    return b;
  });
  ok(kinds.filter(b => b !== null).length === 3, 'never more than three');
  const [b1, b2, b3] = kinds, v = components.vel.get(session.e);
  ok(crit.all.get(b1).hp === 1, 'one hit point');
  Object.assign(at(b1), { x: X + 1.6, y: Y, z: Z + .5 });
  Object.assign(at(b2), { x: X + 2.6, y: Y, z: Z + .5 });
  const mine = () => client.of('correct').filter(m => !m.set),
    told = mine().length;
  harm.hurt(b1, 1, { from: playerPosition, by: session, kind: 'sword' });
  void v;
  ok(!components.critter.has(b1) && components.vel.get(b2).x > 1 && components.critter.has(b2), 'it pops, and that shoves its neighbour');
  ok(mine().length === told + 1 && mine().at(-1).vx < -1, 'and you, a little');
  harm.hurt(e, 999, { from: playerPosition, by: session, kind: 'sword' });
  ticks(40);
  ok(![b2, b3].some(b => components.critter.has(b)) && !P.all.size, 'without the mime the air goes out of them');
  clear();
  const o = put(0, 0, 4),
    O = g(o);
  O.mode = 'cross';
  O.target = session;
  P.make(O, 0, 0, X + 3, Y, Z);
  ticks(3);
  av().anim = 0;
  for (let i = 0; i < 60; i++) {
    stand();
    server.tick();
  }
  av().anim = -1;
  ok(!P.all.size, 'nor when it has forgiven you');
  clear();
}

// applause makes a friend, who puts goblins into boxes
{
  heal();
  stand();
  const e = put(0, 0, 2);
  for (let i = 0; i < 3; i++) {
    get('events').emit('critterPet', e, session);
    ticks(40);
  }
  ok(g(e).mode === 'friend', 'applaud three times and it stays with you');
  stand(12, 0);
  ticks(20 * 7);
  ok(near(at(e), playerPosition) < 5, `it comes along (${near(at(e), playerPosition).toFixed(1)} blocks)`);
  const b = crit.add('goblin', X + 12.5, Y + .02, Z + 7.5),
    gob = get('system:goblins');
  gob.adopt(b, null, 0);
  gob.rouse(gob.all.get(b), session);
  let held = 0;
  for (let i = 0; i < 20 * 25 && held < 20; i++) {
    stand(12, 0);
    heal();
    status.clear(session.e, 'safe');
    server.tick();
    if (!at(b)) break;
    for (const [w, G] of components.glass)
      if (G.k === 1 && near(components.pos.get(w), at(b)) < 1) held++;
  }
  ok(held >= 20, 'a goblin that attacks you ends up in a box');
  clear();
}

// somebody with a sword comes after it: it runs, opens a door that is not there, and behind it there is a wall
{
  let ways = 0,
    held = 0,
    doors = 0;
  for (const [v0, gap] of [
      [5.6, 3],
      [5.6, 5],
      [7, 6],
      [4.3, 2]
    ])
    for (let r = 0; r < 3; r++) {
      clear();
      survival.on = r < 2;
      heal();
      stand(0, -14, 0);
      const e = put(0, 0, -14 + gap),
        G = g(e);
      G.mode = 'cross';
      G.target = session;
      G.hits = 2;
      G.flee = 4;
      const vel = components.vel.get(session.e);
      let door = null,
        shut = false,
        through2 = false,
        t = 0;
      ways++;
      for (; t < 110 && at(e); t++) {
        const q = at(e),
          a = Math.atan2(q.x - playerPosition.x, q.z - playerPosition.z),
          dx = Math.sin(a) * v0 * .05,
          dz = Math.cos(a) * v0 * .05,
          lo = [playerPosition.x - .3, playerPosition.y, playerPosition.z - .3],
          hi = [playerPosition.x + .3, playerPosition.y + 1.8, playerPosition.z + .3];
        if (near(q, playerPosition) > 1) {
          playerPosition.x += phys.sweep(lo, hi, 0, dx);
          lo[0] = playerPosition.x - .3;
          hi[0] = playerPosition.x + .3;
          playerPosition.z += phys.sweep(lo, hi, 2, dz);
        }
        vel.x = dx * 20;
        vel.z = dz * 20;
        playerPosition.y = Y;
        heal();
        server.tick();
        for (const [w, q2] of components.glass) {
          if (q2.k === 2) door = w;
          else if (w === door) shut = true;
        }
        if (shut) break;
      }
      if (door) doors++;
      if (shut) {
        const q = at(e),
          D = at(door),
          n = components.glass.get(door).q & 1 ? 'x' : 'z';
        if ((q[n] - D[n]) * (playerPosition[n] - D[n]) < 0) held++;
      }
      void through2;
      vel.x = vel.z = 0;
    }
  ok(doors === ways && held >= ways - 2,
    `chased, it finds a door (${doors} of ${ways}) and the wall is between you (${held})`);
  clear();
}

// a storm: blown up, taken along, gone
{
  survival.on = false;
  stand(0, 0, 0);
  const e = put(0, 0, 3),
    W = get('wind'),
    off = W.addSource((x, y, z, o) => {
      o.x += 9;
    });
  let top = 0,
    far = 0;
  for (let i = 0; i < 20 * 14 && at(e); i++) {
    server.tick();
    if (at(e)) {
      top = Math.max(top, at(e).y - Y);
      far = Math.max(far, at(e).x - X);
    }
  }
  ok(top > 12 && far > 20,
    `in a strong wind it flies away on its balloon (${top.toFixed(0)} up, ${far.toFixed(0)} away)`);
  for (let i = 0; i < 20 * 25 && at(e); i++) server.tick();
  ok(!at(e), 'and is gone');
  off();
  clear();
}

// weather, night, the end
{
  survival.on = false;
  stand(8, 8);
  const e = put(0, 0, 0);
  harm.hurt(e, 99);
  ticks(3);
  ok(name(e) === 'die' && components.critter.has(e), 'a mime dies on stage');
  ticks(80);
  ok(!components.critter.has(e) && !components.mime.has(e), 'and leaves');
}
void client;
void panes;
void A;
end();
