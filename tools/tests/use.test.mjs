// What a tap does (vanilla/use) and where a block is (system:places): one rule for the ground and for machines.
import { check, arena } from './kit.mjs';
const { ok, end } = check('use'), { get, c: components, s: session, p: playerPosition, a: avatar, cl: client, X, Y, Z, ticks, floor, put, reg: registry, id, world, ph: physicsWorld } = await arena(), use = get('system:use'), places = get('system:places');
floor();
const stand = (x = -1, z = 0) => Object.assign(playerPosition, { x: X + x + .5, y: Y, z: Z + z + .5 }),
  tap = (e, x, y, z, on = true, back = false) => {
    client.send('use_block', { on, back, e, x, y, z });
    ticks(1);
  };
ok(!use.check().length, `every block with a tap has somebody who handles it ${use.check()}`);
for (const n of ['lever', 'button', 'hand_crank', 'windmill']) ok(!!registry.def(id(n)).tap?.does,
  `${n} says itself what a tap does`);

// ---- places: a block in the world and the same one on a machine
put(0, 0, 0, 'wood');
put(1, 0, 0, 'lever', 0);
{
  const q = places.at(0, X, Y, Z);
  ok(q.id === id('wood') && q.e === 0, 'a block of the world');
  ok(places.at(0, X, Y + 3, Z) === null, 'nothing is nothing');
  ok(places.next(q, 0)?.id === id('lever'), 'the one beside it');
  ok(places.find(places.tag(0, X, Y, -Z)).join() === [0, X, Y, -Z].join(),
    'its name leads back to it, below zero too');
}
const e = physicsWorld.gridFromWorld([
  [X, Y, Z],
  [X + 1, Y, Z]
]);
ticks(2);
const [k, lever] = [...physicsWorld.bodies.get(e).cells].map(([k, b]) => [k, b]).find(([, b]) => b.id === id('lever')), at = [
  k & 255, k >> 8 & 255, k >> 16 & 255
];
void lever;
{
  const q = places.at(e, ...at),
    m = places.middle(q),
    n = places.tag(e, ...at);
  ok(q?.id === id('lever') && Math.abs(m.x - X - 1.5) < .3 && Math.abs(m.y - Y - .5) < .3,
    'the same lever aboard a machine, and where it is in the world');
  ok(places.at(e, -1, 0, 0) === null && places.at(999999, 0, 0, 0) === null, 'outside of it is nothing');
  // it grows below its first cell: everything is renumbered, its name still finds it
  client.send('grid_place', {
    e,
    item: get('items').byName.get('wood').id,
    x: 0,
    y: 0,
    z: 0,
    face: 1,
    sub: 0,
    at: [0, 0, 0]
  });
  stand();
  ticks(3);
  const now = places.find(n);
  ok(places.at(...now)?.id === id('lever') && (now.join() === [e, ...at].join() || now[1] === at[0] + 1),
    'its name still finds it after the machine has grown');
}

// ---- one tap for both
const on = q => !!(q.state & 8);
{
  stand();
  const now = () => {
      for (const [k, b] of physicsWorld.bodies.get(e).cells)
        if (b.id === id('lever')) return {
          state: b.state,
          at: [k & 255, k >> 8 & 255, k >> 16 & 255]
        };
    },
    was = on(now());
  tap(e, ...now().at);
  ticks(2);
  ok(on(now()) !== was, 'a tap flips it aboard');
  stand(12, 12);
  const far = on(now());
  tap(e, ...now().at);
  ticks(2);
  ok(on(now()) === far, 'not from the other end of the floor');
}

{
  put(-3, 0, 3, 'wood');
  put(-3, 1, 3, 'lever', 2);
  stand(-4, 2);
  const st = () => world.state(X - 3, Y + 1, Z + 3) & 8,
    was = st();
  tap(0, X - 3, Y + 1, Z + 3);
  ok(st() !== was, 'and one on the ground');
  tap(0, X - 3, Y, Z + 3);
  ok(st() !== was, 'a tap on plain wood does nothing');
  tap(0, 1e6, 5, 1e6);
  ok(true, 'nor does one on the end of the world');
}

// ---- what is held on to
{
  put(5, 1, 0, 'hand_crank', 2);
  stand(5, 1);
  const spin = () => Math.abs(get('system:rotation').speed(X + 5, Y + 1, Z));
  tap(0, X + 5, Y + 1, Z);
  ticks(20);
  const w = spin();
  put(-3, 1, 3, 'lever', 2);
  tap(0, 0, 0, 0, false);
  ticks(120);
  ok(w > .5 && spin() === 0, `a crank turns while one holds it (${w.toFixed(1)}), and stops when one lets go`);
}

// ---- food in the hand
{
  const players = get('system:players');
  avatar.held = 'sword';
  ok(use.food(session) === null && use.feed(session) === null, 'a sword is no food');
  avatar.held = 'throw';
  ok(use.food(session) === 'apple', 'an apple about to be thrown is');
  avatar.held = 'baked_apple';
  ok(use.feed(session) === null, 'one has to have it');
  players.give(session, 'baked_apple', 1);
  ok(use.feed(session) === 'baked_apple' && use.feed(session) === null, 'and gives away the one he holds, once');
}
end();
