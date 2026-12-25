// What creatures notice (game/senses): eyes, walls, darkness, grass, steps, sleepers, a goblin that goes and looks, the debug view (node tools/tests/senses.test.mjs).
import { arena, check } from './kit.mjs';
const { ok, end } = check('senses');
const { get, c, cl, s, p, a, X, Y, Z, id, world, server, ticks, floor, put } = await arena(); floor({ r: 26 });
const crit = get('system:critters'), G = get('system:goblins'), S = get('system:senses'), sv = get('system:survival'), cmd = l => get('commands').run(s, l), v = c.vel.get(s.e);
const clear = () => { for (const [e] of [...c.critter]) get('entities').remove(e); }, stand = (x, z) => Object.assign(p, { x: X + .5 + x, y: Y, z: Z + .5 + z });
cmd('time 12:00'); a.ground = true;
/** a goblin in the middle that looks to +z and never moves; what does it make of the player at x, z for so many seconds? */
function watch(x, z, secs = 4, { crouch = false, asleep = false, set } = {}) {
  clear(); const e = crit.add('goblin', X + .5, Y + .02, Z + .5), cr = c.critter.get(e); server.container.get('system:goblins').adopt(e, null, 0); a.crouch = crouch; stand(x, z); s.tread = null; let n = 0, at = null, r = null;
  G.all.delete(e); const m = crit.all.get(e); m.yaw = m.sp = 0; for (let i = 0; i < 20; i++) { m.yaw = cr.yaw = 0; server.tick(); } for (let i = 0; i < secs * 20; i++) { cr.yaw = 0; const q = c.pos.get(e); Object.assign(q, { x: X + .5, z: Z + .5 }); set?.(i); server.tick(); r = S.sense(e, .05, { who: [s.e], eyes: asleep ? 0 : 1, ears: asleep ? .5 : 1 }); n = r ? r.n : 0; if (n >= 1 && at === null) at = (i + 1) / 20; } a.crouch = false; return { n, at, r, e };
}
{ // eyes
  const near = watch(0, 4), mid = watch(0, 9), far = watch(0, 14); ok(near.at < mid.at && mid.at < far.at, `the nearer the sooner: ${near.at} s at 4 blocks, ${mid.at} s at 9, ${far.at} s at 14`); ok(near.at > .25 && mid.at > .6 && mid.at < 2, 'never at once: about a second to get away again');
  ok(watch(0, 18).n === 0, 'nobody further off than it can see'); ok(watch(0, -6).n === 0, 'not behind its back, as long as one stands still'); ok(watch(-9, 1).n === 0 && watch(-6, 3).at !== null, 'the cone ends at the side');
  for (let x = -3; x <= 3; x++) for (let y = 0; y < 3; y++) put(x, y, 4, 'stone'); const w = watch(0, 8); ok(w.n === 0, 'a wall is in the way'); ok(S.sees(w.e, { x: p.x, y: p.y, z: p.z }) === false, 'sees() knows it too');
  for (let x = -3; x <= 3; x++) for (let y = 0; y < 3; y++) put(x, y, 4, 'glass'); ok(watch(0, 8).at !== null, 'glass is not'); for (let x = -3; x <= 3; x++) for (let y = 0; y < 3; y++) put(x, y, 4, 0);
  const up = watch(0, 10), low = watch(0, 10, 4, { crouch: true }); put(0, 0, 10, 'tall_grass'); const grass = watch(0, 10, 4, { crouch: true }), tallg = watch(0, 10); put(0, 0, 10, 0); ok(up.at < low.at && grass.n === 0 && tallg.at !== null, `crouching: later (${up.at} s -> ${low.at} s), in high grass not at all, standing in it does not help`);
  cmd('time 0:00'); const dark = watch(0, 13), torch = (a.held = 'torch_orange', watch(0, 13)); a.held = ''; ok(dark.n === 0 && torch.at !== null, 'at night one is not seen at 13 blocks, with a torch in the hand one is'); cmd('time 12:00');
}
{ // ears
  const walk = (x0, z0, o = {}) => { v.x = 3; const r = watch(x0, z0, o.secs || 3, { ...o, set: i => { stand(x0 + (i % 40 < 20 ? i % 20 : 20 - i % 20) * .2, z0); } }); v.x = 0; return r; };
  const loud = walk(-2, -4), soft = walk(-2, -4, { crouch: true }), away = walk(-2, -9); ok(loud.n >= S.curious && loud.n < 1 && loud.r.heard < 1, `steps behind its back make it wonder (${loud.n.toFixed(2)}), but hearing is not knowing`); ok(soft.n === 0, 'who creeps is not heard at four blocks'); ok(away.n === 0, 'steps nine blocks away are not either');
  a.sprint = true; const run = walk(-2, -9); ok(run.n > 0, 'running is'); ok(run.r.why === 'heard running', 'and it knows what it was'); a.sprint = false;
  const deep = walk(-2, -4, { asleep: true }), by = walk(-1, -1.6, { asleep: true }); ok(deep.n === 0 && by.n > 0, 'a sleeper hears only who comes very close');
  const e = watch(0, -20, .3).e; S.noise({ x: X, y: Y, z: Z - 12 }, 'glass'); const k = [...S.knows(e).values()][0]; ok(k && k.e === 0 && k.why === 'heard glass break', 'a noise nobody made is noticed as well'); let err = ''; try { S.noise(p, 'burp'); } catch (x) { err = x.message; } ok(/burp/.test(err), 'an unknown noise is an error');
  for (let i = 0; i < 20 * 14; i++) { server.tick(); S.sense(e, .05, { who: [s.e] }); } ok(!S.knows(e).size, 'and forgotten after a while');
}
{ // a goblin
  sv.on = true; clear(); stand(0, -7); const heal = () => Object.assign(s.v, { hp: 10, out: 0, grace: 0, exp: 0 }), e = crit.add('goblin', X + .5, Y + .02, Z + .5), g = G.adopt(e, null, 0); c.critter.get(e).yaw = g.m.yaw = 0; g.notice = 0; g.job = { k: 'stand', t: 99 };
  for (let i = 0; i < 10; i++) { heal(); server.tick(); } ok(g.mode === 'idle' && g.job.k === 'stand', 'who stands still behind it is safe'); stand(18, -18); S.noise({ x: X - 8, y: Y, z: Z - 8 }, 'break', { k: 1.4 }); const did = new Set(); let near = 99; for (let i = 0; i < 20 * 14 && (i < 20 || g.job?.k === 'search'); i++) { heal(); server.tick(); if (g.job?.stage) did.add(g.job.stage); const q = c.pos.get(e); near = Math.min(near, Math.hypot(q.x - X + 8, q.z - Z + 8)); }
  ok(did.has('look'), `a noise: it stops and looks (${[...did].join(', ')}, up to ${near.toFixed(1)} blocks from it)`); ok(g.mode === 'idle' && g.job?.k !== 'search', 'finds nothing and goes back to what it was doing');
  S.forget(e); g.job = { k: 'stand', t: 99 }; g.do = null; g.notice = 0; const q = c.pos.get(e); let sure = null; for (let i = 0; i < 20 * 6 && sure === null; i++) { heal(); Object.assign(p, { x: q.x, y: Y, z: q.z + 8 }); if (g.mode === 'idle' && g.job?.k === 'stand') c.critter.get(e).yaw = g.m.yaw = 0; server.tick(); if (g.mode !== 'idle') sure = i / 20; } ok(sure > .4 && sure < 3, `who stands in front of it is found out after ${sure} s`);
  const T = cl.of('senses_view').length; cmd('eyes on'); cmd('ears on'); cmd('mind on'); ticks(6); const m = cl.of('senses_view'), E = m.at(-1).list.find(x => x.k === 'goblin'); ok(m.length > T && m.at(-1).on === 7 && E && E.state === g.mode, `the debug view tells what it is doing: ${E?.state}, ${E?.doing}, ${E?.why}`); cmd('eyes off'); cmd('ears off'); cmd('mind off'); const n = cl.of('senses_view').length; ok(cl.of('senses_view').at(-1).on === 0, 'and stops'); ticks(6); ok(cl.of('senses_view').length === n, 'nothing is sent when it is off');
}
end();
