// The zoo: every clip of the game is on some stand, stands do not touch each other or the walls, the hall is closed, and /zoo takes one there and back (node tools/tests/zoo.test.mjs).
import { createRequire } from 'node:module';
globalThis.THREE = createRequire(import.meta.url)('../../client/lib/three.min.js');
import { testServer, fakeClient } from './load.mjs';
let bad = 0;
const ok = (c, t) => {
  console.log((c ? 'ok   ' : 'FAIL ') + t);
  if (!c) bad++;
};
const { CLIPS } = await import('../../client/anim/index.js'), { plan, blocks, expand, HALF, TOP } = await import('../../vanilla/zoo/layout.js'), P = plan(), shown = new Set(P.stands.flatMap(s => expand(s.clips)));
ok([...shown].every(n => CLIPS.has(n)), 'no stand asks for a clip that is not there');
const miss = [...CLIPS.keys()].filter(n => !shown.has(n));
ok(!miss.length, `all ${CLIPS.size} clips are shown somewhere ${miss}`);
let near = 99;
for (const a of P.stands)
  for (const b of P.stands)
    if (a !== b) near = Math.min(near, Math.hypot(a.x - b.x, a.z - b.z));
ok(near >= 5 && P.stands.every(s => Math.abs(s.x) < HALF - 2 && s.z < P.length - 3),
  `${P.stands.length} stands, at least ${near.toFixed(1)} m apart`);
{
  const { server } = await testServer(), k = server.container, get = n => k.get(n), cl = fakeClient(server), c = get('ecs').c;
  for (let i = 0; i < 60; i++) server.tick();
  const s = [...get('sessions')][0],
    p = c.pos.get(s.e),
    home = {
      ...p
    },
    run = l => get('commands').run(s, l),
    world = get('world'),
    reg = get('registry');
  void cl;
  let r = run('/zoo');
  for (let i = 0; i < 200 && !r.ok; i++) {
    server.tick();
    r = run('/zoo');
  }
  ok(r.ok, r.text);
  if (r.ok) {
    const at = get('system:zoo').at;
    for (let i = 0; i < 30; i++) server.tick();
    ok(Math.hypot(p.x - at.x, p.y - at.y) < 1, 'one stands in it');
    let wrong = 0,
      n = 0;
    const want = new Map();
    blocks((x, y, z, b) => want.set([x, y, z].join(), b));
    for (const [q, b] of want) {
      if (b === 'water') continue;
      const [x, y, z] = q.split(',').map(Number), id = world.cell(at.x + x, at.y + y, at.z + z) & 0xfff;
      n++;
      if (id !== (b === 'air' ? 0 : reg.id(b)) && ++wrong < 6) console.log(q, b, id);
    }
    ok(!wrong, `built as planned (${n} blocks, ${TOP} high)`);
    for (let i = 0; i < 200; i++) server.tick();
    ok(world.cell(at.x, at.y - 1, at.z + 30) !== 0, 'and it stays up');
    r = run('/zoo');
    ok(r.ok && Math.hypot(p.x - home.x, p.z - home.z) < 1, 'and back: ' + r.text);
  }
}
console.log(bad ? bad + ' FAILED' : 'all good');
process.exit(bad ? 1 : 0);
