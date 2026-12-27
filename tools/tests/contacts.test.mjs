// What bodies feel of the ground (node tools/tests/contacts.test.mjs): no hidden edges between sections, slabs and kinds of blocks, slippery, grippy and springy
// materials, heavy loads.
import { arena, check } from './kit.mjs';
const { ok, end } = check('contact');
const {
  server,
  get,
  cl,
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
  ents: entities,
} = await arena();
const shock = get('system:shock'),
  L = get('cellStates').layer('charge'),
  IC = id('iron_chunk');
const b = (x, y, z, n, st = 0) => world.set(x, y, z, typeof n === 'string' ? id(n) : n, st),
  X0 = Math.floor(X / 16) * 16,
  Z0 = Math.floor(Z / 16) * 16; // the seam between two sections is at X0, Z0
/** a flat floor, 28 blocks to every side of the seam; tile(x, z) -> [block, state] */
const ground = tile => {
  for (const e of [...components.grid.keys()]) entities.remove(e);
  for (let i = -30; i <= 30; i++)
    for (let j = -8; j <= 8; j++) {
      for (let y = -1; y < 7; y++) world.setCell(X0 + i, Y + y, Z0 + j, 0, 0, 0);
      world.setCell(X0 + i, Y - 2, Z0 + j, id('stone'), 0, 0);
      const q = tile(X0 + i, Z0 + j);
      b(X0 + i, Y - 1, Z0 + j, q[0], q[1] || 0);
    }
  Object.assign(playerPosition, { x: X0 - 25, y: Y + 4, z: Z0 + 7 });
  ticks(12);
};
const make = (...l) => {
    for (const q of l) b(...q);
    return physicsWorld.gridFromWorld(l.map(q => q.slice(0, 3)));
  },
  body = e => physicsWorld.bodies.get(e).body,
  push = (e, x, y, z) => {
    const B = physicsWorld.bodies.get(e);
    for (const q of [B.body, ...B.wheels.map(w => w.body)]) q.setLinvel({ x, y, z }, true);
  };
/** something slides from x = -9 over the seam: how high does it hop, how much does it turn, how far does it get? */
function slide(n, v = 9, y = 0, all = 50) {
  let hop = 0,
    spin = 0,
    far = 1e9;
  for (const off of [0, 2, 3, 5]) {
    const e = make([X0 - 6 + off, Y + y, Z0 - 1, n]);
    ticks(20);
    const y0 = body(e).translation().y,
      x0 = body(e).translation().x;
    push(e, v, 0, 0);
    for (let i = 0; i < all; i++) {
      server.tick();
      const a = body(e).angvel();
      hop = Math.max(hop, body(e).translation().y - y0);
      spin = Math.max(spin, Math.hypot(a.x, a.y, a.z));
    }
    far = Math.min(far, body(e).translation().x - x0);
    entities.remove(e);
    ticks(2);
  }
  return { hop, spin, far };
}
const S = r => `(${r.far.toFixed(1)} blocks, hop ${r.hop.toFixed(2)}, turn ${r.spin.toFixed(2)})`,
  smooth = r => r.hop < .05 && r.spin < .6;

{
  ground(() => ['stone']);
  const r = slide('oak_planks');
  ok(smooth(r), 'a block slides over the seam of two sections ' + S(r));
}

{
  ground(() => ['stone_slab']);
  const r = slide('oak_planks');
  ok(smooth(r), 'over a floor of slabs ' + S(r));
}

{
  ground(() => ['snow_layer', 4]);
  const r = slide('oak_planks');
  ok(smooth(r), 'over snow ' + S(r));
}

{
  ground((x, z) => [(x + z) & 1 ? 'stone' : 'iron']);
  const r = slide('oak_planks');
  ok(smooth(r), 'over a floor of two materials ' + S(r));
}
// ---- a block at the seam goes: the one behind it has a side again
for (const [stay, gone, from, v, want] of [
    [-1, 0, 2, -9, 0],
    [0, -1, -4, 9, -1]
  ]) {
  ground(() => ['stone']);
  for (let j = -4; j <= 3; j++)
    for (let y = 0; y < 2; y++) {
      b(X0 + stay, Y + y, Z0 + j, 'stone');
      b(X0 + gone, Y + y, Z0 + j, 'stone');
    }
  const w = make([X0 + from, Y, Z0 - 1, 'oak_planks']);
  ticks(20);
  entities.remove(w);
  for (let j = -4; j <= 3; j++)
    for (let y = 0; y < 2; y++) b(X0 + gone, Y + y, Z0 + j, 0);
  const e = make([X0 + from, Y, Z0 - 1, 'oak_planks']);
  ticks(10);
  push(e, v, 0, 0);
  ticks(30);
  const x = body(e).translation().x - X0;
  ok(Math.abs(x - want) < .1,
    `a wall at the seam is solid after its neighbour was mined (${x.toFixed(2)}, ${want})`);
}
// ---- grip
{
  const far = {};
  for (const n of ['stone', 'ice', 'blue_ice', 'snow']) {
    ground(() => [n]);
    far[n] = slide('oak_planks', 7, 0, 60).far;
  }
  ok(far.ice > far.stone * 3 && far.blue_ice >= far.ice && far.snow > far.stone,
    `ice is slippery, blue ice more, snow a little (stone ${far.stone.toFixed(1)}, snow ${far.snow.toFixed(1)}, ice ${far.ice.toFixed(1)}, blue ice ${far.blue_ice.toFixed(1)})`
    );
}

{
  ground(() => ['stone']);
  const i = slide('ice', 7, 0, 60).far,
    m = slide('iron', 7).far,
    o = slide('oak_planks', 7).far,
    cl = slide('cotton_white', 7).far;
  ok(i > o * 3 && m > o && cl < o,
    `and so are blocks of machines: a sledge of ice glides, cloth sticks (ice ${i.toFixed(1)}, iron ${m.toFixed(1)}, wood ${o.toFixed(1)}, cotton ${cl.toFixed(1)})`
    );
}
// ---- spring
{
  const top = {};
  for (const n of ['stone', 'mushroom_red', 'slime']) {
    ground(() => [n]);
    const e = make([X0 + 1, Y + 4, Z0 - 1, 'oak_planks']);
    let down = false,
      best = 0,
      py = 9;
    for (let i = 0; i < 80; i++) {
      server.tick();
      const y = body(e).worldCom().y - Y - .5;
      if (y < .1) down = true;
      if (down) best = Math.max(best, y);
    }
    top[n] = best;
    for (let i = 0; i < 300; i++) server.tick();
    ok(Math.abs(body(e).linvel().y) < .1, `and it comes to rest on ${n}`);
  }
  ok(top.slime > 2 && top.mushroom_red > 1 && top.slime > top.mushroom_red && top.stone < .4 && top.slime < 4,
    `springy blocks throw machines back (slime ${top.slime.toFixed(1)}, mushroom ${top.mushroom_red.toFixed(1)}, stone ${top.stone.toFixed(1)} of 4)`
    );
}
// ---- weight
{
  ground(() => ['stone']);
  const l = [];
  for (let i = 0; i < 8; i++) l.push(make([X0 + 2, Y + i, Z0 - 1, 'cotton_white']));
  const h = make([X0 + 2, Y + 8, Z0 - 1, 'gold_block']);
  ticks(200);
  const t = body(h).translation();
  ok(t.y - Y > 6.5 && Math.hypot(t.x - X0 - 2, t.z - Z0 + 1) < .5,
    `a tower of cotton carries a block of gold, 100 times as heavy (${(t.y - Y).toFixed(2)})`);
}

{
  ground(() => ['stone']);
  const e = make(...[0, 1, 2].flatMap(x => [0, 1].flatMap(y => [0, 1, 2].map(z => [X0 + x, Y + 3 + y, Z0 - 2 + z,
    'leaves'
  ]))));
  let low = 9;
  for (let i = 0; i < 160; i++) {
    server.tick();
    if (components.grid.has(e)) low = Math.min(low, body(e).worldCom().y - Y);
  }
  ok(low > .3,
    `a clump of nothing but leaves lands on the ground (${low.toFixed(2)}${components.grid.has(e) ? '' : ', and falls apart'})`
    );
}
end();
