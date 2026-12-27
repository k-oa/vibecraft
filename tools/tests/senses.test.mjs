// What creatures notice (vanilla/senses): eyes, walls, darkness, grass, steps, sleepers, a goblin that goes and looks, the debug view (node tools/tests/senses.test.mjs).
import { arena, check } from './kit.mjs';
const { ok, end } = check('senses');
const {
  get,
  c: components,
  cl: client,
  s: session,
  p: playerPosition,
  a: avatar,
  X,
  Y,
  Z,
  id,
  world,
  server,
  ticks,
  floor,
  put,
} = await arena();
floor({ r: 26 });
const crit = get('system:critters'),
  goblins = get('system:goblins'),
  senses = get('system:senses'),
  survival = get('system:survival'),
  cmd = l => get('commands').run(session, l),
  v = components.vel.get(session.e);
const clear = () => {
    for (const [e] of [...components.critter]) get('entities').remove(e);
  },
  stand = (x, z) => Object.assign(playerPosition, { x: X + .5 + x, y: Y, z: Z + .5 + z });
cmd('time 12:00');
avatar.ground = true;
/** a goblin in the middle that looks to +z and never moves; what does it make of the player at x, z for so many seconds? */
function watch(x, z, secs = 4, {
  crouch = false,
  asleep = false,
  set
} = {}) {
  clear();
  const e = crit.add('goblin', X + .5, Y + .02, Z + .5),
    cr = components.critter.get(e);
  server.container.get('system:goblins').adopt(e, null, 0);
  avatar.crouch = crouch;
  stand(x, z);
  session.tread = null;
  let n = 0,
    at = null,
    r = null;
  goblins.all.delete(e);
  const m = crit.all.get(e);
  m.yaw = m.sp = 0;
  for (let i = 0; i < 20; i++) {
    m.yaw = cr.yaw = 0;
    server.tick();
  }
  for (let i = 0; i < secs * 20; i++) {
    cr.yaw = 0;
    const q = components.pos.get(e);
    Object.assign(q, { x: X + .5, z: Z + .5 });
    set?.(i);
    server.tick();
    r = senses.sense(e, .05, { who: [session.e], eyes: asleep ? 0 : 1, ears: asleep ? .5 : 1 });
    n = r ? r.n : 0;
    if (n >= 1 && at === null) at = (i + 1) / 20;
  }
  avatar.crouch = false;
  return { n, at, r, e };
}

// eyes
{
  const near = watch(0, 4),
    mid = watch(0, 9),
    far = watch(0, 14);
  ok(near.at < mid.at && mid.at < far.at,
    `the nearer the sooner: ${near.at} s at 4 blocks, ${mid.at} s at 9, ${far.at} s at 14`);
  ok(near.at > .25 && mid.at > .6 && mid.at < 2, 'never at once: about a second to get away again');
  ok(watch(0, 18).n === 0, 'nobody further off than it can see');
  ok(watch(0, -6).n === 0, 'not behind its back, as long as one stands still');
  ok(watch(-9, 1).n === 0 && watch(-6, 3).at !== null, 'the cone ends at the side');
  for (let x = -3; x <= 3; x++)
    for (let y = 0; y < 3; y++) put(x, y, 4, 'stone');
  const w = watch(0, 8);
  ok(w.n === 0, 'a wall is in the way');
  ok(senses.sees(w.e, { x: playerPosition.x, y: playerPosition.y, z: playerPosition.z }) === false, 'sees() knows it too');
  for (let x = -3; x <= 3; x++)
    for (let y = 0; y < 3; y++) put(x, y, 4, 'glass');
  ok(watch(0, 8).at !== null, 'glass is not');
  for (let x = -3; x <= 3; x++)
    for (let y = 0; y < 3; y++) put(x, y, 4, 0);
  const up = watch(0, 10),
    low = watch(0, 10, 4, { crouch: true });
  put(0, 0, 10, 'tall_grass');
  const grass = watch(0, 10, 4, { crouch: true }),
    tallg = watch(0, 10);
  put(0, 0, 10, 0);
  ok(up.at < low.at && grass.n === 0 && tallg.at !== null,
    `crouching: later (${up.at} s -> ${low.at} s), in high grass not at all, standing in it does not help`);
  cmd('time 0:00');
  const dark = watch(0, 13),
    torch = (avatar.held = 'torch_orange', watch(0, 13));
  avatar.held = '';
  ok(dark.n === 0 && torch.at !== null, 'at night one is not seen at 13 blocks, with a torch in the hand one is');
  cmd('time 12:00');
}

// ears
{
  const walk = (x0, z0, o = {}) => {
    v.x = 3;
    const r = watch(x0, z0, o.secs || 3, {
      ...o,
      set: i => {
        stand(x0 + (i % 40 < 20 ? i % 20 : 20 - i % 20) * .2, z0);
      }
    });
    v.x = 0;
    return r;
  };
  const loud = walk(-2, -4),
    soft = walk(-2, -4, { crouch: true }),
    away = walk(-2, -9);
  ok(loud.n >= senses.curious && loud.n < 1 && loud.r.heard < 1,
    `steps behind its back make it wonder (${loud.n.toFixed(2)}), but hearing is not knowing`);
  ok(soft.n === 0, 'who creeps is not heard at four blocks');
  ok(away.n === 0, 'steps nine blocks away are not either');
  avatar.sprint = true;
  const run = walk(-2, -9);
  ok(run.n > 0, 'running is');
  ok(run.r.why === 'heard running', 'and it knows what it was');
  avatar.sprint = false;
  const deep = walk(-2, -4, { asleep: true }),
    by = walk(-1, -1.6, { asleep: true });
  ok(deep.n === 0 && by.n > 0, 'a sleeper hears only who comes very close');
  const e = watch(0, -20, .3).e;
  senses.noise({ x: X, y: Y, z: Z - 12 }, 'glass');
  const k = [...senses.knows(e).values()][0];
  ok(k && k.e === 0 && k.why === 'heard glass break', 'a noise nobody made is noticed as well');
  let err = '';
  try {
    senses.noise(playerPosition, 'burp');
  } catch (x) {
    err = x.message;
  }
  ok(/burp/.test(err), 'an unknown noise is an error');
  for (let i = 0; i < 20 * 14; i++) {
    server.tick();
    senses.sense(e, .05, { who: [session.e] });
  }
  ok(!senses.knows(e).size, 'and forgotten after a while');
}

// a goblin
{
  survival.on = true;
  clear();
  stand(0, -7);
  const heal = () => Object.assign(session.v, { hp: 10, out: 0, grace: 0, exp: 0 }),
    e = crit.add('goblin', X + .5, Y + .02, Z + .5),
    g = goblins.adopt(e, null, 0);
  components.critter.get(e).yaw = g.m.yaw = 0;
  g.notice = 0;
  g.job = { k: 'stand', t: 99 };
  for (let i = 0; i < 10; i++) {
    heal();
    server.tick();
  }
  ok(g.mode === 'idle' && g.job.k === 'stand', 'who stands still behind it is safe');
  stand(18, -18);
  senses.noise({ x: X - 8, y: Y, z: Z - 8 }, 'break', { k: 1.4 });
  const did = new Set();
  let near = 99;
  for (let i = 0; i < 20 * 14 && (i < 20 || g.job?.k === 'search'); i++) {
    heal();
    server.tick();
    if (g.job?.stage) did.add(g.job.stage);
    const q = components.pos.get(e);
    near = Math.min(near, Math.hypot(q.x - X + 8, q.z - Z + 8));
  }
  ok(did.has('look'),
    `a noise: it stops and looks (${[...did].join(', ')}, up to ${near.toFixed(1)} blocks from it)`);
  ok(g.mode === 'idle' && g.job?.k !== 'search', 'finds nothing and goes back to what it was doing');
  senses.forget(e);
  g.job = { k: 'stand', t: 99 };
  g.do = null;
  g.notice = 0;
  const q = components.pos.get(e);
  let sure = null;
  for (let i = 0; i < 20 * 6 && sure === null; i++) {
    heal();
    Object.assign(playerPosition, { x: q.x, y: Y, z: q.z + 8 });
    if (g.mode === 'idle' && g.job?.k === 'stand') components.critter.get(e).yaw = g.m.yaw = 0;
    server.tick();
    if (g.mode !== 'idle') sure = i / 20;
  }
  ok(sure > .4 && sure < 3, `who stands in front of it is found out after ${sure} s`);
  const T = client.of('senses_view').length;
  cmd('eyes on');
  cmd('ears on');
  cmd('mind on');
  ticks(6);
  const m = client.of('senses_view'),
    E = m.at(-1).list.find(x => x.k === 'goblin');
  ok(m.length > T && m.at(-1).on === 7 && E && E.state === g.mode,
    `the debug view tells what it is doing: ${E?.state}, ${E?.doing}, ${E?.why}`);
  cmd('eyes off');
  cmd('ears off');
  cmd('mind off');
  const n = client.of('senses_view').length;
  ok(client.of('senses_view').at(-1).on === 0, 'and stops');
  ticks(6);
  ok(client.of('senses_view').length === n, 'nothing is sent when it is off');
}

// everybody else has eyes and ears too
{
  survival.on = true;
  const T = get('system:trolls'),
    mimes = get('system:mimes'),
    succubi = get('system:succubi'),
    heal = () => {
      Object.assign(session.v, { hp: 10, out: 0, exp: 0 });
      get('system:status').clear(session.e, 'safe');
    },
    put2 = (k, x, z, yaw) => {
      const e = crit.add(k, X + .5 + x, Y + .02, Z + .5 + z);
      components.critter.get(e).yaw = crit.all.get(e).m?.yaw ?? yaw;
      crit.all.get(e).yaw = yaw;
      components.critter.get(e).yaw = yaw;
      return e;
    };
  const run = (secs, f) => {
    for (let i = 0; i < secs * 20; i++) {
      heal();
      server.tick();
      if (f(i)) return i / 20;
    }
    return null;
  };
  cmd('time 23:30');
  avatar.held = '';
  clear();
  stand(0, -12);
  let e = put2('troll', 0, 0, 0),
    t = T.adopt(e, { temper: 1 });
  t.wait = 99;
  ok(run(4, () => {
    stand(0, -12);
    components.critter.get(e).yaw = t.m.yaw = 0;
    return t.prey;
  }) === null, 'a hungry troll does not notice who stands still behind it');
  senses.noise({ x: playerPosition.x, y: playerPosition.y, z: playerPosition.z }, 'break', { by: session.e, k: 1.6 });
  const turned = run(3, () => {
    stand(0, -12);
    return Math.abs(Math.abs(t.m.yaw) - Math.PI) < .6;
  });
  ok(turned !== null, `a noise there, and it turns round (${turned} s)`);
  const at = run(12, () => {
    stand(0, -7);
    return t.prey === session;
  });
  ok(at !== null, `now it has seen him (${at} s)`);
  for (let x = -6; x <= 6; x++)
    for (let y = 0; y < 5; y++)
      for (const z of [-20, -16]) put(x, y, z, 'stone');
  for (let z = -20; z <= -16; z++)
    for (let y = 0; y < 5; y++)
      for (const x of [-6, 6]) put(x, y, z, 'stone');
  const lost = run(30, () => {
    stand(0, -18);
    if (Math.hypot(components.pos.get(e).z - Z + 10, 0) > 40) return true;
    return !t.prey;
  });
  ok(lost !== null && lost > 2, `behind walls and silent he is lost after ${lost} s`);
  for (let x = -6; x <= 6; x++)
    for (let y = 0; y < 5; y++)
      for (let z = -20; z <= -16; z++) put(x, y, z, 0);
  clear();
  stand(0, -8);
  e = put2('mime', 0, 0, 0);
  const m = mimes.adopt(e, 0);
  m.m.yaw = 0;
  m.idle = 99;
  ok(run(3, () => {
    stand(0, -8);
    components.critter.get(e).yaw = m.m.yaw = 0;
    return senses.guest(e, 15);
  }) === null, 'a mime has no audience behind its back');
  ok(run(4, () => {
    stand(0, 7);
    components.critter.get(e).yaw = m.m.yaw = 0;
    return senses.guest(e, 15)?.s === session;
  }) !== null, 'in front it has');
  clear();
  stand(0, 14);
  const u = succubi.spawn(X + .5, Y, Z + .5, 0, 3);
  u.called = true;
  succubi.proof(u.e, false);
  succubi.go(u, 'idle');
  u.idle = 99;
  const dark = run(5, () => {
    stand(0, 14);
    return u.prey?.s === session;
  });
  ok(dark !== null, `a succubus sees him at 14 blocks in the middle of the night (${dark} s)`);
  clear();
  e = put2('goblin', 0, 0, 0);
  const g = goblins.adopt(e, null, 0);
  g.job = { k: 'stand', t: 99 };
  const big = put2('troll', 0, -14, 0);
  T.adopt(big, { temper: 1 }).wait = 99;
  ok(!senses.finds(e, big, 7) && senses.finds(big, e), 'a goblin does not see a troll behind it, the troll sees the goblin');
  clear();
  cmd('time 12:00');
}

// /sneak: all of them stand with their back to you
{
  survival.on = true;
  clear();
  stand(0, -14);
  avatar.yaw = 0;
  const bad = [];
  for (const k of ['goblin', 'troll', 'mime', 'succubus']) {
    clear();
    session.tread = null;
    cmd('sneak ' + k);
    let e = null;
    for (let i = 0; i < 60; i++) {
      stand(0, -14);
      Object.assign(session.v, { hp: 10, out: 0 });
      server.tick();
    }
    for (const [x, q] of components.critter)
      if (get('resources').critters.kinds[q.kind].name === k && Math.hypot(components.pos.get(x).x - playerPosition.x, components.pos.get(x).z - playerPosition.z) < 15) e ??= x;
    if (e === null || senses.guest(e, 40) || senses.knows(e).size || Math.abs(components.critter.get(e).yaw) > .3) bad.push(k);
  }
  ok(!bad.length, `/sneak puts each of them there, unaware after three seconds ${bad}`);
  clear();
}
end();
