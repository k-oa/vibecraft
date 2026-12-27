// Relations (vanilla/relations): who hunts, hates, fears and likes whom, on three levels. Foxes, tribes and the like do not exist in the game yet: here they are test data, to see that the table can say them.
import { check, arena, fakeClient } from './kit.mjs';
const patch = res => {
  const R = res.relations.kinds;
  res.relations = {
    ...res.relations,
    kinds: {
      ...R,
      raptor: { is: ['predator'], hunts: ['small'], likes: ['raptor'] },
      sheep: { fears: ['predator'], likes: ['player'] },
      chicken: {
        fears: ['predator', 'troll']
      },
      rabbit: { hunts: ['goblin'], hates: ['small'] }
    }
  };
};
const { ok, end } = check('relations'), { server, get, c: components, s: session, p: playerPosition, X, Y, Z, ticks, floor, ents: entities, status } = await arena({ patch }), rel = get('system:relations'), crit = get('system:critters'), trolls = get('system:trolls'), mimes = get(
  'system:mimes'), harm = get('system:harm'), survival = get('system:survival'), sessions = get('sessions');
floor();
const put = (name, x = 0, z = 0) => {
    const e = crit.add(name, X + x + .5, Y, Z + z + .5);
    ticks(1);
    return e;
  },
  clear = () => {
    for (const e of [...crit.all.keys()]) entities.remove(e);
  },
  F = (x, y) => rel.feels(x, y),
  stay = (x = 0, z = 0) => Object.assign(playerPosition, { x: X + x + .5, y: Y, z: Z + z + .5 });
stay(12, 12);

// ---- what is born with them: the table
{
  const [g, m, h, f, sh, ch, r] = ['goblin', 'mime', 'succubus', 'raptor', 'sheep', 'chicken', 'rabbit'].map((n,
    i) => put(n, i - 3));
  const t = put('troll', 5, 5),
    D = components.troll.get(t);
  ok(F(g, session.e) === 'hates' && F(g, m) === null && F(m, session.e) === null,
    'goblins hate players and do not mind mimes, mimes mind nobody');
  ok(F(h, g) === 'hunts' && F(h, m) === 'hunts' && F(h, session.e) === 'hunts' && F(h, sh) === null,
    'a succubus hunts whoever is a person');
  D.temper = 0;
  ok(F(t, session.e) === null && F(g, t) === null, 'a peaceful troll hunts nobody and nobody fears it');
  D.temper = 1;
  ok(F(t, session.e) === 'hunts' && F(t, g) === 'hunts' && F(t, sh) === 'hunts' && F(g, t) === 'fears',
    'a hungry one hunts players and all that is small, and goblins fear it');
  status.apply(t, 'soothed');
  ok(F(t, g) === null, 'not while it hears the mermaids');
  ok(F(f, ch) === 'hunts' && F(ch, f) === 'fears' && F(sh, f) === 'fears',
    'foxes hunt chickens, chickens fear foxes: one direction each');
  ok(F(r, g) === 'hunts' && F(r, ch) === 'hates', 'a name says more than a word');
  const l = [...rel.all(h, 'hunts')];
  ok(l.length === 3 && l[0].s === session && l.slice(1).every(q => q.m), `everybody she wants: ${l.length}`);
  clear();
}

// ---- the three levels
{
  const g = put('goblin', 0, 0),
    h = put('goblin', 2, 0),
    o = put('goblin', 4, 0);
  rel.join(g, 'camp:a');
  rel.join(h, 'camp:a');
  rel.join(o, 'camp:b');
  const f = e => {
    const r = rel.of(e, session.e);
    return `${r.feel} ${r.from}`;
  };
  ok(f(g) === 'hates kind', 'all goblins hate players');
  rel.like('camp:a', session.e);
  ok(f(g) === 'hates kind', 'one gift is not enough for a camp');
  rel.like('camp:a', session.e);
  ok(f(g) === 'likes group' && f(h) === 'likes group' && f(o) === 'hates kind',
    'two are: this camp likes him, the other does not');
  rel.turn('camp:a', session.e, 'hates', 60);
  ok(f(h) === 'hates group' && rel.points('camp:a', session.e) === -1, 'he hits one: the camp hates him');
  rel.like(g, session.e);
  ok(f(g) === 'likes self' && f(h) === 'hates group', 'this one goblin likes him all the same');
  rel.turn('camp:a', 'camp:b', 'hates');
  ok(F(g, o) === 'hates' && F(o, g) === 'likes' && F(g, h) === 'likes',
    'one tribe hates another, which knows nothing of it');
  rel.turn(g, 'mime', 'fears');
  const m = put('mime', 6, 0);
  ok(F(g, m) === 'fears' && F(h, m) === null, 'one is afraid of all mimes');
  ticks(20 * 61);
  ok(rel.points('camp:a', session.e) === 0, 'after a minute the camp has forgotten it');
  let said = '';
  try {
    rel.turn(g, session.e, 'envies');
  } catch (x) {
    said = x.message;
  }
  ok(/envies/.test(said), 'an unknown feeling is an error');
  clear();
  rel.forget('camp:a', 'camp:b');
  rel.forget('camp:a', session.e);
}

// ---- players are known by their name
{
  const g = put('goblin', 0, 0),
    t = put('troll', -8, -8),
    z = trolls.all.get(t);
  trolls.temper(z, 2);
  rel.like(g, session.e);
  const B = fakeClient(server, 'Olha', 160);
  ticks(5);
  const o = [...sessions].find(q => q.name === 'Olha');
  ok(o && F(g, o.e) === 'hates', 'somebody else is not his friend');
  rel.like(g, o.e, 3);
  rel.like(t, o.e);
  ok(rel.friend(g) === o, 'it follows the one it likes best');
  B.ep.close();
  ticks(5);
  ok(![...sessions].includes(o) && rel.friend(g) === session, 'he leaves');
  fakeClient(server, 'Olha', 160);
  ticks(5);
  const o2 = [...sessions].find(q => q.name === 'Olha');
  ok(o2 && o2 !== o && F(g, o2.e) === 'likes' && rel.friend(g) === o2, 'and is still a friend when he comes back');
  Object.assign(components.pos.get(o2.e), { x: X - 3, y: Y, z: Z - 3 });
  for (let i = 0; i < 80; i++) {
    Object.assign(components.pos.get(o2.e), { x: X - 3, y: Y, z: Z - 3 });
    ticks(1);
  }
  ok(z.friend === o2, 'the troll knows him again');
  fakeClient(server, 'Olha', 160);
  ticks(5);
  const o3 = [...sessions].find(q => q.name === 'Olha' && q !== o2);
  ok(o3 && F(g, o3.e) === 'hates', 'a second one of the same name is somebody else');
  clear();
}

// ---- in the game: a mime you have made a friend of keeps out of it when you hit another one
{
  survival.on = true;
  status.clear(session.e, 'safe');
  const x = put('mime', 0, 0),
    y = put('mime', 3, 0);
  stay(0, 3);
  for (let i = 0; i < 3; i++) {
    get('events').emit('critterPet', x, session);
    for (let k = 0; k < 40; k++) {
      stay(0, 3);
      ticks(1);
    }
  }
  const g = mimes.all.get(x),
    h = mimes.all.get(y);
  ok(g.mode === 'friend', 'a friend');
  for (let i = 0; i < 2; i++) {
    harm.hurt(y, 2, { by: session, from: playerPosition, kind: 'sword' });
    ticks(1);
  }
  ok(h.mode === 'cross' && g.mode !== 'cross' && rel.feels(x, session.e) === 'likes',
    'you hit another one: it is cross, your friend is not');
  session.v.hp = 10;
  clear();
}
end();
