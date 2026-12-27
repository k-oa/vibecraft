// The land (worldgen v2, rust/src/relief.rs): water lies level in each body, continents are big, relief picks the biome,
// rivers run downhill to the sea (rivers.rs) (node tools/tests/worldgen.test.mjs). That fill() and genPacked() agree is in caves.test.mjs.
// Rivers are worked out in tiles of 2 km, so what looks at the whole map does it on a world without them (T); the rivers are looked at near the start (TR).
import { check, quick, shared } from './kit.mjs';
const { ok, end } = check('worldgen');
const S = await shared(null, { rivers: false }),
  T = S.terrain,
  SEA = T.SEA,
  TR = (await shared()).terrain;

// ---- the numbers the land is made from are all there, 0..1
{
  let good = true;
  for (let i = 0; i < 2000; i++) {
    const f = T.fieldsAt(i * 97 - 90000, i * 61 - 50000);
    for (const k of ['c', 'e', 'w', 'm'])
      if (!(f[k] >= 0 && f[k] <= 1)) good = false;
    if (!(f.t > -1 && f.t < 1.1)) good = false;
  }
  ok(good, 'continentalness, erosion, weirdness and humidity are 0..1, temperature too but lower on heights');
}

// ---- continents are big: most land lies in stretches of kilometres (islands and bays along the coasts are short)
{
  const L = [];
  for (const [dx, dz, z0] of [
      [1, 0, 0],
      [0, 1, 0],
      [1, 0, 30000],
      [.7, .7, -20000]
    ]) {
    let land = null,
      n = 0;
    for (let s = 0; s < 60000; s += 16) {
      const x = Math.round(dx * s - 30000),
        z = Math.round(dz * s + z0),
        l = T.biome(x, z).name !== 'ocean';
      if (l !== land) {
        if (land) L.push(n);
        land = l;
        n = 0;
      }
      n += 16;
    }
  }
  const all = L.reduce((s, v) => s + v, 0),
    big = L.filter(v => v >= 2000).reduce((s, v) => s + v, 0),
    most = Math.max(...L);
  ok(big / all > .6 && most > 6000,
    `${Math.round(big / all * 100)} % of the land on four 60 km walks is in stretches over 2 km, the longest ${most} blocks`
    );
}

// ---- one level per body of water: every lake is level and closed, rivers carry the sea's water
const find = (name, n) => {
  const out = [];
  for (let r = 300; r < 30000 && out.length < n; r += 41)
    for (let i = 0; i < 24 && out.length < n; i++) {
      const x = Math.round(Math.cos(i / 3.82 + r) * r),
        z = Math.round(Math.sin(i / 3.82 + r) * r);
      if (T.biome(x, z).name === name && T.waterAt(x, z) && out.every(q => Math.hypot(q[0] - x, q[1] - z) > 400))
        out.push([x, z]);
    }
  return out;
};
{
  const lakes = find('lake', 6);
  let level = 0,
    closed = 0,
    cells = 0;
  for (const [x0, z0] of lakes) {
    const L = T.waterAt(x0, z0),
      seen = new Set([x0 + ',' + z0]),
      q = [
        [x0, z0]
      ];
    let same = true,
      shut = true;
    while (q.length && seen.size < 40000) {
      const [x, z] = q.pop();
      cells++;
      if (T.waterAt(x, z) !== L) same = false;
      for (const [i, j] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1]
        ]) {
        const X = x + i,
          Z = z + j,
          k = X + ',' + Z;
        if (seen.has(k)) continue;
        const w = T.waterAt(X, Z);
        if (w) {
          seen.add(k);
          q.push([X, Z]);
        } else if (T.height(X, Z) < L) shut = false;
      }
    }
    level += same;
    closed += shut;
  }
  ok(lakes.length >= 3, `lakes exist (${lakes.length} found)`);
  ok(level === lakes.length, `each lake is one level all over (${level} of ${lakes.length}, ${cells} cells)`);
  ok(closed === lakes.length,
    `and its shore holds it in: no lower ground beside the water (${closed} of ${lakes.length})`);
}

// ---- rivers: they run downhill (their surface never rises on the way), to the sea or a lake, the same across the edges of tiles, and their banks hold them
// ---- every see-through block (plants, leaves) has its textures marked see-through, or it is drawn as a square (heather and cattail were)
{
  const B = S.res.blocks,
    flags = n => [].concat(B.tileFlags[n] || []),
    bad = B.blocks.filter(b => b.render === 'cutout').flatMap(b => [...new Set(Object.values(b.textures || {}))].filter(t => !flags(t).includes('cutout')).map(t => b.name + ':' + t));
  ok(!bad.length, `see-through blocks have see-through textures (${bad.join(' ') || 'all'})`);
}

const near = [];
for (let r = 0; r < 2600 && near.length < (quick ? 15 : 40); r += 9)
  for (let a = 0; a < 40 && near.length < (quick ? 15 : 40); a++) {
    const x = Math.round(Math.cos(a * .157) * r),
      z = Math.round(Math.sin(a * .157) * r),
      c = TR.course(x, z);
    if (c && near.every(q => Math.hypot(q[0] - x, q[1] - z) > 60)) near.push([x, z]);
  }
ok(near.length >= 15, `rivers near the start (${near.length} stretches)`);
{
  let rises = 0,
    ends = { sea: 0, lake: 0, pool: 0, land: 0 },
    steps = 0;
  for (const [x0, z0] of near) {
    let x = x0,
      z = z0,
      c = TR.course(x, z),
      seen = new Set();
    for (let n = 0; n < 4000; n++) {
      if (c.pool) {
        ends.pool++;
        break;
      } // it has reached its lake

      let best = null,
        bd = -Infinity;
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          if (!i && !j || seen.has((x + i) + ',' + (z + j))) continue;
          const o = TR.course(x + i, z + j),
            d = i * c.x + j * c.z;
          if (o && d > .3 && d > bd) {
            bd = d;
            best = [x + i, z + j, o];
          }
        }
      if (!best) {
        const w = TR.waterAt(x + Math.round(c.x * 3), z + Math.round(c.z * 3));
        if (w === SEA) ends.sea++;
        else if (w) ends.lake++;
        else if (c.pool) ends.pool++;
        else ends.land++;
        break;
      }
      seen.add(x + ',' + z);
      if (best[2].top > c.top + (best[2].part === c.part ? .05 : .75)) rises++;
      [x, z, c] = best;
      steps++; // (where a side river joins, the main one stands a little higher on its upstream half)
    }
  }
  ok(rises === 0,
    `river surfaces never rise downstream (${steps} steps along ${near.length} rivers, ${rises} rises; up to 3 quarters of a block allowed where rivers join)`
    );
  ok(ends.sea + ends.lake + ends.pool >= ends.land * 2,
    `rivers end in the sea, a lake or a pool of their own (sea ${ends.sea}, lake ${ends.lake}, pool ${ends.pool}, elsewhere ${ends.land})`
    );
}

{
  let cols = 0,
    low = 0;
  for (const [x0, z0] of near)
    for (let j = -12; j <= 12; j++)
      for (let i = -12; i <= 12; i++) {
        const x = x0 + i,
          z = z0 + j,
          c = TR.course(x, z);
        if (!c) continue;
        cols++;
        for (const [a, b] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1]
          ]) {
          if (TR.course(x + a, z + b)) continue;
          const w = TR.waterAt(x + a, z + b),
            h = TR.height(x + a, z + b);
          if (!w && h < Math.ceil(c.top) - 1) low++;
        }
      }
  ok(low <= cols * .01,
    `river banks hold the water (${cols} river columns, ${low} dry neighbours lower than its surface)`);
}
if (!quick) {
  let seam = 0,
    cont = 0;
  for (const X of [0, 2048, -2048])
    for (let z = -3000; z < 3000; z++) {
      const c = TR.course(X - 1, z);
      if (!c || Math.abs(c.x) < .5) continue;
      seam++;
      if ([0, 1, -1, 2, -2].some(d => TR.course(X, z + d))) cont++;
    }
  ok(seam === 0 || cont >= seam * .9,
    `rivers go on across the edges of the tiles they are worked out in (${cont} of ${seam})`);
}

{
  let falls = 0;
  for (const [x, z] of [
      [0, 0],
      [-1000, -900],
      [1500, 1500],
      [-2000, 2000]
    ]) falls += TR.courseFalls(x, z, 2500).length;
  ok(falls > 0, `there are waterfalls (${falls} columns under edges within 2.5 km of four places)`);
}

// ---- relief picks the biome: the water kinds only where that water is, snow on the heights, and biomes do not change the height
{
  let wrong = 0,
    n = 0;
  for (let i = 0; i < 6000; i++) {
    const x = Math.round(Math.cos(i) * i * 6),
      z = Math.round(Math.sin(i) * i * 6),
      b = T.biome(x, z),
      w = T.waterAt(x, z),
      h = T.height(x, z);
    n++;
    if (b.name === 'ocean' && !(w === SEA && h < SEA)) wrong++;
    if (b.name === 'lake' && !(w > SEA)) wrong++;
  }
  ok(wrong === 0, `water biomes sit on their own water (${n} places, ${wrong} wrong)`);
}

{
  let hi = 0,
    n = 0;
  for (let i = 0; i < 6000; i++) {
    const x = Math.round(Math.cos(i * 1.3) * i * 7),
      z = Math.round(Math.sin(i * 1.3) * i * 7);
    if (T.height(x, z) > SEA + 135) {
      n++;
      const b = T.biome(x, z);
      if (b.snow || b.dry) hi++;
    }
  }
  ok(n > 0 && hi / n > .95, `the highest land is snow, or bare rock in a hot desert (${hi} of ${n})`);
}

// ---- every biome of biomes.json is somewhere, and /go and /biome find it (river biomes need rivers, which the world T has not: /go finds those)
if (!quick) {
  const seen = new Set();
  for (let i = 0; i < 160000; i++) {
    const x = Math.round(Math.cos(i * 2.39996) * Math.sqrt(i) * 225),
      z = Math.round(Math.sin(i * 2.39996) * Math.sqrt(i) * 225);
    seen.add(T.biome(x, z).name);
  }
  for (const S of T.spots(0, 0, 60000))
    for (const d of [0, .1, .5, 1.2, 1.6])
      for (let a = 0; a < 8; a++) seen.add(T.biome(Math.round(S.x + Math.cos(a) * d * S.r), Math.round(S.z + Math.sin(a) * d * S.r)).name); // the rare landforms are small: look at them too
  const miss = T.biomes.filter(b => !seen.has(b.name) && !b.at?.class?.includes('river')).map(b => b.name);
  ok(miss.length === 0,
    `all ${T.biomes.length} biomes turn up within 90 km (and on the rare landforms within 60 km)${miss.length ? ': missing ' + miss.join(' ') : ''}`
    );
}
// a column is the same whatever was asked for before it (caches, numbers that are used again): else the server and a client see different land
{
  const { shared } = await import('./load.mjs'), A = (await shared(null, { rivers: false })).terrain, B = (await shared(null, { rivers: false })).terrain, pts = [];
  for (let i = 0; i < 6000; i++) pts.push([(i * 7919) % 5000 - 2500, (i * 104729) % 5000 - 2500]);
  const sig = (T, [x, z]) => T.biome(x, z).name + T.height(x, z),
    first = new Map(pts.map(p => [p, sig(A, p)]));
  let n = 0;
  for (const p of [...pts].reverse()) {
    B.biome(p[0] + 1, p[1]);
    if (sig(B, p) !== first.get(p)) n++;
  }
  ok(n === 0, `columns do not depend on the order they are asked for (${n} of ${pts.length} differ)`);
}

{
  const { testServer, fakeClient } = await import('./load.mjs'), { server } = await testServer({ biomes: true }), k = server.container;
  fakeClient(server);
  for (let i = 0; i < 10; i++) server.tick();
  const s = [...k.get('sessions')][0],
    cmd = k.get('commands'),
    W = k.get('terrain');
  s.op = true;
  let found = 0,
    slow = 0;
  const names = ['inselberg', 'caldera_lake', 'mud_pools', 'oasis', 'volcano', 'white_cliffs', 'muddy_river',
    'desert_river', 'cold_river', 'tropical_river', 'deep_ocean', 'karst_towers', 'glacier'
  ];
  for (const n of names) {
    const t = performance.now(),
      r = cmd.run(s, '/go ' + n),
      q = k.get('sessions').pos(s);
    slow = Math.max(slow, performance.now() - t);
    if (!r.ok || process.env.GO) console.log('  /go', n, r.ok, r.text ?? r.error ?? r.message, Math.round(
      performance.now() - t), 'ms');
    if (r.ok && [
        [0, 0],
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1]
      ].some(([i, j]) => W.biome(Math.floor(q.x) + i, Math.floor(q.z) + j).name === n)) found++;
  }
  ok(found === names.length,
    `/go finds rare and common biomes (${found} of ${names.length}, slowest ${slow.toFixed(0)} ms)`);
  const r = cmd.run(s, '/biome');
  ok(r.ok && /Land: [a-z]+/.test(r.text) && /Temperature/.test(r.text), '/biome says where you stand: ' + r.text.split('\n')[0]);
}

end();
