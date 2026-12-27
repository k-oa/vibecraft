// Lightning, fire, breath and the ways to go down (node tools/tests/hazards.test.mjs).
import { check, testServer, fakeClient, shared, quick } from './kit.mjs';
const { ok, end } = check('hazard');
const { registry: reg } = await shared();
const { server } = await testServer(), k = server.container, get = n => k.get(n), cl = fakeClient(server), c = get('ecs').c,
  status = get('system:status'), world = get('world'), weather = get('system:weather'), sv = get('system:survival'), id =
  n => reg.id(n), ticks = n => {
    for (let i = 0; i < n; i++) server.tick();
  };
ticks(40);
const s = [...get('sessions')][0],
  p = c.pos.get(s.e),
  a = c.avatar.get(s.e),
  vit = c.vitals.get(s.e),
  pl = c.plight.get(s.e),
  X = Math.floor(p.x),
  Z = Math.floor(p.z),
  H = get('terrain'),
  Y = H.height(X, Z) + 1;
for (let x = -12; x <= 12; x++)
  for (let z = -12; z <= 12; z++) {
    for (let y = Math.min(Y - 1, H.height(X + x, Z + z)); y < Y; y++) world.set(X + x, y, Z + z, id('stone'));
    for (let y = 0; y < 30; y++) world.set(X + x, Y + y, Z + z, 0);
  }
const stand = (x = 0, z = 0) => {
  Object.assign(p, { x: X + x + .5, y: Y, z: Z + z + .5 });
  a.ground = true;
  a.held = '';
  Object.assign(s.v, { out: 0, hp: 10, exp: 0, calm: 0, air: 100 });
  status.clear(s.e, 'safe');
  vit.hp = 10;
  pl.k = pl.d = 0;
  get('system:matter').setWet(s.e, 0);
  get('system:fire').putOut(s.e);
  s.joltT = 0;
};

// ---- metal buildings draw the lightning, whatever the player holds, and it crackles first
weather.set('storm', true);
stand(-9, -9);
for (let y = 0; y < 6; y++) world.set(X + 8, Y + y, Z + 8, id('iron'));
s.rod = 0;
let hits = 0,
  warned = 0,
  first = 0;
for (let i = 0; i < 20 * 60; i++) {
  stand(-9, -9);
  server.tick();
  if (!first && cl.of('crackle').length) first = i;
}
for (const m of cl.of('lightning'))
  if (Math.abs(m.x - X - 8.5) < 1.1 && Math.abs(m.z - Z - 8.5) < 1.1) hits++;
warned = cl.of('crackle').length;
ok(hits >= 3, `an iron tower is struck in a storm (${hits} times in a minute)`);
ok(warned >= hits, `and crackles before that (${warned} warnings)`);
for (let y = 0; y < 6; y++) world.set(X + 8, Y + y, Z + 8, 0);
ticks(60);
const n0 = cl.of('crackle').length;
ticks(20 * (quick ? 8 : 30));
ok(cl.of('crackle').length === n0, 'without metal nothing calls it');
weather.set('clear', true);
ticks(60);

// ---- damage: lightning by distance, fire by the second, and the cause decides how one goes down
const hp = () => s.v.hp;
const E = get('events');
stand();
E.emit('lightning', X + 1, Y - 1, Z);
const near = 10 - hp();
stand();
E.emit('lightning', X + 4, Y - 1, Z);
const far = 10 - hp();
stand();
E.emit('lightning', X + 9, Y - 1, Z);
ok(near > far && far > 0 && hp() === 10,
  `a bolt next to you takes ${near / 2} hearts, 4 blocks away ${far / 2}, 9 blocks away none`);
stand();
const fire = get('cellStates').layer('fire');
for (let i = 0; i < 80; i++) {
  fire.set(X, Y, Z, 4);
  server.tick();
  p.x = X + .5;
  p.z = Z + .5;
  p.y = Y;
}
const burnt = 10 - hp();
ok(burnt >= 3 && burnt <= 5 && pl.k === 6,
  `standing in fire takes ${burnt / 2} hearts in 4 s, and one is seen burning`);
fire.set(X, Y, Z, 0);
stand(4, 4);
get('system:fire').igniteBody(s.e);
const lit = c.burning.has(s.e);
ticks(60);
ok(lit && !c.burning.has(s.e) && pl.k !== 6, 'out of it the flames go out');
for (const [kind, name, how] of [
    [5, 'a blow', 'blow'],
    [6, 'lightning', 'bolt'],
    [7, 'fire', 'fire']
  ]) {
  stand();
  s.v.hp = 1;
  const n = cl.of('faint').length;
  get('system:harm').hurt(s.e, 1, { kind: how });
  server.tick();
  ok(cl.of('faint').length === n + 1 && cl.of('faint').at(-1).kind === kind && (pl.d & 15) === kind && pl.d >> 4 >
    0, `going down by ${name} is its own way to fall`);
  ticks(74);
  ok(pl.d === 0 && s.v.hp === 10, 'and one wakes up whole');
}

// ---- breath
ok((await shared()).res.survival.breath === 32, 'the breath lasts 32 s');
end();
