// Movement tests (node tools/tests/movement.test.mjs): the shared player movement (shared/physics/movement.js) on a
// staircase built on the real server world. Walking up and down stairs must keep the feet on the steps (no falling,
// no bouncing), and every vertical snap is reported in body.stepped so the client can ease the camera over it.
import { testServer, fakeClient } from './load.mjs';
let fails = 0; const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
const { server } = await testServer();
const cl = fakeClient(server), w = cl.of('welcome')[0];
const k = server.container, world = k.get('world'), registry = k.get('registry'), movement = k.get('movement'), rules = k.get('rules');
k.get('system:structure').enabled = false;
for (let i = 0; i < 40; i++) server.tick();
const id = n => registry.id(n), X = Math.round(w.spawn.x), Z = Math.round(w.spawn.z), Y = 160, N = 6;
// a staircase going up towards -z (yaw 0 walks to -z): stairs then a full block under each step, a platform at the top
for (let x = X - 1; x <= X + 1; x++) for (let z = Z - 20; z <= Z + 4; z++) for (let y = Y - 1; y < Y + N + 4; y++) world.set(x, y, z, y === Y - 1 ? id('stone') : 0);
const facing = [0, 1, 2, 3].find(s => { world.set(X, Y, Z, id('stone_stairs'), s); const info = k.get('shapes').info(id('stone_stairs'), s); return info.boxes.some(b => b[1] >= .5 - 1e-6 && b[2] < .01 && b[5] <= .5 + 1e-6); });
for (let s = 0; s < N; s++) for (let x = X - 1; x <= X + 1; x++) {
  for (let y = Y; y < Y + s; y++) world.set(x, y, Z - s, id('stone'));
  world.set(x, Y + s, Z - s, id('stone_stairs'), facing);
}
for (let x = X - 1; x <= X + 1; x++) for (let z = Z - N - 8; z <= Z - N; z++) for (let y = Y; y < Y + N; y++) world.set(x, y, z, id('stone'));
ok(facing !== undefined, 'staircase built (stairs facing ' + facing + ')');

function walk(start, dir, seconds, stopZ = null) {
  const p = { ...start }, b = { vx: 0, vy: 0, vz: 0, ground: true, wet: false, jumps: 0, baseY: p.y, jumpPrev: false, stepped: 0 }, dt = 1 / 60;
  const trace = []; let airborne = 0, stepped = 0, steps = 0;
  for (let t = 0; t < seconds && (stopZ === null || (dir < 0 ? p.z > stopZ : p.z < stopZ)); t += dt) {
    b.stepped = 0; movement.step(p, b, { mx: 0, mz: dir, jump: false }, 0, dt);
    if (!b.ground) airborne++; if (b.stepped) { stepped += b.stepped; steps++; }
    trace.push(p.y);
  }
  return { p, airborne, stepped, steps, trace };
}
const up = walk({ x: X + .5, y: Y, z: Z + 3 }, -1, 6, Z - N - 3);
ok(Math.abs(up.p.y - (Y + N)) < 1e-6, `walked up ${N} stair steps to the top (y ${up.p.y.toFixed(2)})`);
ok(up.airborne === 0, `never left the ground on the way up (${up.airborne} frames airborne)`);
const down = walk({ x: X + .5, y: Y + N, z: Z - N - 2 }, 1, 6, Z + 3);
ok(Math.abs(down.p.y - Y) < 1e-6, `walked down to the bottom (y ${down.p.y.toFixed(2)})`);
ok(down.airborne <= 2, `stayed on the steps on the way down: ${down.airborne} frames airborne (it used to fall and land at every step)`);
ok(Math.abs(down.stepped + N) < .01 && down.steps >= N, `the snaps are reported for the camera: ${down.stepped.toFixed(2)} in ${down.steps} snaps`);
// off a real ledge (more than a step) the body still falls normally
for (let x = X - 1; x <= X + 1; x++) for (let z = Z - N - 8; z <= Z - N; z++) world.set(x, Y + N - 1, z, id('stone'));
const ledge = walk({ x: X + .5, y: Y + N, z: Z - N - 6 }, -1, 1.5);
ok(ledge.airborne > 5, `walking off a ledge still falls (${ledge.airborne} frames in the air)`);
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
