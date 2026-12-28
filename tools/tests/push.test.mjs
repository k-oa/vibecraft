// One way to throw something about (vanilla/push): the same blast, pop or blow moves players, animals, machines and loose things, each by its weight.
import { check, arena } from './kit.mjs';
const { ok, end } = check('push'), { get, c: components, s: session, p: playerPosition, X, Y, Z, ticks, floor, cl: client, ents: entities, ph: physicsWorld, id, status } = await arena(), push = get('system:push'), crit = get('system:critters');
floor();
Object.assign(playerPosition, { x: X + .5, y: Y, z: Z + .5 });
const vel = e => ({
    ...components.vel.get(e)
  }),
  put = (name, x, z) => {
    const e = crit.add(name, X + x + .5, Y, Z + z + .5);
    crit.all.get(e).own = true;
    Object.assign(components.vel.get(e), { x: 0, y: 0, z: 0 });
    return e;
  },
  sent = () => client.of('correct').filter(m => !m.set).length;
const clear = () => {
  for (const [e] of [...components.prefab])
    if (components.pos.get(e) && !components.anchor.has(e)) entities.remove(e);
};

{
  const n = sent();
  ok(push.push(session.e, { x: 3, y: 2, z: 0 }) && sent() === n + 1 && client.of('correct').at(-1).vx === 3, 'a player is told of his push');
}

{
  const e = put('sheep', 3, 0);
  push.push(e, { x: 3, y: 2, z: 0 });
  const v = vel(e);
  ok(v.x === 3 && v.y === 2, 'a sheep goes that way');
  push.push(e, { x: 0, y: 5, z: 4 }, { knock: 4 });
  ok(vel(e).x === 0 && vel(e).z === 4 && vel(e).y === 5, 'a blow knocks it off its way');
  push.push(e, { x: 1, y: 0, z: 0 }, { stun: .5 });
  ok(status.left(e, 'stunned') >= .5, 'and may leave it without a will for a moment');
  const t = put('troll', 6, 0);
  ok(!push.push(t, { x: 9, y: 4, z: 0 }) && vel(t).x === 0, 'what throws a sheep does not move a troll');
  ok(push.push(t, { x: 28, y: 0, z: 0 }) && vel(t).x === 2, 'fourteen times its weight: a fourteenth of the push');
  clear();
}

{
  const a = entities.spawn('pebble', { x: X + 2, y: Y + 1, z: Z }, {
      vel: { x: 0, y: 0, z: 0 }
    }),
    arrow = entities.spawn('arrow', { x: X + 2, y: Y + 1, z: Z + 1 }, {
      vel: { x: 0, y: 0, z: 0 }
    });
  components.stuck.set(arrow, {});
  ok(push.push(a, { x: 2, y: 0, z: 0 }) && vel(a).x === 2, 'a pebble flies');
  ok(!push.push(arrow, { x: 2, y: 0, z: 0 }), 'an arrow that sticks in a wall does not');
  clear();
}

// ---- one blast, everybody
{
  const sheep = put('sheep', 3, 0),
    pebble = entities.spawn('pebble', { x: X + .5, y: Y + .5, z: Z + 3.5 }, {
      vel: { x: 0, y: 0, z: 0 }
    });
  const g = get('world');
  g.set(X - 3, Y, Z, id('wood'));
  const m = physicsWorld.gridFromWorld([
    [X - 3, Y, Z]
  ]);
  ticks(3);
  const n = sent(),
    h = crit.all.get(sheep).hp,
    was = physicsWorld.bodies.get(m).body.linvel().y;
  push.wave(q => ({ x: 0, y: 6, z: 0 }), { skip: pebble });
  ok(sent() === n + 1 && vel(sheep).y === 6 && physicsWorld.bodies.get(m).body.linvel().y > was + 5 && vel(pebble).y < 6,
    'a wave reaches player, animal and machine, not whom it skips');
  ok(crit.all.get(sheep).hp === h, 'a push alone hurts nobody');
  clear();
}
end();
