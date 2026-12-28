// The succubus: when she comes and goes, the kiss and the walk, the drink and what ends it, the tail, the leap (node tools/tests/succubus.test.mjs).
import { arena, check } from './kit.mjs';
import { A, LURE, DRAIN } from '../../vanilla/succubi/shared.js';
const { ok, end } = check('succubus');
const {
  server,
  get,
  c: components,
  world,
  id,
  ticks,
  s: session,
  p: playerPosition,
  X,
  Y,
  Z,
  status,
} = await arena({ bare: true });
const crit = get('system:critters'),
  harm = get('system:harm'),
  survival = get('system:survival'),
  succubi = get('system:succubi'),
  time = get('system:time'),
  ev = get('events'),
  ents = get('entities');
get('system:structure').enabled = false;
get('system:weather').set('clear', true);
for (let i = -30; i <= 30; i++)
  for (let j = -30; j <= 30; j++) {
    world.set(X + i, Y - 1, Z + j, id('stone'));
    for (let y = 0; y < 12; y++) world.set(X + i, Y + y, Z + j, 0);
  }
const stand = (dx = 0, dz = 0) => {
    Object.assign(playerPosition, { x: X + .5 + dx, y: Y, z: Z + .5 + dz });
  },
  heal = () => {
    session.v.hp = 10;
    status.clear(session.e, 'safe');
    session.v.out = 0;
    session.v.calm = 0;
    status.cure(session.e);
    components.plight.get(session.e).d = 0;
  },
  at = e => components.pos.get(e),
  near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const clear = () => {
    for (const [e] of [...components.critter]) ents.remove(e);
    for (const [e] of [...components.kiss]) ents.remove(e);
    heal();
  },
  says = [];
const say = session.say;
session.say = t => {
  says.push(t);
  return say.call(session, t);
};
const her = (dx, dz, yaw = 0) => {
    const u = succubi.spawn(X + .5 + dx, Y, Z + .5 + dz, yaw, 3);
    u.called = true;
    return u;
  },
  up = u => {
    succubi.proof(u.e, false);
    succubi.go(u, 'hunt');
    u.kissT = u.leapT = u.clawT = u.smokeT = 99;
    return u;
  },
  until = (f, n) => {
    let i = 0;
    for (; i < n && !f(); i++) {
      stand(...spot);
      ticks(1);
    }
    return i < n ? i / 20 : null;
  };
let spot = [0, 0];
const T0 = n => {
  for (let i = 0; i < n; i++) {
    stand(...spot);
    ticks(1);
  }
};
survival.on = true;
stand();
clear();
ticks(2);
clear();

// out of the haze, untouchable at first
{
  const u = her(8, 0);
  ok(components.succubus.get(u.e).act === A.arrive && status.has(u.e, 'safe') && harm.hurt(u.e, 5, { from: playerPosition, by: session, kind: 'sword' }) === 0, 'she unfolds out of the haze; nothing hurts her yet');
  const t = until(() => u.mode === 'hunt', 60);
  ok(t > 1.7 && t < 2.3 && !status.has(u.e, 'safe'), `after ${t} s she hunts`);
  clear();
}

// the kiss flies straight, a wall stops it
{
  const u = up(her(8, 0));
  u.prey = { e: session.e, s: session };
  u.m.yaw = -Math.PI / 2;
  succubi.blow(u, at(u.e));
  ok(components.kiss.size === 1, 'the kiss is on its way');
  const t = until(() => status.captive(session.e), 40);
  ok(t > .5 && t < 1.2 && u.mode === 'lure' && status.has(session.e, 'charmed'),
    `it meets him after ${t} s, and he is hers`);
  clear();
  const w = up(her(8, 0));
  w.prey = { e: session.e, s: session };
  for (let y = 0; y < 3; y++)
    for (let j = -2; j <= 2; j++) world.set(X + 4, Y + y, Z + j, id('stone'));
  succubi.blow(w, at(w.e));
  ok(until(() => status.captive(session.e), 50) === null && !components.kiss.size, 'a wall stops it');
  for (let y = 0; y < 3; y++)
    for (let j = -2; j <= 2; j++) world.set(X + 4, Y + y, Z + j, 0);
  clear();
  const v = up(her(8, 0));
  v.prey = { e: session.e, s: session };
  succubi.blow(v, at(v.e));
  spot = [0, 3];
  ok(until(() => status.captive(session.e), 50) === null, 'one step aside is enough');
  spot = [0, 0];
  clear();
  const d = up(her(8, 0));
  d.prey = { e: session.e, s: session };
  succubi.blow(d, at(d.e));
  session.dodgeT = 9;
  ticks(30);
  ok(!status.captive(session.e) && !components.kiss.size, 'or a dodge at the right moment');
  session.dodgeT = 0;
  clear();
}

// she comes to meet him; four seconds, then it is over
{
  const u = up(her(9, 0)),
    T = { e: session.e, s: session };
  for (let i = -1; i <= 1; i++)
    for (let y = 0; y < 3; y++) world.set(X + 5, Y + y, Z + i * 3, id('stone'));
  for (let j = -9; j <= 9; j++)
    for (let y = 0; y < 2; y++) world.set(X + 5, Y + y, Z + j, id('stone'));
  succubi.go(u, 'lure');
  u.v = u.prey = T;
  succubi.charm(u, T);
  const t = until(() => !status.captive(session.e), 140);
  ok(Math.abs(t - LURE) < .3, `out of reach the charm ends after ${t} s`);
  for (let j = -9; j <= 9; j++)
    for (let y = 0; y < 3; y++) world.set(X + 5, Y + y, Z + j, 0);
  clear();
}
const drink = T => {
  const u = up(her(1, 0));
  succubi.go(u, 'lure');
  u.v = u.prey = T;
  succubi.charm(u, T);
  return u;
};

// the drink: slowly, greyer and greyer, and then
{
  const u = drink({ e: session.e, s: session });
  ok(until(() => u.mode === 'drain', 20) !== null, 'close to her: she takes hold of him');
  let last = -1,
    down = true;
  const t = until(() => {
    const g = components.drained.get(session.e)?.grey ?? last;
    if (g < last) down = false;
    last = g;
    return session.v.out > 0;
  }, 260);
  ok(t > DRAIN * .8 && t < DRAIN * 1.3 && down && last >= 80,
    `in ${t} s his life is gone, greyer all the time (${last})`);
  ok(session.v.why === 'drain', 'and the reason is known');
  ok(u.mode === 'sated', 'she has had enough');
  const off = until(() => !components.succubus.has(u.e), 100);
  ok(off > 2.5 && off < 4.2, `laughs, and is gone after ${off} s`);
  clear();
}

// what makes her let go
{
  const cases = [
    ['an arrow of a friend', u => harm.hurt(u.e, 3, { from: playerPosition, kind: 'arrow' }), true],
    ['her victim himself', u => harm.hurt(u.e, 3, { from: playerPosition, by: session, kind: 'sword' }), false],
    ['lightning beside them', () => ev.emit('lightning', playerPosition.x + 3, playerPosition.y, playerPosition.z), true],
    ['fire on her', u => get('system:fire').igniteBody(u.e), true],
    ['water', u => {
      get('system:matter').setWet(u.e, 100);
      get('system:matter').setWet(session.e, 100);
      ev.emit('soaked', u.e);
    }, false]
  ];
  for (const [what, f, off] of cases) {
    const u = drink({ e: session.e, s: session });
    until(() => u.mode === 'drain', 20);
    ticks(14);
    f(u);
    stand();
    ticks(4);
    ok(!status.captive(session.e) === off, `${what}: ${off ? 'she lets go' : 'she holds on'}`);
    clear();
    get('system:fire').putOut?.(session.e);
    ticks(2);
  }
  const u = drink({ e: session.e, s: session });
  until(() => u.mode === 'drain', 20);
  until(() => session.v.hp <= 7, 100);
  const hp = session.v.hp;
  harm.hurt(u.e, 999, { from: playerPosition, kind: 'blast' });
  ticks(3);
  ok(session.v.hp > hp + 1 && !status.captive(session.e),
    `when she dies the life goes back to him (${hp} -> ${session.v.hp.toFixed(1)})`);
  ticks(40);
  ok(!components.succubus.has(u.e), 'and nothing is left of her');
  clear();
}

// goblins and mimes
{
  spot = [0, 26];
  stand(...spot);
  for (const kind of ['mime', 'goblin']) {
    const e = crit.add(kind, X - 1.5, Y, Z + .5);
    ticks(1);
    const m = crit.all.get(e),
      T = { e, m },
      u = up(her(2, 0));
    succubi.go(u, 'lure');
    u.v = u.prey = T;
    succubi.charm(u, T);
    const x0 = at(e).x;
    until(() => u.mode === 'drain', 80);
    ok(status.captive(e) && at(e).x > x0 + .5, `a ${kind} walks to her`);
    const t = until(() => !(m.hp > .02), 260);
    ok(t > DRAIN * .5 && t < DRAIN * 1.4 && u.mode === 'sated', `and dies in her arms after ${t?.toFixed(1)} s`);
    ticks(8);
    ok(!components.charm.has(e) || components.charm.get(e).grey === 100, 'grey');
    clear();
  }
  const g = [-4, -5, -6].map(dx => crit.add('goblin', X + dx, Y, Z + .5));
  ticks(3);
  const T = { e: g[0], m: crit.all.get(g[0]) },
    u = up(her(-2, 0));
  succubi.go(u, 'lure');
  u.v = u.prey = T;
  succubi.charm(u, T);
  until(() => u.mode === 'drain', 60);
  const t = until(() => u.mode !== 'drain', 160);
  ok(t !== null && T.m.hp > 0, `the other goblins beat her until she lets go (${t} s)`);
  clear();
  spot = [0, 0];
}

// the claws
{
  const u = up(her(1.8, 0));
  u.prey = { e: session.e, s: session };
  u.clawT = 0;
  u.stick = 99;
  const hp = session.v.hp,
    t = until(() => session.v.hp < hp, 60);
  ok(t !== null && session.v.hp === hp - 2, `a blow with the claws (after ${t} s) costs a heart`);
  clear();
  const v = up(her(4, 0));
  v.prey = { e: session.e, s: session };
  v.clawT = 0;
  v.stick = 99;
  status.clear(v.e, 'stunned');
  ticks(3);
  ok(session.v.hp === 10, 'not from afar');
  clear();
}

// the rose smoke: gone, behind him, a second's warning, then the claws. Who walks on is not hit; who hits her stops it
{
  const run = f => {
    const u = up(her(8, 0));
    u.prey = { e: session.e, s: session };
    u.stick = 99;
    components.avatar.get(session.e).yaw = Math.PI / 2;
    ok(succubi.vanish(u) && status.has(u.e, 'safe'), 'she melts into smoke');
    const t = until(() => u.act === A.step, 40),
      q = at(u.e);
    ok(t < .8 && near(q, playerPosition) < 1.6 && q.x < playerPosition.x - .8, `and stands behind him after ${t} s`);
    return u;
  };
  const u = run(),
    t = until(() => session.v.hp < 10, 60);
  ok(t > .9 && t < 1.8, `he has ${t} s to do something about it`);
  clear();
  run();
  spot = [5, 0];
  ok(until(() => session.v.hp < 10, 24) === null, 'who runs on is not hit');
  spot = [0, 0];
  clear();
  const w = run();
  harm.hurt(w.e, 3, { from: playerPosition, by: session, kind: 'sword' });
  ok(w.mode === 'hunt' && w.act === 0, 'a blow in time and it comes to nothing');
  void u;
  clear();
}

// every way to hold somebody, with her words
{
  const { HOLDS } = await import('../../vanilla/succubi/shared.js');
  for (const [n, H] of Object.entries(HOLDS)) {
    const u = up(her(1, 0));
    u.hold = H;
    succubi.go(u, 'lure');
    u.v = u.prey = { e: session.e, s: session };
    succubi.charm(u, u.v);
    until(() => u.mode === 'drain', 20);
    T0(12);
    ok(u.act === H.act && Math.abs(near(at(u.e), playerPosition) - H.near) < .1, `${n}: ${near(at(u.e), playerPosition).toFixed(2)} apart`);
    clear();
  }
}

// up onto something high, a look round, and down on open wings: never higher than the leap took her
{
  for (let x = 5; x < 8; x++)
    for (let z = -1; z < 2; z++)
      for (let y = 0; y < 5; y++) world.set(X + x, Y + y, Z + z, id('stone'));
  const u = up(her(9, 2));
  u.prey = { e: session.e, s: session };
  get('system:senses').reveal(u.e, session.e);
  u.stick = 99;
  u.leapT = 0;
  let top = 0,
    modes = new Set(),
    climb = 0,
    was = 1e9;
  const t = until(() => {
    modes.add(u.mode);
    const y = at(u.e).y;
    top = Math.max(top, y - Y);
    if (u.mode === 'glide' && y > was + .02 && u.t > .4) climb++;
    was = y;
    return modes.has('glide') && u.mode === 'hunt';
  }, 260);
  ok(t !== null && modes.has('leap') && top > 4 && top < 8,
    `one leap, ${top.toFixed(1)} blocks high, and down again (${[...modes].join(' ')})`);
  ok(!climb, 'gliding she only ever sinks');
  clear();
}

// only at night; at dawn the haze takes her
{
  server.container.get('commands').run?.(session, 'cycle 1200');
  if (!time.cycle) get('commands').execute?.(session, '/cycle 1200');
  ok(time.cycle > 0, 'the clock runs');
  clear();
  const u = her(12, 0);
  u.called = false;
  until(() => u.mode === 'hunt', 60);
  u.kissT = u.leapT = u.smokeT = 99;
  get('commands').run?.(session, 'time 23:00');
  ticks(3);
  get('commands').run?.(session, 'time 8:00');
  ticks(3);
  spot = [-20, 0];
  const t = until(() => !components.succubus.has(u.e), 200);
  ok(t !== null, `the sun comes: gone in ${t} s`);
  clear();
}

// she comes by herself: at night, once for a player whom the dice chose, not on top of him, and never a second one
{
  const run = l => get('commands').run(session, l);
  spot = [0, 0];
  run('time 12:00');
  T0(3);
  session.due = { succubus: .1 };
  T0(60);
  ok(!components.succubus.size, 'nobody comes by day');
  run('time 23:00');
  T0(2);
  session.due = { succubus: .1 };
  const t = until(() => components.succubus.size > 0, 600);
  const e = [...components.succubus][0]?.[0];
  ok(t !== null && near(at(e), playerPosition) > 10 && near(at(e), playerPosition) < 24,
    `at night she comes, ${e === undefined ? '-' : near(at(e), playerPosition).toFixed(0)} blocks away`);
  for (const u of succubi.all.values()) {
    succubi.go(u, 'idle');
    status.apply(u.e, 'stunned', { secs: 1e9 });
  }
  session.due = { succubus: .1 };
  T0(100);
  ok(components.succubus.size === 1, 'and never two at once');
  clear();
  session.lust = null;
}
ok(!says.some(t => /undefined|NaN/.test(t)), 'nothing silly was said');
end();
