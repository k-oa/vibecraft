// Biomes, weather, wetness, lightning, TNT, animals and the feel of the ground (node tools/tests/ambience.test.mjs).
import { testServer, fakeClient, shared } from './load.mjs';
import { cellId } from '../../shared/world/coords.js';
import { createMovement } from '../../shared/physics/movement.js';
import { VoxelPhysics } from '../../shared/physics/VoxelPhysics.js';
let bad = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; };

// ---- biomes: the two ways of asking for a block agree, everything named exists, variety
const S = await shared(), T = S.terrain, names = new Set(S.res.critters.kinds.map(k => k.name)), found = new Set();
ok(T.biomes.length >= 40 && T.biomes.every(b => (b.critters || []).every(n => names.has(n))), `${T.biomes.length} biomes, and their animals exist`);
for (let x = -14000; x <= 14000; x += 260) for (let z = -14000; z <= 14000; z += 260) found.add(T.biome(x, z).name); ok(found.size === T.biomes.length, `all of them are on the map (${found.size})`);
ok(T.biomes.every(b => S.res.sky.biomes[b.name] === undefined || S.res.sky.profiles[S.res.sky.biomes[b.name]]), 'their skies exist');
const { rig } = await import('../../game/critters/models.js'); let rigs = 0; for (const k of S.res.critters.kinds) for (let v = 0; v < (k.variants || 1); v++) if (rig(k.name, v).length) rigs++; ok(rigs > 60, `${S.res.critters.kinds.length} animals, ${rigs} looks`);

// ---- server
const { server } = await testServer(), k = server.container, get = n => k.get(n), cl = fakeClient(server), w = cl.of('welcome')[0], world = get('world'), reg = get('registry'), id = n => reg.id(n), c = get('ecs').c, ticks = n => { for (let i = 0; i < n; i++) server.tick(); };
ticks(40); const s = [...get('sessions')][0], p = c.pos.get(s.e), X = Math.round(w.spawn.x), Z = Math.round(w.spawn.z), Y = 150; get('system:structure').enabled = false; const W = get('system:weather'), crit = get('system:critters');
const fill = (r, y0, y1, n) => { for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (let y = y0; y <= y1; y++) world.set(X + i, y, Z + j, n ? id(n) : 0); };
fill(7, Y - 4, Y - 1, 'dirt'); fill(7, Y, Y + 5, null); Object.assign(p, { x: X + .5, y: Y, z: Z + 5.5 });
// building in a meadow: a tapped flower gives way to the block
world.set(X, Y, Z + 2, id('poppy')); cl.send('place', { item: get('items').byName.get('stone').id, hit: { x: X, y: Y, z: Z + 2, face: 4, py: Y + .5, prev: { x: X, y: Y, z: Z + 3 } }, look: { x: 0, z: -1 } }); ticks(3);
ok(world.id(X, Y, Z + 2) === id('stone') && !world.id(X, Y, Z + 3), 'a block placed on a flower takes its place'); world.set(X, Y, Z + 2, 0);
// weather kinds and wetness
W.set('rain', true); ticks(20 * 8); const wet1 = c.wet.get(s.e).v; ok(wet1 > 20, `rain soaks a player under the open sky (${wet1} %)`);
world.set(X, Y + 3, Z + 5, id('stone')); ticks(20 * 12); const wet2 = c.wet.get(s.e).v; ok(wet2 < wet1, `a roof keeps it off and they dry (${wet2} %)`); world.set(X, Y + 3, Z + 5, 0);
get('system:fire').ignite(X, Y - 1, Z, 2); world.set(X + 1, Y, Z, id('wood')); get('system:fire').ignite(X + 1, Y, Z, 2); ticks(20 * 20); ok(get('cellStates').layer('fire').size === 0, 'rain puts fires out');
W.set('clear', true); const before = cl.of('lightning').length; W.strike(X, Y - 1, Z); ticks(2); ok(cl.of('lightning').length === before + 1, 'lightning reaches the clients');
// a sandstorm only where it is dry, snow in the cold
const st = W.state; st.terrain = T; st.v.fall = 1; const at = n => { for (let i = 0; i < 90000; i++) { const x = (i % 300) * 70 - 10000, z = (i / 300 | 0) * 70 - 10000; if (T.biome(x, z).name === n) return st.local(x, 90, z); } }; ok(at('desert') === 'sand' && at('tundra') === 'snow' && at('plains') === 'rain' && at('volcanic') === 'ash', 'bad weather is sand in the desert, snow in the tundra, ash by volcanoes, rain elsewhere'); st.terrain = get('terrain'); st.v.fall = 0; W.set('clear', true);
// TNT
get('cellStates').layer('fire'); fill(7, Y - 4, Y - 1, 'dirt'); Object.assign(p, { x: X + 90, y: Y + 40, z: Z }); ticks(5); Object.assign(p, { x: X + .5, y: Y, z: Z + 7.5 }); world.set(X, Y, Z, id('tnt')); world.set(X + 2, Y, Z, id('tnt'));
ok(get('system:tnt').prime(X, Y, Z), 'TNT lights'); ok(world.id(X, Y, Z) === 0 && c.primed.size === 1, 'and leaves its place as a hissing entity'); for (let i = 0; i < 20 * 6 && cl.of('explosion').length < 2; i++) server.tick();
ok(cl.of('explosion').length === 2, 'it explodes, and sets off the TNT next to it'); let holes = 0; for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) for (let y = Y - 4; y < Y; y++) if (!cellId(world.cell(X + i, y, Z + j))) holes++; ok(holes > 25, `leaving a crater (${holes} blocks)`);
// animals
fill(7, Y - 4, Y - 1, 'stone'); fill(7, Y, Y + 5, null); for (let i = -7; i <= 7; i++) for (const y of [Y, Y + 1]) { world.set(X + i, y, Z - 7, id('stone')); world.set(X + i, y, Z + 7, id('stone')); world.set(X - 7, y, Z + i, id('stone')); world.set(X + 7, y, Z + i, id('stone')); }
Object.assign(p, { x: X + .5, y: Y, z: Z + 5 }); const e = crit.add('sheep', X + .5, Y + .5, Z - 3), a = { ...c.pos.get(e) }; ticks(20 * 25); const b = c.pos.get(e); ok(b && Math.hypot(b.x - a.x, b.z - a.z) > .5 && Math.abs(b.y - Y) < 1.6, 'a sheep wanders about and stays on the ground');
const y1 = c.vel.get(s.e); c.avatar.get(s.e).held = 'throw'; for (const [q] of c.critter) if (q !== e) get('entities').remove(q); c.critter.get(e).state = 0; Object.assign(c.pos.get(e), { x: X - 1, y: Y, z: Z - 2 }); ticks(20 * 8);
const g = c.pos.get(e); ok(Math.hypot(g.x - p.x, g.z - p.z) < 4.5, `it comes to someone with an apple (${Math.hypot(g.x - p.x, g.z - p.z).toFixed(1)} blocks away)`); c.avatar.get(s.e).held = ''; void y1;
const net = e; cl.send('interact', { id: net }); ticks(2); ok(cl.of('critter_fx').some(m => m.id === net && m.fx === 1), 'petting it makes hearts');
const all = S.res.critters.kinds.map(q => crit.add(q.name, X, Y + 1, Z)); ticks(20 * 20); ok(all.every(q => { const v = c.pos.get(q); return !v || Number.isFinite(v.x + v.y + v.z); }), 'every kind can live for 20 seconds');

// ---- the ground: ice slides, slime bounces, mud slows
const cells = new Map(), access = { cell: (x, y, z) => y < 0 ? S.registry.id(cells.get('floor')) : 0 }, ph = new VoxelPhysics(S.registry, S.shapes, access), mv = createMovement({ physics: ph, registry: S.registry, shapes: S.shapes, rules: S.res.rules, wind: null });
function run(floor, sec, i, from = { y: 0, vx: 0, vy: 0 }) { cells.set('floor', floor); const q = { x: .5, y: from.y, z: .5 }, body = { vx: from.vx, vy: from.vy, vz: 0, ground: true }; let top = 0, hit = false; for (let n = 0; n < sec * 60; n++) { mv.step(q, body, i, 0, 1 / 60); if (body.bounced) hit = true; if (hit) top = Math.max(top, q.y); } return { x: q.x, top, vx: body.vx }; }
const still = { mx: 0, mz: 0, jump: false }, go = { mx: 1, mz: 0, jump: false };
const ice = run('ice', 1, still, { y: 0, vx: 5, vy: 0 }).x, stone = run('stone', 1, still, { y: 0, vx: 5, vy: 0 }).x; ok(ice > stone * 3, `you slide on ice (${ice.toFixed(1)} against ${stone.toFixed(1)} blocks)`);
const slime = S.registry.defs.find(d => d && d.bounce > .5); ok(run(slime.name, 3, still, { y: 6, vx: 0, vy: 0 }).top > 1.5, `${slime.name} throws you back up`);
const slow = S.registry.defs.find(d => d && d.slow < 1 && S.registry.collision[d.id]); ok(run(slow.name, 1, go).x < run('stone', 1, go).x * .9, `${slow.name} slows you down`);
if (bad) { console.log(bad + ' FAILED'); process.exit(1); } console.log('all ambience tests passed'); process.exit(0);
