// Goblins and those around them: gifts, trust, mercy, comfort, trolls (node tools/tests/bonds.test.mjs)
import { check, testServer, fakeClient, shared } from './kit.mjs';
import { ACT } from '../../vanilla/trolls/shared.js';
import { SPEAR, CLUB, kind } from '../../vanilla/goblins/shared.js';
const { ok, end } = check('bonds');
const { registry: reg } = await shared(), { server } = await testServer(), k = server.container, get = n => k.get(n), cl = fakeClient(server), c = get('ecs').c,
  status = get('system:status'), relations = get('system:relations'), world = get('world'), id = n => reg.id(n), ticks =
  n => {
    for (let i = 0; i < n; i++) server.tick();
  };
ticks(40);
const s = [...get('sessions')][0],
  p = c.pos.get(s.e),
  a = c.avatar.get(s.e),
  crit = get('system:critters'),
  harm = get('system:harm'),
  goblins = get('system:goblins'),
  trolls = get('system:trolls'),
  X = Math.round(p.x),
  Z = Math.round(p.z),
  Y = 150;
get('system:structure').enabled = false;
get('system:weather').set('clear', true);
get('commands').run(s, '/time 12:00');
for (let i = -26; i <= 26; i++)
  for (let j = -26; j <= 26; j++) {
    world.set(X + i, Y - 1, Z + j, id('stone'));
    for (let y = 0; y < 6; y++) world.set(X + i, Y + y, Z + j, 0);
  }
const stand = (dx = 0, dz = 0) => {
    Object.assign(p, { x: X + .5 + dx, y: Y, z: Z + .5 + dz });
    a.ground = true;
    Object.assign(s.v, { out: 0, hp: 10, exp: 0 });
    status.clear(s.e, 'safe');
  },
  clear = () => {
    for (const [e] of [...c.critter]) get('entities').remove(e);
    relations.forget('camp:test', s.e);
  },
  CAMP = {
    key: 'test',
    x: X,
    y: Y,
    z: Z,
    plan: 0,
    people: new Set(),
    pop: 9,
    items: new Uint8Array(9),
    stash: null,
    party: 999,
    ball: null
  };
const gob = (dx, dz, w = 0, camp = CAMP) => {
  const e = crit.add('goblin', X + .5 + dx, Y + .02, Z + .5 + dz);
  return goblins.adopt(e, camp, w);
};
get('system:survival').on = true;
clear();
stand();
a.held = 'sword';
let g = gob(5, 0);
c.critter.get(g.e).yaw = g.m.yaw = Math.atan2(p.x - c.pos.get(g.e).x, p.z - c.pos.get(g.e).z);
g.notice = 0;
g.job = { k: 'stand', t: 9, there: true };
ticks(60);
ok(g.mode !== 'idle', 'somebody with a sword is an enemy');
clear();
CAMP.people.clear();
g = gob(5, 0);
const h = gob(-7, 3);
a.held = 'apple';
for (let i = 0; i < 80; i++) {
  stand();
  server.tick();
}
ok(g.mode === 'idle' && h.mode === 'idle', 'somebody with an apple is not');
get('system:players').give(s, 'apple', 4);
Object.assign(p, { x: c.pos.get(g.e).x - 1, z: c.pos.get(g.e).z });
cl.send('interact', { id: g.e });
ticks(2);
ok(relations.friend(g.e) === s && goblins.bonds.trust(g, s) >= 1, 'a gift makes a friend');
ticks(60);
cl.send('interact', { id: g.e });
ticks(2);
a.held = 'sword';
for (let i = 0; i < 60; i++) {
  stand();
  server.tick();
}
ok(h.mode === 'idle' && goblins.bonds.trust(h, s) >= 2, 'two make one welcome in the camp, sword or not');
{
  const q = c.pos.get(g.e);
  let d = 0;
  for (let i = 0; i < 200; i++) {
    stand(14, 14);
    server.tick();
  }
  d = Math.hypot(q.x - p.x, q.z - p.z);
  ok(d < 7, `the friend comes along (${d.toFixed(1)} away)`);
}
harm.hurt(h.e, 3, { from: p, by: s, kind: 'sword' });
ticks(2);
ok(!goblins.bonds.trust(h, s) && relations.of(h.e, s.e).from === 'group' && !goblins.bonds.peace(h, s),
  'one blow and the trust of the camp is gone');
ok(relations.of(g.e, s.e).feel === 'likes' && relations.friend(g.e) === s, 'but the one that likes you itself still does');
for (let i = 0; i < 100; i++) {
  stand(0, 2);
  server.tick();
}
ok(!['fight', 'alert'].includes(g.mode) && ['fight', 'alert'].includes(h.mode),
  `and stays out of it (${g.mode}), while the other one comes at you (${h.mode})`);
{
  clear();
  CAMP.people.clear();
  let n = 0,
    spared = 0;
  for (let i = 0; i < 12 && !spared; i++) {
    const o = gob(3, 0, CLUB);
    o.brave = .9;
    stand();
    goblins.rouse(o, s);
    ticks(20);
    harm.hurt(o.e, 17, { from: p, by: s, kind: 'sword' });
    server.tick();
    if (o.mode === 'yield') {
      n++;
      ok(!kind(c.goblin.get(o.e).weapon), 'beaten and alone it throws its weapon away and kneels');
      for (let t = 0; t < 180; t++) {
        stand(-3);
        server.tick();
      }
      if (relations.friend(o.e) === s) spared = 1;
    }
    clear();
    CAMP.people.clear();
  }
  ok(n && spared, 'spared, it is grateful');
}

{
  for (const [e] of [...c.loot]) get('entities').remove(e);
  const o = gob(2, 0),
    m = gob(4, 0);
  stand(-24, -24);
  m.m.hp = 8;
  let seen = false;
  for (let i = 0; i < 20 * 90 && !seen; i++) {
    stand(-24, -24);
    o.mode = m.mode = 'idle';
    for (const w of [o, m])
      if (w.job?.k === 'sleep') w.job = null;
    server.tick();
    if (o.job?.k === 'comfort') {
      for (let t = 0; t < 140; t++) {
        stand(-24, -24);
        server.tick();
      }
      seen = true;
    }
  }
  ok(seen && m.m.hp > 8, 'a hurt friend is comforted, which helps');
  clear();
  CAMP.people.clear();
}

{
  stand(-25, -25);
  c.abilities.get(s.e).fly = true;
  const L = [];
  for (let i = 0; i < 7; i++) {
    const o = gob(-6 + i * 2, -3, i % 2 ? SPEAR : CLUB);
    o.brave = 1;
    L.push(o);
  }
  const e = crit.add('troll', X + .5, Y + .02, Z + 9.5),
    t = trolls.adopt(e, { temper: 1 }),
    hp = t.m.hp;
  let topple = false,
    hurt = 0,
    trollMode = 0;
  for (let i = 0; i < 20 * 45; i++) {
    Object.assign(p, { x: X - 25, z: Z - 25, y: Y });
    server.tick();
    if (!trolls.all.has(e)) break;
    topple = topple || t.act === ACT.topple;
    trollMode = Math.max(trollMode, L.filter(o => o.mode === 'troll').length);
  }
  hurt = L.filter(o => !c.critter.has(o.e) || o.m.hp < 26).length;
  ok(trollMode >= 5, `armed goblins go for a hungry troll (${trollMode})`);
  ok(t.m.hp < hp - 15 || !trolls.all.has(e), `and hurt it (${hp - t.m.hp | 0})${topple ? ', it even fell' : ''}`);
  ok(hurt > 0, `which costs them something (${hurt} hurt)`);
  clear();
  CAMP.people.clear();
}

{
  const o = gob(0, 0);
  o.brave = 0;
  const e = crit.add('troll', X + .5, Y + .02, Z + 12.5);
  trolls.adopt(e, { temper: 1 });
  let far = 0;
  const q0 = {
    ...c.pos.get(o.e)
  };
  for (let i = 0; i < 20 * 6; i++) {
    server.tick();
    const q = c.pos.get(o.e);
    if (q) far = Math.max(far, Math.hypot(q.x - q0.x, q.z - q0.z));
  }
  ok(o.mode === 'troll' && !o.gang && far > 5, `alone it runs (${far.toFixed(0)} blocks)`);
}
end();
