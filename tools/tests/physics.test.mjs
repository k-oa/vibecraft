// Physics tests (node tools/tests/physics.test.mjs): vanilla/physics on the real server with Rapier.
// Falling trees, working on the blocks of a moving log, apples and arrows, floating and sinking, a cart on wheels,
// a hot-air balloon, the wrench, and how long a tick takes.
import { check, testServer, fakeClient, pace } from './kit.mjs';
import { supportVelocity } from '../../shared/physics/frames.js';
import RAPIER from '../../shared/lib/rapier/rapier.mjs';
import { unpack, stateCells, kx, ky, kz } from '../../vanilla/physics/cells.js';
const { ok, fail, end } = check('physics');

// ---- Rapier itself: a ball against voxels panics in 0.21; the game uses a tiny capsule for balls. If this starts
// passing after an update, balls can come back (vanilla/physics/server.js addRigid).
{
  await RAPIER.init();
  const w = new RAPIER.World({ x: 0, y: -16, z: 0 }),
    v = [];
  for (let x = 0; x < 8; x++)
    for (let z = 0; z < 8; z++)
      for (let y = 0; y <= z; y++) v.push(x, y, z);
  w.createCollider(RAPIER.ColliderDesc.voxels(new Int32Array(v), { x: 1, y: 1, z: 1 }));
  const shot = shape => {
    const b = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(3.5, 12, 3).setLinvel(0, -10, 4));
    w.createCollider(shape, b);
  };
  shot(RAPIER.ColliderDesc.capsule(.002, .16));
  let fine = true;
  try {
    for (let i = 0; i < 120; i++) w.step();
  } catch {
    fine = false;
  }
  ok(fine, 'Rapier: a small capsule (our "ball") rolls down a voxel slope without trouble');
}

const { server } = await testServer({
  onError: (where, err) => {
    fail('ERROR ' + where + ': ' + err.stack);
  }
});
const cl = fakeClient(server),
  w = cl.of('welcome')[0];
const k = server.container,
  world = k.get('world'),
  registry = k.get('registry'),
  ecs = k.get('ecs'),
  c = ecs.c,
  items = k.get('items');
const ph = k.get('system:physicsWorld'),
  commands = k.get('commands'),
  sessions = k.get('sessions'),
  entities = k.get('entities');
let me0 = null;
const run = line => commands.run(me0, line);
const id = n => registry.id(n),
  blk = (x, y, z) => world.id(x, y, z);
const ticks = n => {
  for (let i = 0; i < n; i++) server.tick();
};
ticks(60);
const me = [...sessions][0];
me.op = true;
me0 = me;
const X = Math.round(w.spawn.x),
  Z = Math.round(w.spawn.z);
const ground = (x, z) => {
  for (let y = world.H - 1; y > 0; y--) {
    const b = blk(x, y, z);
    if (b && b !== id('leaves') && b !== id('wood')) return y;
  }
  return 0;
};
const goTo = (x, y, z) => {
  const p = c.pos.get(me.e);
  p.x = x;
  p.y = y;
  p.z = z;
  ticks(30);
};
const cellsOf = e => unpack(c.grid.get(e).cells);
const gridsWith = name => [...c.grid].filter(([, g]) => [...unpack(g.cells).values()].some(b => b.id === id(name)))
  .map(([e]) => e);
const tilt = e => {
  const q = c.rot.get(e);
  return Math.acos(Math.max(-1, Math.min(1, 1 - 2 * (q.x * q.x + q.z * q.z)))) * 180 / Math.PI;
};
// a level stone platform with open air above, built near (x, z) (resting on the ground, so it holds); the player waits nearby
function platform(x, z, n, m = n, h = 16) {
  goTo(x - 2, ground(x - 2, z - 2) + 1, z - 2);
  let g0 = Infinity,
    g1 = 0;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const g = ground(x + i, z + j);
      g0 = Math.min(g0, g);
      g1 = Math.max(g1, g);
    }
  const r1 = run(`fill ${x} ${g0} ${z} ${x + n - 1} ${g1} ${z + m - 1} stone`),
    r2 = run(`fill ${x} ${g1 + 1} ${z} ${x + n - 1} ${g1 + h} ${z + m - 1} air`);
  if (!r1.ok || !r2.ok) throw new Error('platform: ' + r1.text + ' / ' + r2.text);
  ticks(5);
  return [x, g1, z];
}
// a flat open patch on dry land (same ground height, nothing above), searched in rings of 8
function flat(x, z, n, m = n) {
  for (let r = 0; r < 14; r++)
    for (let a = -r; a <= r; a++)
      for (const [qx, qz] of [
          [x + a * 8, z - r * 8],
          [x + a * 8, z + r * 8],
          [x - r * 8, z + a * 8],
          [x + r * 8, z + a * 8]
        ]) {
        if (!world.isLoaded(qx, qz) || !world.isLoaded(qx + n, qz + m)) continue;
        const g = ground(qx, qz);
        let good = g > 0;
        for (let i = -1; i <= n && good; i++)
          for (let j = -1; j <= m && good; j++) {
            if (ground(qx + i, qz + j) !== g) good = false;
            for (let y = g + 1; y < g + 14 && good; y++)
              if (blk(qx + i, y, qz + j) || world.cell(qx + i, y, qz + j) >>> 20) good =
              false; // no blocks, no water (the sea floor is flat too)
          }
        if (good) return [qx, g, qz];
      }
  throw new Error('no flat patch near ' + x + ' ' + z);
}

// ---- a tree falls like in Valheim: it tips over away from you, sheds its leaves when it lands, the log stays a body
let log = 0;
{
  let tree = null;
  for (let r = 0; r < 60 && !tree; r++)
    for (let a = -r; a <= r && !tree; a++)
      for (const [x, z] of [
          [X + a, Z - r],
          [X + a, Z + r],
          [X - r, Z + a],
          [X + r, Z + a]
        ]) {
        const gy = ground(x, z),
          free = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1]
          ].every(([i, j]) => !blk(x + i, gy + 1, z + j) && !blk(x + i, gy + 2, z + j) && !blk(x + i, gy + 3, z +
            j));
        if (free && blk(x, gy + 1, z) === id('wood') && blk(x, gy + 5, z) === id('wood') && blk(x, gy + 6, z) !==
          id('wood')) {
          tree = [x, gy, z];
          break;
        }
      }
  const [tx, ty, tz] = tree;
  goTo(tx + 4.5, ty + 1, tz + .5); // stand east of it: it should fall west
  const apples0 = [...c.rigid.keys()].filter(e => c.anchor.has(e) && Math.abs(c.anchor.get(e).x - tx) <= 2 && Math.abs(c.anchor.get(e).z - tz) <= 2).length;
  world.set(tx, ty + 1, tz, 0);
  ticks(3);
  const g = gridsWith('wood');
  log = g[0];
  ok(g.length === 1 && cellsOf(log).size > 40,
    `cutting the bottom log turns the tree (${log && cellsOf(log).size} blocks) into one rigid body`);
  ticks(20 * 5);
  const cells = cellsOf(log),
    p = c.pos.get(log);
  ok(tilt(log) > 60, `it tipped over (${tilt(log).toFixed(0)}° from upright)`);
  const ctr = [...cells.keys()].reduce((s, kk) => s + kx(kk), 0) / cells.size,
    wx = p.x + ctr * 0; // only a rough check of the side below
  ok([...cells.values()].every(b => b.id === id('wood')) && cells.size === 4,
    `it shed its leaves on landing and the log (${cells.size} blocks) stays a physics body`);
  {
    const mid = ph.bodies.get(log).body.worldCom().x;
    ok(mid < tx - .5,
    `it fell away from the player (middle of the log at x ${mid.toFixed(1)}, trunk was at ${tx})`);
  }
  const loose = [...c.rigid.keys()].filter(e => !c.anchor.has(e) && ph.bodies.has(e)).length;
  ok(apples0 === 0 || loose >= 1,
    `apples that hung on it fell as bodies (${loose} loose apples, ${apples0} were on it)`);
  ticks(20 * 4);
  ok(ph.bodies.get(log).body.isSleeping(), 'the log comes to rest (asleep: no cost while it lies there)');
}

// ---- blocks of the log: mine one, build on it, set it on fire
{
  const b = ph.bodies.get(log),
    cells = cellsOf(log),
    keys = [...cells.keys()];
  const at = kk => ph.cellWorld(b, kk);
  const w0 = at(keys[0]);
  goTo(w0.x + 1.5, w0.y - .5, w0.z);
  const near = kk => {
    const q = at(kk);
    goTo(q.x + 1.2, q.y - .8, q.z + .3);
  };
  // building: a beam against the free end of the log (its lowest cell's -y face: the log is a trunk in its own frame)
  const end = keys.reduce((a, b2) => ky(b2) < ky(a) ? b2 : a),
    items0 = items.byName.get('beam').id;
  near(end);
  cl.send('grid_place', { e: log, item: items0, x: kx(end), y: ky(end), z: kz(end), face: 3 });
  ticks(2);
  if (cellsOf(log).size !== 5) console.log('  said:', JSON.stringify(cl.of('say').slice(-2).map(m => m.text)), JSON.stringify(c.pos.get(me.e)), JSON.stringify(at(end)));
  ok(cellsOf(log).size === 5 && [...cellsOf(log).values()].some(x => x.id === id('beam')),
    'a beam placed on the moving log becomes part of it');
  // mining the middle splits it into two bodies
  const mid = keys[Math.floor(keys.length / 2)];
  cl.send('grid_break', { e: log, x: kx(mid), y: ky(mid), z: kz(mid) });
  ticks(2);
  const logs = gridsWith('wood');
  ok(logs.length === 2,
    `mining a block out of the middle of the log splits it in two (${logs.map(e => cellsOf(e).size).join(' + ')} blocks)`
    );
  // fire: light a block, it burns away (and can spread along the log)
  const piece = logs.find(e => e !== log) || log,
    pk = [...cellsOf(piece).keys()][0];
  cl.send('grid_use', { e: piece, item: items.byName.get('fire').id, x: kx(pk), y: ky(pk), z: kz(pk), face: 2 });
  ticks(2);
  ok((stateCells(c.gridState.get(piece), 'fire') || []).length >= 1,
    'the fire item lights a block of the log (replicated burning cells)');
  ticks(20 * 40);
  ok(!c.grid.has(piece) || !cellsOf(piece).has(pk), 'the burning block burns away');
}

// ---- apples are bodies: a thrown apple rolls; an arrow knocks a hanging apple off the tree
{
  const [ax, ag, az] = platform(X + 10, Z - 12, 12, 4);
  goTo(ax + .5, ag + 1, az + .5);
  const before = new Set(c.rigid.keys());
  me.op && null;
  c.inventory.get(me.e).items = (c.inventory.get(me.e).items || []);
  k.get('system:players').give(me, 'apple', 1);
  cl.send('action', {
    item: items.byName.get('throw').id,
    dir: [1, .3, 0],
    power: 0
  });
  ticks(3);
  const thrown = [...c.rigid.keys()].find(e => !before.has(e));
  ok(!!thrown && ph.bodies.has(thrown), 'a thrown apple is a rigid body');
  ticks(20 * 5);
  const tp = c.pos.get(thrown);
  ok(tp.x - ax > 2 && Math.abs(tp.y - (ag + 1.16)) < .3 && Math.hypot(c.vel.get(thrown).x, c.vel.get(thrown).z) <
    .3,
    `it flew, landed, rolled and stopped: ${(tp.x - ax).toFixed(1)} blocks away, on the ground (y ${(tp.y - ag - 1).toFixed(2)} above it)`
    );
  // a hanging apple
  const hanging = [...c.rigid.keys()].find(e => c.anchor.has(e) && world.isLoaded(c.pos.get(e).x, c.pos.get(e).z));
  const hp = c.pos.get(hanging),
    hp0 = {
      ...hp
    };
  goTo(hp.x + 3, hp.y - 4, hp.z);
  k.get('system:bow').shoot([hp.x + 1.5, hp.y - 3, hp.z], [hp.x, hp.y, hp.z], 1);
  ticks(10); // from below the canopy
  ok(!c.anchor.has(hanging) && ph.bodies.has(hanging),
    'an arrow that hits a hanging apple knocks it off its branch');
  ticks(20 * 2);
  const hp1 = c.pos.get(hanging);
  if (!hp1) ok(true, 'and it flies off (picked up by the player it landed by)');
  else ok(Math.hypot(hp1.x - hp0.x, hp1.z - hp0.z) > .3 || hp1.y < hp0.y - 1,
    `and it flies off (${Math.hypot(hp1.x - hp0.x, hp1.y - hp0.y, hp1.z - hp0.z).toFixed(1)} blocks from its branch)`
    );
}

// ---- wood floats, stone sinks (buoyancy by density)
{
  const [px, pg, pz] = platform(X - 16, Z + 14, 6, 6), y0 = pg + 1;
  goTo(px - 3, pg + 1, pz - 3); // beside the pool (a player's capsule pushes bodies)
  run(`fill ${px} ${y0} ${pz} ${px + 5} ${y0 + 4} ${pz + 5} stone`);
  run(`fill ${px + 1} ${y0} ${pz + 1} ${px + 4} ${y0 + 4} ${pz + 4} air`);
  const wr = run(`water ${px + 1} ${y0} ${pz + 1} ${px + 4} ${y0 + 3} ${pz + 4} 8`); // a pool 4 deep
  if (!/64 cells/.test(wr.text)) console.log('  water:', wr.text);
  ticks(10);
  const raft = ph.gridFromWorld((() => {
    const l = [];
    for (let x = px + 1; x <= px + 2; x++)
      for (let z = pz + 1; z <= pz + 2; z++) {
        world.set(x, y0 + 6, z, id('wood'));
        l.push([x, y0 + 6, z]);
      }
    return l;
  })());
  const rock = ph.gridFromWorld([
    [px + 4, y0 + 6, pz + 4],
    [px + 4, y0 + 7, pz + 4]
  ].map(([x, y, z]) => (world.set(x, y, z, id('stone')), [x, y, z])));
  ticks(20 * 6);
  const rb = ph.bodies.get(raft),
    rc = ph.cellWorld(rb, [...rb.cells.keys()][0]),
    sub = y0 + 4 - (rc.y - .5),
    sy = c.pos.get(rock).y;
  const expected = rb.body.velocityAtPoint(rc);
  const actual = supportVelocity(rc, c.vel.get(raft), c.deckMotion.get(raft));
  ok(Math.hypot(expected.x - actual.x, expected.y - actual.y, expected.z - actual.z) < 1e-4,
    'a rider reconstructs the velocity of the raft at its feet from replicated motion');
  const lvl = Math.min(tilt(raft), 180 - tilt(raft));
  ok(sub > .4 && sub < .85 && lvl < 10,
    `a wooden raft floats, ${(sub * 100).toFixed(0)}% under water (wood is 0.6 as dense as water), lying flat (${lvl.toFixed(0)}°)`
    );
  ok(sy < y0 + 1.5, `a stone pillar sinks to the bottom (${(sy - y0).toFixed(2)})`);
  entities.remove(raft);
  entities.remove(rock);
}

// ---- a cart: beams and wheels, assembled with the wrench, rolls when pushed and keeps its wheels turning
{
  const [cx, cg, cz0] = platform(X + 20, Z + 4, 18, 7), y = cg + 1, cz = cz0 + 1; // room to roll
  goTo(cx - 2, cg + 1, cz + 1.5);
  for (let x = cx; x <= cx + 3; x++)
    for (let z = cz; z <= cz + 2; z++) world.set(x, y + 1, z, id('beam'), 1); // deck of beams along x
  for (const [x, z] of [
      [cx, cz - 1],
      [cx + 3, cz - 1],
      [cx, cz + 3],
      [cx + 3, cz + 3]
    ]) world.set(x, y + 1, z, id('wheel'), 2); // axles along z
  ticks(2);
  cl.send('action', {
    item: items.byName.get('wrench').id,
    hit: {
      x: cx + 1,
      y: y + 1,
      z: cz + 1,
      face: 2,
      py: y + 2,
      prev: new Int32Array([cx + 1, y + 2, cz + 1])
    }
  });
  ticks(3);
  const cart = gridsWith('wheel')[0];
  ok(!!cart && cellsOf(cart).size === 16 && !blk(cx + 1, y + 1, cz + 1),
    `the wrench turns the structure into a machine (${cart && cellsOf(cart).size} blocks; the world cells are empty now)`
    );
  ticks(20 * 2);
  const b = ph.bodies.get(cart),
    x0 = c.pos.get(cart).x;
  ok(b.wheels.length === 4 && c.wheels.get(cart).a.length === 4, 'it has four jointed wheels');
  b.body.applyImpulse({ x: b.body.mass() * 4, y: 0, z: 0 }, true); // a shove (wheels add to the mass it moves)
  let spin = 0,
    last = c.wheels.get(cart).a[0];
  for (let i = 0; i < 40; i++) {
    ticks(1);
    const a = c.wheels.get(cart).a[0];
    let d = a - last;
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    spin += Math.abs(d);
    last = a;
  }
  const moved = c.pos.get(cart).x - x0;
  ok(moved > 1.5 && tilt(cart) < 15,
    `pushed, it rolls ${moved.toFixed(1)} blocks and stays upright (${tilt(cart).toFixed(0)}° tilt)`);
  ok(spin > moved / .5 * .6,
    `its wheels turn as it rolls (${spin.toFixed(1)} rad for ${moved.toFixed(1)} blocks; rolling would be ${(moved / .5).toFixed(1)})`
    );
  ticks(20 * 4);
  // the wrench on a resting, level machine puts it back into the world
  const p = c.pos.get(cart);
  goTo(p.x - 1, p.y, p.z - 1);
  const ck = [...cellsOf(cart).keys()][0];
  cl.send('grid_use', {
    e: cart,
    item: items.byName.get('wrench').id,
    x: kx(ck),
    y: ky(ck),
    z: kz(ck),
    face: 2
  });
  ticks(2);
  let beams = 0;
  for (let x = Math.floor(p.x) - 2; x <= Math.floor(p.x) + 8; x++)
    for (let z = cz - 3; z <= cz + 5; z++)
      for (let yy = y - 1; yy <= y + 3; yy++) beams += blk(x, yy, z) === id('beam');
  if (c.grid.has(cart)) console.log('  said:', JSON.stringify(cl.of('say').slice(-2).map(m => m.text)), JSON.stringify(c.rot.get(cart)));
  ok(!c.grid.has(cart) && beams === 12,
    `the wrench on the resting cart puts it back into the world (${beams} beams placed)`);
}

// ---- a hot-air balloon: rises while its burner is lit, comes down when it goes out
{
  const [bx, bg, bz] = platform(X - 20, Z - 14, 5, 5), y = bg + 1;
  goTo(bx - 2, bg + 1, bz - 2);
  const st = k.get('system:structure');
  st.enabled = false; // built in the air (one above the platform), so the wrench takes only the balloon
  const y1 = y;
  {
    const y = y1 + 1;
    for (let x = bx; x <= bx + 2; x++)
      for (let z = bz; z <= bz + 2; z++) {
        world.set(x, y, z, id('beam'), 1);
        for (let h = 3; h <= 5; h++) world.set(x, y + h, z, id('balloon'));
      }
    for (const [x, z] of [
        [bx, bz],
        [bx + 2, bz],
        [bx, bz + 2],
        [bx + 2, bz + 2]
      ]) {
      world.set(x, y + 1, z, id('beam'));
      world.set(x, y + 2, z, id('beam'));
    }
    world.set(bx + 1, y + 1, bz + 1, id('burner'));
    cl.send('action', {
      item: items.byName.get('wrench').id,
      hit: {
        x: bx + 1,
        y,
        z: bz + 1,
        face: 2,
        py: y + 1,
        prev: new Int32Array([bx + 1, y + 1, bz + 1])
      }
    });
    ticks(3);
    st.enabled = true;
  }
  const bal = gridsWith('balloon')[0];
  ok(!!bal, `the balloon is a machine (${bal && cellsOf(bal).size} blocks: 27 cloth, a beam frame, a burner)`);
  const y0 = c.pos.get(bal).y,
    bk = [...cellsOf(bal)].find(([, b2]) => b2.id === id('burner'))[0];
  cl.send('grid_use', { e: bal, item: items.byName.get('fire').id, x: kx(bk), y: ky(bk), z: kz(bk), face: 2 });
  ticks(2);
  ok(([...cellsOf(bal).values()].find(b2 => b2.id === id('burner')).state & 16) !== 0,
    'the fire item lights its burner');
  ticks(20 * 12);
  const up = c.pos.get(bal).y - y0;
  ok(up > 6 && tilt(bal) < 20,
    `lit, it rises ${up.toFixed(1)} blocks in 12 s and stays upright (${tilt(bal).toFixed(0)}°)`);
  const bw = ph.cellWorld(ph.bodies.get(bal), bk);
  goTo(bw.x + 1.5, bw.y - .5, bw.z); // climb aboard to put it out
  cl.send('grid_use', { e: bal, item: items.byName.get('fire').id, x: kx(bk), y: ky(bk), z: kz(bk), face: 2 });
  goTo(bw.x + 8, bw.y, bw.z + 8);
  const top = c.pos.get(bal).y;
  ticks(20 * 15);
  ok(c.pos.get(bal).y < top - 2,
    `out, it sinks again (${(top - c.pos.get(bal).y).toFixed(1)} blocks down after 15 s)`);
}

// ---- cost: twenty logs tumbling at once
{
  const [fx, fg, fz] = platform(X + 4, Z + 26, 11, 11);
  goTo(fx + 5, fg + 1, fz + 5);
  ticks(20);
  const tb = performance.now();
  ticks(60);
  const base = (performance.now() - tb) / 60; // everything else (sand, water...)
  for (let i = 0; i < 20; i++) {
    const x = fx + (i % 5) * 2,
      z = fz + Math.floor(i / 5) * 2,
      yy = fg + 6 + (i % 3);
    const l = [
      [x, yy, z],
      [x, yy + 1, z],
      [x, yy + 2, z],
      [x, yy + 3, z]
    ];
    for (const [a, b2, c2] of l) world.set(a, b2, c2, id('wood'));
    ph.gridFromWorld(l, {
      spin: { x: .5, y: 0, z: .3 }
    });
  }
  const t0 = performance.now();
  ticks(20 * 3);
  const ms = (performance.now() - t0) / 60;
  const s = ph.stats();
  ok(ms - base < 6 * pace(),
    `20 tumbling logs cost ${(ms - base).toFixed(2)} ms per server tick on this machine (tick ${ms.toFixed(1)} ms, ${base.toFixed(1)} without them; ${s.bodies} bodies, ${s.sections} terrain sections, ${s.colliders} colliders)`
    );
}

end();
