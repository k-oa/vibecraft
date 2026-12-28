// Chemistry is one system (node tools/tests/chemistry.test.mjs): fire, water, electricity and weight act on blocks of the world, on blocks of machines
// and logs, on things and on creatures by what they are made of. The second half adds things the game does not have (a door, an electric eel,
// a rubber suit) as data only, and expects them to behave.
import { check, testServer, fakeClient } from './kit.mjs';
import { makeLiq, cellLiquid } from '../../shared/world/coords.js';
import { CLUB, PAN, BARE, LIT, kind } from '../../vanilla/goblins/shared.js';
import { stateCells, unpack } from '../../vanilla/physics/cells.js';
const { ok, end } = check('chemistry');
// ---- what does not exist yet: only JSON
const patch = res => {
  const nextId = Math.max(...res.blocks.blocks.map(block => block.id)) + 1;
  res.blocks = {
    ...res.blocks,
    blocks: [...res.blocks.blocks, {
      id: nextId,
      name: 'door',
      material: 'wood',
      shape: 'slab',
      textures: { all: 'wood_side' }
    }, {
      id: nextId + 1,
      name: 'rubber_block',
      material: 'rubber',
      textures: { all: 'iron' }
    }]
  };
  res.critters = {
    ...res.critters,
    kinds: [...res.critters.kinds, {
      ...res.critters.kinds.find(k => k.name === 'fish'),
      name: 'eel',
      label: 'Electric eel',
      hp: 20,
      props: {
        electric: { every: 2, reach: 5 }
      }
    }]
  };
  res.appearance = {
    ...res.appearance,
    outfits: [...res.appearance.outfits, {
      id: 'rubber',
      label: 'Rubber suit',
      colors: [0, 0],
      material: 'rubber'
    }]
  };
  res.entities = {
    ...res.entities,
    prefabs: {
      ...res.entities.prefabs,
      sausage: {
        material: 'meat',
        components: {
          phys: { radius: .1, gravity: 16, bounce: .1, friction: .4 }
        }
      },
      plank: {
        material: 'wood',
        components: {
          phys: { radius: .1, gravity: 16, bounce: .1, friction: .4 }
        }
      },
      nail: {
        material: 'metal',
        components: {
          phys: { radius: .1, gravity: 16, bounce: .1, friction: .4 }
        }
      }
    }
  };
};
const { server, res } = await testServer({ patch }), k = server.container, get = n => k.get(n), cl = fakeClient(server), c = get('ecs').c, status = get(
  'system:status'), world = get('world'), reg = get('registry'), id = n => reg.id(n), ticks = n => {
  for (let i = 0; i < n; i++) server.tick();
};
ticks(40);
const s = [...get('sessions')][0],
  p = c.pos.get(s.e),
  X = Math.round(p.x),
  Z = Math.round(p.z),
  Y = 150,
  crit = get('system:critters'),
  survival = get('system:survival'),
  goblins = get('system:goblins'),
  fire = get('system:fire'),
  shock = get('system:shock'),
  M = get('system:matter'),
  chem = get('system:chemistry'),
  physicsWorld = get('system:physicsWorld'),
  ents = get('entities'),
  weather = get('system:weather');
get('system:structure').enabled = false;
weather.set('clear', true);
get('commands').run(s, 'weather hold');
survival.on = false;
s.op = true;
{
  const nat = world.isNatural.bind(world);
  world.isNatural = (x, y, z) => y === Y - 1 || nat(x, y, z);
} // the test floor holds what stands on it
const R = 16,
  floor = () => {
    for (const [e] of [...c.prefab])
      if (c.pos.get(e) && !c.anchor.has(e) && !c.owner.has(e)) ents.remove(e);
    for (let i = -R; i <= R; i++)
      for (let j = -R; j <= R; j++) {
        world.setCell(X + i, Y - 1, Z + j, id('stone'), 0, 0);
        for (let y = 0; y < 8; y++) world.setCell(X + i, Y + y, Z + j, 0, 0, 0);
      }
    for (const e of [s.e]) {
      M.setWet(e, 0);
      fire.putOut(e);
    }
    ticks(1);
  };
const stand = (dx = -12, dz = -12) => Object.assign(p, { x: X + dx + .5, y: Y, z: Z + dz + .5 }),
  water = (x, y, z) => world.setLiquid(X + x, Y + y, Z + z, makeLiq(get('liquids').id('water'), 240)),
  set = (x, y, z, b, st = 0) => world.set(X + x, Y + y, Z + z, b ? id(b) : 0, st),
  at = (x, y, z) => world.id(X + x, Y + y, Z + z);
const put = (n, x, z, y = .02) => {
    const e = crit.add(n, X + x + .5, Y + y, Z + z + .5, 0),
      m = crit.all.get(e);
    m.t = 99;
    m.think = 1e9;
    return e;
  },
  goblin = (w, x, z) => {
    const e = put('goblin', x, z);
    goblins.adopt(e, null, w);
    return e;
  },
  hold = (e, x, z, y = 0) => {
    if (c.pos.has(e)) {
      Object.assign(c.pos.get(e), { x: X + x + .5, y: Y + y, z: Z + z + .5 });
      Object.assign(c.vel.get(e), { x: 0, y: 0, z: 0 });
    }
  };
/** a machine of blocks, resting on the floor */
const machine = (list, y = 0) => {
  for (const [x, h, z, b] of list) set(x, y + h, z, b);
  const e = physicsWorld.gridFromWorld(list.map(([x, h, z]) => [X + x, Y + y + h, Z + z]));
  ticks(3);
  return e;
};
const on = (e, name) => (stateCells(c.gridState.get(e), name) || []).length,
  cells = e => c.grid.has(e) ? unpack(c.grid.get(e).cells) : new Map(),
  hp = e => crit.all.get(e)?.hp ?? 0,
  until = (f, n) => {
    for (let i = 0; i < n; i++) {
      if (f()) return i + 1;
      server.tick();
    }
    return f() ? n : 0;
  };

// ---- everything is made of something
{
  const no = [...reg.defs].filter(d => d && d.id && !d.material).map(d => d.name);
  ok(!no.length, 'every block names a material ' + no.join(' '));
}
stand();
// ---- fire: a machine burns, and everything near it knows
{
  floor();
  const e = machine([
    [0, 0, 0, 'wood'],
    [1, 0, 0, 'wood'],
    [2, 0, 0, 'wood'],
    [3, 0, 0, 'wood']
  ]);
  set(0, 0, 1, 'ice');
  set(1, 0, -1, 'oak_planks');
  set(2, 0, -1, 'oak_planks');
  const a = ents.spawn('apple', { x: X + 1.5, y: Y + 1.2, z: Z + .5 });
  let cooked = false,
    melted = false,
    wall = false;
  fire.light(chem.gridAt(M.grids.block(e, 0)), 1);
  ok(M.grids.get(e, 'fire', 0), 'a block of a machine is set on fire');
  for (let i = 0; i < 20 * 25; i++) {
    for (const q of cells(e).keys()) fire.igniteBlock(e, q, 1);
    server.tick();
    cooked ||= c.cooked.has(a);
    melted ||= at(0, 0, 1) !== id('ice');
    wall ||= fire.isBurning(X + 1, Y, Z - 1) || fire.isBurning(X + 2, Y, Z - 1);
    if (cooked && melted && wall) break;
  }
  ok(cooked, 'it cooks the apple that lies on it');
  ok(melted, 'it melts ice in the world');
  ok(wall, 'it sets a wooden wall in the world on fire');
  {
    floor();
    const b = machine([
      [0, 0, 0, 'wood'],
      [1, 0, 0, 'wood']
    ]);
    set(0, 0, 1, 'tnt');
    fire.igniteBlock(b, 0);
    ok(until(() => at(0, 0, 1) !== id('tnt'), 120), 'it sets off TNT in the world');
  }
}

{
  floor();
  set(0, 0, 0, 'wood');
  const e = machine([
    [1, 0, 0, 'wood'],
    [2, 0, 0, 'ice'],
    [3, 0, 0, 'wood']
  ]);
  fire.igniteAny(X, Y, Z, 1);
  const t = until(() => {
    fire.igniteAny(X, Y, Z, 1);
    if (!at(0, 0, 0)) set(0, 0, 0, 'wood');
    return on(e, 'fire');
  }, 400);
  ok(t, `a burning block sets a machine next to it on fire (${(t / 20).toFixed(1)} s)`);
  const m = until(() => ![...cells(e).values()].some(b => b.id === id('ice')) || !c.grid.has(e), 400);
  ok(m, 'and its fire melts the ice aboard');
}

{
  floor();
  set(0, 0, 0, 'magma');
  const e = machine([
    [1, 0, 0, 'wood'],
    [2, 0, 0, 'iron']
  ]);
  ok(until(() => on(e, 'fire'), 300), 'a machine catches fire on magma');
  set(5, 0, 5, 'magma');
  ticks(2);
  set(6, 0, 5, 'oak_planks');
  set(5, 1, 5, 'snow');
  ok(until(() => fire.isBurning(X + 6, Y, Z + 5) || !at(6, 0, 5), 80), 'planks put next to magma burn');
  ok(until(() => at(5, 1, 5) !== id('snow') && cellLiquid(world.cell(X + 5, Y + 1, Z + 5)) || !at(5, 1, 5), 120),
    'snow on it melts');
}

{
  floor();
  const st = get('system:structure');
  st.enabled = true;
  for (let y = 0; y < 6; y++) set(0, y, 0, 'wood');
  ticks(3);
  fire.igniteAny(X, Y + 4, Z, 1);
  ok(fire.isBurning(X, Y + 4, Z), 'a burning trunk');
  set(0, 0, 0, 0);
  ticks(3);
  const e = [...c.grid.keys()].pop();
  ok(e && on(e, 'fire') >= 1, 'goes on burning when it falls');
  st.enabled = false;
}

{
  floor();
  const e = machine([
    [0, 0, 0, 'wood'],
    [1, 0, 0, 'wood']
  ]);
  fire.igniteBlock(e, 0);
  ticks(2);
  for (let x = -1; x < 3; x++)
    for (let z = -1; z < 2; z++) water(x, 0, z);
  ok(until(() => !on(e, 'fire'), 60), 'water puts a machine out');
}

{
  floor();
  weather.set('rain', true);
  ticks(20 * 13);
  weather.state.v.fall = .9;
  const e = machine([
      [0, 0, 0, 'wood']
    ]),
    g = goblin(CLUB | LIT, 4, 4);
  M.setWet(s.e, 0);
  ok(!fire.igniteBlock(e, 0), 'in the rain a machine does not catch fire');
  set(8, 0, 8, 'wood');
  ok(!fire.igniteBody(g), 'nor does a goblin');
  for (let i = 0; i < 20 * 9; i++) {
    weather.state.v.fall = .9;
    hold(g, 4, 4);
    server.tick();
  }
  ok(M.wet(g) > 40 && c.wet.get(g)?.v > 40, `it gets wet like everybody (${Math.round(M.wet(g))} %)`);
  ok(!(c.goblin.get(g).weapon & LIT), 'and its burning club goes out');
  const a = c.wet.get(s.e).v;
  ok(Math.abs(a - c.wet.get(g).v) <= 24, `as wet as the player next to it (${a} %)`);
  weather.set('clear', true);
  ticks(20 * 13);
}
// ---- things
{
  floor();
  set(0, 0, 0, 'wood');
  fire.igniteAny(X, Y, Z, 1);
  const e = ents.spawn('plank', { x: X + 1.25, y: Y + .2, z: Z + .5 }),
    n = ents.spawn('nail', { x: X + 1.25, y: Y + .2, z: Z + .4 }),
    g = ents.spawn('sausage', { x: X + 1.25, y: Y + .2, z: Z + .6 });
  const t = until(() => c.burning.has(e), 60);
  ok(t, 'a plank that lies next to a fire catches it');
  ok(!c.burning.has(n), 'a nail does not');
  ok(until(() => c.cooked.has(g), 60), 'a sausage is cooked');
  set(0, 0, 0, 0);
  ok(until(() => !c.prefab.has(e), 20 * 20), 'the plank burns to nothing');
  ok(c.prefab.has(n), 'the nail is still there');
}

{
  floor();
  const a = goblin(BARE, 0, 0),
    b = goblin(BARE, 0, 0);
  fire.igniteBody(a);
  ok(c.burning.has(a), 'a goblin on fire');
  ok(until(() => {
    hold(a, 0, 0);
    hold(b, .7, 0);
    if (!c.burning.has(a)) fire.igniteBody(a);
    return c.burning.has(b) || !c.pos.has(a);
  }, 120) && c.burning.has(b), 'sets fire to the one it bumps into');
}

{
  floor();
  survival.on = true;
  Object.assign(s.v, { hp: 10, out: 0 });
  status.clear(s.e, 'safe');
  const e = goblin(BARE, 0, 0);
  fire.igniteBody(e);
  const t = until(() => {
    hold(e, 0, 0);
    stand(.7, 0);
    status.clear(s.e, 'safe');
    if (!c.burning.has(e)) fire.igniteBody(e);
    return c.burning.has(s.e);
  }, 120);
  ok(t && until(() => s.v.hp < 10, 40), 'and to the player, who is hurt by it');
  survival.on = false;
  stand();
}
// ---- electricity
{
  floor();
  const e = machine([
    [0, 0, 0, 'iron'],
    [1, 0, 0, 'iron'],
    [2, 0, 0, 'iron'],
    [3, 0, 0, 'wood'],
    [4, 0, 0, 'iron']
  ]);
  set(-1, 0, 0, 'iron');
  set(-2, 0, 0, 'iron');
  set(0, 0, 1, 'tnt');
  const g = goblin(PAN, 2, 0),
    h0 = hp(g),
    far = goblin(BARE, 4, 0);
  let n = 0,
    felt = false,
    farFelt = false;
  hold(g, 2, 0, 1.02);
  shock.shock(X - 2, Y, Z);
  for (let i = 0; i < 24; i++) {
    hold(g, 2, 0, 1.02);
    hold(far, 4, 0, 1.02);
    server.tick();
    n = Math.max(n, on(e, 'charge'));
    felt ||= shock.resting(g) > 0;
    farFelt ||= shock.resting(far) > 0;
  }
  ok(n === 3,
    `a shock in the world runs through a machine that touches it, up to its wooden part (${n} of 4 iron blocks live)`
    );
  ok(felt && hp(g) < h0 && !kind(c.goblin.get(g).weapon), 'whoever stands on it is shocked and drops the pan');
  ok(!farFelt, 'whoever stands behind the wood is not');
  ok(at(0, 0, 1) !== id('tnt'), 'TNT that touches it goes off');
  ok(until(() => !on(e, 'charge'), 80), 'then it is dead again');
}

{
  floor();
  set(0, 0, 0, 'iron');
  set(2, 0, 0, 'iron');
  const e = machine([
    [4, 0, 0, 'iron']
  ]);
  shock.discharge(X + 4.5, Y + 1.05, Z + .5, { e, k: 0 }, s, s.e);
  ticks(4);
  ok(on(e, 'charge') === 1, 'the shock item works on a machine');
  ok(cl.of('zap').length > 0, 'and everybody sees it');
  ticks(60);
  const g = put('trike', 1, 0);
  let both = false;
  shock.shock(X, Y, Z);
  for (let i = 0; i < 30; i++) {
    hold(g, 1, 0);
    c.pos.get(g).x = X + 1.5;
    server.tick();
    both ||= shock.isCharged(X + 2, Y, Z);
  }
  ok(both, 'a three-horn between two iron blocks joins them');
  const w0 = shock.resting(g);
  ticks(20 * 12);
  ok(!shock.isCharged(X, Y, Z) && !shock.isCharged(X + 2, Y, Z) && w0 >= 0,
    'and the current does not go round for ever');
}

{
  floor();
  for (let x = 0; x < 5; x++) water(x, 0, 0);
  for (let x = -1; x < 6; x++) {
    set(x, 0, -1, 'stone');
    set(x, 0, 1, 'stone');
  }
  set(-1, 0, 0, 'stone');
  set(5, 0, 0, 'stone');
  const e = machine([
    [2, 0, 0, 'iron']
  ], 1);
  shock.shock(X, Y, Z);
  ok(until(() => on(e, 'charge'), 40), 'water carries it into a machine that floats or stands in it');
}

{
  floor();
  const dry = ents.spawn('plank', { x: X + .5, y: Y + 1.2, z: Z + .5 }),
    wet = ents.spawn('plank', { x: X + 3.5, y: Y + 1.2, z: Z + .5 });
  set(0, 0, 0, 'iron');
  set(3, 0, 0, 'iron');
  M.setWet(wet, 100);
  ticks(12);
  shock.shock(X, Y, Z);
  shock.shock(X + 3, Y, Z);
  let a = false,
    b = false;
  for (let i = 0; i < 12; i++) {
    server.tick();
    a ||= c.charged.has(dry);
    b ||= c.charged.has(wet);
  }
  ok(!a && b, 'dry wood does not conduct, wet wood does');
}
// ---- wood floats, stone sinks: single blocks, arrows, dropped things
{
  floor();
  const st = get('system:structure');
  for (let x = -5; x <= 5; x++)
    for (let z = -5; z <= 5; z++)
      for (let y = 0; y < 4; y++)
        if (Math.max(Math.abs(x), Math.abs(z)) === 5) set(x, y, z, 'stone');
        else water(x, y, z);
  ticks(5);
  st.enabled = true;
  const n = c.grid.size;
  set(0, 6, 0, 'wood');
  set(3, 6, 0, 'stone');
  set(-3, 6, 0, 'door');
  ticks(20 * 6);
  st.enabled = false;
  const up = [...c.grid.keys()].map(e => ({ n: reg.def([...cells(e).values()][0].id).name, y: c.pos.get(e).y - Y }));
  ok(c.grid.size === n + 2 && up.every(q => q.y > 2.8 && q.y < 4),
    `a log and a door dropped into water float (${up.map(q => q.n + ' ' + q.y.toFixed(2)).join(', ')})`);
  ok(at(3, 0, 0) === id('stone'), 'a stone goes to the bottom');
  const a = ents.spawn('arrow', { x: X + 2.5, y: Y + 3.5, z: Z + 2.5 }),
    q = ents.spawn('pebble', { x: X - 2.5, y: Y + 3.5, z: Z + 2.5 }),
    t = ents.spawn('goblin_loot', { x: X + 2.5, y: Y + 1, z: Z - 2.5 }, {
      matter: {
        props: get('materials').props({ material: 'wood' })
      },
      components: {
        loot: { k: CLUB }
      }
    });
  ticks(50);
  ok(c.pos.get(a)?.y > Y + 3.2 && c.pos.get(t).y > Y + 3.2,
    `so do arrows and clubs (${(c.pos.get(a)?.y - Y).toFixed(1)}, ${(c.pos.get(t).y - Y).toFixed(1)})`);
  ok(!c.pos.has(q) || c.pos.get(q).y < Y + .5, 'pebbles do not');
}
// ---- animals walk around and stand on machines
{
  floor();
  const e = machine([
    [0, 0, 0, 'stone'],
    [1, 0, 0, 'stone'],
    [0, 0, 1, 'stone'],
    [1, 0, 1, 'stone']
  ]);
  const g = put('sheep', 0, 0, 2.5);
  ticks(30);
  ok(c.pos.get(g).y > Y + .8, `a sheep stands on a machine (${(c.pos.get(g).y - Y).toFixed(2)})`);
  void e;
}

{
  floor();
  const e = machine([
      [0, 0, 0, 'wood'],
      [1, 0, 0, 'wood']
    ]),
    q = {
      ...c.pos.get(e)
    };
  set(0, 0, 1, 'stone');
  set(2, 0, 0, 'stone');
  set(-1, 0, 0, 'stone');
  ticks(40);
  const r = c.pos.get(e);
  ok(Math.hypot(r.x - q.x, r.z - q.z) < .05,
    `blocks placed right next to a machine do not shove it (${Math.hypot(r.x - q.x, r.z - q.z).toFixed(3)})`);
}
// ---- explosions break machines too
{
  floor();
  const e = machine([...Array(8)].map((_, i) => [i, 0, 0, 'wood']));
  get('system:tnt').explode(X, Y + .5, Z + 1.5, 4.6);
  ticks(3);
  const left = [...c.grid.keys()].reduce((n, g) => n + cells(g).size, 0);
  ok(left < 8, `an explosion tears blocks off a machine (${left} of 8 left)`);
  void e;
}

{
  floor();
  set(0, 0, 0, 'sand');
  set(1, 0, 0, 'sand');
  set(3, 0, 0, 'sand');
  weather.strike(X, Y, Z);
  ticks(2);
  ok(at(0, 0, 0) === id('glass') && at(1, 0, 0) === id('glass') && at(3, 0, 0) === id('sand'),
    'lightning melts the sand it strikes to glass');
}
// ======== things that do not exist, as data only
{
  floor();
  set(0, 0, 0, 'door');
  fire.igniteAny(X, Y, Z, 1);
  ok(fire.isBurning(X, Y, Z), 'a wooden door burns in the world');
  const e = machine([
    [4, 0, 0, 'door'],
    [5, 0, 0, 'door']
  ]);
  ok(fire.igniteBlock(e, 0), 'and on a machine');
  ok(!shock.shock(X, Y, Z), 'and does not conduct');
}

{
  floor();
  for (let x = -4; x <= 4; x++)
    for (let z = -4; z <= 4; z++)
      for (let y = 0; y < 2; y++)
        if (Math.max(Math.abs(x), Math.abs(z)) === 4) set(x, y, z, 'stone');
        else water(x, y, z);
  const e = put('eel', 0, 0, .5),
    h = hp(e);
  ok(M.conducts(e), 'an electric eel conducts');
  ticks(60);
  const z0 = cl.of('zap').length;
  ok(!shock.isCharged(X, Y, Z), 'alone it is quiet');
  const g = goblin(BARE, 2, 0);
  let live = false,
    hurt = false;
  for (let i = 0; i < 80; i++) {
    hold(e, 0, 0, .5);
    hold(g, 2, 0, .1);
    const b = hp(g);
    server.tick();
    live ||= shock.isCharged(X + 1, Y, Z);
    hurt ||= hp(g) < b;
  }
  ok(live && hurt && cl.of('zap').length > z0, 'somebody who gets into its water is shocked through the water');
  ok(hp(e) === h, 'it does not hurt itself');
}

{
  floor();
  survival.on = true;
  const a = c.appearance.get(s.e),
    O = res.appearance.outfits.findIndex(o => o.id === 'rubber'),
    K = res.appearance.outfits.findIndex(o => o.id === 'knight');
  set(0, 0, 0, 'iron');
  const go = (outfit, wet) => {
    a.outfit = outfit;
    M.setWet(s.e, wet);
    s.joltT = 0;
    ticks(40);
    let hit = false;
    const n = cl.of('jolt').length;
    shock.shock(X, Y, Z);
    for (let i = 0; i < 20; i++) {
      stand(0, 0);
      p.y = Y + 1;
      status.clear(s.e, 'safe');
      s.v.hp = 10;
      server.tick();
    }
    hit = cl.of('jolt').length > n;
    ticks(60);
    return hit;
  };
  ok(go(0, 0), 'a player on live metal is shocked');
  ok(!go(O, 0), 'not in a rubber suit');
  ok(!go(O, 100), 'not even a wet one');
  a.outfit = O;
  stand(6, 6);
  status.clear(s.e, 'safe');
  s.v.hp = 10;
  get('events').emit('lightning', X + 6, Y - 1, Z + 6);
  ok(s.v.hp === 10, 'lightning does not hurt it');
  a.outfit = K;
  ok(M.metal(s.e), 'a knight wears metal');
  a.outfit = O;
  c.avatar.get(s.e).held = 'sword';
  ok(M.metal(s.e) && !M.conducts(s.e), 'rubber beats the sword in the hand');
  c.avatar.get(s.e).held = '';
  a.outfit = 0;
  ok(!M.metal(s.e), 'cloth is no metal');
  survival.on = false;
  stand();
}

{
  floor();
  set(0, 0, 0, 'iron');
  set(1, 0, 0, 'rubber_block');
  set(2, 0, 0, 'iron');
  shock.shock(X, Y, Z);
  ticks(10);
  ok(shock.isCharged(X, Y, Z) && !shock.isCharged(X + 2, Y, Z), 'a block of rubber stops a current');
}
end();
