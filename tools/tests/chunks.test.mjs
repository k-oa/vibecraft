// Small blocks (node tools/tests/chunks.test.mjs): 2 x 2 x 2 pieces to a cell, placed and mined one by one, and electricity that runs through exactly the
// pieces that touch: thin wires, two of them in one cell, bends, gaps, onto machines and into whoever touches them.
import { arena, check } from './kit.mjs';
import { makeLiq } from '../../shared/world/coords.js';
import { partsOf, piecesMeet, turnPieces, pieceAt, pieceAhead } from '../../shared/world/pieces.js';
import { unpack, stateLayer } from '../../vanilla/physics/cells.js';
const { ok, end } = check('small block');
const {
  server,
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
  st: structure,
  ph: physicsWorld,
  floor,
} = await arena();
const shock = get('system:shock'),
  L = get('cellStates').layer('charge'),
  IC = id('iron_chunk');
/** a piece at half-block coordinates (a wire is a line of them) */
const bit = (x, y, z) => 1 << ((x & 1) | (y & 1) << 1 | (z & 1) << 2),
  F = Math.floor,
  put = (x, y, z) => {
    const q = [X + F(x / 2), Y + F(y / 2), Z + F(z / 2)];
    world.set(...q, IC, (world.id(...q) === IC ? world.state(...q) : 0) | bit(x, y, z));
  };
const live = (x, y, z) => {
    const v = L.get(X + F(x / 2), Y + F(y / 2), Z + F(z / 2));
    return !!v && (!(v >> 8) || !!(v >> 8 & bit(x, y, z)));
  },
  wire = (n, z = 0, y = 0, from = 0) => {
    for (let x = from; x < from + n; x++) put(x, y, z);
  },
  start = (x, y, z) => shock.shock(X + F(x / 2), Y + F(y / 2), Z + F(z / 2), null, (x & 1) | (y & 1) << 1 | (z &
    1) << 2);

// ---- the pieces themselves
ok(partsOf(0b00001001).length === 2 && partsOf(0b00000011).length === 1 && partsOf(255).length === 1,
  'pieces that meet at an edge are two parts, side by side they are one');
ok(piecesMeet(0b10, 0b01, 0) && !piecesMeet(0b01, 0b01, 0) && !piecesMeet(0b10, 0b0100, 0),
  'pieces of neighbouring cells meet face to face only');
ok([1, 2, 77, 255].every(m => turnPieces(m, 4) === m && turnPieces(turnPieces(m, 1), 3) === m),
  'four quarter turns are none');
ok(pieceAt(.7, 1, .2, 2) === 3 && pieceAhead(3, 2).out && pieceAhead(3, 2).i === 1 && !pieceAhead(1, 2).out,
  'the piece under the finger, and the place in front of it');
// ---- building with them, over the network
{
  floor();
  const place = (x, y, z, face, sub) => {
      const n = [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 1, 0],
        [0, -1, 0],
        [0, 0, 1],
        [0, 0, -1]
      ][face];
      client.send('place', {
        item: items.get('iron_chunk').id,
        hit: {
          x: X + x,
          y: Y + y,
          z: Z + z,
          face,
          py: Y + y + .5,
          prev: [X + x + n[0], Y + y + n[1], Z + z + n[2]],
          sub
        },
        look: { x: 0, z: 1 }
      });
      ticks(1);
    },
    at = () => [world.id(X, Y, Z), world.state(X, Y, Z)];
  place(0, -1, 0, 2, 2);
  ok(at()[0] === IC && at()[1] === 1, 'one piece on the ground');
  place(0, 0, 0, 2, 0);
  ok(at()[1] === 0b101, 'another one on top of it, in the same cell');
  place(0, 0, 0, 1, 0);
  ok(world.id(X - 1, Y, Z) === IC && world.state(X - 1, Y, Z) === 2, 'one at its side goes into the next cell');
  place(0, 0, 0, 2, 0);
  ok(at()[1] === 0b101, 'no two in one place');
  client.send('break', { x: X, y: Y, z: Z, sub: 0 });
  ticks(1);
  ok(at()[1] === 0b100, 'mining takes one piece');
  client.send('break', { x: X, y: Y, z: Z, sub: 2 });
  ticks(1);
  ok(at()[0] === 0, 'and the last one leaves air');
  world.set(X, Y, Z, IC, 0b01111111);
  place(0, 0, 0, 2, 5);
  ok(at()[0] === id('iron') && at()[1] === 0, 'the eighth piece makes a whole iron block');
}
// ---- does electricity work on this scale?
{
  floor();
  wire(20);
  ok(start(0, 0, 0), 'a wire half a block thick takes a shock');
  let first = 0,
    last = 0;
  for (let i = 1; i < 60; i++) {
    server.tick();
    if (!first && live(1, 0, 0)) first = i;
    if (!last && live(19, 0, 0)) last = i;
  }
  ok(first && last > first, `it runs to the end, 10 blocks away (${(last / 20).toFixed(2)} s)`);
  ok(!live(2, 0, 1) && !live(2, 1, 0), 'only the pieces that are there are live');
  ticks(60);
  ok(!L.size, 'then it is dead again');
}

{
  floor();
  wire(9);
  wire(8, 0, 0, 10);
  start(0, 0, 0);
  ticks(20);
  ok(live(8, 0, 0) && !live(10, 0, 0), 'a gap of one piece stops it');
  ticks(60);
  put(9, 0, 0);
  start(0, 0, 0);
  ticks(24);
  ok(live(17, 0, 0), 'closing the gap lets it through');
}

{
  floor();
  wire(12, 0);
  wire(12, 1, 1);
  start(0, 0, 0);
  ticks(20);
  ok(live(11, 0, 0) && !live(0, 1, 1) && !live(11, 1, 1),
    'two wires share the same cells: only the one that was hit is live');
  ticks(60);
  start(3, 1, 1);
  ticks(20);
  ok(live(11, 1, 1) && !live(11, 0, 0), 'and the other one works by itself');
  ticks(3);
  start(0, 0, 0);
  ticks(12);
  ok(live(3, 0, 0), 'also shortly after each other');
  ticks(80);
  ok(!L.size, 'nothing stays live');
}

{
  floor();
  wire(6);
  for (let y = 1; y < 6; y++) put(5, y, 0);
  for (let z = 1; z < 7; z++) put(5, 5, z);
  start(0, 0, 0);
  ticks(24);
  ok(live(5, 5, 6), 'round corners, up a wall and across');
}

{
  floor();
  wire(8);
  world.set(X + 4, Y, Z, id('iron'));
  wire(6, 1, 1, 10);
  start(0, 0, 0);
  ticks(30);
  ok(L.has(X + 4, Y, Z) && live(15, 1, 1), 'through a whole iron block into another wire');
}

{
  floor();
  wire(8);
  world.set(X + 4, Y, Z, id('tnt'));
  world.set(X, Y, Z + 1, id('tnt'));
  start(0, 0, 0);
  ticks(20);
  ok(world.id(X + 4, Y, Z) !== id('tnt'), 'a wire sets off the TNT at its end');
}

{
  floor();
  wire(8);
  world.set(X + 1, Y, Z + 1, id('tnt'));
  start(0, 0, 0);
  ticks(20);
  ok(world.id(X + 1, Y, Z + 1) === id('tnt'), 'not the one half a block beside it');
}

{
  floor();
  wire(4);
  for (let i = 0; i < 3; i++) world.setLiquid(X + 2 + i, Y, Z, makeLiq(1, 240));
  for (const [a, b] of [
      [2, 1],
      [3, 1],
      [4, 1],
      [2, -1],
      [3, -1],
      [4, -1],
      [5, 0]
    ]) world.set(X + a, Y, Z + b, id('stone'));
  start(0, 0, 0);
  ticks(12);
  ok(L.has(X + 3, Y, Z), 'a wire that ends in water electrifies it');
}
// ---- who touches it
{
  floor();
  wire(8, 0);
  const crit = get('system:critters'),
    add = (x, y, z) => {
      const e = crit.add('sheep', X + x, Y + y, Z + z, 0);
      crit.all.get(e).think = 1e9;
      return e;
    },
    hold = (e, x, y, z) => {
      Object.assign(c.pos.get(e), { x: X + x, y: Y + y, z: Z + z });
      Object.assign(c.vel.get(e), { x: 0, y: 0, z: 0 });
    };
  const a = add(1, .52, .25),
    b = add(3, .02, 1.05);
  let A = false,
    B = false;
  start(7, 0, 0);
  for (let i = 0; i < 20; i++) {
    hold(a, 1, .52, .25);
    hold(b, 3, .02, 1.05);
    server.tick();
    A ||= shock.resting(a) > 0;
    B ||= shock.resting(b) > 0;
  }
  ok(A, 'a sheep on the wire is shocked');
  ok(!B, 'one that stands beside it, half a block away, is not');
}
// ---- held up, falling, on machines
{
  floor();
  structure.enabled = true;
  for (let y = 0; y < 6; y++) put(0, y, 0);
  for (let x = 1; x < 6; x++) put(x, 5, 0);
  ticks(5);
  ok(world.id(X + 2, Y + 2, Z) === IC, 'a thin post holds a thin arm');
  put(9, 5, 0);
  ticks(3);
  ok(world.id(X + 4, Y + 2, Z) === 0, 'a piece in mid-air falls');
  world.set(X, Y, Z, 0);
  ticks(3);
  ok(world.id(X + 2, Y + 2, Z) === 0, 'without its foot it all comes down');
  structure.enabled = false;
}

{
  floor();
  wire(6);
  wire(6, 1, 1);
  world.set(X, Y, Z + 1, id('oak_planks'));
  world.set(X + 1, Y, Z + 1, id('oak_planks'));
  world.set(X + 2, Y, Z + 1, id('oak_planks'));
  const list = [];
  for (let x = 0; x < 3; x++) list.push([X + x, Y, Z], [X + x, Y, Z + 1]);
  const e = physicsWorld.gridFromWorld(list);
  ticks(3);
  const g = () => unpack(c.grid.get(e).cells),
    chunkKeys = [...g()].filter(([, b]) => b.id === IC).map(([q]) => q);
  ok(Math.abs(physicsWorld.bodies.get(e).body.mass() - (3 * .6 + 12 / 8 * 4)) < .02,
    `twelve pieces weigh an eighth of a block each (${physicsWorld.bodies.get(e).body.mass().toFixed(2)})`);
  shock.shockBlock(e, chunkKeys[0], null, 0);
  ticks(8);
  const l = stateLayer(c.gridState.get(e), 'charge');
  ok(l && l.cells.length === 3 && l.parts.every(m => m === 0b11),
    'a wire on a machine conducts, and not the other one in the same cells');
  ticks(60);
  const at = c.pos.get(e),
    qx = Math.round(at.x - X),
    qz = Math.round(at.z - Z);
  for (let x = -4; x < 0; x++) put(x + qx * 2, 0, qz * 2);
  start(-4 + qx * 2, 0, qz * 2);
  ticks(12);
  ok((stateLayer(c.gridState.get(e), 'charge')?.cells.length || 0) === 3,
    'a wire on the ground feeds the wire of a machine that touches it');
  Object.assign(playerPosition, { x: at.x, y: Y, z: at.z - 1.5 });
  const q = chunkKeys[1],
    n0 = g().get(q).state;
  client.send('grid_break', { e, x: q & 255, y: q >> 8 & 255, z: q >> 16 & 255, sub: 0 });
  ticks(2);
  ok(g().get(q)?.state === (n0 & ~1), 'one piece is mined off a machine');
  client.send('grid_place', {
    e,
    item: items.get('iron_chunk').id,
    x: q & 255,
    y: q >> 8 & 255,
    z: q >> 16 & 255,
    face: 1,
    sub: 1
  });
  ticks(2);
  ok(g().get(q)?.state === n0, 'and put back');
}

// the two halves of a face (the back of stairs) share the light of the line between them: no dark band
{
  const { shared: load } = await import('./load.mjs'), S = await load(), { create } = await import('../../client/render/workers/native.js'), W = create({ blocks: S.res.blocks, liquids: S.res.liquids, worldgen: S.res.worldgen, seed: 5 }), e = [], bid = n => S.registry.id(n);
  for (let x = 4; x < 20; x++)
    for (let z = 4; z < 20; z++) e.push(x, 220, z, bid('stone'));
  for (let k = 0; k < 4; k++) e.push(8 + k * 2, 221, 10, bid('stone_stairs') + k * 4096);
  const halves = [];
  for (const o of W.mesh({ x0: 0, z0: 0, sc: 1, edits: Int32Array.from(e), N: 32 }).out)
    for (let i = 0; i < o.p.length; i += 12) {
      const q = o.p.subarray(i, i + 12),
        ax = q[3] >> 9 & 3;
      if ((ax === 0 || ax === 2) && (ax ? q[5] : q[4]) === 4 && (ax ? q[4] : q[5]) === 8) {
        const c = [0, 1, 2, 3].map(k => q[11] >> 5 + 2 * k & 3);
        halves.push({
          key: [q[0], q[2], ax, q[3] >> 11 & 1].join(),
          y: q[1],
          low: ax ? [c[0], c[1]] : [c[0], c[2]],
          top: ax ? [c[2], c[3]] : [c[1], c[3]]
        });
      }
    }
  const pairs = halves.flatMap(a => halves.filter(b => b.key === a.key && b.y === a.y + 4).map(b => [a, b]));
  ok(pairs.length >= 4 && pairs.every(([a, b]) => String(a.top) === String(b.low) && a.low[0] < b.top[0]),
    `half faces continue each other's shading (${pairs.length} pairs, ${pairs[0]?.[0].low} -> ${pairs[0]?.[0].top} | ${pairs[0]?.[1].low} -> ${pairs[0]?.[1].top})`
    );
}
end();
