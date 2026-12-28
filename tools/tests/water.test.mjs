// Water stands level: holes at a large lake fill to the brim, pits joined by a tunnel fill to the level of the lake, nothing is lost, and then it is quiet (node tools/tests/water.test.mjs)
import { check, testServer, fakeClient } from './kit.mjs';
import { cellId, cellLiquid, liqAmount, liqType, makeLiq, LIQ_FULL } from '../../shared/world/coords.js';
const { ok, end } = check('water');
const { server } = await testServer(), k = server.container, get = n => k.get(n);
fakeClient(server);
const w = get('world'),
  fluids = get('system:fluids'),
  W = get('liquids').WATER,
  id = n => get('registry').id(n),
  p = () => get('ecs').c.pos.get([...get('sessions')][0].e);
get('system:survival').on = false;
get('system:structure').enabled = false;
get('system:weather').set('clear', true);
for (let i = 0; i < 60; i++) server.tick();
const X = Math.round(p().x),
  Z = Math.round(p().z),
  Y = 150,
  R = 34;
const T = n => {
  for (let i = 0; i < n; i++) {
    Object.assign(p(), { x: X, y: Y + 6, z: Z });
    server.tick();
  }
};
T(100);
const at = (x, y, z) => w.cell(X + x, Y + y, Z + z),
  amt = (x, y, z) => {
    const l = cellLiquid(at(x, y, z));
    return liqType(l) === W ? liqAmount(l) : 0;
  },
  put = (x, y, z, b, l = 0) => w.setCell(X + x, Y + y, Z + z, b ? id(b) : 0, 0, l ? makeLiq(W, l) : 0);
/** a lake of 4 deep and `from`..R wide in x, in a stone plate that goes on to the west of it */
const lake = from => {
  for (let x = -R; x <= R; x++)
    for (let z = -R; z <= R; z++)
      for (let y = -6; y <= 3; y++) {
        const rock = y < 0 ? y < -4 || x < from || x === R || Math.abs(z) === R : false;
        put(x, y, z, rock ? 'stone' : '', !rock && y < 0 ? LIQ_FULL : 0);
      }
  T(40);
};
const sum = () => {
  let s = 0;
  for (let x = -R; x <= R; x++)
    for (let z = -R; z <= R; z++)
      for (let y = -6; y <= 3; y++) s += amt(x, y, z);
  return s;
};
/** lowest and highest surface of open water, in 240ths of a block above the bottom of the top layer */
const surface = () => {
  let lo = 1e9,
    hi = -1e9;
  for (let x = -R; x <= R; x++)
    for (let z = -R; z <= R; z++) {
      let y = 3;
      while (y > -6 && !cellLiquid(at(x, y, z)) && !cellId(at(x, y, z))) y--;
      if (!cellLiquid(at(x, y, z))) continue;
      const h = (y + 1) * 240 + amt(x, y, z);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
  return [lo, hi];
};
const until = (f, s) => {
  for (let i = 0; i < s * 20; i += 5) {
    if (f()) return i / 20;
    T(5);
  }
  return -1;
};

{
  lake(-12);
  const all = sum(),
    n = (R + 12) * (R * 2 - 1);
  let dug = 0;
  for (let x = -19; x < -11; x++)
    for (let z = -4; z < 4; z++)
      for (let y = -4; y < 0; y++)
        if (cellId(at(x, y, z))) {
          put(x, y, z, '');
          dug++;
        }
  const t = until(() => {
      const [a, b] = surface();
      return amt(-19, -1, -4) && b - a <= 6;
    }, 20),
    [lo, hi] = surface();
  ok(n > 1024 && t >= 0 && t < 14,
    `a hole of ${dug} blocks at a lake of ${n} fills to the brim (${t} s, the surface differs by ${hi - lo} of 240)`
    );
  ok(sum() === all, 'nothing is lost');
  const q = until(() => !fluids.near.size, 30);
  ok(q >= 0, `then the water is quiet (${q} s)`);
  const want = 240 - dug * 240 / (n + dug / 4);
  ok(Math.abs(lo - want) < 8, `and stands as high as it should (${lo}, ${want.toFixed(0)})`);
}

{
  lake(-12);
  const all = sum();
  for (let x = -22; x <= -13; x++) put(x, -4, 0, '');
  for (let y = -3; y < 0; y++) put(-22, y, 0, '');
  const t = until(() => amt(-22, -1, 0) > 225, 20);
  if (t < 0) console.log('PIT', [-4, -3, -2, -1].map(y => amt(-22, y, 0)).join(), 'tunnel', [...Array(11)].map((_,
      i) => amt(-22 + i, -4, 0)).join(), 'lake', [-4, -3, -2, -1].map(y => amt(-11, y, 0)).join(), 'active', fluids.near.size, fluids.far.size, sum() - all);
  ok(t >= 0,
    `a pit at the end of a tunnel fills to the level of the lake (${amt(-22, -1, 0)} of 240 in its top block after ${t} s)`
    );
  T(200);
  ok(!amt(-22, 0, 0) && sum() === all, 'and does not run over; nothing is lost');
}

{
  lake(20);
  const box = (x0, x1, h) => {
    for (let x = x0; x <= x1; x++)
      for (let y = -4; y < 0; y++) put(x, y, 0, '', y < -4 + h ? LIQ_FULL : 0);
  };
  box(0, 0, 4);
  box(4, 4, 0);
  for (let x = 1; x < 4; x++) put(x, -4, 0, '');
  const full = () => [0, 4].map(x => [-4, -3, -2, -1].reduce((s, y) => s + amt(x, y, 0), 0));
  const t = until(() => {
    const [a, b] = full();
    return Math.abs(a - b) < 6 && a + b > 100;
  }, 20);
  ok(t >= 0, `two shafts joined at the bottom end up level (${full()} after ${t} s)`);
}

{
  lake(-12);
  for (let x = -22; x <= -14; x++) put(x, -4, 0, '');
  for (let y = -3; y < 0; y++) put(-22, y, 0, '');
  T(100);
  ok(!amt(-22, -4, 0), 'a wall in between keeps it dry');
}

{
  let stuck = 0,
    lost = 0;
  for (let q = 0; q < 10; q++) {
    lake(-12);
    const x1 = -19 - q % 8;
    for (let x = x1; x <= -13; x++) put(x, -4, 0, '');
    T(q % 5);
    for (let y = -3; y < 0; y++) put(x1, y, 0, '');
    const all = sum();
    if (until(() => amt(x1, -1, 0) > 225, 25) < 0) stuck++;
    lost += Math.abs(sum() - all);
  }
  ok(!stuck && !lost, `pits at tunnels of any length fill (${stuck} of 10 stuck)`);
}
// it streams: the whole depth pushes, not only the surface (it took 36 s when only the surface did)
{
  lake(0);
  for (let x = -20; x <= -2; x++)
    for (let z = -10; z <= 10; z++)
      for (let y = -4; y < 0; y++) put(x, y, z, '');
  const all = sum(),
    inside = () => {
      let s = 0;
      for (let x = -20; x <= -2; x++)
        for (let z = -10; z <= 10; z++)
          for (let y = -4; y < 0; y++) s += amt(x, y, z);
      return s / 240;
    };
  for (let z = -1; z < 2; z++)
    for (let y = -4; y < 0; y++) put(-1, y, z, '');
  const t = until(() => inside() > 1200, 60);
  ok(t >= 0 && t < 15, `a basin of 1596 blocks behind a gap of 3 is three quarters full after ${t} s`);
  T(200);
  ok(sum() === all, 'nothing is lost');
}
// water that falls: falling water on its way, the same as in a waterfall; its volume is where it lands
{
  lake(0);
  const L = get('liquids');
  for (let x = -8; x < 0; x++)
    for (let z = -4; z <= 4; z++)
      for (let y = -4; y < 4; y++) put(x, y, z, '');
  for (let x = 0; x < 6; x++)
    for (let z = -4; z <= 4; z++)
      for (let y = 0; y < 8; y++) put(x, y, z, y < 4 || x === 0 && z || Math.abs(z) === 4 || x === 5 ? 'stone' : '',
        0);
  for (let z = -4; z <= 4; z++)
    for (let y = -4; y < 0; y++) put(0, y, z, 'stone');
  for (let x = 1; x < 5; x++)
    for (let z = -3; z < 4; z++)
      for (let y = 4; y < 7; y++) put(x, y, z, '', LIQ_FULL);
  const vol = () => {
      let s = 0;
      for (let x = -R; x <= R; x++)
        for (let z = -R; z <= R; z++)
          for (let y = -6; y <= 9; y++) s += amt(x, y, z);
      return s;
    },
    all = vol();
  T(30);
  const col = [];
  for (let y = 3; y > -3; y--) col.push(liqType(cellLiquid(at(-1, y, 0))));
  ok(col.every(t => t === L.FALLING), `water that runs over an edge is a waterfall down to the water (${col})`);
  ok(vol() === all, 'nothing is lost on the way');
  const q = until(() => !fluids.near.size && !fluids.streams.size, 90);
  let left = 0;
  for (let y = -4; y < 8; y++)
    for (let x = -8; x < 1; x++)
      for (let z = -4; z <= 4; z++)
        if (liqType(cellLiquid(at(x, y, z))) === L.FALLING) left++;
  ok(q >= 0 && !left && vol() === all, `then it stops and leaves nothing hanging in the air (${q} s, ${left})`);
}
end();
