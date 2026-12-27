// Levers, buttons, electric lamps and the weak red current (node tools/tests/switches.test.mjs): on as long as the lever is down, through metal that touches, harmless, on machines too.
import { arena, check, pace } from './kit.mjs';
import { key } from '../../vanilla/physics/cells.js';
import { DIR } from '../../vanilla/piston/shared.js';
const { ok, end } = check('switch');
const {
  server,
  get,
  cl: client,
  c: components,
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
  st: structure,
  ph: physicsWorld,
  floor: lay,
} = await arena();
const G = get('system:matter').grids,
  W = get('cellStates').layer('weak'),
  C = get('cellStates').layer('charge'),
  switches = get('system:switches'),
  IC = id('iron_chunk');
const floor = () => lay({
  at: [-3, -3],
  wait: 45,
  layers: [C]
});
const at = (x, y = 0, z = 0) => world.id(X + x, Y + y, Z + z),
  stt = (x, y = 0, z = 0) => world.state(X + x, Y + y, Z + z),
  b = (x, y, z, n, q = 0) => world.set(X + x, Y + y, Z + z, typeof n === 'string' ? id(n) : n, q),
  weak = (x, y = 0, z = 0) => W.has(X + x, Y + y, Z + z);
const tap = (x, y = 0, z = 0, e = 0) => client.send('use_block', {
    on: true,
    back: false,
    ...(e ? { e, x, y, z } : { e: 0, x: X + x, y: Y + y, z: Z + z })
  }),
  wire = (a, n, z = 0) => {
    for (let i = 0; i < n; i++) b(a + i, 0, z, IC, 3);
  }; // pieces 0 and 1: a thin line along x at the bottom
const L = id('lever'),
  B = id('button'),
  P = id('piston'),
  LAMP = id('electric_lamp'),
  LIT = id('electric_lamp_on'),
  UP = 2,
  primed = () => components.primed.size;

// ---- current
{
  floor();
  b(0, 0, 0, L, UP);
  wire(1, 8);
  b(9, 0, 0, P, 2);
  b(8, 0, -1, LAMP);
  ticks(4);
  ok(!W.size && at(8, 0, -1) === LAMP, 'nothing before it is touched');
  tap(0);
  ticks(2);
  ok(stt(0) === (UP | 8) && weak(1) && weak(8) && weak(9), 'the lever is down: the wire is live at once');
  ticks(10);
  ok(at(9, 1) === id('piston_head') && at(8, 0, -1) === LIT, 'the piston goes out, the lamp lights');
  ticks(100);
  ok(stt(9) === 10 && weak(5) && at(8, 0, -1) === LIT, 'and stays so as long as the lever is down');
  world.set(X + 4, Y, Z, 0);
  ticks(8);
  ok(weak(3) && !weak(5) && !(stt(9) & 8) && at(8, 0, -1) === LAMP, 'a cut wire is dead behind the cut');
  b(4, 0, 0, IC, 3);
  ticks(8);
  ok(weak(5) && stt(9) & 8, 'mended: live again');
  tap(0);
  ticks(2);
  ok(!W.size && stt(0) === UP, 'up: everything is off at once');
  ticks(8);
  ok(at(9, 1) === 0 && at(8, 0, -1) === LAMP, 'the piston goes back, the lamp is dark');
}

{
  floor();
  b(0, 0, 0, L, UP);
  wire(1, 4);
  b(9, 0, 0, L, UP);
  wire(5, 4);
  tap(0);
  ticks(2);
  playerPosition.x = X + 6;
  tap(9);
  ticks(2);
  playerPosition.x = X - 3;
  tap(0);
  ticks(2);
  ok(stt(9) & 8 && !(stt(0) & 8) && weak(1) && weak(8), 'two levers on a wire: live while either is down');
  b(9, 0, 0, 0);
  ticks(2);
  ok(!W.size, 'a lever taken away gives nothing');
}

{
  floor();
  b(0, 0, 0, L, UP);
  wire(1, 3);
  b(4, 0, 0, 'stone');
  b(5, 0, 0, IC, 3);
  b(3, 0, 1, IC, 12 << 0);
  b(3, 1, 1, 0);
  tap(0);
  ticks(3);
  ok(weak(3) && !weak(5), 'not through stone');
  floor();
  b(0, 0, 0, L, UP);
  b(1, 0, 0, IC, 1);
  b(2, 0, 0, IC, 1);
  tap(0);
  ticks(2);
  ok(weak(1) && !weak(2), 'pieces that do not touch do not conduct');
}

{
  floor();
  b(0, 0, 0, L, UP);
  wire(1, 2);
  for (let i = 3; i < 6; i++) world.setCell(X + i, Y, Z, 0, 0, 8);
  b(6, 0, 0, IC, 3);
  tap(0);
  server.tick();
  server.tick();
  ok(weak(2) && !weak(6) && !weak(3), 'water does not carry it');
}
// ---- without wire
{
  floor();
  b(0, 0, 0, P, 0);
  b(-1, 0, 0, L, 1);
  tap(-1);
  ticks(8);
  ok(at(1) === id('piston_head'), 'a lever on a piston needs no wire');
  floor();
  b(0, 0, 0, LAMP);
  b(0, 1, 0, L, UP);
  tap(0, 1);
  ticks(4);
  ok(at(0) === LIT && at(0, 1) === L, 'nor on a lamp');
  b(0, 1, 0, 0);
  ticks(4);
  ok(at(0) === LAMP, 'dark when it is gone');
}

{
  floor();
  b(0, 0, 0, L, UP);
  wire(1, 5);
  b(6, 0, 0, 'tnt');
  ticks(5);
  ok(at(6) === id('tnt'), 'TNT waits');
  tap(0);
  ticks(4);
  ok(at(6) === 0 && primed() === 1, 'and goes off with the lever');
  floor();
  b(0, 0, 0, L, UP);
  wire(1, 5);
  tap(0);
  ticks(5);
  b(6, 0, 0, 'tnt');
  ticks(4);
  ok(at(6) === 0 && primed() === 1, 'TNT put down beside a live wire as well');
  floor();
}
// ---- button
{
  floor();
  b(0, 0, 0, B, UP);
  wire(1, 3);
  b(4, 0, 0, P, 2);
  tap(0);
  ticks(12);
  ok(stt(0) & 8 && at(4, 1) === id('piston_head'), 'a button is pressed');
  ticks(20);
  ok(stt(0) === UP && !W.size && at(4, 1) === 0, 'and comes out by itself after a second');
}
// ---- strong and weak
{
  floor();
  b(0, 0, 0, L, UP);
  wire(1, 5);
  tap(0);
  ticks(2);
  get('system:survival').on = true;
  Object.assign(playerPosition, { x: X + 2.5, y: Y + .5, z: Z + .5 });
  const hp = components.vitals.get(session.e).hp;
  ticks(30);
  ok(components.vitals.get(session.e).hp === hp && weak(3) && !C.has(X + 3, Y, Z), 'standing on it does not hurt');
  get('system:survival').on = false;
  get('system:shock').shock(X + 5, Y, Z);
  ticks(6);
  ok(C.has(X + 3, Y, Z) && weak(3), 'a strong wave runs through the same wire');
  ticks(80);
  ok(!C.has(X + 3, Y, Z) && weak(3), 'and leaves the weak one');
}

{
  floor();
  b(3, 0, 0, LAMP);
  b(1, 0, 0, IC, 3);
  b(2, 0, 0, IC, 3);
  get('system:shock').shock(X + 1, Y, Z);
  ticks(6);
  ok(at(3) === LIT, 'strong current lights a lamp too');
  ticks(80);
  ok(at(3) === LAMP, 'until it fades');
}
// ---- hanging
{
  let all = true;
  for (let f = 0; f < 6; f++) {
    floor();
    b(0, 3, 0, 'stone');
    const d = DIR[f];
    Object.assign(playerPosition, { x: X + d[0] * 2 + .5, y: Y + 2 + d[1] * 2, z: Z + d[2] * 2 + .5 });
    client.send('place', {
      item: items.get('lever').id,
      hit: {
        x: X,
        y: Y + 3,
        z: Z,
        face: f,
        prev: [X + d[0], Y + 3 + d[1], Z + d[2]]
      },
      look: { x: 1, y: 0, z: 0 }
    });
    ticks(2);
    if (at(d[0], 3 + d[1], d[2]) !== L || (stt(d[0], 3 + d[1], d[2]) & 7) !== f) {
      all = false;
      console.log(f, at(d[0], 3 + d[1], d[2]));
    }
    b(0, 3, 0, 0);
    ticks(3);
    if (at(d[0], 3 + d[1], d[2])) all = false;
  }
  ok(all, 'it hangs on all six sides and falls with its block');
  ok(!items.get('electric_lamp_on'), 'the lit lamp is no item');
}

{
  floor();
  b(0, 0, 0, L, UP | 8);
  wire(1, 3);
  ticks(3);
  ok(weak(2), 'loaded or filled in as on: it counts');
}
// ---- machines
const mach = (...l) => {
    for (const q of l) b(...q);
    const e = physicsWorld.gridFromWorld(l.map(q => [X + q[0], Y + q[1], Z + q[2]]));
    ticks(25);
    return e;
  },
  cells = e => physicsWorld.bodies.get(e).cells,
  find = (e, n) => [...cells(e)].find(q => q[1].id === id(n)),
  kk = q => [q & 255, q >> 8 & 255, q >> 16 & 255];
{
  floor();
  const e = mach([0, 0, 0, 'iron'], [1, 0, 0, 'iron'], [2, 0, 0, 'piston', 2], [0, 1, 0, 'lever', 2], [1, 1, 0,
    'electric_lamp'
  ]);
  const q = find(e, 'lever');
  ok(!!q, 'a lever stays on a machine');
  tap(...kk(q[0]), e);
  ticks(12);
  ok(find(e, 'lever')[1].state & 8 && !!find(e, 'electric_lamp_on') && !!find(e, 'piston_head') | !!(find(e,
    'piston')[1].state & 8), 'it switches the piston and lamp of its machine');
  tap(...kk(find(e, 'lever')[0]), e);
  ticks(14);
  ok(!G.any('weak') && !!find(e, 'electric_lamp') && !(find(e, 'piston')[1].state & 8), 'and off again');
}

{
  floor();
  const e = mach([0, 0, 0, 'iron'], [0, 1, 0, 'button', 2]);
  tap(...kk(find(e, 'button')[0]), e);
  ticks(6);
  ok(G.any('weak') && find(e, 'button')[1].state & 8, 'a button on a machine');
  ticks(24);
  ok(!G.any('weak') && !(find(e, 'button')[1].state & 8), 'comes out as well');
}

{
  floor();
  b(2, 0, 0, L, UP);
  b(1, 0, 0, 'iron');
  tap(2);
  const e = mach([0, 0, 0, 'iron']);
  ticks(8);
  ok(G.any('weak'), 'a machine that touches a live block is live');
  const B0 = physicsWorld.bodies.get(e);
  B0.body.setTranslation({ x: X - 6, y: Y + .1, z: Z }, true);
  ticks(20);
  ok(!G.any('weak'), 'and dead when it has gone away');
}

{
  floor();
  const e = mach([0, 0, 0, 'iron'], [1, 0, 0, 'lever', 0], [0, 0, 1, 'lever', 4 | 8]);
  get('actions').get('assemble')(session, {
    grid: { e }
  });
  ticks(3);
  let n = 0;
  for (let i = -3; i < 4; i++)
    for (let j = -3; j < 4; j++)
      for (let y = -1; y < 3; y++)
        if (at(i, y, j) === L) {
          const f = stt(i, y, j) & 7,
            d = DIR[f];
          if (at(i - d[0], y - d[1], j - d[2]) === id('iron')) n++;
        } ok(n === 2, 'taken apart, its levers still sit on it');
}
// ---- far away
{
  floor();
  tap(0);
  b(0, 0, 0, L, UP);
  Object.assign(playerPosition, { x: X - 14, y: Y, z: Z });
  tap(0);
  ticks(2);
  ok(stt(0) === UP, 'out of reach');
}

{
  floor();
  for (let i = -12; i <= 12; i++)
    for (let j = -12; j <= 12; j++)
      for (let y = 0; y < 4; y++) b(i, y, j, 'iron');
  b(0, 4, 0, L, UP);
  ticks(2);
  Object.assign(playerPosition, { x: X, y: Y + 4, z: Z });
  const t = performance.now();
  tap(0, 4);
  ticks(1);
  const ms = performance.now() - t;
  ok(W.size > 1000 && W.size <= 2100 && ms < 150 * pace(),
    `the largest network: ${W.size} cells in ${ms.toFixed(0)} ms`);
}
// ---- small pieces and what lies on them come to rest (they used to fall for ever above a thin wire)
{
  let n = 0;
  get('events').on('landed', () => n++);
  const col = (name, want, falls, set) => {
      floor();
      structure.enabled = true;
      n = 0;
      set();
      ticks(120);
      const got = [0, 1].map(y => at(0, y) + ':' + stt(0, y)).join(' ');
      ok(n === falls && got === want.map(q => id(q[0]) + ':' + q[1]).join(' '), name + (n === falls ? '' :
        ` (landed ${n} times)`));
      structure.enabled = false;
    },
    A = ['air', 0],
    I = m => ['iron_chunk', m];
  col('a piece whose prop is taken falls onto the wire', [I(162), A], 1, () => {
    b(0, 0, 0, IC, 162);
    b(0, 1, 0, IC, 32);
    b(0, 0, 0, IC, 34);
  });
  col('from the upper half of a cell to its lower half', [I(32), A], 1, () => b(0, 0, 0, IC, 128));
  col('planks lie on a wire', [I(34), ['oak_planks', 0]], 0, () => {
    b(0, 0, 0, IC, 34);
    b(0, 1, 0, 'oak_planks');
  });
  col('and fall on it', [I(17), ['oak_planks', 0]], 1, () => {
    b(0, 0, 0, IC, 17);
    b(0, 3, 0, 'oak_planks');
  });
  col('a piece lands on another', [I(21), A], 1, () => {
    b(0, 0, 0, IC, 17);
    b(0, 3, 0, IC, 1);
  });
  col('the last one makes a whole block', [
    ['iron', 0], A
  ], 1, () => {
    b(0, 0, 0, IC, 251);
    b(0, 3, 0, IC, 4);
  });
}

{
  floor();
  b(0, 0, 0, IC, 34);
  Object.assign(playerPosition, { x: X + .85, y: Y + .499, z: Z + .5 });
  client.send('place', {
    item: items.get('iron_chunk').id,
    hit: {
      x: X,
      y: Y - 1,
      z: Z,
      face: 2,
      sub: 2,
      py: Y,
      prev: [X, Y, Z]
    },
    look: { x: 1, y: -1, z: 0 }
  });
  ticks(2);
  ok(stt(0) === 35, 'a piece can be added while one stands on the others');
}
end();
