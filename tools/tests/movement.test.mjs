// Movement tests (node tools/tests/movement.test.mjs): the shared player movement (shared/physics/movement.js) on a
// staircase built on the real server world. Walking up and down stairs must keep the feet on the steps (no falling,
// no bouncing), and every vertical snap is reported in body.stepped so the client can ease the camera over it.
import { supportVelocity } from '../../shared/physics/frames.js';
import { check, testServer, fakeClient } from './kit.mjs';
const { ok, end } = check('movement');
const { server } = await testServer();
const cl = fakeClient(server),
  w = cl.of('welcome')[0];
const k = server.container,
  world = k.get('world'),
  registry = k.get('registry'),
  movement = k.get('movement'),
  rules = k.get('rules');
k.get('system:structure').enabled = false;
for (let i = 0; i < 40; i++) server.tick();
const id = n => registry.id(n),
  X = Math.round(w.spawn.x),
  Z = Math.round(w.spawn.z),
  Y = 160,
  N = 6;
// a staircase going up towards -z (yaw 0 walks to -z): stairs then a full block under each step, a platform at the top
for (let x = X - 1; x <= X + 1; x++)
  for (let z = Z - 20; z <= Z + 4; z++)
    for (let y = Y - 1; y < Y + N + 4; y++) world.set(x, y, z, y === Y - 1 ? id('stone') : 0);
const facing = [0, 1, 2, 3].find(s => {
  world.set(X, Y, Z, id('stone_stairs'), s);
  const info = k.get('shapes').info(id('stone_stairs'), s);
  return info.boxes.some(b => b[1] >= .5 - 1e-6 && b[2] < .01 && b[5] <= .5 + 1e-6);
});
for (let s = 0; s < N; s++)
  for (let x = X - 1; x <= X + 1; x++) {
    for (let y = Y; y < Y + s; y++) world.set(x, y, Z - s, id('stone'));
    world.set(x, Y + s, Z - s, id('stone_stairs'), facing);
  }
for (let x = X - 1; x <= X + 1; x++)
  for (let z = Z - N - 8; z <= Z - N; z++)
    for (let y = Y; y < Y + N; y++) world.set(x, y, z, id('stone'));
ok(facing !== undefined, 'staircase built (stairs facing ' + facing + ')');

// A player jumps one block east of the center of a rotating, translating deck.
{
  const feet = { x: X + .5, y: Y, z: Z + 3 };
  const body = { ground: true, vx: 0, vy: 0, vz: 0 };
  body.supportVelocity = supportVelocity(feet, { x: 3, y: 1, z: 0 }, {
    cx: feet.x - 1, cy: feet.y, cz: feet.z, wx: 0, wy: 2, wz: 0,
  });
  movement.step(feet, body, { mx: 0, mz: 0, jump: true }, 0, 1 / 60);
  ok(!body.ground && body.vx === 3 && body.vz === -2 && body.vy === rules.player.jumpSpeed + 1,
    'jump inherits the deck velocity at the foot point');
  ok(body.supportVelocity === null, 'support is consumed once');
}

function walk(start, dir, seconds, stopZ = null) {
  const p = {
      ...start
    },
    b = {
      vx: 0,
      vy: 0,
      vz: 0,
      ground: true,
      wet: false,
      jumps: 0,
      baseY: p.y,
      jumpPrev: false,
      stepped: 0
    },
    dt = 1 / 60;
  const trace = [];
  let airborne = 0,
    stepped = 0,
    steps = 0;
  for (let t = 0; t < seconds && (stopZ === null || (dir < 0 ? p.z > stopZ : p.z < stopZ)); t += dt) {
    b.stepped = 0;
    movement.step(p, b, { mx: 0, mz: dir, jump: false }, 0, dt);
    if (!b.ground) airborne++;
    if (b.stepped) {
      stepped += b.stepped;
      steps++;
    }
    trace.push(p.y);
  }
  return { p, airborne, stepped, steps, trace };
}
const up = walk({ x: X + .5, y: Y, z: Z + 3 }, -1, 6, Z - N - 3);
ok(Math.abs(up.p.y - (Y + N)) < 1e-6, `walked up ${N} stair steps to the top (y ${up.p.y.toFixed(2)})`);
ok(up.airborne === 0, `never left the ground on the way up (${up.airborne} frames airborne)`);
const down = walk({ x: X + .5, y: Y + N, z: Z - N - 2 }, 1, 6, Z + 3);
ok(Math.abs(down.p.y - Y) < 1e-6, `walked down to the bottom (y ${down.p.y.toFixed(2)})`);
ok(down.airborne <= 2,
  `stayed on the steps on the way down: ${down.airborne} frames airborne (it used to fall and land at every step)`
  );
ok(Math.abs(down.stepped + N) < .01 && down.steps >= N,
  `the snaps are reported for the camera: ${down.stepped.toFixed(2)} in ${down.steps} snaps`);
// off a real ledge (more than a step) the body still falls normally
for (let x = X - 1; x <= X + 1; x++)
  for (let z = Z - N - 8; z <= Z - N; z++) world.set(x, Y + N - 1, z, id('stone'));
const ledge = walk({ x: X + .5, y: Y + N, z: Z - N - 6 }, -1, 1.5);
ok(ledge.airborne > 5, `walking off a ledge still falls (${ledge.airborne} frames in the air)`);

// ---- paraglider: opens in the air with a jump press, sinks slowly, steers, rides updrafts over fire, needs stamina
{
  const G = rules.glider,
    wind = k.get('wind'),
    fire = k.get('cellStates').layer('fire');
  const breezeZ = () => wind.at(X + .5, 190, Z + .5).z * G.windShare; // the natural wind (vanilla/weather) adds to the flight
  const sky = { x: X + .5, y: 200, z: Z + .5 },
    body = () => ({
      vx: 0,
      vy: 0,
      vz: 0,
      ground: false,
      wet: false,
      jumps: 0,
      baseY: 200,
      jumpPrev: false,
      stamina: 1
    });
  const run = (p, b, seconds, intent = () => ({ mx: 0, mz: 0, jump: false })) => {
    const dt = 1 / 60;
    for (let t = 0; t < seconds; t += dt) movement.step(p, b, intent(t), 0, dt);
  };
  const pressAt = t0 => t => ({ mx: 0, mz: 0, jump: t >= t0 && t < t0 + .05 });
  // falling, then a jump press opens it
  let p = {
      ...sky
    },
    b = body();
  run(p, b, .5);
  const fallV = b.vy;
  run(p, b, 2, pressAt(0));
  ok(b.glide && Math.abs(b.vy + G.sink) < .2 && fallV < -8,
    `a jump press in the air opens the glider: falling at ${fallV.toFixed(1)} -> sinking at ${(-b.vy).toFixed(2)} blocks/s`
    );
  const y0 = p.y;
  run(p, b, 3, () => ({ mx: 0, mz: -1, jump: false }));
  ok(Math.abs(-b.vz + breezeZ() - G.speed) < .4 && y0 - p.y < 3 * G.sink + .5,
    `stick forward: ${(-b.vz).toFixed(1)} blocks/s forward (${G.speed} in still air, wind ${breezeZ().toFixed(1)}), ${(y0 - p.y).toFixed(1)} blocks lost in 3 s`
    );
  const st = b.stamina;
  ok(st < 1 && st > .7, `stamina drains while gliding (${st.toFixed(2)} left after ~5 s)`);
  run(p, b, .2, pressAt(0));
  ok(!b.glide, 'another jump press closes it');
  // no opening right above the ground
  const g0 = { x: X + .5, y: Y + N + .6, z: Z - N - 4 },
    gb = body();
  gb.vy = -1;
  ok(!movement.canOpen(g0, gb), 'it does not open less than ' + G.minOpenHeight + ' blocks above the ground');
  // updraft: a burning block below lifts the glider; a roof in between stops it
  const fx = X + 30,
    fz = Z + 30,
    fy = 150;
  fire.set(fx, fy, fz, 4);
  const w = wind.at(fx + .5, fy + 4, fz + .5),
    wf = wind.at(fx + .5, fy + 30, fz + .5),
    wo = wind.at(fx + 3.5, fy + 4, fz + .5); // three blocks to the side: outside the 5x5 column
  ok(w.y > 4 && wf.y === 0 && wo.y === 0,
    `hot air rises over a fire: ${w.y.toFixed(1)} blocks/s 4 above it, 0 far above and 0 three blocks to the side`
    );
  p = { x: fx + .5, y: fy + 3, z: fz + .5 };
  b = body();
  b.glide = true;
  run(p, b, 3, () => {
    const dx = fx + .5 - p.x,
      dz = fz + .5 - p.z,
      l = Math.hypot(dx, dz) || 1;
    return { mx: dx / l * .3, mz: dz / l * .3, jump: false };
  }); // circle over it
  ok(p.y > fy + 8,
    `the glider rides the updraft up: ${(p.y - fy).toFixed(1)} blocks above the fire after 3 s (started at 3)`);
  world.set(fx, fy + 6, fz, id('stone'));
  const roofed = wind.at(fx + .5, fy + 8, fz + .5);
  ok(roofed.y === 0, 'a block over the fire stops the hot air above it');
  fire.set(fx, fy, fz, 0);
  world.set(fx, fy + 6, fz, 0);
  // stamina runs out: the glider closes and the body falls; on the ground stamina refills
  p = {
    ...sky
  };
  b = body();
  b.glide = true;
  b.stamina = .01;
  run(p, b, 1);
  ok(!b.glide && b.vy < -5, 'out of stamina, the glider closes and you fall');
  // ---- stamina: a full bar is ten seconds of sprinting; it fills in 2 s at rest, in 5 s after it ran out, and until then one only walks
  const R = rules.player,
    flat = 40;
  for (let x = -flat; x <= flat; x++)
    for (let z = -3; z <= 3; z++) {
      world.set(X + x, 170, Z + z, id('stone'));
      for (let y = 171; y < 175; y++) world.set(X + x, y, Z + z, 0);
    }
  const go = { mx: 1, mz: 0, jump: false, sprint: true },
    still = { mx: 0, mz: 0, jump: false },
    lane = () => ({ x: X + .5, y: 171, z: Z + .5 }),
    back = q => {
      if (q.x > X + 30) q.x -= 50;
    };
  const sprintFor = (q, o, sec, i) => {
    for (let n = Math.round(sec * 60); n--;) {
      back(q);
      movement.step(q, o, i, 0, 1 / 60);
    }
  };
  let q = lane(),
    o = body();
  o.ground = true;
  o.stamina = 1;
  sprintFor(q, o, 2, go);
  ok(Math.abs(Math.hypot(o.vx, o.vz) - R.runSpeed * 1.5) < .2 && o.sprinting,
    `sprinting is 50 % faster than running: ${Math.hypot(o.vx, o.vz).toFixed(2)} blocks/s`);
  let T = 2;
  while (!o.tired && T < 20) {
    sprintFor(q, o, .1, go);
    T += .1;
  }
  ok(Math.abs(T - 10) < .5, `a full bar lasts ${T.toFixed(1)} s of sprinting`);
  sprintFor(q, o, 1, go);
  ok(o.tired && !o.sprinting && Math.hypot(o.vx, o.vz) < R.walkSpeed,
    'out of stamina one can neither sprint nor run');
  ok(!movement.canOpen({ x: X + .5, y: 190, z: Z + .5 }, {
    ...o,
    ground: false,
    vy: -2
  }), 'nor open the glider');
  T = 1;
  while (o.tired && T < 20) {
    sprintFor(q, o, .1, still);
    T += .1;
  }
  ok(o.stamina === 1 && Math.abs(T - 5) < .4, `run out completely it takes ${T.toFixed(1)} s to fill`);
  o.stamina = .02;
  o.rest = 0;
  T = 0;
  while (o.stamina < 1 && T < 20) {
    sprintFor(q, o, .1, still);
    T += .1;
  }
  ok(!o.tired && T <= 2.1, `otherwise it is full after ${T.toFixed(1)} s`);
  sprintFor(q, o, 1, { mx: 1, mz: 0, jump: false });
  ok(o.stamina === 1 && Math.abs(Math.hypot(o.vx, o.vz) - R.runSpeed) < .2, 'running costs nothing');
  // rafts and other moving things are solid for whoever asks solidAt (balancing on an edge, sitting, the camera), not for pointSolid
  const physics = k.get('physics'),
    old = physics.extraBoxes;
  physics.extraBoxes = () => [
    [X, 190, Z, X + 1, 191, Z + 1]
  ];
  ok(physics.solidAt(X + .5, 190.5, Z + .5) && !physics.solidAt(X + 1.5, 190.5, Z + .5) && !physics.pointSolid(X +
    .5, 190.5, Z + .5), 'what floats counts as ground');
  physics.extraBoxes = old;
}

{ // a jump pressed a moment after running off an edge still counts; pressed later, it does not
  const y = 200; for (let x = X - 1; x <= X + 1; x++) for (let z = Z; z <= Z + 6; z++) world.set(x, y - 1, z, id('stone'));
  const off = wait => { const p = { x: X + .5, y, z: Z + 1.5 }, b = { vx: 0, vy: 0, vz: 0, ground: true, wet: false, jumps: 0, baseY: y, jumpPrev: false }, dt = 1 / 60, go = jump => movement.step(p, b, { mx: 0, mz: -1, jump }, 0, dt); let n = 0; while (b.ground && n++ < 200) go(false); for (let t = dt; t < wait; t += dt) go(false); go(true); return b; };
  const soon = off(.06), late = off(.3); ok(soon.vy > 5 && soon.jumps === 1 && !soon.glide, `pressed .06 s after the edge: jumps (${soon.vy.toFixed(1)})`); ok(late.vy < 0, 'pressed .3 s after it: too late to jump');
  const again = off(.06); let n = 0; const p = { x: X + .5, y: y + 5, z: Z + 1.5 }; movement.step(p, again, { mx: 0, mz: 0, jump: false }, 0, 1 / 60); movement.step(p, again, { mx: 0, mz: 0, jump: true }, 0, 1 / 60); n = again.vy; ok(n < soon.vy, 'only once'); 
}
end();
