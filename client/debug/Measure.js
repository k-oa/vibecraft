// How fast is the game on this device? Two things for the problem report:
//   Pulse     always on: every 5 s one line of numbers (frames, main thread, workers, server), the last ten minutes. Costs a few additions per frame
//   measure() 30 seconds of always the same (/measure, or the button in the settings): a flat place in the plains at noon, then looking round, running, flying over
//             land that has to load, a crowd, a storm. Afterwards the player is back where they were and the numbers go into a report file
const r1 = v => Math.round(v * 10) / 10, sleep = ms => new Promise(f => setTimeout(f, ms));

/** a flat dry place (in a biome), as near to the middle of the world as there is: [x, y, z] or null */
export function flatPlace(T, name = null) {
  for (let r = 60; r < 14000; r += 70) for (let a = 0; a < 40; a++) {
    const x = Math.round(Math.cos(a / 6.366) * r), z = Math.round(Math.sin(a / 6.366) * r), h = T.height(x, z); if (h < T.SEA + 2 || T.waterAt?.(x, z) || name && T.biome(x, z).name !== name) continue;
    if ([[5, 0], [-5, 0], [0, 5], [0, -5]].every(([i, j]) => Math.abs(T.height(x + i, z + j) - h) < 2 && (!name || T.biome(x + i * 9, z + j * 9).name === name))) return [x, h + 1, z];
  }
  return null;
}

export const PULSE = ['t', 'fps', 'worst frame ms', 'frames over 33 ms', 'main thread ms', 'mesh workers ms/s', 'meshes waiting', 'shadow worker ms', 'light worker ms', 'culling worker ms', 'server tick ms', 'server worst ms', 'draw calls', 'triangles k', 'memory MB', 'creatures'];
export class Pulse {
  constructor(k) { this.k = k; this.rows = []; this.work = 0; this.clear(); }
  clear() { this.t = this.n = this.busy = this.worst = this.late = this.mesh = 0; }
  frame(real, used, now) {
    this.t += real; this.n++; this.busy += used; this.worst = Math.max(this.worst, real); if (real > 33.4) this.late++;
    const tr = this.k.get('terrainRenderer'); this.mesh += tr.workMs < this.work ? tr.workMs : tr.workMs - this.work; this.work = tr.workMs;   // the Stats panel sets it back to 0
    if (this.t < 5000) return; this.rows.push(this.row(now)); if (this.rows.length > 120) this.rows.shift(); this.clear();
  }
  row(now) {
    const k = this.k, tr = k.get('terrainRenderer'), R = k.get('renderer').R.info.render, sv = k.get('net').serverMs || {}, L = k.get('lighting');
    return [now, this.n * 1000 / this.t, this.worst, this.late, this.busy / this.n, this.mesh / this.t * 1000, tr.queue.length, L.shadows?.ms, tr.dyn?.ms, tr.occMs, sv.avg, sv.worst, R.calls + tr.pass.calls, (R.triangles + tr.pass.quads * 2) / 1000, performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0, k.get('ecs').c.critter.size].map(v => r1(v || 0));
  }
}

let running = false;
export async function measure(k, { here = false, say = () => {}, short = 1 } = {}) {
  if (running) throw new Error('already measuring'); running = true;
  const g = n => k.get(n), c = g('ecs').c, P = g('player'), pos = c.transform.get(P).pos, view = c.view.get(P), intent = c.intent.get(P), O = g('options').values, sched = g('scheduler'), panel = g('debugPanel'), rec = g('recorder'), run = line => g('net').send('command', { line });
  const L = g('lighting'), clock = L.cycle ? (L.time / L.cycle * 24 + 12) % 24 : null, was = { pos: [pos.x, pos.y, pos.z], view: { yaw: view.yaw, pitch: view.pitch, first: view.first, dist: view.dist }, fly: !!g('flight').flying, idle: O.idle, profile: sched.profile, god: !!c.abilities.get(P)?.god, canFly: !!c.abilities.get(P)?.fly }, out = [];
  let drive = null, F = null; const idle = { mx: 0, mz: 0, jump: false, down: false, sprint: false };
  rec.onFrame = (real, used, dt) => { if (drive) { Object.assign(intent, idle); drive(dt); } if (F) { if (real > 40 || used > 25) F.hitches.push([Math.round(real), Math.round(used), sched.peak?.[0] || '', Math.round(sched.peak?.[1] || 0)]); F.ms.push(real); F.used += used; if (panel.gpu != null) { F.gpu += panel.gpu; F.gn++; } } };
  const wait = async (s, fn) => { drive = fn; await sleep(s * 1000 * short); }, ready = async () => { for (let i = 0; i < 80 && !(g('terrainRenderer').readyAt(pos.x, pos.z) && i > 6); i++) await sleep(150); };
  const part = async (name, s, fn, before) => {
    say(`Measuring: ${name}`); if (before) await before(); await sleep(400); const tr = g('terrainRenderer'); let mesh = 0, last = tr.workMs; const count = setInterval(() => { mesh += tr.workMs < last ? tr.workMs : tr.workMs - last; last = tr.workMs; }, 200);
    sched.timing.clear(); F = { ms: [], used: 0, gpu: 0, gn: 0, hitches: [] }; await wait(s, fn); const f = F, ms = f.ms.sort((a, b) => a - b), n = ms.length || 1, all = ms.reduce((a, b) => a + b, 0) || 1, at = q => r1(ms[Math.min(n - 1, Math.floor(n * q))] || 0), R = g('renderer').R.info.render, sv = g('net').serverMs || {}; F = null; clearInterval(count);
    out.push({ name, frames: n, fps: r1(n * 1000 / all), median: at(.5), p95: at(.95), p99: at(.99), worst: at(1), main: r1(f.used / n), gpu: f.gn ? r1(f.gpu / f.gn) : null, mesh: r1(mesh / all * 1000), server: sv.avg ?? null, serverWorst: sv.worst ?? null, calls: R.calls + tr.pass.calls, triangles: Math.round((R.triangles + tr.pass.quads * 2) / 1000), memory: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null, creatures: c.critter.size, /* [frame ms, main thread ms, slowest system, its ms]: a long frame with little main thread is the browser or the graphics card */ hitches: f.hitches.slice(0, 12), slowest: [...sched.timing].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([s, v]) => [s, Math.round(v * 100) / 100]) });
  };
  try {
    O.idle = false; sched.profile = true; panel.measuring = true; run('god on'); run('fly on'); run('weather clear now'); run('time 12:00'); let place = 'here';
    if (!here) { const q = flatPlace(g('terrain'), 'plains') || flatPlace(g('terrain')); if (q) { place = g('terrain').biome(q[0], q[2]).name; run(`tp ${q.join(' ')}`); await sleep(500); await ready(); await sleep(1500 * short); } }
    Object.assign(view, { first: false, dist: 5, pitch: -.15, yaw: 0 }); g('flight').setFlying(false); const spot = [pos.x, pos.y, pos.z];
    await part('looking round', 6, dt => { view.yaw += dt * Math.PI / 3; });
    await part('running', 6, dt => { intent.mz = -1; intent.sprint = true; view.yaw += dt * .25; });
    await part('flying over new land', 8, dt => { intent.mz = -1; intent.sprint = true; intent.jump = pos.y < spot[1] + 28; view.pitch = -.35; view.yaw += dt * .05; }, async () => { g('flight').setFlying(true); });
    await part('a crowd', 6, dt => { view.yaw += dt * .8; }, async () => { run(`tp ${spot.join(' ')}`); await sleep(500); g('flight').setFlying(false); view.pitch = -.2; await ready(); for (const n of ['goblin', 'goblin', 'mime', 'goblin', 'goblin', 'mime', 'goblin', 'goblin', 'mime', 'goblin']) run(n === 'mime' ? 'mime showman' : 'critter ' + n); await sleep(700); });
    await part('a storm', 4, dt => { view.yaw += dt * .8; }, async () => { run('clear'); run('weather storm now'); await sleep(500); });
    return { place, options: { ...O, idle: was.idle }, screen: [innerWidth, innerHeight, devicePixelRatio], parts: out };
  } finally {
    drive = F = rec.onFrame = null; Object.assign(intent, idle); O.idle = was.idle; sched.profile = was.profile; panel.measuring = false; running = false; run('clear'); run('weather clear now'); if (clock !== null) run(`time ${Math.floor(clock)}:${String(Math.floor(clock % 1 * 60)).padStart(2, '0')}`);
    run(`tp ${was.pos.join(' ')}`); if (!was.god) run('god off'); g('flight').setFlying(was.fly); if (!was.canFly) run('fly off'); Object.assign(view, was.view);
  }
}
/** one line for the player */
export const inShort = m => m.parts.map(p => `${p.name} ${Math.round(p.fps)}`).join(', ') + ' frames a second';
