// How well do goblins and trolls get about? node tools/dev/walkers.mjs [seed] [x y z] [seconds]: runs a server without pictures, puts a player there with a camp's goblins or a
// troll after him and counts how long each of them wants to go somewhere and does not get anywhere.
import { testServer, fakeClient } from '../tests/load.mjs';
export async function world(seed, at) {
  const { server } = await testServer({ biomes: true, seed }); const get = n => server.container.get(n), cl = fakeClient(server), c = get('ecs').c, status = get('system:status'); for (let i = 0; i < 20; i++) server.tick(); const s = [...get('sessions')][0], p = c.pos.get(s.e), a = c.avatar.get(s.e); get('commands').run(s, '/time 12:00');
  const stay = (x, y, z) => { Object.assign(p, { x, y, z }); a.ground = true; Object.assign(s.v, { hp: 10, out: 0 }); status.clear(s.e, 'safe'); }; stay(...at); get('system:survival').on = true; for (let i = 0; i < 60; i++) { stay(...at); server.tick(); }
  return { server, get, cl, c, s, stay, status, crit: get('system:critters'), G: get('system:goblins'), T: get('system:trolls'), wld: get('world'), phys: get('physics') };
}
/** follows one body: seconds in which it wanted to walk (sp > .6, not in the air or stunned) but came less than a third of that far */
export function meter(w) {
  const M = new Map(); return { M, tick(dt = .05) { for (const [e, m] of w.crit.all) { if (!m.own) continue; const p = w.c.pos.get(e), cr = w.c.critter.get(e); if (!p) continue; let q = M.get(e); if (!q) M.set(e, q = { x: p.x, z: p.z, t: 0, want: 0, stuck: 0, all: 0, run: 0, worst: 0, name: m.k.name, at: null }); q.t += dt; if ([1, 2, 3, 6].includes(cr.state) && m.sp > .6 && !w.status.has(e, 'stunned')) q.want += Math.min(m.sp, 3) * dt; if (q.t >= 1) { const got = Math.hypot(p.x - q.x, p.z - q.z); q.all++; if (q.want > .6 && got < q.want * .25) { q.stuck++; q.run++; w.onStuck?.(e, m, p, q, got); if (q.run > q.worst) { q.worst = q.run; q.at = [p.x.toFixed(1), p.y.toFixed(1), p.z.toFixed(1)].join(' '); } } else q.run = 0; q.x = p.x; q.z = p.z; q.t = q.want = 0; } } } };
}
