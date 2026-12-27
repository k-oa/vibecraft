// Pistons (node tools/tests/piston.test.mjs): out while they are live, back when the current ends; what they push, what they cannot, slime, and everything
// that stands in the way: animals, dropped things, machines, the player.
import { arena, check } from './kit.mjs';
import { faceBack } from '../../shared/world/placement.js';
import { DIR, boxesOf, shove } from '../../vanilla/piston/shared.js';
const { ok, end } = check('piston');
const {
  server,
  k,
  get,
  cl: client,
  c: components,
  world,
  reg: registry,
  items,
  id,
  ticks,
  s,
  p: playerPosition,
  a,
  X,
  Y,
  Z,
  st: structure,
  ph: physicsWorld,
  ents: entities,
  floor: lay
} = await arena();
const shock = get('system:shock'),
  L = get('cellStates').layer('charge'),
  IC = id('iron_chunk');
const floor = () => lay({ layers: [L] });
const bit = (x, y, z) => 1 << ((x & 1) | (y & 1) << 1 | (z & 1) << 2),
  F = Math.floor,
  put = (x, y, z) => {
    const q = [X + F(x / 2), Y + F(y / 2), Z + F(z / 2)];
    world.set(...q, IC, (world.id(...q) === IC ? world.state(...q) : 0) | bit(x, y, z));
  };
const P = id('piston'),
  S = id('sticky_piston'),
  H = id('piston_head'),
  M = id('moving_block'),
  piston = get('system:piston'),
  at = (x, y = 0, z = 0) => world.id(X + x, Y + y, Z + z),
  stt = (x, y = 0, z = 0) => world.state(X + x, Y + y, Z + z);
const b = (x, y, z, n, s = 0) => world.set(X + x, Y + y, Z + z, typeof n === 'string' ? id(n) : n, s),
  power = (x = 0, y = 0, z = 0, on = true) => L.set(X + x, Y + y, Z + z, on ? 1 : 0),
  row = (n, a = 1) => Array.from({ length: n }, (_, i) => at(a + i));
const none = () => {
  for (let i = -14; i <= 14; i++)
    for (let y = 0; y < 8; y++)
      for (let j = -14; j <= 14; j++)
        if (world.id(X + i, Y + y, Z + j) === M) return false;
  return true;
};
/** holds the current on for n ticks (without a wave of its own ending it) */
const hold = (n, q = [0, 0, 0]) => {
  for (let i = 0; i < n; i++) {
    if (!L.has(X + q[0], Y + q[1], Z + q[2])) power(...q);
    server.tick();
  }
};

// ---- blocks
{
  floor();
  b(0, 0, 0, P, 0);
  b(1, 0, 0, 'stone');
  b(2, 0, 0, 'glass');
  hold(12);
  ok(stt(0) === 8 && at(1) === H && at(2) === id('stone') && at(3) === id('glass') && none(),
    'live: the head comes out and pushes two blocks');
  power(0, 0, 0, false);
  ticks(8);
  ok(stt(0) === 0 && at(1) === 0 && at(2) === id('stone') && none(),
    'the current ends: it goes back and leaves the blocks');
}

{
  floor();
  b(0, 0, 0, S, 0);
  b(1, 0, 0, 'stone');
  b(2, 0, 0, 'glass');
  hold(12);
  ok(at(2) === id('stone') && stt(1) === 8, 'a sticky one pushes too');
  power(0, 0, 0, false);
  ticks(8);
  ok(at(1) === id('stone') && at(2) === 0 && at(3) === id('glass') && none(), 'and brings one block back');
}

{
  let all = true;
  for (let f = 0; f < 6; f++) {
    floor();
    b(0, 3, 0, S, f);
    const d = DIR[f];
    b(d[0], 3 + d[1], d[2], 'stone');
    hold(10, [0, 3, 0]);
    if (at(d[0] * 2, 3 + d[1] * 2, d[2] * 2) !== id('stone') || at(d[0], 3 + d[1], d[2]) !== H) all = false;
    power(0, 3, 0, false);
    ticks(8);
    if (at(d[0], 3 + d[1], d[2]) !== id('stone')) all = false;
  }
  ok(all, 'in all six directions');
}

{
  floor();
  b(-1, 0, 0, P, 0);
  for (let i = 0; i < 12; i++) b(i, 0, 0, 'stone');
  hold(12, [-1, 0, 0]);
  ok(at(0) === H && at(12) === id('stone'), 'twelve blocks');
  floor();
  b(-1, 0, 0, P, 0);
  for (let i = 0; i < 13; i++) b(i, 0, 0, 'stone');
  hold(12, [-1, 0, 0]);
  ok(stt(-1) === 0 && at(0) === id('stone') && none(), 'thirteen are too many');
  b(12, 0, 0, 0);
  hold(12, [-1, 0, 0]);
  ok(at(0) === H, 'it goes when one is taken away while it is live');
}

{
  floor();
  b(0, 0, 0, P, 0);
  b(1, 0, 0, 'stone');
  b(2, 0, 0, 'obsidian');
  hold(12);
  ok(stt(0) === 0 && at(1) === id('stone'), 'obsidian stops it');
}

{
  floor();
  b(0, 0, 0, P, 0);
  b(1, 0, 0, 'stone');
  b(2, 0, 0, P, 2);
  hold(12);
  ok(at(3) === P && stt(3) === 2, 'it moves another piston');
  floor();
  b(0, 0, 0, P, 0);
  b(1, 0, 0, P, 2);
  hold(10, [1, 0, 0]);
  for (let i = 0; i < 12; i++) {
    power(1);
    power(0);
    server.tick();
  }
  ok(stt(0) === 0 && at(1) === P && stt(1) === 10, 'but not one that is out');
}

{
  floor();
  b(0, 0, 0, P, 0);
  b(1, 0, 0, 'stone');
  b(2, -1, 0, 'grass');
  const plant = registry.defs.find(d => d && d.shape === 'cross' && !d.hidden);
  b(2, 0, 0, plant.name);
  hold(12);
  ok(at(2) === id('stone'), `plants break (${plant.name})`);
}

{
  floor();
  b(0, 0, 0, P, 0);
  b(1, 0, 0, 'iron_chunk', 0b101);
  b(2, 0, 0, 'beam', 2);
  hold(12);
  ok(at(2) === IC && stt(2) === 0b101 && at(3) === id('beam') && stt(3) === 2,
    'blocks keep their state: chunks, beams');
}
// ---- slime
{
  floor();
  b(0, 1, 0, S, 0);
  b(1, 1, 0, 'slime');
  b(1, 2, 0, 'stone');
  b(1, 1, 1, 'glass');
  hold(12, [0, 1, 0]);
  ok(at(2, 1) === id('slime') && at(2, 2) === id('stone') && at(2, 1, 1) === id('glass'),
    'slime takes its neighbours along');
  power(0, 1, 0, false);
  ticks(8);
  ok(at(1, 1) === id('slime') && at(1, 2) === id('stone') && at(1, 1, 1) === id('glass') && none(), 'and back');
}
// ---- electricity: the real one
{
  floor();
  for (let i = -6; i < 0; i++) b(i, 0, 0, 'iron');
  b(0, 0, 0, S, 0);
  b(1, 0, 0, 'stone');
  shock.shock(X - 6, Y, Z);
  let out = false;
  for (let i = 0; i < 30 && !out; i++) {
    server.tick();
    out = at(1) === H;
  }
  ok(out, 'a wire of iron switches it');
  ticks(90);
  ok(at(1) === id('stone') && none(), 'and it is back when the wave is over');
}

{
  floor();
  b(0, 0, 0, P, 0);
  for (let i = 1; i < 4; i++) put(-i, 0, 0);
  shock.shock(X - 2, Y, Z);
  let out = false;
  for (let i = 0; i < 30 && !out; i++) {
    server.tick();
    out = at(1) === H;
  }
  ok(out, 'so does a wire of iron chunks');
}
// ---- broken in the middle
{
  floor();
  b(0, 0, 0, P, 0);
  hold(8);
  b(0, 0, 0, 0);
  ticks(3);
  ok(at(1) === 0, 'no head without its piston');
  floor();
  b(0, 0, 0, P, 0);
  hold(8);
  b(1, 0, 0, 0);
  ticks(3);
  ok(at(0) === 0, 'no piston without its head');
  floor();
  b(0, 0, 0, P, 0);
  b(1, 0, 0, 'stone');
  power();
  ticks(2);
  b(0, 0, 0, 0);
  ticks(8);
  ok(none() && at(1) !== H && at(2) === id('stone'), 'mined while it pushes: nothing is left over');
}

{
  floor();
  structure.enabled = true;
  b(0, 0, 0, P, 0);
  b(1, 0, 0, 'stone');
  b(1, 1, 0, 'stone');
  b(2, 0, 0, 'stone');
  hold(12);
  ok(at(2) === id('stone') && at(3) === id('stone') && none(),
    'with falling blocks on: what it pushes stays a block');
  structure.enabled = false;
}
// ---- creatures and things
const crit = get('system:critters'),
  add = (x, y, z) => {
    const e = crit.add('sheep', X + x, Y + y, Z + z, 0);
    crit.all.get(e).think = 1e9;
    return e;
  };
{
  floor();
  b(0, 0, 0, P, 0);
  const e = add(1.6, .01, .5),
    x0 = components.pos.get(e).x;
  hold(4);
  const dx = components.pos.get(e).x - x0;
  ok(dx > .5, `a sheep is pushed (${dx.toFixed(2)})`);
}

{
  floor();
  b(0, 0, 0, P, 0);
  b(1, 0, 0, 'stone');
  const e = add(2.6, .01, .5),
    x0 = components.pos.get(e).x;
  hold(4);
  ok(components.pos.get(e).x - x0 > .5, 'and by the block in front');
}

{
  floor();
  b(0, 0, 0, P, 2);
  const e = add(.5, 1.01, .5);
  hold(4);
  let top = components.pos.get(e).y - Y;
  ok(top > 1.9 && top < 2.4, `up it rides like in a lift (${top.toFixed(2)})`);
  floor();
  b(0, 0, 0, P, 2);
  b(0, 1, 0, 'slime');
  const e2 = add(.5, 2.01, .5);
  top = 0;
  for (let i = 0; i < 30; i++) {
    hold(1);
    top = Math.max(top, components.pos.get(e2).y - Y);
  }
  ok(top > 4.5, `slime throws it (${top.toFixed(2)})`);
}

{
  floor();
  b(0, 0, 0, P, 0);
  const e = entities.spawn('apple', { x: X + 1.4, y: Y + .2, z: Z + .5 }, {
    vel: { x: 0, y: 0, z: 0 }
  });
  ticks(5);
  const x0 = components.pos.get(e)?.x;
  hold(8);
  ok(components.pos.get(e)?.x - x0 > .4, `an apple is pushed (${(components.pos.get(e)?.x - x0).toFixed(2)})`);
}
// ---- machines
{
  floor();
  b(0, 0, 0, P, 0);
  const l = [];
  for (let i = 1; i < 3; i++)
    for (let j = 0; j < 2; j++) {
      b(i, 0, j, 'oak_planks');
      l.push([X + i, Y, Z + j]);
    }
  const e = physicsWorld.gridFromWorld(l);
  ticks(20);
  const x0 = components.pos.get(e).x;
  hold(10);
  const dx = components.pos.get(e).x - x0;
  ok(dx > .8 && dx < 1.6, `a raft of planks is pushed one block (${dx.toFixed(2)})`);
}

{
  floor();
  b(0, 0, 0, P, 2);
  b(0, 1, 0, 'oak_planks');
  const e = physicsWorld.gridFromWorld([
    [X, Y + 1, Z]
  ]);
  ticks(20);
  const y0 = components.pos.get(e).y;
  hold(12);
  ok(components.pos.get(e).y - y0 > .85, `and lifted (${(components.pos.get(e).y - y0).toFixed(2)})`);
}

{
  floor();
  b(0, 0, 0, P, 0);
  for (let i = 1; i < 3; i++) b(i, 0, 0, 'stone');
  const l = [];
  b(3, 0, 0, 'oak_planks');
  l.push([X + 3, Y, Z]);
  const e = physicsWorld.gridFromWorld(l);
  ticks(20);
  const x0 = components.pos.get(e).x;
  hold(12);
  ok(components.pos.get(e).x - x0 > .8 && at(3) === id('stone'),
    `also by the blocks in front (${(components.pos.get(e).x - x0).toFixed(2)})`);
}

{
  floor();
  b(0, 0, 0, P, 2);
  b(0, 1, 0, 'slime');
  b(0, 2, 0, 'oak_planks');
  const e = physicsWorld.gridFromWorld([
    [X, Y + 2, Z]
  ]);
  ticks(20);
  let top = 0;
  for (let i = 0; i < 40; i++) {
    hold(1);
    top = Math.max(top, components.pos.get(e).y - Y);
  }
  ok(top > 5, `slime throws it (${top.toFixed(2)})`);
}
// ---- pistons that are part of a machine
const mach = (...l) => {
  for (const q of l) b(...q);
  const e = physicsWorld.gridFromWorld(l.map(q => [X + q[0], Y + q[1], Z + q[2]]));
  ticks(25);
  return e;
};
const G = physicsWorld.grids,
  kOf = (e, n) => [...physicsWorld.bodies.get(e).cells].filter(([, q]) => q.id === id(n)).map(([k]) => k),
  names = e => [...physicsWorld.bodies.get(e).cells.values()].map(q => registry.def(q.id).name).sort().join(' ');
const run = (e, n, on = true, fn = null) => {
  for (let i = 0; i < n; i++) {
    const B = physicsWorld.bodies.get(e);
    for (const [k, q] of B?.cells || [])
      if (registry.shape[q.id] === registry.shape[P]) {
        if (on ? !G.get(e, 'charge', k) : G.get(e, 'charge', k)) G.set(e, 'charge', k, on ? { v: 1, m: 0 } : null);
      } server.tick();
    fn?.();
  }
};
const pos = (e, n) => {
    const B = physicsWorld.bodies.get(e),
      w = physicsWorld.cellWorld(B, kOf(e, n)[0]);
    return { x: w.x - X, y: w.y - Y, z: w.z - Z };
  },
  idle = e => !physicsWorld.bodies.get(e).slides.length && !components.gridMoves.has(e),
  near = (a, b, t = .15) => Math.abs(a - b) < t;
{
  floor();
  const e = mach([0, 0, 0, 'iron'], [1, 0, 0, 'piston', 0]);
  run(e, 14);
  ok(names(e) === 'iron piston piston_head' && idle(e), 'on a machine: the head comes out');
  ok(near(pos(e, 'piston').x, 1.5), `and the machine stays where it is (${pos(e, 'piston').x.toFixed(2)})`);
  run(e, 12, false);
  ok(names(e) === 'iron piston' && idle(e) && !(physicsWorld.bodies.get(e).cells.get(kOf(e, 'piston')[0]).state & 8),
    'and goes back in');
}

{
  let all = true;
  const bad = [];
  for (let f = 0; f < 6; f++) {
    floor();
    const d = DIR[f],
      e = mach([0, 0, 0, 'iron'], [0, 1, 0, 'iron'], [0, 2, 0, 'sticky_piston', f]);
    if (f === 3) continue;
    const q0 = pos(e, 'sticky_piston');
    run(e, 14);
    const h = pos(e, 'piston_head'),
      q = pos(e, 'sticky_piston');
    if (!near(h.x - q.x, d[0]) || !near(h.y - q.y, d[1]) || !near(h.z - q.z, d[2]) || Math.hypot(q.x - q0.x, q.z -
        q0.z) > .3) {
      all = false;
      bad.push(f, h, q, q0);
    }
    run(e, 12, false);
    if (kOf(e, 'piston_head').length) all = false;
  }
  ok(all, 'towards every side, also past the edge of the machine ' + (bad.length ? JSON.stringify(bad) : ''));
}

{
  floor();
  const e = mach([0, 0, 0, 'iron'], [-1, 0, 0, 'iron'], [-2, 0, 0, 'iron'], [0, 1, 0, 'sticky_piston', 0], [1, 1, 0,
    'glass'
  ]);
  run(e, 14);
  ok(near(pos(e, 'glass').x - pos(e, 'sticky_piston').x, 2), 'it pushes a block of the machine');
  run(e, 14, false);
  ok(near(pos(e, 'glass').x - pos(e, 'sticky_piston').x, 1) && components.grid.size === 1, 'the sticky one brings it back');
}

{
  floor();
  const e = mach([0, 0, 0, 'iron'], [0, 1, 0, 'piston', 0], [1, 1, 0, 'glass']);
  run(e, 14);
  const n0 = components.grid.size;
  run(e, 14, false);
  ok(n0 === 1 && components.grid.size === 2 && names(e) === 'iron piston', 'a plain one lets go of it: it comes loose');
}

{
  floor();
  const e = mach([0, 0, 0, 'iron'], [0, 1, 0, 'sticky_piston', 2], [0, 2, 0, 'slime'], [1, 2, 0, 'oak_planks'], [-1,
    2, 0, 'oak_planks'
  ]);
  run(e, 14);
  ok(near(pos(e, 'oak_planks').y - pos(e, 'sticky_piston').y, 2) && kOf(e, 'oak_planks').length === 2,
    'slime takes its neighbours along');
  run(e, 14, false);
  ok(near(pos(e, 'oak_planks').y - pos(e, 'sticky_piston').y, 1) && components.grid.size === 1, 'and back');
}

{
  floor();
  const e = mach([0, 1, 0, 'oak_planks'], [0, 0, 0, 'piston', 3]);
  let top = 0;
  const y0 = pos(e, 'oak_planks').y;
  run(e, 14, true, () => {
    top = Math.max(top, pos(e, 'oak_planks').y);
  });
  ok(top - y0 > .8 && top - y0 < 1.6, `pushing against the ground lifts the machine (${(top - y0).toFixed(2)})`);
  ok(kOf(e, 'piston_head').length === 1 && idle(e), 'and it stands on its head');
}

{
  floor();
  const l = [];
  for (let x = -1; x < 2; x++)
    for (let z = -1; z < 2; z++) l.push([x, 1, z, 'oak_planks'], [x, 2, z, 'iron']);
  for (const x of [-1, 1])
    for (const z of [-1, 1]) l.push([x, 0, z, 'piston', 3]);
  const e = mach(...l),
    y0 = pos(e, 'oak_planks').y;
  run(e, 14);
  const up = pos(e, 'oak_planks').y - y0;
  ok(kOf(e, 'piston_head').length === 4 && up > .85 && up < 1.3,
    `four legs lift ${physicsWorld.bodies.get(e).body.mass().toFixed(0)} units of iron (${up.toFixed(2)})`);
  run(e, 25, false);
  const d = pos(e, 'oak_planks').y - y0;
  ok(!kOf(e, 'piston_head').length && Math.abs(d) < .15, `and set it down again (${d.toFixed(2)})`);
}

{
  floor();
  const e = mach([-1, 0, 0, 'piston', 3], [1, 0, 0, 'piston', 3], [-1, 0, 1, 'piston', 3], [1, 0, 1, 'piston', 3], [
      0, 0, 0, 'iron'
    ], [0, 0, 1, 'iron'], ...[-1, 0, 1].flatMap(x => [
      [x, 1, 0, 'oak_planks'],
      [x, 1, 1, 'oak_planks']
    ])),
    y0 = pos(e, 'iron').y;
  let top = 0;
  shock.shockBlock(e, kOf(e, 'iron')[0], null);
  for (let i = 0; i < 30; i++) {
    server.tick();
    top = Math.max(top, pos(e, 'iron').y - y0);
  }
  ok(top > .9 && top < 1.6, `a walker on four legs stands up from one shock (${top.toFixed(2)})`);
}

{
  floor();
  const e = mach([0, 2, 0, 'oak_planks'], [0, 1, 0, 'piston', 3], [0, 0, 0, 'slime']);
  let top = 0;
  const y0 = pos(e, 'oak_planks').y;
  run(e, 40, true, () => {
    top = Math.max(top, pos(e, 'oak_planks').y);
  });
  ok(top - y0 > 3, `with slime below it jumps (${(top - y0).toFixed(2)})`);
}

{
  floor();
  for (let y = 0; y < 3; y++)
    for (let z = -1; z < 2; z++) b(3, y, z, 'stone');
  const e = mach([0, 0, 0, 'oak_planks'], [1, 0, 0, 'piston', 0], [2, 0, 0, 'oak_planks']);
  run(e, 14);
  ok(near(pos(e, 'piston_head').x, 1.5, .35),
    `a wall: the machine moves instead (${pos(e, 'piston_head').x.toFixed(2)})`);
}

{
  floor();
  for (let y = 0; y < 3; y++)
    for (let z = -1; z < 2; z++) {
      b(2, y, z, 'stone');
      b(-1, y, z, 'stone');
    }
  const e = mach([0, 0, 0, 'iron'], [1, 0, 0, 'piston', 0]);
  run(e, 30);
  run(e, 20, false);
  ok(names(e) === 'iron piston' && idle(e) && near(pos(e, 'iron').x, .5, .1),
    `no room at all: it stays in (${pos(e, 'iron').x.toFixed(2)}, ${names(e)})`);
}

{
  floor();
  const e = mach([0, 0, 0, 'iron'], [0, 1, 0, 'piston', 0]),
    a = add(1.5, 1.01, .5);
  b(1, 0, 0, 'stone');
  b(2, 0, 0, 'stone');
  b(3, 0, 0, 'stone');
  const x0 = components.pos.get(a).x;
  run(e, 8);
  ok(components.pos.get(a).x - x0 > .3, `it pushes a sheep (${(components.pos.get(a).x - x0).toFixed(2)})`);
}

{
  floor();
  const e = mach([0, 0, 0, 'iron'], [1, 0, 0, 'iron'], [0, 0, 1, 'iron'], [1, 0, 1, 'piston', 0]);
  b(2, 0, 1, 'oak_planks');
  b(3, 0, 1, 'oak_planks');
  const o = physicsWorld.gridFromWorld([
    [X + 2, Y, Z + 1],
    [X + 3, Y, Z + 1]
  ]);
  ticks(20);
  const x0 = components.pos.get(o).x;
  run(e, 14);
  ok(components.pos.get(o).x - x0 > .4, `and another machine (${(components.pos.get(o).x - x0).toFixed(2)})`);
}

{
  floor();
  const e = mach([0, 0, 0, 'iron'], [0, 1, 0, 'piston', 0], [0, 0, 1, 'iron'], [0, 1, 1, 'piston', 0], [0, 0, 2,
    'iron'
  ], [0, 1, 2, 'piston', 1]);
  run(e, 14);
  ok(kOf(e, 'piston_head').length === 3 && idle(e), 'three at once');
  run(e, 14, false);
  ok(!kOf(e, 'piston_head').length, 'and all back');
}

{
  floor();
  const l = [
    [0, 1, 0, 'oak_planks'],
    [1, 1, 0, 'oak_planks'],
    [2, 1, 0, 'oak_planks'],
    [0, 1, 1, 'oak_planks'],
    [1, 1, 1, 'oak_planks'],
    [2, 1, 1, 'oak_planks'],
    [1, 2, 0, 'piston', 1],
    [0, 1, -1, 'wheel', 2],
    [2, 1, -1, 'wheel', 2],
    [0, 1, 2, 'wheel', 2],
    [2, 1, 2, 'wheel', 2]
  ];
  const e = mach(...l.map(q => [q[0], q[1] - 1, ...q.slice(2)])),
    B = physicsWorld.bodies.get(e);
  for (const q of [B.body, ...B.wheels.map(w => w.body)]) q.setLinvel({ x: 4, y: 0, z: 0 }, true);
  ticks(6);
  const v0 = B.body.linvel().x;
  run(e, 1);
  ticks(8);
  const v1 = B.body.linvel().x;
  ok(v0 > 2.5 && v1 > v0 * .6 && B.wheels.length === 4,
    `a cart rolls on while its piston works (${v0.toFixed(2)} -> ${v1.toFixed(2)})`);
  ok(kOf(e, 'piston_head').length === 1, 'out on the way');
}
// the real current, and building, mining, taking apart
{
  floor();
  const e = mach([0, 0, 0, 'iron'], [1, 0, 0, 'iron'], [2, 0, 0, 'piston', 1 ^ 1], [0, 1, 0, 'sticky_piston', 1]);
  ok(shock.shockBlock(e, kOf(e, 'iron')[0], null), 'a shock on its iron');
  let most = 0;
  for (let i = 0; i < 90; i++) {
    server.tick();
    most = Math.max(most, kOf(e, 'piston_head').length);
  }
  ok(most === 2, `works both pistons, one of them past the edge (${most})`);
  ok(names(e) === 'iron iron piston sticky_piston' && idle(e) && !physicsWorld.bodies.get(e).states.get('charge')?.size,
    'nothing stays live, all is back');
}

{
  floor();
  const e = mach([0, 0, 0, 'iron'], [1, 0, 0, 'piston', 0]);
  run(e, 14);
  const map = new Map(physicsWorld.bodies.get(e).cells);
  map.delete(kOf(e, 'piston')[0]);
  physicsWorld.setCells(e, map);
  ticks(3);
  ok([...components.grid.keys()].every(o => !kOf(o, 'piston_head').length), 'no head without its piston');
}

{
  floor();
  const e = mach([0, 0, 0, 'iron'], [1, 0, 0, 'piston', 0], [2, 0, 0, 'glass']);
  run(e, 2);
  const map = new Map(physicsWorld.bodies.get(e).cells);
  map.delete(kOf(e, 'glass')[0]);
  physicsWorld.setCells(e, map);
  run(e, 12);
  ok(names(e) === 'iron piston piston_head' && idle(e), 'a block mined on its way');
  run(e, 2, false);
  entities.remove(e);
  ticks(3);
  ok(!piston.crews.has(e), 'a machine that goes in the middle of it');
}

{
  floor();
  const e = mach([0, 0, 0, 'iron'], [1, 0, 0, 'piston', 0]);
  run(e, 14);
  const at0 = pos(e, 'piston');
  Object.assign(playerPosition, { x: X + 1.5, y: Y, z: Z + 2 });
  get('actions').get('assemble')(s, {
    grid: { e }
  });
  const wy = [0, -1].find(y => at(1, y) === P);
  ok(!components.grid.size && stt(1, wy) === 8 && at(2, wy) === H, 'the wrench puts it back into the world as it is');
  ticks(10);
  ok(at(1, wy) === P && stt(1, wy) === 0 && at(2, wy) === 0 && none(), 'where it goes in without current');
}
// ---- the player: own prediction, the same shove
{
  const bx = boxesOf([
      [0, 0, 0, H, 0],
      [1, 0, 0, id('slime'), 0]
    ], registry, get('shapes')),
    r = shove(bx, DIR[0], .5, [2.2, 0, .2], [2.8, 1.8, .8]);
  ok(Math.abs(r.by - .3) < 1e-6 && r.fling, 'the player is pushed out of the block, slime flings');
  ok(shove(bx, DIR[0], .5, [2.6, 0, .2], [3.2, 1.8, .8]).by === 0, 'not when it does not reach him');
}
ok(faceBack({ x: 1, y: 0, z: 0 }) === 1 && faceBack({ x: 0, y: -1, z: 0 }) === 2 && faceBack({ x: 0, y: .1, z: -1 }) === 4, 'placed looking at whoever places it');
{
  floor();
  Object.assign(playerPosition, { x: X - 1.5, y: Y, z: Z + .5 });
  client.send('place', {
    item: items.get('piston').id,
    hit: {
      x: X,
      y: Y - 1,
      z: Z,
      face: 2,
      py: Y,
      prev: [X, Y, Z]
    },
    look: { x: 1, y: -.2, z: 0 }
  });
  ticks(2);
  ok(at(0) === P && stt(0) === 1, 'over the network as well');
  ok(!items.get('piston_head') && !items.get('moving_block'), 'the head is not an item');
}
end();
