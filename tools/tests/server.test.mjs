// Server tests (node tools/tests/server.test.mjs): the real server with a fake client connection.
import { check, testServer, fakeClient } from './kit.mjs';
import { cellId, cellState, cellLiquid, liqAmount, makeLiq, LIQ_FULL, LIQ_EIGHTH } from '../../shared/world/coords.js';
const { ok, end } = check('server');
const { server } = await testServer({ layeredSand: true });
const cl = fakeClient(server);
const w = cl.of('welcome')[0];
ok(!!w, 'welcome, spawn ' + [w.spawn.x, w.spawn.y, w.spawn.z].map(v => v.toFixed(1)));
w.spawn = [w.spawn.x, w.spawn.y, w.spawn.z];
const k = server.container,
  world = k.get('world'),
  terrain = k.get('terrain'),
  registry = k.get('registry'),
  liquids = k.get('liquids'),
  id = n => registry.id(n),
  items = k.get('items');
k.get('system:structure').enabled = false; // test rigs are built in the air (structure.test.mjs covers collapsing)
const W = liquids.WATER,
  ticks = n => {
    for (let i = 0; i < n; i++) server.tick();
  };
// tick until cond() holds (max `sec` seconds); returns the seconds it took, or -1
const until = (cond, sec = 20) => {
  for (let i = 0; i < sec * 20; i++) {
    server.tick();
    if (cond()) return (i + 1) / 20;
  }
  return -1;
};
const blk = (x, y, z) => cellId(world.cell(x, y, z)),
  st = (x, y, z) => cellState(world.cell(x, y, z)),
  wl = (x, y, z) => liqAmount(cellLiquid(world.cell(x, y, z))) / LIQ_EIGHTH; // in eighths
ticks(60);
ok(world.columns.size > 50, 'columns loaded around player: ' + world.columns.size);
const session = k.get('sessions').map.values().next().value,
  tr = k.get('ecs').c.pos.get(session.e);
// a sealed test box: stone floor and walls around [x0..x0+n] x [z0..z0+n], cleared from y0 to y0+h
function box(x0, y0, z0, n, h = 6) {
  for (let a = -1; a <= n; a++)
    for (let b = -1; b <= n; b++) {
      world.setCell(x0 + a, y0 - 1, z0 + b, id('stone'), 0, 0);
      for (let y = y0; y < y0 + h; y++) world.setCell(x0 + a, y, z0 + b, a < 0 || b < 0 || a === n || b === n ? id(
        'stone') : 0, 0, 0);
    }
}
const sumWater = (x0, y0, z0, n, h) => {
  let v = 0;
  for (let a = 0; a < n; a++)
    for (let b = 0; b < n; b++)
      for (let y = y0; y < y0 + h; y++) v += wl(x0 + a, y, z0 + b);
  return v;
};
const [sx, , sz] = w.spawn, base = Math.round(sx) + 8, bz0 = Math.round(sz) + 8, gy =
150; // test boxes in the air above spawn
// --- ocean drain: dig a pit next to the sea
let shore = null;
for (let r = 1; r < 4000 && !shore; r += r < 200 ? 1 : 8)
  for (let a = 0; a < 64 && !shore; a++) /* continents are big: the sea may be far */ {
    const x = Math.round(sx + Math.cos(a / 64 * 6.283) * r),
      z = Math.round(sz + Math.sin(a / 64 * 6.283) * r);
    if (terrain.height(x, z) < terrain.SEA - 3 && !terrain.cold(x, z))
      for (const [dx, dz] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1]
        ]) {
        const h = terrain.height(x + dx * 3, z + dz * 3);
        if (h >= terrain.SEA && h < terrain.SEA + 3 && !shore) shore = [x, z, dx, dz];
      }
  }
ok(!!shore, 'found a shore');
Object.assign(tr, { x: shore[0], y: 80, z: shore[1] });
ticks(80);
const [ox, oz, dx, dz] = shore, px = ox + dx * 6, pz = oz + dz * 6, S = terrain.SEA;
ok(wl(ox, S, oz) === 8 && blk(ox, S, oz) === 0, 'sea is air + 8/8 water in the liquid layer');
for (let a = -2; a <= 2; a++)
  for (let b = -2; b <= 2; b++)
    for (let y = S - 6; y <= S + 4; y++) world.set(px + a, y, pz + b, 0);
for (let t = 0; t <= 6; t++)
  for (let y = S - 2; y <= S + 4; y++) world.set(ox + dx * t, y, oz + dz * t, 0);
ticks(20 * 30);
const pit = sumWater(px - 2, S - 6, pz - 2, 5, 8) / 8;
ok(pit > 20, 'ocean water flowed into the pit: ' + pit.toFixed(1) + ' blocks');
{
  let low = 0;
  for (let a = -40; a <= 40; a++)
    for (let b = -40; b <= 40; b++) {
      const v = world.cell(ox + a, S, oz + b),
        l = liqAmount(cellLiquid(v)) / LIQ_EIGHTH;
      if (l && l < 8 && !cellId(v)) {
        low++;
      }
    }
  ok(low > 300, `what the sea lost is spread over it: ${low} cells a little lower`);
}
Object.assign(tr, { x: sx, y: 80, z: sz });
ticks(40);
// --- water fills the room left by partial blocks: snow layer, bottom slab, stairs, partial sand
box(base, gy, bz0, 4);
world.set(base, gy, bz0, id('snow_layer'), 2);
world.set(base + 1, gy, bz0, id('stone_slab'), 0);
world.set(base + 2, gy, bz0, id('stone_stairs'), 0);
world.set(base + 3, gy, bz0, id('sand'), 3);
for (let a = 0; a < 4; a++)
  for (let b = 1; b < 4; b++) world.set(base + a, gy, bz0 + b, id('stone')); // only the first row is open
for (let a = 0; a < 4; a++) world.setLiquid(base + a, gy + 1, bz0, makeLiq(W,
LIQ_FULL)); // a full row of water above
const want = [6, 4, 2, 5],
  row = () => [0, 1, 2, 3].map(a => wl(base + a, gy, bz0));
const tFill = until(() => row().every((v, i) => Math.abs(v - want[i]) < 1e-6));
ok(tFill >= 0, 'water fills the room under it: snow layer 6/8, slab 4/8, stairs 2/8, sand(3) 5/8 -> ' + row().map(
  v => +v.toFixed(2)).join(',') + ' (' + tFill + ' s)');
ok(Math.abs(sumWater(base, gy, bz0, 4, 2) - 32) < 1e-6, 'water volume conserved: ' + sumWater(base, gy, bz0, 4, 2)
  .toFixed(3));
// --- a long trough settles flat: 3 cells of water poured into one end of a 12x1 trough
box(base, gy, bz0 + 30, 12, 3);
for (let a = 0; a < 3; a++)
  for (let y = gy; y < gy + 1; y++) world.setLiquid(base, gy + a, bz0 + 30, makeLiq(W, LIQ_FULL));
for (let b = 1; b < 12; b++)
  for (let a = 0; a < 12; a++)
    for (let y = gy; y < gy + 3; y++) world.set(base + a, y, bz0 + 30 + b, id('stone'));
const trough = () => {
  const l = [];
  for (let a = 0; a < 12; a++) l.push(wl(base + a, gy, bz0 + 30));
  return l;
};
const tFlat = until(() => {
  const l = trough();
  return Math.max(...l) - Math.min(...l) < .1 && Math.abs(l.reduce((x, y) => x + y, 0) - 24) < 1e-6;
});
const levels = trough();
ok(tFlat >= 0, 'trough surface is flat: ' + levels.map(v => v.toFixed(2)).join(' ') + ' (eighths) after ' + tFlat +
  ' s');
ok(Math.abs(levels.reduce((a, b) => a + b, 0) - 24) < 1e-9, 'trough water conserved (24 eighths)');
// --- a spill on open flat ground stops as a puddle (films of 1/8 or less do not spread)
box(base + 14, gy, bz0 + 30, 15, 2);
world.setLiquid(base + 21, gy, bz0 + 37, makeLiq(W, LIQ_FULL));
let wet = 0,
  thinnest = 9;
const puddle = () => {
  wet = 0;
  thinnest = 9;
  for (let a = 0; a < 15; a++)
    for (let b = 0; b < 15; b++) {
      const v = wl(base + 14 + a, gy, bz0 + 30 + b);
      if (v) {
        wet++;
        thinnest = Math.min(thinnest, v);
      }
    }
  return wet > 3 && thinnest >= .5;
};
until(puddle, 60); // (the sea floor of layered sand slumps all this time and takes most of the budget)
ok(wet > 3 && wet <= 12 && thinnest >= .5, 'a full cell spilled on flat ground stops as a puddle: ' + wet +
  ' cells, thinnest ' + thinnest.toFixed(2) + '/8');
// --- placing a block into water pushes the water out (up / sideways), else deletes it
box(base + 6, gy, bz0, 3);
for (let a = 0; a < 3; a++)
  for (let b = 0; b < 3; b++) world.setLiquid(base + 6 + a, gy, bz0 + b, makeLiq(W, 4 * LIQ_EIGHTH));
ticks(20);
cl.send('place', {
  item: items.id('stone'),
  hit: {
    x: base + 7,
    y: gy - 1,
    z: bz0 + 1,
    face: 2,
    py: gy,
    prev: [base + 7, gy, bz0 + 1]
  },
  look: { x: 0, z: 1 }
});
ok(blk(base + 7, gy, bz0 + 1) === id('stone'), 'block placed into water');
ticks(60);
ok(Math.abs(sumWater(base + 6, gy, bz0, 3, 3) - 36) < 1e-6, 'its water was displaced, not lost: ' + sumWater(base +
  6, gy, bz0, 3, 3) + '/36');
// --- picking ignores water: a ray down through water hits the floor
const ph = k.get('physics'),
  ray = ph.raycast(base + 6.5, gy + 3, bz0 + .5, 0, -1, 0, 10);
ok(ray && ray.y === gy - 1, 'raycast passes through water to the floor (y ' + (ray && ray.y - gy) + ')');
// --- bucket: scoop 8 from a pool, pour it elsewhere
const bucket = items.id('bucket'),
  inv = k.get('ecs').c.inventory.get(session.e);
world.setLiquid(base + 6, gy, bz0, makeLiq(W, LIQ_FULL));
cl.send('action', {
  item: bucket,
  liquidHit: { x: base + 6, y: gy, z: bz0 },
  hit: null
});
ok(inv.bucket === LIQ_FULL && wl(base + 6, gy, bz0) === 0, 'bucket scooped a full cell: bucket ' + inv.bucket);
cl.send('action', {
  item: bucket,
  hit: {
    x: base + 10,
    y: gy - 1,
    z: bz0,
    face: 2,
    py: gy,
    prev: [base + 10, gy + 5, bz0]
  }
});
ok(inv.bucket === 0 && wl(base + 10, gy + 5, bz0) === 8,
  'bucket poured 8/8 into the cell in front of the tapped face');
// --- sand: a tower collapses and keeps its volume; sand sinks through water
box(base, gy, bz0 + 8, 9, 8);
const cx = base + 4,
  cz = bz0 + 12;
for (let y = gy; y < gy + 4; y++) world.set(cx, y, cz, id('sand'), 8);
ticks(20 * 20);
let sand = 0,
  maxY = 0;
for (let a = 0; a < 9; a++)
  for (let b = 0; b < 9; b++)
    for (let y = gy; y < gy + 8; y++)
      if (blk(base + a, y, bz0 + 8 + b) === id('sand')) {
        sand += st(base + a, y, bz0 + 8 + b);
        maxY = Math.max(maxY, y);
      }
ok(sand === 32, 'sand volume conserved (32 levels): ' + sand);
ok(maxY === gy, 'sand tower collapsed to one layer: top y ' + (maxY - gy));
box(base + 12, gy, bz0, 1, 6);
world.setLiquid(base + 12, gy, bz0, makeLiq(W, LIQ_FULL));
world.setLiquid(base + 12, gy + 1, bz0, makeLiq(W, LIQ_FULL));
world.set(base + 12, gy + 2, bz0, id('sand'), 8);
const tSink = until(() => blk(base + 12, gy, bz0) === id('sand') && Math.abs(wl(base + 12, gy + 2, bz0) - 8) <
1e-6);
ok(tSink >= 0, 'sand sank to the bottom of the water, water moved up (' + tSink + ' s); now: ' + [0, 1, 2].map(d =>
  registry.def(blk(base + 12, gy + d, bz0)).name + '+' + wl(base + 12, gy + d, bz0).toFixed(2)).join(' '));
// --- water respects the shape of slabs and stairs: it only passes a side above the solid part
{
  Object.assign(tr, { x: base + 74, y: gy, z: bz0 });
  ticks(40); // load the columns around the troughs
  const pair = (dx, blockName, state,
  eighths) => { // a sealed 2-cell trough: water in cell A, the block in cell B (at +x)
    const ax = base + 60 + dx,
      z = bz0;
    box(ax, gy, z, 2, 2);
    for (let a = 0; a < 2; a++) {
      world.setCell(ax + a, gy + 1, z, id('stone'), 0, 0);
      world.setCell(ax + a, gy, z + 1, id('stone'), 0, 0);
    } // 2x1 room with a lid
    world.set(ax + 1, gy, z, id(blockName), state);
    world.setLiquid(ax, gy, z, makeLiq(W, eighths * LIQ_EIGHTH));
    ticks(40);
    return [wl(ax, gy, z), wl(ax + 1, gy, z)];
  };
  let r = pair(0, 'stone_slab', 0, 3);
  ok(r[1] === 0 && r[0] === 3, 'water lower than a bottom slab stays out of it: ' + r.join(' / '));
  r = pair(4, 'stone_slab', 0, 8);
  ok(r[1] > 0 && Math.abs(r[0] + r[1] - 8) < 1e-6 && r[0] >= 4 - 1e-6,
    'water above the slab flows over it, only the part above the half moves: ' + r.map(v => v.toFixed(2)).join(
      ' / '));
  r = pair(8, 'stone_slab', 1, 3);
  ok(r[1] > 0 && Math.abs(r[0] + r[1] - 3) < 1e-6, 'water flows under a top slab: ' + r.map(v => v.toFixed(2)).join(
    ' / '));
  r = pair(12, 'stone_stairs', 3, 3); // tall half towards -x = facing the water: a full wall
  ok(r[1] === 0, 'the tall back of a stair is a wall even for a full cell next to it: ' + r.join(' / '));
  r = pair(16, 'stone_stairs', 3, 8);
  ok(r[1] === 0, '...and stays a wall when the water is 8/8 high: ' + r.join(' / '));
  r = pair(20, 'stone_stairs', 1, 3); // tall half at +x: the low step faces the water
  ok(r[1] === 0, 'low water stays out of a stair\'s step: ' + r.join(' / '));
  r = pair(24, 'stone_stairs', 1, 8);
  ok(r[1] > 0, 'water above the step flows onto it: ' + r.map(v => v.toFixed(2)).join(' / '));
  r = pair(28, 'snow_layer', 4, 3);
  ok(r[1] === 0, 'water lower than a 4/8 snow layer stays out of it: ' + r.join(' / '));
  // a dam of bottom slabs: water behind it settles at the slab's top, the rest pours over and nothing stays on top of it
  {
    const dx = base + 96,
      z = bz0;
    box(dx, gy, z, 8, 3);
    for (let b = 0; b < 8; b++) {
      world.set(dx + 1, gy, z + b, id('stone_slab'), 0);
      world.setLiquid(dx, gy, z + b, makeLiq(W, 6 * LIQ_EIGHTH));
    }
    ticks(20 * 6);
    let onSlab = 0,
      beyond = 0,
      behind = 0;
    for (let b = 0; b < 8; b++) {
      behind += wl(dx, gy, z + b);
      onSlab += wl(dx + 1, gy, z + b);
      for (let a = 2; a < 8; a++) beyond += wl(dx + a, gy, z + b);
    }
    ok(Math.abs(behind / 8 - 4) < .05 && onSlab < .01 && Math.abs(behind + beyond - 48) < 1e-6,
      `water behind a slab dam stays at its top (${(behind / 8).toFixed(2)}/8), the rest poured over (${beyond.toFixed(1)}/8), none left on the slabs (${onSlab.toFixed(2)})`
      );
  }
  // a terraced slope: water poured at the top runs down to the bottom instead of wetting every step
  {
    const hx = base + 110,
      z = bz0,
      n = 10;
    box(hx, gy, z, n, 9);
    for (let a = 0; a < n - 2; a++)
      for (let b = 0; b < 3; b++)
        for (let y = gy; y < gy + (n - 2 - a) / 2 | 0; y++) world.set(hx + a, y, z + b, id('stone'));
    for (let b = 0; b < n; b++)
      for (let a = 0; a < n; a++)
        if (b >= 3)
          for (let y = gy; y < gy + 8; y++) world.set(hx + a, y, z + b, id('stone')); // a 3-wide channel
    for (let b = 0; b < 3; b++) world.setLiquid(hx, gy + 4, z + b, makeLiq(W, LIQ_FULL));
    ticks(20 * 15);
    let low = 0,
      total = 0;
    for (let a = 0; a < n; a++)
      for (let b = 0; b < 3; b++)
        for (let y = gy; y < gy + 8; y++) {
          const v = wl(hx + a, y, z + b);
          total += v;
          if (a >= n - 2) low += v;
        }
    ok(Math.abs(total - 24) < 1e-6 && low / total > .9,
      `water ran down the steps: ${(low / total * 100).toFixed(0)}% at the bottom, volume ${total.toFixed(2)}/24`);
  }
}
Object.assign(tr, { x: sx, y: 80, z: sz });
ticks(40);
// --- placement rules
const place = (item, hit, look = { x: 0, z: 1 }) => cl.send('place', { item: items.id(item), hit, look });
const gx = base + 20,
  gz = bz0,
  gh = gy;
box(gx, gh + 1, gz, 6);
world.set(gx, gh, gz, id('stone'));
place('stone_slab', {
  x: gx,
  y: gh,
  z: gz,
  face: 2,
  py: gh + 1,
  prev: [gx, gh + 1, gz]
});
ok(blk(gx, gh + 1, gz) === id('stone_slab') && st(gx, gh + 1, gz) === 0, 'bottom slab placed on a top face');
place('stone_slab', {
  x: gx,
  y: gh + 1,
  z: gz,
  face: 2,
  py: gh + 1.5,
  prev: [gx, gh + 2, gz]
});
ok(blk(gx, gh + 1, gz) === id('stone'), 'slab on slab merges into stone');
place('stone_stairs', {
  x: gx,
  y: gh + 1,
  z: gz,
  face: 2,
  py: gh + 2,
  prev: [gx, gh + 2, gz]
}, { x: 1, z: .2 });
ok(blk(gx, gh + 2, gz) === id('stone_stairs') && st(gx, gh + 2, gz) === 1, 'stairs face +x when looking +x');
place('stone_slab', {
  x: gx,
  y: gh + 2,
  z: gz,
  face: 0,
  py: gh + 2.8,
  prev: [gx + 1, gh + 2, gz]
});
ok(blk(gx + 1, gh + 2, gz) === id('stone_slab') && st(gx + 1, gh + 2, gz) === 1,
  'upper half of a side face makes a top slab');
world.set(gx + 3, gh + 1, gz, id('stone'));
for (let i = 0; i < 3; i++) place('snow_layer', {
  x: gx + 3,
  y: gh + 1 + (i ? 1 : 0),
  z: gz,
  face: 2,
  py: gh + 2,
  prev: [gx + 3, gh + 2 + (i ? 1 : 0), gz]
});
ok(blk(gx + 3, gh + 2, gz) === id('snow_layer') && st(gx + 3, gh + 2, gz) === 3, 'snow layers stack to 3');
ok(ph.pointSolid(gx + 3.5, gh + 2.3, gz + .5) && !ph.pointSolid(gx + 3.5, gh + 2.4, gz + .5),
  'snow layer collision is exactly 3/8 high');
// --- fire on faces (scheduled fire ticks)
const rt = k.get('system:randomTick'),
  fire = k.get('system:fire');
const fx = base + 30,
  fz = bz0;
box(fx, gy, fz, 5, 6);
for (let y = gy; y < gy + 3; y++) world.set(fx + 2, y, fz + 2, id('wood')); // a 3-high log pillar
world.set(fx + 3, gy, fz + 2, id('wood')); // and one log beside its base
cl.send('action', {
  item: items.id('fire'),
  hit: {
    x: fx + 2,
    y: gy + 1,
    z: fz + 2,
    face: 5,
    py: gy + 1.5,
    prev: [fx + 2, gy + 1, fz + 1]
  }
});
ok(fire.maskAt(fx + 2, gy + 1, fz + 2) === 1 << 5, 'fire item lights only the tapped face (-z)');
const FIRE_L = server.schema.layer('fire').id,
  CHARGE_L = server.schema.layer('charge').id,
  layerMsgs = L => cl.of('cell_states').flatMap(m => m.layers).filter(r => r.layer === L);
server.tick();
ok(layerMsgs(FIRE_L).some(r => r.values.some(v => v === 1 << 5)),
  'fire layer change sent to the client (cell_states)');
let spreadSeen = false,
  wrapSeen = false;
for (let i = 0; i < 200 && !(spreadSeen && wrapSeen); i++) {
  server.tick();
  spreadSeen ||= !!(fire.maskAt(fx + 2, gy + 2, fz + 2) & (1 << 5) || fire.maskAt(fx + 2, gy, fz + 2) & (1 << 5));
  wrapSeen ||= [0, 1, 4].some(f => fire.maskAt(fx + 2, gy + 1, fz + 2) & (1 << f));
}
ok(spreadSeen, 'fire spread to the coplanar -z face of the log above/below');
ok(wrapSeen, 'fire wrapped to another face of the same log');
let gone = 0;
for (let i = 0; i < 20 * 20 && !gone; i++) {
  server.tick();
  if (blk(fx + 2, gy + 1, fz + 2) === 0) gone = i;
}
ok(gone && gone / 20 < 8, 'the burning log burned out in ' + (gone / 20).toFixed(1) + ' s');
// one lit face reaches the opposite side of a lone log
const ox2 = fx + 2,
  oz2 = fz + 4;
world.set(ox2, gy, oz2, id('wood'));
fire.ignite(ox2, gy, oz2, 0);
let opp = false;
for (let i = 0; i < 20 * 24 && !opp; i++) {
  if (!blk(ox2, gy, oz2)) {
    world.set(ox2, gy, oz2, id('wood'));
    fire.ignite(ox2, gy, oz2, 0);
  }
  server.tick();
  opp = !!(fire.maskAt(ox2, gy, oz2) & 2);
}
ok(opp, 'fire lit on +x reached the -x side of the same log');
// water puts out only the faces next to it
world.set(fx, gy, fz, id('wood'));
fire.ignite(fx, gy, fz, 4);
fire.ignite(fx, gy, fz, 2);
world.setLiquid(fx, gy, fz + 1, makeLiq(W, LIQ_FULL));
ok(!(fire.maskAt(fx, gy, fz) & (1 << 4)) && (fire.maskAt(fx, gy, fz) & (1 << 2)),
  'water in front of the +z face put it out; the top keeps burning');
ok(!fire.ignite(fx, gy, fz, 4), 'a face with water in front cannot be lit');
// ice melts into a full cell of water when a neighbouring face burns towards it
const ix = base + 40;
box(ix, gy, fz, 3, 4);
world.set(ix + 1, gy, fz + 1, id('ice'));
world.set(ix, gy, fz + 1, id('wood'));
ok(fire.ignite(ix, gy, fz + 1, 2), 'lit the top of a log next to the ice');
let melted = false;
for (let i = 0; i < 120 && !melted; i++) {
  server.tick();
  melted = blk(ix + 1, gy, fz + 1) !== id('ice');
}
ok(melted, 'ice next to a burning log melted');
ticks(10);
ok(Math.abs(sumWater(ix, gy, fz, 3, 2) - 8) < 1e-6, 'it became 8/8 of water: ' + sumWater(ix, gy, fz, 3, 2));
// diagonal: fire on a log one block diagonally below the ice still melts it (3x3x3 cube)
world.set(ix + 1, gy + 2, fz + 1, id('ice'));
world.set(ix + 2, gy + 1, fz + 2, id('wood'));
fire.ignite(ix + 2, gy + 1, fz + 2, 2);
let m2 = false;
for (let i = 0; i < 20 * 5 && !m2; i++) {
  server.tick();
  m2 = blk(ix + 1, gy + 2, fz + 1) !== id('ice');
}
ok(m2, 'ice melts from a fire diagonally below it');
// --- shock: through water and iron
let wc = null;
for (let a = 0; a < 3 && !wc; a++)
  for (let b = 0; b < 3 && !wc; b++)
    if (wl(ix + a, gy, fz + b)) wc = [ix + a, gy, fz + b];
cl.send('action', {
  item: items.id('shock'),
  hit: {
    x: wc[0],
    y: wc[1],
    z: wc[2],
    face: 2,
    py: gy + 1,
    prev: [wc[0], gy + 1, wc[2]]
  }
});
ticks(8);
ok(layerMsgs(CHARGE_L).some(r => r.values.some(v => v > 0)),
  'shock wave through the melt water: charged cells sent');
ok(k.get('system:shock').isCharged(...wc), 'the shocked water cell is charged on the server');
ticks(20 * 4);
ok(!k.get('system:shock').isCharged(...wc), 'and discharged after the glow time');
// --- torches: placement on floors and walls, never on ceilings / partial faces / into water; break with their support
{
  const tx = base + 50,
    tz = bz0,
    T = id('torch_orange');
  box(tx, gy, tz, 5, 5);
  world.set(tx + 2, gy, tz + 2, id('stone'));
  place('torch_orange', {
    x: tx + 2,
    y: gy,
    z: tz + 2,
    face: 2,
    py: gy + 1,
    prev: [tx + 2, gy + 1, tz + 2]
  });
  ok(blk(tx + 2, gy + 1, tz + 2) === T && st(tx + 2, gy + 1, tz + 2) === 0, 'standing torch on top of a block');
  place('torch_orange', {
    x: tx + 2,
    y: gy,
    z: tz + 2,
    face: 0,
    py: gy + .5,
    prev: [tx + 3, gy, tz + 2]
  });
  ok(blk(tx + 3, gy, tz + 2) === T && st(tx + 3, gy, tz + 2) === 2,
    'wall torch on the +x side (support at -x = state 2)');
  place('torch_orange', {
    x: tx + 2,
    y: gy,
    z: tz + 2,
    face: 4,
    py: gy + .5,
    prev: [tx + 2, gy, tz + 3]
  });
  ok(blk(tx + 2, gy, tz + 3) === T && st(tx + 2, gy, tz + 3) === 4, 'wall torch on the +z side (state 4)');
  world.set(tx + 1, gy + 3, tz + 1, id('stone'));
  place('torch_orange', {
    x: tx + 1,
    y: gy + 3,
    z: tz + 1,
    face: 3,
    py: gy + 3,
    prev: [tx + 1, gy + 2, tz + 1]
  });
  ok(blk(tx + 1, gy + 2, tz + 1) === 0, 'no torch on a ceiling');
  world.set(tx + 4, gy, tz + 4, id('stone_slab'), 0);
  place('torch_orange', {
    x: tx + 4,
    y: gy,
    z: tz + 4,
    face: 2,
    py: gy + .5,
    prev: [tx + 4, gy + 1, tz + 4]
  });
  ok(blk(tx + 4, gy + 1, tz + 4) === 0, 'no torch on a bottom slab (its top is not a full face)');
  ok(!registry.hasCollision(T), 'torches have no collision');
  world.set(tx + 2, gy, tz + 2, 0);
  ticks(2);
  ok(blk(tx + 2, gy + 1, tz + 2) === 0 && blk(tx + 3, gy, tz + 2) === 0 && blk(tx + 2, gy, tz + 3) === 0,
    'removing the support breaks all three torches');
  world.set(tx + 1, gy, tz + 1, id('stone'));
  world.set(tx + 1, gy + 1, tz + 1, T, 0);
  Object.assign(tr, { x: tx, y: gy + 1, z: tz }); // near the player: the fluid budget serves it first
  world.setLiquid(tx + 1, gy + 2, tz + 1, makeLiq(W, LIQ_FULL));
  ok(until(() => blk(tx + 1, gy + 1, tz + 1) === 0, 20) > 0, 'water flowing onto a torch washes it away');
  world.setLiquid(tx + 3, gy, tz + 1, makeLiq(W, LIQ_FULL));
  world.set(tx + 3, gy - 1, tz + 1, id('stone'));
  place('torch_orange', {
    x: tx + 3,
    y: gy - 1,
    z: tz + 1,
    face: 2,
    py: gy,
    prev: [tx + 3, gy, tz + 1]
  });
  ok(blk(tx + 3, gy, tz + 1) !== T, 'no torch placed into water');
}
end();
