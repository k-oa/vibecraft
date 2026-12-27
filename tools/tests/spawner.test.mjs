// Spawner (vanilla/spawner, spawn.json): which creatures appear by themselves, where, when, how many, how far apart.
import { check, testServer, fakeClient, quick } from './kit.mjs';
const { ok, end } = check('spawner');
// ---- the table: a name that does not exist is an error, not silence
{
  let said = '';
  try {
    await testServer({
      patch: res => {
        res.spawn = {
          ...res.spawn,
          rounds: [{
            name: 'x',
            every: 1,
            away: [1, 2],
            rules: [{ kind: 'unicorn' }]
          }]
        };
      }
    });
  } catch (x) {
    said = x.message;
  }
  ok(/unicorn/.test(said), 'a creature nobody knows is an error');
}

// ---- the real world, without the test animals
const { server, res } = await testServer({ biomes: true, animals: false }), get = n => server.container.get(n), cl = fakeClient(server), c = get('ecs').c, terrain = get('terrain'),
  crit = get('system:critters'), spawner = get('system:spawner'), survival = get('system:survival'), ents = get('entities'),
  R = res.spawn;
void cl;
const ticks = n => {
  for (let i = 0; i < n; i++) server.tick();
};
ticks(40);
const s = [...get('sessions')][0],
  p = c.pos.get(s.e),
  run = l => get('commands').run(s, l),
  clear = () => {
    for (const e of [...crit.all.keys()]) ents.remove(e);
  },
  of = n => [...crit.all].filter(([, m]) => m.k.name === n).map(([e]) => e),
  at = e => c.pos.get(e),
  far = (e, q) => Math.hypot(at(e).x - q.x, at(e).z - q.z);
run('god on');
const find = ok => {
    for (let r = 40; r < 6000; r += 37) {
      const a = r * 2.4,
        x = Math.floor(p.x + Math.cos(a) * r),
        z = Math.floor(p.z + Math.sin(a) * r),
        h = terrain.height(x, z);
      if (ok(x, z, h, terrain.biome(x, z))) return [x, h, z];
    }
    return null;
  },
  go = q => {
    Object.assign(p, { x: q[0] + .5, y: q[1] + 1.1, z: q[2] + .5 });
    ticks(60);
    clear();
  },
  noon = () => run('time 12:00'),
  midnight = () => run('time 00:00');
const camp = (x, z) => {
    const L = terrain.landmarkCell;
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++)
        if (terrain.landmark(Math.floor(x / L) + i, Math.floor(z / L) + j)) return true;
    return false;
  },
  N = quick ? 60 : 200;
run('cycle 4000');
survival.on = false;
midnight();
const land = find((x, z, h, b) => h > terrain.SEA + 4 && !b.nogoblins && !camp(x, z) && !/snow|ice/.test(b.name));
ok(land !== null, 'a place in the open, far from everything');
go(land);
ticks(20 * 91);
clear();
survival.on = true; // (91 s: whatever mime was there before has been gone long enough)

noon();
{
  let n = 0,
    most = 0,
    near = 1e9,
    away = 0;
  for (let i = 0; i < N * 3; i++) {
    spawner.round('about');
    most = Math.max(most, of('mime').length);
  }
  n = of('mime').length;
  for (const e of of('mime')) {
    near = Math.min(near, far(e, p));
    away = Math.max(away, far(e, p));
  }
  ok(n > 0 && !of('goblin').length, `by day in the open: mimes (${n}), no goblins`);
  ok(most <= 3 && near > R.rounds[0].away[0] - 4 && away < R.rounds[0].away[1] + 4,
    `not many (${most}), and ${near.toFixed(0)} to ${away.toFixed(0)} blocks away`);
  const was = n;
  for (let i = 0; i < N; i++) spawner.round('about');
  ok(of('mime').length === was, 'then none for a while');
  clear();
}
midnight();
{
  for (let i = 0; i < N; i++) spawner.round('about');
  const n = of('goblin').length;
  ok(n >= R.biters && n < R.biters + 3 && !of('mime').length,
    `by night: goblins, about ${R.biters} (${n}), no mimes`);
  clear();
  survival.on = false;
  for (let i = 0; i < N; i++) spawner.round('about');
  ok(!of('goblin').length, 'none with survival off');
  survival.on = true;
  clear();
}

{
  const bare = find((x, z, h, b) => b.nogoblins && h > terrain.SEA + 3);
  if (bare) {
    go(bare);
    midnight();
    const mine = () => of('goblin').filter(e => terrain.biome(Math.floor(at(e).x), Math.floor(at(e).z)).nogoblins)
      .length;
    for (let i = 0; i < N; i++) spawner.round('about');
    ok(!mine(), `nobody in the ${terrain.biome(bare[0], bare[2]).name}`);
    clear();
  }
}

// ---- trolls: only where they live, flat ground, never two close together; stones by day
{
  const trolls = get('system:trolls'),
    KINDS = ['forest', 'rock', 'frost'],
    rule = R.rounds[1].rules[0];
  let n = 0,
    wrong = 0,
    two = 0;
  const seen = new Set();
  for (const re of ['forest|taiga', 'snow|tundra', 'moor|steppe|alpine']) {
    const q = find((x, z, h, b) => new RegExp(re).test(b.name) && h > terrain.SEA + 4);
    if (!q) continue;
    go(q);
    noon();
    for (let i = 0; i < N * 2; i++) spawner.round('trolls');
    const l = of('troll');
    two = Math.max(two, l.length);
    for (const e of l) {
      n++;
      const b = terrain.biome(Math.floor(at(e).x), Math.floor(at(e).z)).name,
        want = rule.biomes.find(([w]) => new RegExp(w).test(b))?.[1],
        k = KINDS[c.troll.get(e).look % 3];
      seen.add(k);
      if (k !== want || trolls.all.get(e).act === 0) wrong++;
    }
    clear();
  }
  ok(n >= 2 && two === 1, `one troll at a time (${n} in all: ${[...seen]})`);
  ok(!wrong, 'each in its own land, and by day a stone');
}

// ---- the succubus: not every night, at a different hour, near him but not on top of him
{
  go(land);
  run('cycle 400');
  let nights = 0,
    came = 0,
    d = [];
  for (let i = 0; i < 30; i++) {
    noon();
    ticks(2);
    s.due = null;
    midnight();
    ticks(2);
    nights++;
    if (s.due?.succubus) {
      came++;
      d.push(s.due.succubus);
    }
    clear();
  }
  ok(came > 5 && came < 25, `she comes in some nights (${came} of ${nights})`);
  ok(Math.max(...d) - Math.min(...d) > 20 && Math.min(...d) > 14,
    `at any hour (${Math.min(...d).toFixed(0)} to ${Math.max(...d).toFixed(0)} s after dusk)`);
  const r = spawner.rule('succubus');
  let far0 = 1e9;
  for (let i = 0; i < 12; i++) {
    if (spawner.come(r, s)) {
      if (!i) ok(!spawner.come(r, s), 'never two at once');
      far0 = Math.min(far0, far(of('succubus')[0], p));
    }
    clear();
  }
  ok(far0 >= r.free, `not closer than ${r.free} blocks (${far0.toFixed(1)})`);
}

// ---- homes
{
  let L = null;
  const C = terrain.landmarkCell;
  for (let i = -40; i < 40 && !L; i++)
    for (let j = -40; j < 40 && !L; j++) {
      const q = terrain.landmark(i, j);
      if (q?.name.startsWith('goblin_camp')) L = q;
    }
  ok(!!L && !!C, 'there is a goblin camp');
  if (L) {
    noon();
    Object.assign(p, {
      x: L.x + 40,
      y: terrain.height(L.x + 40, L.z) + 2,
      z: L.z
    });
    ticks(120);
    const n = of('goblin').filter(e => far(e, L) < 25).length,
      [a, b] = R.homes[0].people;
    ok(n >= a && n <= b, `${n} goblins live in it (${a} to ${b})`);
    clear();
  }
}
end();
