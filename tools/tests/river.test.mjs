// A river that goes downhill (/river): it rests on its slope, the waterfall is there while the river arrives, dams, buckets, broken banks, water wheels (node tools/tests/river.test.mjs)
import { check, testServer, fakeClient } from './kit.mjs';
import { liqAmount, liqType } from '../../shared/world/coords.js';
const { ok, end } = check('river');
const { server } = await testServer(), k = server.container, get = n => k.get(n);
fakeClient(server);
const w = get('world'),
  fluids = get('system:fluids'),
  L = get('liquids'),
  id = n => get('registry').id(n),
  courses = get('courses'),
  p = () => get('ecs').c.pos.get([...get('sessions')][0].e),
  current = get('current'),
  V = {};
get('system:survival').on = false;
get('system:weather').set('clear', true);
for (let i = 0; i < 60; i++) server.tick();
const p0 = {
    ...p()
  },
  X = Math.floor(p0.x),
  Z = Math.floor(p0.z);
let pos = { x: X + 50, y: 200, z: Z };
const T = n => {
  for (let i = 0; i < n; i++) {
    Object.assign(p(), pos);
    server.tick();
  }
};
T(200);
const Y = Math.min(200, get('terrain').height(X, Z) + 17),
  t0 = performance.now();
get('system:currents').make({ x: X, y: Y, z: Z, dir: 0 });
console.log('made in', Math.round(performance.now() - t0), 'ms');
const cols = [...courses.cols.values()],
  amt = (x, y, z) => liqType(w.liquid(x, y, z)) === L.WATER ? liqAmount(w.liquid(x, y, z)) : 0;
const height = q => {
    let y = Math.ceil(q.top) + 1;
    while (y > q.bed && !amt(q.X, y, q.Z)) y--;
    return y + amt(q.X, y, q.Z) / 240;
  },
  off = part => {
    const a = cols.filter(q => q.part === part).map(q => height(q) - q.top);
    return [Math.min(...a), Math.max(...a)];
  },
  volume = () => {
    let s = 0;
    for (const q of cols)
      for (let y = q.bed - 3; y <= Y + 1; y++) s += amt(q.X, y, q.Z);
    return s;
  };
const falls = cols.filter(q => q.fall),
  falling = () => falls.filter(q => liqType(w.liquid(q.X, Math.ceil(q.fall.top) - 1, q.Z)) === L.FALLING).length,
  bottom = () => falls.filter(q => [0, 1].some(d => liqType(w.liquid(q.X, Math.ceil(q.top) + d, q.Z)) === L.FALLING)).length,
  at = s => cols.filter(q => q.s === s).sort((a, b) => b.k - a.k)[0];
const v0 = volume(),
  show = a => a.map(v => v.toFixed(3)).join('..');
T(400);
ok(off(0)[1] < .02 && off(0)[0] > -.02 && off(1)[0] > -.02,
  `after 20 s it stands on its slope as it was made (off by ${show(off(0))} and ${show(off(1))} blocks)`);
ok(volume() === v0, 'no water is lost');
ok(fluids.near.size + fluids.far.size < 40, `it is quiet (${fluids.near.size + fluids.far.size} busy cells)`);
ok(falling() === falls.length && bottom() === falls.length,
  `the waterfall is there, down to the pool (${falling()} of ${falls.length} columns)`);
const push = (q, y = q.top - .3) => current.at(q.X + .5, y, q.Z + .5, V);
push(at(25));
ok(V.x > 1, `it runs downhill (${V.x.toFixed(2)} blocks/s)`);
const f0 = falls.sort((a, b) => Math.abs(a.Z - at(51).Z) - Math.abs(b.Z - at(51).Z))[0];
current.at(f0.X + .5, f0.top + 3, f0.Z + .5, V);
ok(V.y < -3, 'the waterfall pushes down');
{
  const q = at(25),
    y = Math.ceil(q.top) - 1;
  for (let i = 0; i < 10; i++) {
    w.setLiquid(q.X, y, q.Z, 0);
    T(6);
  }
  T(100);
  const [a, b] = off(0);
  ok(a < -.005 && a > -.05 && b - a < .02,
    `ten buckets out of it: the whole stretch sinks a little (${show([a, b])})`);
}

{
  const q = at(20),
    row = cols.filter(o => o.s === 20 || o.s === 21),
    v = volume();
  for (const o of row)
    for (let y = o.bed; y <= Math.ceil(o.top); y++) w.setCell(o.X, y, o.Z, id('stone'), 0, 0);
  T(120);
  push(at(25));
  const near = Math.hypot(V.x, V.z);
  push(at(45));
  ok(near < .01 && Math.hypot(V.x, V.z) > 1, 'a dam stops the current beside it, 25 blocks on it still runs');
  ok(falling() === falls.length && height(at(30)) - at(30).top > -.1, 'the river below does not dry out');
  void v;
  for (const o of row)
    for (let y = o.bed; y <= Math.ceil(o.top); y++) w.setCell(o.X, y, o.Z, 0, 0, 0);
  T(200);
  push(at(25));
  ok(V.x > 1 && off(0)[0] > -.3, `without the dam it runs again, the gap has filled (${show(off(0))})`);
}

{
  const before = off(0)[0];
  const row = cols.filter(o => o.s === 50);
  for (const o of row)
    for (let y = o.bed; y <= Math.ceil(o.top); y++) w.setCell(o.X, y, o.Z, id('stone'), 0, 0);
  T(160);
  ok(falling() === 0 && bottom() === 0, 'a dam at the edge: the waterfall is gone');
  T(200);
  const lip = cols.filter(o => o.s === 51);
  ok(lip.every(o => {
    let s = 0;
    for (let y = o.bed; y <= Y; y++) s += amt(o.X, y, o.Z);
    return s < 60;
  }), 'what stood at the edge has run down');
  for (const o of row)
    for (let y = o.bed; y <= Math.ceil(o.top); y++) w.setCell(o.X, y, o.Z, 0, 0, 0);
  T(200);
  ok(falling() === falls.length && bottom() === falls.length && before - off(0)[0] < .4,
    `opened: it is back; the river stands ${(before - off(0)[0]).toFixed(2)} blocks lower for it`);
}

{
  let films = 0;
  for (const q of cols)
    for (let y = q.bed; y <= Math.ceil(q.top) + 1; y++)
      if (amt(q.X, y, q.Z) && amt(q.X, y - 1, q.Z) && amt(q.X, y - 1, q.Z) < 239) films++;
  let out = 0;
  for (const q of cols)
    for (const [i, j] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ])
      if (!courses.at(q.X + i, q.Z + j))
        for (let y = Math.ceil(q.top) - 1; y < Math.ceil(q.top) + 2; y++)
          if (amt(q.X + i, y, q.Z + j)) out++;
  ok(!films && !out, `no water floats on a cell that is not full, none is on the banks (${films}, ${out})`);
}

{
  get('system:structure').enabled = false;
  const x = f0.X + 1,
    y = Math.ceil(f0.top) + 2,
    z = f0.Z;
  w.setCell(x, y, z, id('water_wheel'), 2, 0);
  T(200);
  const s = get('system:rotation').speedAt?.(x, y, z) ?? get('cellStates').layer('spin').get(x, y, z) - 128;
  ok(s !== -128 && Math.abs(s) > 3, `a water wheel in the fall (speed ${s})`);
  const q = at(30),
    y2 = Math.ceil(q.top) - 1;
  w.setCell(q.X, y2 + 1, q.Z, id('water_wheel'), 2, 0);
  T(200);
  const s2 = get('system:rotation').speedAt?.(q.X, y2 + 1, q.Z) ?? get('cellStates').layer('spin').get(q.X, y2 + 1,
    q.Z) - 128;
  ok(Math.abs(s2) > .3, `and one in the river (speed ${typeof s2 === 'number' ? s2.toFixed(2) : s2})`);
}

{
  const q = at(75);
  let zb = q.Z;
  while (courses.at(q.X, zb)) zb++;
  const y = Math.ceil(q.top) - 1;
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 3; j++) w.setCell(q.X + j, y - 1 + 0, zb + i, 0, 0, 0), w.setCell(q.X + j, y, zb + i, 0, 0,
      0);
  T(300);
  const h = y - 1 + (amt(q.X + 1, y - 1, zb + 5) + amt(q.X + 1, y, zb + 5)) / 240;
  ok(Math.abs(h + 0 - height(q)) < .2,
    `a basin dug beside it fills to the river's height there (${h.toFixed(2)}, river ${height(q).toFixed(2)})`);
  T(300);
  ok(fluids.near.size + fluids.far.size < 60, `then it is quiet (${fluids.near.size + fluids.far.size} busy)`);
}

{
  const t = [];
  for (let i = 0; i < 100; i++) {
    const a = performance.now();
    T(1);
    t.push(performance.now() - a);
  }
  console.log('ms per tick', (t.reduce((a, b) => a + b) / 100).toFixed(2), 'worst', Math.max(...t).toFixed(1));
}
end();
