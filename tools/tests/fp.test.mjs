// First-person clips (client/anim/fp.js): every movement has one, nothing is NaN, the middle of the screen stays free, hands do not race about, and changes from one to another do not jump.
import { createRequire } from 'node:module';
globalThis.THREE = createRequire(import.meta.url)('../../client/lib/three.min.js');
const { CLIPS, demoOf, FPS, fpOf, Eye } = await import('../../client/anim/index.js'), { fpPose, FpPen } = await import('../../client/anim/fp.js');
let bad = 0;
const ok = (c, t) => {
    console.log((c ? 'ok   ' : 'FAIL ') + t);
    if (!c) bad++;
  },
  N = 60,
  f = new FpPen(),
  say = (c, t, k = 1) => ({
    c,
    t,
    k,
    a: demoOf(c, t),
    id: c.name
  });
/** how far a hand is from the middle, in halves of the screen's height (tan 35 degrees) */
const off = (x, y, z) => z > -.05 ? 9 : Math.hypot(x / -z, y / -z) / .7,
  near = p => Math.min(off(p.Rx, p.Ry, p.Rz), off(p.Lx, p.Ly, p.Lz)),
  FREE = .32,
  BUSY = new Set(['sword', 'throwing', 'loose.throw']);
let nan = [],
  mid = [],
  long = [],
  still = [],
  used = 0;
for (const c of CLIPS.values()) {
  if (!fpOf(c)) continue;
  used++;
  let run = 0,
    worst = 0,
    lo = 9;
  const D = Math.max(.2, c.dur),
    dt = 1 / N;
  for (let t = 0; t < D; t += dt) {
    fpPose(f, [say(c, t)]);
    if (![f.Rx, f.Ry, f.Rz, f.Lx, f.Ly, f.Lz, f.Ix, f.Iy, f.Iz, f.nock, f.size].every(Number.isFinite)) {
      nan.push(c.name + ' ' + t.toFixed(2));
      break;
    }
    const d = near(f);
    lo = Math.min(lo, d);
    if (d < FREE) {
      run += dt;
      worst = Math.max(worst, run);
    } else run = 0;
  }
  if (worst > .2) long.push(`${c.name} ${worst.toFixed(2)} s`);
  if (worst > 0 && !BUSY.has(c.group) && !BUSY.has(c.name)) mid.push(c.name + ' ' + lo.toFixed(2));
}
ok(!nan.length, `${used} clips play before the eyes, none with NaN ${nan}`);
ok(!mid.length, `only blows come near the middle of the screen: ${mid}`);
ok(!long.length, `and never for more than a fifth of a second: ${long}`);
{
  let m = 0;
  const c = CLIPS.get('move'),
    a = { move: 1, run: 1, T: 0 };
  let x0 = 9,
    x1 = -9,
    y0 = 9,
    y1 = -9;
  for (let i = 0; i < 100; i++) {
    fpPose(f, [{ c, t: i / 100, k: 1, a, id: 'move' }]);
    x0 = Math.min(x0, f.Rx);
    x1 = Math.max(x1, f.Rx);
    y0 = Math.min(y0, f.Ry);
    y1 = Math.max(y1, f.Ry);
  }
  m = Math.max(x1 - x0, y1 - y0);
  ok(m < .025, `running moves the hand by ${(m * 100).toFixed(1)} cm at 60 cm`);
}

// from anywhere to anywhere: no jump in one frame
{
  const L = [...FPS.keys()].map(n => CLIPS.get(n)),
    at = (e, list, dt) => {
      const p = e.update(dt, list, 'hand', false);
      return [p.Rx, p.Ry, p.Rz, p.Lx, p.Ly, p.Lz];
    };
  let big = 0,
    who = '';
  let seed = 7;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 1500; i++) {
    const a = L[Math.floor(rnd() * L.length)],
      b = L[Math.floor(rnd() * L.length)],
      e = new Eye(),
      t0 = rnd() * a.dur * .8;
    if (a === b || a.layer < 3 || b.layer < 3) continue;
    let p;
    for (let j = 0; j < 4; j++) p = at(e, [say(a, t0 + j / 60)], 1 / 60);
    const q = at(e, [say(b, 0)], 1 / 60),
      d = Math.hypot(...q.map((x, j) => x - p[j]));
    if (d > big) {
      big = d;
      who = a.name + ' > ' + b.name;
    }
  }
  ok(big < .18, `any can follow any other: at most ${(big * 100).toFixed(0)} cm in a frame (${who})`);
}

{
  const c = [...CLIPS.values()].filter(c => c.group === 'dances' || c.group === 'greetings');
  ok(c.every(x => fpOf(x)), 'every greeting and dance shows hands: ' + c.map(x => x.name + (FPS.has(x.name) ? '' :
    ' (edges)')).join(', '));
}
process.exit(bad ? 1 : 0);
