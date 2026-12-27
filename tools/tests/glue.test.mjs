// The slimeball: two machines, or a machine and the world, become one (node tools/tests/glue.test.mjs)
import { arena, check } from './kit.mjs';
import { join, turnQ } from '../../vanilla/glue/join.js';
import { key, kx, ky, kz, N6, qrot } from '../../vanilla/physics/cells.js';
const { ok, end } = check('glue');
// ---- the geometry: for every pair of sides that can meet, the cells end up side by side, on whole cells
{
  let n = 0,
    wrong = 0,
    none = 0;
  for (let f = 0; f < 6; f++)
    for (let g = 0; g < 6; g++)
      for (let t = 0; t < 4; t++) {
        const j = join([3, 1, 2], f, [10, 20, 30], g, turnQ(t));
        if (!j) {
          none++;
          continue;
        }
        n++;
        const w = qrot(turnQ(j.turns), { x: 3.5, y: 1.5, z: 2.5 }),
          at = [w.x + j.at.x, w.y + j.at.y, w.z + j.at.z],
          d = qrot(turnQ(j.turns), { x: N6[f][0], y: N6[f][1], z: N6[f][2] });
        if (at.some((v, i) => Math.abs(v - .5 - [10, 20, 30][i] - N6[g][i]) > 1e-6) || Math.abs(d.x + N6[g][0]) +
          Math.abs(d.y + N6[g][1]) + Math.abs(d.z + N6[g][2]) > 1e-6 || f >> 1 === 1 && j.turns !== t) wrong++;
      }
  ok(n === 72 && !wrong && none === 72, `sides meet face to face (${n} ways), tops keep the turn they had`);
}

const {
  get,
  cl: client,
  c: components,
  world,
  id,
  ticks,
  p: playerPosition,
  a,
  X,
  Y,
  Z,
  st,
  ph: physicsWorld,
  floor,
} = await arena({ structure: true });
const item = get('items').byName.get('slimeball'),
  glue = get('system:glue');
const b = (x, y, z, n, q = 0) => world.set(X + x, Y + y, Z + z, n ? id(n) : 0, q),
  at = (x, y, z) => world.id(X + x, Y + y, Z + z);
const clear = () => {
  glue.picks.clear();
  floor({
    h: 14,
    at: [-8, -8],
    wait: 20
  });
};
const machine = l => {
  st.enabled = false;
  for (const q of l) b(...q);
  const e = physicsWorld.gridFromWorld(l.map(q => [X + q[0], Y + q[1], Z + q[2]]));
  st.enabled = true;
  ticks(2);
  return e;
};
const near = (x, y, z) => Object.assign(playerPosition, { x, y, z }),
  said = () => client.of('say').concat(client.of('chat')).pop();
/** tap a side of a block of the world / of a machine */
const tapW = (x, y, z, face) => {
  near(X + x + N6[face][0] * 2 + .5, Y + y, Z + z + N6[face][2] * 2 + 2.5);
  client.send('action', {
    item: item.id,
    hit: {
      x: X + x,
      y: Y + y,
      z: Z + z,
      face,
      px: 0,
      py: 0,
      pz: 0,
      prev: [0, 0, 0],
      sub: 0
    }
  });
  ticks(1);
};
const tapG = (e, q, face) => {
  const w = physicsWorld.cellWorld(physicsWorld.bodies.get(e), q);
  near(w.x + 2.5, w.y - 1, w.z + 2.5);
  client.send('grid_use', { e, item: item.id, x: kx(q), y: ky(q), z: kz(q), face, sub: 0 });
  ticks(1);
};
const find = (e, n) => [...physicsWorld.bodies.get(e).cells].filter(([, q]) => q.id === id(n)).map(([q]) => q),
  grids = () => [...physicsWorld.bodies.keys()].filter(e => physicsWorld.bodies.get(e).kind === 'grid');

// ---- a machine to the world
{
  clear();
  for (let y = 0; y < 6; y++) b(0, y, 0, 'stone');
  const e = machine([
    [4, 0, 0, 'iron'],
    [5, 0, 0, 'oak_planks'],
    [6, 0, 0, 'shaft', 1]
  ]);
  tapG(e, find(e, 'iron')[0], 1);
  ok(client.last('glue_pick')?.on && glue.picks.size === 1, 'the first tap remembers a side');
  tapW(0, 4, 0, 0);
  ok(glue.pulls.size === 1 && client.last('glue_pull')?.a[0] === e, 'the second pulls it over');
  near(X - 5, Y, Z);
  ticks(20);
  ok(!physicsWorld.bodies.has(e) && at(1, 4, 0) === id('iron') && at(2, 4, 0) === id('oak_planks') && at(3, 4, 0) === id(
    'shaft') && world.state(X + 3, Y + 4, Z) === 1, 'and it is part of the wall');
  ticks(60);
  ok(at(3, 4, 0) === id('shaft') && client.last('glue_done')?.ok, 'where it stays');
  b(1, 4, 0, null);
  ticks(40);
  ok(at(2, 4, 0) !== id('oak_planks') || at(3, 4, 0) !== id('shaft'), 'until what holds it is broken');
}

{
  clear();
  for (let y = 0; y < 6; y++) b(0, y, 0, 'stone');
  const l = [];
  for (let x = 0; x < 12; x++) l.push([x + 1, 0, 5, 'oak_planks']);
  const e = machine(l);
  tapW(0, 4, 0, 0);
  tapG(e, key(0, 0, 0), 1);
  near(X - 5, Y, Z);
  ticks(90);
  ok(at(12, 4, 0) === id('oak_planks'), 'glue holds a beam of 12, twice as far as wood reaches');
  b(6, 4, 0, null);
  ticks(30);
  ok(at(5, 4, 0) === id('oak_planks') && at(7, 4, 0) !== id('oak_planks'),
    'cut in the middle, only the far end comes down');
  const f = grids()[0];
  ok(!!f, 'as a machine');
  b(6, 4, 0, 'iron');
  ticks(5);
  if (f) {
    ticks(60);
    const m = find(f, 'oak_planks'),
      x0 = Math.min(...m.map(kx));
    tapG(f, m.find(q => kx(q) === x0), 1);
    tapW(6, 4, 0, 0);
    near(X - 5, Y, Z);
    ticks(90);
    ok(at(6, 4, 0) === id('iron') && at(12, 4, 0) === id('oak_planks'),
    'and is glued back on behind the new block');
  }
}
// a wall turned a quarter round
{
  clear();
  for (let y = 0; y < 6; y++) b(0, y, 0, 'stone');
  const e = machine([
    [4, 0, 0, 'iron'],
    [5, 0, 0, 'shaft', 1]
  ]);
  tapG(e, find(e, 'iron')[0], 1);
  tapW(0, 3, 0, 4);
  near(X - 5, Y, Z);
  ticks(20);
  ok(at(0, 3, 1) === id('iron') && at(0, 3, 2) === id('shaft') && world.state(X, Y + 3, Z + 2) === 2,
    'it turns a quarter where it has to, and its shaft with it');
}
// ---- refusals
{
  clear();
  for (let y = 0; y < 6; y++) b(0, y, 0, 'stone');
  b(1, 3, 0, 'stone');
  const e = machine([
    [4, 0, 0, 'iron'],
    [5, 0, 0, 'iron']
  ]);
  tapG(e, find(e, 'iron')[0], 2);
  tapW(0, 5, 0, 2);
  ok(glue.pulls.size === 0, 'a top does not stick to a top');
  glue.picks.clear();
  tapG(e, key(0, 0, 0), 1);
  tapW(0, 3, 0, 0);
  ok(glue.pulls.size === 0 && physicsWorld.bodies.has(e), 'nor where there is no room');
  glue.picks.clear();
  tapW(0, 4, 0, 0);
  tapW(0, 4, 0, 0);
  ok(!glue.picks.size && !client.last('glue_pick').on, 'the same side twice: forgotten');
  tapW(0, 4, 0, 0);
  tapG(e, key(0, 0, 0), 1);
  near(X + 1.5, Y + 4, Z + .5);
  ticks(5);
  const t0 = glue.pulls.size;
  for (let i = 0; i < 60; i++) {
    near(X + 1.5, Y + 4, Z + .5);
    ticks(1);
  }
  ok(t0 === 1 && physicsWorld.bodies.has(e) && !at(1, 4, 0) && !glue.pulls.size, 'nobody is walled in: it lets go');
  near(X - 5, Y, Z);
  ticks(60);
  ok(physicsWorld.bodies.get(e).body.translation().y > Y - 1, 'and falls back on the ground, solid again');
}
// ---- machine to machine
{
  clear();
  const big = machine([
      [0, 0, 0, 'iron'],
      [1, 0, 0, 'iron'],
      [2, 0, 0, 'iron'],
      [0, 0, 1, 'iron']
    ]),
    sm = machine([
      [6, 0, 0, 'oak_planks'],
      [7, 0, 0, 'shaft', 1]
    ]);
  tapG(big, key(0, 0, 0), 1);
  tapG(sm, find(sm, 'oak_planks')[0], 1);
  near(X - 5, Y, Z + 5);
  ticks(20);
  ok(!physicsWorld.bodies.has(sm) && physicsWorld.bodies.get(big).cells.size === 6 && find(big, 'shaft').length === 1,
    'the lighter machine becomes part of the heavier one, also below its origin');
  const pl = find(big, 'oak_planks')[0],
    sh = find(big, 'shaft')[0],
    ir = find(big, 'iron');
  ok(Math.min(...ir.map(kx)) === kx(pl) + 1 && kx(sh) === kx(pl) - 1 && physicsWorld.bodies.get(big).cells.get(sh).state ===
    1, 'on the side that was tapped, turned round');
  ticks(60);
  ok(physicsWorld.bodies.get(big).cells.size === 6, 'and they stay one');
}

{
  clear();
  const a = machine([
      [0, 0, 0, 'iron'],
      [1, 0, 0, 'iron']
    ]),
    w = machine([
      [5, 1, 0, 'oak_planks'],
      [5, 0, 0, 'wheel', 1]
    ]);
  ticks(20);
  tapG(w, find(w, 'oak_planks')[0], 3 - 3 + 1);
  tapG(a, key(1, 0, 0), 0);
  near(X - 5, Y, Z + 5);
  ticks(20);
  ok(physicsWorld.bodies.get(a)?.wheels.length === 1 && physicsWorld.bodies.size >= 1, 'wheels come along');
  ticks(60);
  const t = physicsWorld.bodies.get(a).body.translation();
  ok(Math.hypot(t.x - X, t.z - Z) < 3 && t.y > Y - 1 && t.y < Y + 3, 'and nothing flies off');
}
// ---- torches come along, hanging on the same sides
{
  clear();
  for (let y = 0; y < 6; y++) b(0, y, 0, 'stone');
  const T = id('torch_orange'),
    e = machine([
      [4, 0, 0, 'iron'],
      [5, 0, 0, 'iron']
    ]),
    put = (x, face) => {
      const q = key(x, 0, 0),
        w = physicsWorld.cellWorld(physicsWorld.bodies.get(e), q);
      near(w.x + 2, w.y - 1, w.z + 2);
      client.send('grid_place', {
        e,
        item: get('items').list ? [...get('items').byName.values()].find(i => i.block === T).id : 0,
        x,
        y: 0,
        z: 0,
        face,
        sub: 0,
        at: [0, 0, 0]
      });
      ticks(2);
    };
  put(1, 2);
  put(1, 4);
  const n = find(e, 'torch_orange').length;
  ok(n === 2, `torches on a machine (${n})`);
  tapG(e, find(e, 'torch_orange')[0], 0);
  ok(!glue.picks.size, 'a torch is nothing to glue to');
  tapG(e, find(e, 'iron').sort((a, b) => kx(a) - kx(b))[0], 1);
  tapW(0, 3, 0, 4);
  near(X - 5, Y, Z);
  ticks(60);
  let l = 0;
  for (let x = -4; x < 5; x++)
    for (let y = 0; y < 8; y++)
      for (let z = -4; z < 8; z++)
        if (at(x, y, z) === T) l++;
  ok(at(0, 3, 2) === id('iron') && l === 2, `they stay on it when it is glued to a wall, turned a quarter (${l})`);
}
// ---- cogs come down in one piece
{
  clear();
  b(0, 0, 0, 'stone');
  b(0, 1, 0, 'shaft', 0);
  b(0, 2, 0, 'shaft', 0);
  b(0, 3, 0, 'large_cog', 0);
  b(1, 3, 1, 'cog', 0);
  b(1, 4, 1, 'shaft', 0);
  ticks(20);
  const n0 = grids().length;
  b(0, 1, 0, null);
  ticks(4);
  const l = grids();
  ok(n0 === 0 && l.length === 1 && physicsWorld.bodies.get(l[0]).cells.size === 4,
    `what hangs together by teeth falls together (${l.map(e => physicsWorld.bodies.get(e).cells.size)})`);
}
// ---- things that turn know where they belong
const tapS = (x, y, z, face, px = .5, py = .5, pz = .5) => {
  near(X + x + 2.5, Y + y - 1, Z + z + 3.5);
  client.send('action', {
    item: item.id,
    hit: {
      x: X + x,
      y: Y + y,
      z: Z + z,
      face,
      px: X + x + px,
      py: Y + y + py,
      pz: Z + z + pz,
      prev: [0, 0, 0],
      sub: 0
    }
  });
  ticks(1);
  near(X - 9, Y, Z - 9);
};
const wall = () => {
    clear();
    for (let y = 0; y < 7; y++) b(0, y, 0, 'stone');
    b(1, 4, 0, 'shaft', 1);
    b(2, 4, 0, 'shaft', 1);
  },
  whole = (n, ...q) => at(...q) === id(n) ? world.state(X + q[0], Y + q[1], Z + q[2]) % 3 : -1;
for (const [name, q] of [
    ['upright', { x: 0, y: 0, z: 0, w: 1 }],
    ['floating on its side', { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 }],
    ['anyhow', { x: .3, y: .5, z: .2, w: .788 }]
  ])
  for (const state of [0, 1, 2]) {
    wall();
    const e = machine([
      [5, 1, 0, 'water_wheel', state]
    ]);
    physicsWorld.bodies.get(e).body.setRotation(q, true);
    for (const [f, tap] of [
        [2, () => tapS(1, 4, 0, 2)]
      ]) {
      tapG(e, key(0, 0, 0), f);
      tap();
    }
    ticks(25);
    ok(whole('water_wheel', 3, 4, 0) === 1,
      `a wheel (axle ${state}, ${name}) goes on the free end of a shaft that is tapped anywhere`);
  } {
    wall();
    const e = machine([
      [5, 1, 0, 'water_wheel', 2]
    ]);
    tapS(1, 4, 0, 4);
    tapG(e, key(0, 0, 0), 0);
    ticks(25);
    ok(whole('water_wheel', 3, 4, 0) === 1, 'the shaft first is as good');
    ticks(60);
    ok(whole('water_wheel', 3, 4, 0) === 1, 'and it stays');
  } {
    wall();
    b(3, 4, 0, 'cog', 1);
    const e = machine([
      [6, 1, 0, 'large_cog', 0]
    ]);
    tapG(e, key(0, 0, 0), 2);
    tapS(3, 4, 0, 2, .5, 1, .9);
    ticks(25);
    let l = [];
    for (let y = 3; y < 6; y++)
      for (let z = -1; z < 2; z++)
        if (whole('large_cog', 3, y, z) === 1) l.push([y, z]);
    ok(l.length === 1 && l[0][0] !== 4 && l[0][1], `a large cog meshes with a cog (${l})`);
  } {
    wall();
    b(3, 4, 0, 'large_cog', 1);
    const e = machine([
      [6, 1, 0, 'water_wheel', 0]
    ]);
    tapG(e, key(0, 0, 0), 2);
    tapS(3, 4, 0, 0, .7, .9, .5);
    ticks(25);
    ok(whole('water_wheel', 4, 4, 0) === 1, 'a wheel goes on the axle of a cog');
  } {
    clear();
    for (let y = 0; y < 7; y++) b(0, y, 0, 'stone');
    const e = machine([
      [5, 1, 0, 'water_wheel', 0]
    ]);
    tapG(e, key(0, 0, 0), 2);
    tapS(0, 4, 0, 4, .5, .5, 1);
    ticks(25);
    ok(whole('water_wheel', 0, 4, 1) === 2, 'on a wall it stands out from the side that was tapped');
  } {
    wall();
    b(3, 4, 0, 'stone');
    const e = machine([
      [5, 1, 0, 'water_wheel', 1]
    ]);
    tapG(e, key(0, 0, 0), 0);
    tapS(2, 4, 0, 2);
    ticks(25);
    ok(physicsWorld.bodies.has(e), 'where both ends are taken it says no');
  } {
    wall();
    for (let y = 0; y < 5; y++) b(3, y, 1, 'stone');
    const e = machine([
      [5, 1, 0, 'water_wheel', 1]
    ]);
    glue.picks.clear();
    tapG(e, key(0, 0, 0), 0);
    tapS(2, 4, 0, 2);
    ticks(25);
    ok(physicsWorld.bodies.has(e), 'and where it could not turn');
  } {
    wall();
    const e = machine([
      [5, 1, 0, 'shaft', 2],
      [5, 1, 1, 'shaft', 2],
      [5, 1, 2, 'water_wheel', 2]
    ]);
    tapG(e, find(e, 'water_wheel')[0], 0);
    tapS(2, 4, 0, 2);
    ticks(25);
    ok([3, 4, 5].filter(x => whole('water_wheel', x, 4, 0) === 1).length === 1 && [3, 4, 5].filter(x => whole(
      'shaft', x, 4, 0) === 1).length === 2, 'a wheel with its own shafts joins the line');
  } {
    clear();
    const big = machine([
        [0, 0, 0, 'iron'],
        [1, 0, 0, 'iron'],
        [2, 0, 0, 'iron'],
        [2, 1, 0, 'iron'],
        [2, 2, 0, 'iron'],
        [3, 2, 0, 'shaft', 1]
      ]),
      e = machine([
        [7, 1, 0, 'water_wheel', 0]
      ]);
    tapG(big, find(big, 'shaft')[0], 2);
    tapG(e, key(0, 0, 0), 2);
    near(X - 9, Y, Z - 9);
    ticks(25);
    const w = physicsWorld.bodies.has(big) && find(big, 'water_wheel')[0],
      sh = find(big, 'shaft')[0];
    ok(w && kx(w) === kx(sh) + 1 && ky(w) === ky(sh) && physicsWorld.bodies.get(big).cells.get(w).state % 3 === 1,
      'on a machine too');
  }
end();
