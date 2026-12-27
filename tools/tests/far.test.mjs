// Far land (rust/src/far.rs): it stands as high as the real one, shows what players build and dig, keeps the trunks of trees thin, and sight lines hide what is behind a hill and nothing else.
// And the presets (client/config/Options.js).
import { check, shared } from './kit.mjs';
import { create } from '../../client/render/workers/native.js';
import { Options, PRESETS } from '../../client/config/Options.js';
const { ok, end } = check('far land'), S = await shared(null, { seed: 12345 }), W = create({ blocks: S.res.blocks, liquids: S.res.liquids, worldgen: S.res.worldgen, seed: 12345 }), T = W.T, id = n => S.registry.id(n), N = 32;
/** the quads of a far node as {x, y, z, w, h, axis, up, tile} in blocks of the world; the low bits are marks for the shader */
const quads = (x0, z0, sc, edits = []) => W.mesh({ x0, z0, sc, N, edits: Int32Array.from(edits) }).out.flatMap(o => {
  const l = [];
  for (let i = 0; i < o.p.length; i += 6) {
    const [x, y, z, tag, w, h] = o.p.subarray(i, i + 6);
    l.push({
      x: x0 + (x >> 3),
      y: y >> 3,
      z: z0 + (z >> 3),
      w: w >> 3,
      h: h >> 3,
      axis: tag >> 9 & 3,
      up: !!(tag & 2048),
      tile: tag & 511
    });
  }
  return l;
});
const tile = n => S.registry.faceTile[id(n) * 6 + 2],
  top = (Q, x, z) => Math.max(...Q.filter(q => q.axis === 1 && q.up && x >= q.x && x < q.x + q.h && z >= q.z && z <
    q.z + q.w).map(q => q.y));
{
  let n = 0,
    off = 0,
    most = 0;
  const Q = W.mesh({ x0: 0, z0: 0, sc: 2, N, trees: false }).out.flatMap(o => {
    const l = [];
    for (let i = 0; i < o.p.length; i += 6) {
      const p = o.p.subarray(i, i + 6);
      if ((p[3] >> 9 & 3) === 1 && p[3] & 2048) l.push({ x: p[0] >> 3, y: p[1] >> 3, z: p[2] >> 3, w: p[4] >> 3, h: p[5] >> 3 });
    }
    return l;
  });
  for (let x = 0; x < 64; x += 2)
    for (let z = 0; z < 64; z += 2) {
      const q = Q.filter(q => x >= q.x && x < q.x + q.h && z >= q.z && z < q.z + q.w);
      const real = [0, 1].flatMap(a => [0, 1].map(b => Math.max(T.height(x + a, z + b), T.waterAt(x + a, z + b) ||
          0) + 1)),
        y = Math.max(...q.map(q => q.y));
      n++;
      const d = Math.min(...real.map(r => Math.abs(r - y)));
      if (d) off++;
      most = Math.max(most, d);
    }
  ok(!off, `every cell stands as high as one of its columns (${off} of ${n} do not, ${most} off at most)`);
}
let P = null;
for (let i = 0; i < 4000 && !P; i++) {
  const x = 64 * (i % 60) + 32,
    z = 64 * Math.floor(i / 60) + 32,
    h = T.height(x, z);
  if (h > T.SEA + 3 && [-24, 24].every(d => Math.abs(T.height(x + d, z) - h) < 6 && Math.abs(T.height(x, z + d) -
      h) < 6)) P = [x, h, z];
}
const [X, Y, Z] = P, tower = [];
for (let y = 1; y <= 30; y++)
  for (let a = 0; a < 2; a++)
    for (let b = 0; b < 2; b++) tower.push(X + a, Y + y, Z + b, id('iron'));
for (const sc of [2, 4, 8, 16]) {
  const S1 = N * sc,
    x0 = Math.floor(X / S1) * S1,
    z0 = Math.floor(Z / S1) * S1,
    high = Q => Math.max(0, ...Q.filter(q => q.axis === 1 && q.up && q.tile === tile('iron')).map(q => q.y)),
    y = high(quads(x0, z0, sc, tower));
  ok(y > Y + 28 && y <= Y + 31 + sc && !high(quads(x0, z0, sc)),
    `a tower two blocks thick is there at scale ${sc} (top ${y}, really ${Y + 31})`);
}

{
  const e = [];
  for (let x = -8; x < 8; x++)
    for (let z = -8; z < 8; z++)
      for (let y = Y + 20; y > Y - 12; y--) e.push(X + x, y, Z + z, 0);
  const S1 = 64,
    x0 = Math.floor(X / S1) * S1,
    z0 = Math.floor(Z / S1) * S1,
    y = top(quads(x0, z0, 2, e), X, Z);
  ok(y === Y - 11, `a pit is a pit from afar (floor ${y}, really ${Y - 11})`);
}

{
  let thin = 0;
  for (let i = 0; i < 400 && !thin; i++)
    for (const q of quads(320 * (i % 20) - 3200, 320 * Math.floor(i / 20) - 3200, 2))
      if (q.axis !== 1 && Math.min(q.axis ? q.w : q.h, 9) === 1 && (q.axis ? q.h : q.w) > 2) thin++;
  ok(thin > 0, 'a trunk one block thick is drawn one block thick');
}
// ---- walls: a player's report of 25 Dec 2026 showed a cliff with stripes of grass from its rim to its foot. What a tall face shows must be there in the real columns beside it, at that height
{
  const seed = -1454774693,
    S2 = await shared(null, { seed }),
    W2 = create({ blocks: S2.res.blocks, liquids: S2.res.liquids, worldgen: S2.res.worldgen, seed }),
    T2 = W2.T;
  for (const sc of [2, 4]) {
    let all = 0,
      bad = 0;
    const L = N * sc,
      reach = sc === 2 ? 2 : 4;
    for (let x0 = -64; x0 < 256; x0 += L)
      for (let z0 = -512; z0 < -256; z0 += L)
        for (const o of W2.mesh({ x0, z0, sc, N, trees: false }).out)
          for (let i = 0; i < o.p.length; i += 6) {
            const [x, y, z, tag, w, h] = o.p.subarray(i, i + 6), d = tag >> 9 & 3, tall = (d ? h : w) >> 3, long = (
              d ? w : h) >> 3;
            if (d === 1 || tall < 6) continue;
            const f = d * 2 + (tag & 2048 ? 0 : 1),
              Y = (y >> 3) + (tall >> 1),
              X = x0 + (x >> 3) + (d ? long >> 1 : 0),
              Z = z0 + (z >> 3) + (d ? 0 : long >> 1);
            let there = false;
            for (let a = -reach; a < reach && !there; a++)
              for (let b = -reach; b < reach && !there; b++)
                for (const q of [-1, 0, 1]) {
                  const v = T2.gen(X + a, Y + q, Z + b) & 255;
                  if (v && S2.registry.faceTile[v * 6 + f] === (tag & 511)) there = true;
                }
            all++;
            if (!there) bad++;
          }
    ok(all > 40 && bad <= all * .03,
      `walls show from afar what they are made of (cells of ${sc}: ${bad} of ${all} tall faces do not)`);
  }
}
// ---- what can be seen
{
  const far = 700,
    none = new Int32Array(0),
    see = (eye, edits = none) => {
      const o = W.look(eye, N, far, edits),
        s = new Set();
      for (let i = 0; i < o.length; i += 3) s.add([o[i], o[i + 1], o[i + 2]].join());
      return s;
    },
    eye = [X + .5, Y + 2.6, Z + .5],
    a = see(eye),
    up = see([X + .5, 250, Z + .5]),
    all = Math.PI * (far / N) ** 2;
  ok(a.size < up.size && [...a].filter(k => k[0] === '0').length < all * .8,
    `from the ground one sees less than from the sky (${a.size} and ${up.size} nodes)`);
  let miss = 0,
    seen = 0;
  for (let i = 0; i < 360; i++) {
    const w = i * Math.PI / 180;
    let hor = -9;
    for (let r = 40; r < 640; r += 1) {
      const x = Math.floor(eye[0] + Math.sin(w) * r),
        z = Math.floor(eye[2] + Math.cos(w) * r),
        s = (Math.max(T.height(x, z), T.waterAt(x, z) || 0, T.canopyTop(x, z)) + 1 - eye[1]) / r;
      if (s > hor + .004) {
        hor = s;
        seen++;
        if (!a.has([0, Math.floor(x / N), Math.floor(z / N)].join())) miss++;
      }
    }
  }
  ok(miss <= seen * .005, `nothing that rises over the horizon is hidden (${miss} of ${seen} places)`);
  let hid = null;
  for (let r = 200; r < 640 && !hid; r += 8)
    for (let i = 0; i < 90 && !hid; i++) {
      const x = Math.floor((eye[0] + Math.sin(i * .07) * r) / N),
        z = Math.floor((eye[2] + Math.cos(i * .07) * r) / N);
      if (!a.has([0, x, z].join())) hid = [x, z];
    }
  ok(hid && see(eye, Int32Array.from([...hid, 200, 250])).has([0, ...hid].join()),
    'a tower behind a hill is seen above it');
}
// ---- presets
{
  const store = {},
    O = new Options(store),
    d = () => [2, 4, 8, 16, 32, 64].map(s => O.lodDistance(s));
  for (const p of Object.keys(PRESETS)) {
    O.choose(p);
    const l = d();
    ok(l.every((v, i) => !i || v >= l[i - 1] * 1.99),
      `${p}: each level goes twice as far as the one before (${l.join(' ')})`);
  }
  O.choose('budget');
  const was = d();
  O.choose('custom');
  ok(d().every((v, i) => Math.abs(v - Math.min(5000, was[i])) <= 5) && O.values.res === PRESETS.budget.set.res,
    'Custom begins where the preset was');
  ok(new Options({
    vibecraftOptions: '{"lodPreset":"ultra","res":1}'
  }).values.lodPreset === 'flagship', 'old settings find their preset');
  ok(O.need(0, 2, 900) < O.need(.3, 2, 900), 'land without trees changes sooner than a wood');
}
end();
