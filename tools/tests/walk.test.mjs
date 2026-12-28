// Goblins and trolls get about: out of pits, round walls, up ledges, under trees (node tools/tests/walk.test.mjs)
import { check, testServer, fakeClient, shared } from './kit.mjs';
const { ok, end } = check('walking');
const { registry: reg } = await shared(), { server } = await testServer(), k = server.container, get = n => k.get(n), cl = fakeClient(server), c = get('ecs').c,
  status = get('system:status'), world = get('world'), id = n => reg.id(n);
void cl;
for (let i = 0; i < 40; i++) server.tick();
const s = [...get('sessions')][0],
  p = c.pos.get(s.e),
  crit = get('system:critters'),
  goblins = get('system:goblins'),
  trolls = get('system:trolls'),
  X = Math.round(p.x),
  Z = Math.round(p.z),
  Y = 150;
get('system:structure').enabled = false;
get('commands').run(s, '/time 12:00');
const box = (x0, y0, z0, x1, y1, z1, n) => {
  for (let x = x0; x <= x1; x++)
    for (let y = y0; y <= y1; y++)
      for (let z = z0; z <= z1; z++) world.set(X + x, Y + y, Z + z, n ? id(n) : 0);
};
const flat = () => {
  for (const [e] of [...c.critter]) get('entities').remove(e);
  box(-20, -4, -20, 20, -1, 20, 'stone');
  box(-20, 0, -20, 20, 9, 20, null);
};
const stay = (x, y, z) => {
    Object.assign(p, { x: X + x + .5, y: Y + y, z: Z + z + .5 });
    c.avatar.get(s.e).ground = true;
    Object.assign(s.v, { hp: 10, out: 0 });
    status.clear(s.e, 'safe');
  },
  at = e => {
    const q = c.pos.get(e);
    return q ? [q.x - X - .5, q.y - Y, q.z - Z - .5] : [99, 99, 99];
  };
const camp = {
  x: X,
  y: Y,
  z: Z + 60,
  plan: 0,
  people: new Set(),
  pop: 9,
  items: new Uint8Array(9),
  stash: null,
  party: 999,
  ball: null
};
/** a goblin at a with a club goes for the player at b: seconds until it is close, or null */
function chase(a, b, most = 14, make = null) {
  const e = make ? make(a) : crit.add('goblin', X + a[0] + .5, Y + a[1] + .02, Z + a[2] + .5);
  const g = make ? null : goblins.adopt(e, camp, 1);
  if (g) {
    g.brave = 1;
    g.clumsy = false;
  }
  get('system:survival').on = true;
  for (let i = 0; i < 20 * most; i++) {
    stay(...b);
    if (g && g.mode !== 'fight' && !g.do) goblins.rouse(g, s);
    server.tick();
    const q = at(e);
    if (Math.hypot(q[0] - b[0], q[2] - b[2]) < (make ? 4 : 2.2) && Math.abs(q[1] - b[1]) < 1.6) return i / 20;
  }
  return null;
}
const say = t => t === null ? 'never' : t.toFixed(1) + ' s';
let t;
flat();
box(-3, -2, -3, 3, -1, 3, null);
t = chase([0, -2, 0], [9, 0, 0]);
ok(t !== null, 'a goblin gets out of a pit two blocks deep: ' + say(t));
flat();
box(3, 0, -7, 3, 3, 7, 'stone');
t = chase([0, 0, 0], [7, 0, 0]);
ok(t !== null, 'and round a long wall: ' + say(t));
flat();
box(-4, 0, 3, 4, 3, 3, 'stone');
box(-4, 0, -3, -4, 3, 3, 'stone');
box(4, 0, -3, 4, 3, 3, 'stone');
t = chase([0, 0, 1], [0, 0, 8]);
ok(t !== null, 'and out of a dead end: ' + say(t));
flat();
for (let i = 0; i < 8; i++) box(2 + i, 0, -3, 12, i, 3, 'stone');
t = chase([-3, 0, 0], [11, 8, 0], 18);
ok(t !== null, 'and up a stair of rock: ' + say(t));
flat();
box(-2, 0, -2, 2, 4, 2, 'stone');
box(-1, 0, -1, 1, 4, 1, null);
{
  const e = crit.add('goblin', X + .5, Y + .02, Z + .5),
    g = goblins.adopt(e, camp, 1);
  let push = 0;
  for (let i = 0; i < 200; i++) {
    stay(9, 0, 0);
    if (g.mode === 'idle') goblins.rouse(g, s);
    server.tick();
    if (i > 60 && g.m.sp > .6 && c.critter.get(e).state === 6) push++;
  }
  ok(push < 60, `walled in, it does not run against the wall all the time (${(push / 20).toFixed(1)} of 7 s)`);
}
const troll = a => {
  const e = crit.add('troll', X + a[0] + .5, Y + a[1] + .02, Z + a[2] + .5),
    t = trolls.adopt(e, { temper: 1 });
  t.prey = s;
  get('system:senses').reveal(e, s.e);
  return e;
};
flat();
box(4, 0, -20, 20, 2, 20, 'stone');
t = chase([-6, 0, 0], [12, 3, 0], 16, troll);
ok(t !== null, 'a troll heaves itself up three blocks: ' + say(t));
flat();
box(5, 0, 0, 5, 5, 0, 'jungle_log');
box(-20, 4, -8, 9, 7, 8, 'leaves');
box(4, 0, -20, 20, 0, 20, 'stone');
t = chase([-6, 0, 0], [13, 1, 0], 18, troll);
ok(t !== null, 'and gets up a step under a tree whose leaves hang low: ' + say(t));
flat();
{
  const e = troll([0, 0, 0]),
    t = trolls.all.get(e);
  t.prey = null;
  t.friend = s;
  t.riders.set(s, true);
  box(5, 0, -4, 6, 5, 4, 'stone');
  let best = 0;
  for (let i = 0; i < 20 * 14; i++) {
    const q = at(e);
    stay(q[0], q[1] + 4, q[2]);
    t.steer = { a: Math.PI / 2, l: 1, run: false, t: 1 };
    server.tick();
    best = Math.max(best, at(e)[0]);
  }
  ok(best > 9, `steered at a wall it goes round it (${best.toFixed(1)} blocks)`);
}
end();
