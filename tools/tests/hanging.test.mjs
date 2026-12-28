// Torches, plants and vines stay on what they hang on, whatever way it becomes a machine and back (node tools/tests/hanging.test.mjs)
import { arena, check } from './kit.mjs';
import { key, kx, ky, kz, N6 } from '../../vanilla/physics/cells.js';
const { ok, end } = check('hanging');
const {
  get,
  cl: client,
  c: components,
  world,
  reg: registry,
  id,
  ticks,
  s: session,
  p: playerPosition,
  a: avatar,
  X,
  Y,
  Z,
  st,
  ph: physicsWorld,
  floor,
} = await arena({ structure: true });
const byName = get('items').byName;
const b = (x, y, z, n, q = 0) => world.set(X + x, Y + y, Z + z, n ? id(n) : 0, q),
  grids = () => [...physicsWorld.bodies.keys()].filter(e => physicsWorld.bodies.get(e).kind === 'grid');
const clear = () => floor({
  h: 14,
  at: [-6, -6],
  wait: 20
});
const inWorld = () => {
    const o = {};
    for (let x = -12; x < 13; x++)
      for (let y = 0; y < 14; y++)
        for (let z = -12; z < 13; z++) {
          const v = world.id(X + x, Y + y, Z + z);
          if (v) {
            const n = registry.def(v).name;
            o[n] = (o[n] || 0) + 1;
          }
        }
    return o;
  },
  on = e => {
    const o = {};
    for (const q of physicsWorld.bodies.get(e).cells.values()) {
      const n = registry.def(q.id).name;
      o[n] = (o[n] || 0) + 1;
    }
    return o;
  };
const has = o => o.torch_orange === 5 && o.poppy === 1 && o.tall_grass === 1 && o.vine === 2 && o.cobweb === 1,
  wrench = (x, y, z) => {
    get('actions').get('assemble')(session, {
      hit: { x: X + x, y: Y + y, z: Z + z }
    });
    ticks(3);
  };
/** a house on a post: a deck with torches on all sides and on top, flowers, vines under it, a cobweb */
const house = () => {
  b(0, 0, 0, 'stone');
  b(0, 1, 0, 'stone');
  b(0, 2, 0, 'stone');
  for (let x = -1; x < 2; x++)
    for (let z = -1; z < 2; z++) b(x, 3, z, 'oak_planks');
  b(0, 4, 0, 'torch_orange', 0);
  for (const [x, z, f] of [
      [2, 0, 1],
      [-2, 0, 0],
      [0, 2, 3],
      [0, -2, 2]
    ]) {
    for (let q = 1; q < 5; q++) {
      b(x, 3, z, 'torch_orange', q);
      if (get('system:attachments').supported(X + x, Y + 3, Z + z, q)) break;
    }
  }
  b(1, 4, 1, 'poppy');
  b(-1, 4, 1, 'tall_grass');
  b(1, 2, 1, 'vine');
  b(1, 1, 1, 'vine');
  b(-1, 4, -1, 'cobweb');
};
{
  clear();
  st.enabled = false;
  house();
  ticks(10);
  ok(has(inWorld()), 'a deck with torches, flowers, grass, vines and a cobweb');
  wrench(0, 3, 0);
  const e = grids()[0];
  ok(grids().length === 1 && has(on(e)) && !inWorld().torch_orange && !inWorld().poppy,
    'the wrench takes all of it');
  st.enabled = true;
  ticks(80);
  ok(physicsWorld.bodies.has(e) && has(on(e)), 'nothing comes off by itself');
  st.enabled = false;
  get('actions').get('assemble')(session, {
    grid: { e }
  });
  ticks(20);
  ok(!grids().length && has(inWorld()), 'and puts all of it back ' + JSON.stringify(inWorld()));
}

{
  clear();
  st.enabled = false;
  house();
  ticks(5);
  st.enabled = true;
  b(0, 2, 0, null);
  ticks(3);
  const l = grids();
  ok(l.length === 1 && has(on(l[0])), 'what falls keeps them');
  ticks(200);
  ok(physicsWorld.bodies.has(l[0]) && has(on(l[0])), 'also after it has landed');
}

{
  clear();
  b(0, 0, 0, 'stone');
  b(0, 1, 0, 'oak_planks');
  b(0, 2, 0, 'torch_orange');
  ticks(3);
  b(0, 0, 0, null);
  ticks(4);
  const l = grids();
  ok(l.length === 1 && on(l[0]).torch_orange === 1, 'a single block with a torch keeps it');
}

{
  clear();
  st.enabled = false;
  for (let x = 0; x < 3; x++) b(x, 0, 0, 'oak_planks');
  wrench(0, 0, 0);
  const e = grids()[0],
    put = (n, x, y, z, face) => {
      client.send('grid_place', {
        e,
        item: byName.get(n).id,
        x,
        y,
        z,
        face,
        sub: 0,
        at: [0, 0, 0]
      });
      ticks(2);
    };
  Object.assign(playerPosition, { x: X, y: Y, z: Z - 2.5 });
  put('poppy', 1, 0, 0, 2);
  ok(on(e).poppy === 1, 'flowers can be planted on a machine');
  put('poppy', 1, 0, 0, 4);
  ok(on(e).poppy === 1, 'not on its sides');
  put('stone', 1, 1, 0, 2);
  ok(!on(e).poppy && on(e).stone === 1, 'a block takes the place of one');
  put('poppy', 0, 0, 0, 2);
  const q = [...physicsWorld.bodies.get(e).cells].find(([, v]) => v.id === id('poppy'))[0];
  client.send('grid_break', { e, x: kx(q), y: ky(q) - 1, z: kz(q), sub: 0 });
  ticks(3);
  ok(grids().every(g => !on(g).poppy), 'and it goes with what it stands on');
}

{
  clear();
  st.enabled = false;
  for (let x = 0; x < 2; x++) b(x, 1, 0, 'oak_planks');
  b(0, 0, 0, 'vine');
  for (let x = -1; x < 2; x++) b(x, 0, 1, 'stone');
  wrench(0, 1, 0);
  ok(!on(grids()[0]).stone && on(grids()[0]).vine === 1, 'a vine does not drag the wall beside it along');
}
end();
