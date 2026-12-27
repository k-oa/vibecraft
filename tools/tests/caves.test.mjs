// The world under the world and what places do to you (node tools/tests/caves.test.mjs).
import { check, testServer, fakeClient, shared, quick } from './kit.mjs';
const { ok, end } = check('cave');
const S = await shared(),
  T = S.terrain,
  C = T.caves,
  reg = S.registry;

// ---- the two ways of asking for a block agree, above and below, also across borders of features and entrances
{
  const N = 40,
    H = T.H,
    ids = new Uint16Array(N * N * H),
    st = new Uint8Array(N * N * H),
    lq = new Uint16Array(N * N * H);
  let diff = 0,
    n = 0;
  const e = [];
  for (let i = -4; i < 4 && e.length < 4; i++)
    for (let j = -4; j < 4 && e.length < 4; j++) {
      const q = C.entrance(i, j);
      if (q && (e.length & 1) === (q.shaft ? 1 : 0)) e.push(q);
    }
  for (const [ox, oz] of [
      [-20, -20],
      [3100, -1400],
      [-5000, 2600], ...(quick ? [] : e).map(q => q.shaft ? [q.x - 20, q.z - 20] : [Math.round(q.ex) - 20, Math.round(q.ez) - 20
      ])
    ]) {
    ids.fill(0);
    st.fill(0);
    lq.fill(0);
    T.fill(ox, oz, ox + N - 1, oz + N - 1, ids, st, lq, ox, oz, H, H * N, 1);
    for (let z = 0; z < N; z++)
      for (let x = 0; x < N; x++)
        for (let y = 0; y < H; y++) {
          const i = y + H * (x + N * z);
          n++;
          if (((ids[i] | st[i] << 12 | lq[i] << 20) >>> 0) !== (T.genPacked(ox + x, y, oz + z) >>> 0)) diff++;
        }
  }
  ok(diff === 0, `generated columns and single lookups agree (${n} cells, ${e.length} entrances, ${diff} differ)`);
}
// ---- big and connected, not spaghetti
{
  const W = 500,
    G = new Uint8Array(W * W),
    seen = new Uint8Array(W * W),
    names = new Set();
  let open = 0,
    gap = 0,
    best = 0;
  for (let j = 0; j < W; j++)
    for (let i = 0; i < W; i++) {
      const q = C.at((i - 250) * 5, (j - 250) * 5);
      if (q) {
        open++;
        gap += q.k - q.f - 1;
        G[j * W + i] = 1;
        names.add(q.b.name);
      }
    }
  for (let s = 0; s < W * W; s++)
    if (G[s] && !seen[s]) {
      const q = [s];
      let n = 0;
      seen[s] = 1;
      while (q.length) {
        const a = q.pop();
        n++;
        const x = a % W;
        for (const b of [x ? a - 1 : -1, x < W - 1 ? a + 1 : -1, a - W, a + W])
          if (b >= 0 && b < W * W && G[b] && !seen[b]) {
            seen[b] = 1;
            q.push(b);
          }
      }
      best = Math.max(best, n);
    }
  ok(best / open > .85, `${Math.round(best / open * 100)} % of the caves are one connected space`);
  ok(gap / open > 18, `halls are ${(gap / open).toFixed(0)} blocks high on average`);
  ok(names.size === C.list.length, `all ${names.size} cave biomes are there`);
  let e = 0;
  for (let i = -10; i < 10; i++)
    for (let j = -10; j < 10; j++)
      if (C.entrance(i, j)) e++;
  ok(e > 80, `${e} ways down in 400 areas`);
  const kinds = new Set(S.res.critters.kinds.map(k => k.name));
  ok(C.list.every(b => (b.critters || []).every(n => kinds.has(n))), 'their animals exist');
}
// ---- a shaft can be walked: its floor and the ledge are solid, the middle is open
{
  let e = null;
  for (let i = -9; i < 9 && !e; i++)
    for (let j = -9; j < 9 && !e; j++) {
      const q = C.entrance(i, j);
      if (q && q.shaft) e = q;
    }
  let clear = 0,
    n = 0;
  for (let y = e.f + 2; y <= e.h; y++) {
    n++;
    if (!T.gen(e.x, y, e.z)) clear++;
  }
  ok(clear / n > .85, 'you can look down a shaft');
  let steps = 0,
    last = null;
  for (let a = 0; a < 200; a++) {
    const t = a / 200 * 6.283,
      x = Math.round(e.x + Math.cos(t) * (e.R - 1.5)),
      z = Math.round(e.z + Math.sin(t) * (e.R - 1.5));
    for (let y = e.f + 12; y > e.f + 2; y--)
      if (T.gen(x, y, z) && !T.gen(x, y + 1, z)) {
        if (last !== null && Math.abs(y - last) <= 1) steps++;
        last = y;
        break;
      }
  }
  ok(steps > 150, `a ledge winds down its wall (${steps}/200 steps are walkable)`);
}

// ---- heat, cold, breath
const { server } = await testServer({ biomes: true }), k = server.container, get = n => k.get(n), cl = fakeClient(server), c = get('ecs').c, status = get(
  'system:status'), terrain = get('terrain'), world = get('world'), ticks = n => {
  for (let i = 0; i < n; i++) server.tick();
};
ticks(40);
const s = [...get('sessions')][0],
  p = c.pos.get(s.e),
  vit = c.vitals.get(s.e),
  survival = get('system:survival'),
  a = c.avatar.get(s.e),
  home = {
    ...p
  };
get('system:weather').set('clear', true);
a.ground = true;
ticks(20 * 9);
ok(s.v.safe && Math.abs(vit.exp) < 10 && vit.felt > 0 && vit.felt < 38,
  `the starting point is comfortable (${vit.felt} degrees)`);
const safe = {
  ...s.v.safe
};
const find = (test) => {
  for (let r = 200; r < 12000; r += 90)
    for (let i = 0; i < 24; i++) {
      const x = Math.round(Math.cos(i / 3.82) * r),
        z = Math.round(Math.sin(i / 3.82) * r);
      if (test(x, z)) return [x, terrain.height(x, z) + 1, z];
    }
};
const go = (q, sec) => {
  Object.assign(p, { x: q[0] + .5, y: q[1], z: q[2] + .5 });
  ticks(20 * sec);
};
const cold = find((x, z) => terrain.biome(x, z).name === 'snowy_plains' && terrain.height(x, z) > terrain.SEA + 3 &&
  !terrain.waterAt(x, z));
status.clear(s.e, 'safe');
c.appearance.get(s.e).outfit = 'swim';
go(cold, 8);
ok(vit.exp < -15 && vit.felt < -10, `a glacier freezes you (${vit.felt} degrees, exposure ${vit.exp})`);
ok(c.plight.get(s.e).k === 1 || vit.exp > -45, 'others see you shiver');
let fainted = false;
for (let i = 0; i < 20 * 60 && !fainted; i++) {
  server.tick();
  p.x = s.v.out > .1 || status.left(s.e, 'safe') > 1 ? p.x : cold[0] + .5;
  fainted = cl.of('faint').length > 0;
}
ok(fainted && cl.of('faint')[0].kind === 1, 'too long and you faint');
ticks(80);
ok(Math.hypot(p.x - safe.x, p.z - safe.z) < 1, 'and wake up at the last safe place');
status.clear(s.e, 'safe');
s.v.exp = 0;
s.v.felt = null;
go(cold, 4);
const f0 = vit.felt;
world.set(cold[0] + 1, cold[1], cold[2], reg.id('chili'));
cl.send('break', { x: cold[0] + 1, y: cold[1], z: cold[2] });
ticks(100);
ok(vit.felt > f0 + 10 && vit.buff > 0, `a fire pepper warms you (${f0} -> ${vit.felt})`);
s.v.buff = 0;
status.clear(s.e, 'safe');
s.v.exp = 0;
s.v.felt = null;
const sea = find((x, z) => terrain.height(x, z) < terrain.SEA - 9 && !terrain.cold(x, z));
go(sea, 5);
ok(vit.air < 90, `the breath runs out under water (${vit.air} %)`);
p.y = terrain.SEA + 3;
ticks(60);
ok(vit.air === 100, 'and comes back above it');
const crit = get('system:critters');
go([Math.floor(home.x), Math.ceil(home.y), Math.floor(home.z)], 2);
s.v.exp = 0;
s.v.felt = null;
const sp = crit.add('raptor', p.x + 4, p.y + .5, p.z);
status.clear(s.e, 'safe');
const hits = () => cl.fx('strike').length;
ticks(20 * 8);
ok(sp !== null && hits() > 0, `a raptor attacks (${hits()} times)`);
survival.on = false;
ticks(40);
const h1 = hits();
ticks(20 * 6);
ok(hits() === h1, 'with survival off everyone is friendly');
end();
