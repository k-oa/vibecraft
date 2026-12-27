// Goblin camps: the structure, and the places in it that goblins use (vanilla/goblins/server.js). Both read the same numbers, so a bed is
// always inside a tent and a seat always looks at the fire. Coordinates are blocks from the middle; the weapon stash stands at 0,0.
// Four kinds of camp (KINDS), each turned four ways: PLANS[variant of the landmark]. What a plan holds:
//   fire, tents (middle of each, and which way it opens), gaps (angles of the ways through the fence), seats around the fire, a stump to
//   wrestle at, a dummy to shoot at from `range`, a field for the ball, a place to show off
const ZP = 0, XP = 1, ZM = 2, XM = 3;   // stairs rising towards +z, +x, -z, -x
const RISE = (x, z) => x > 0 ? XP : x < 0 ? XM : z > 0 ? ZP : ZM, POSTS = 56, R = 13;
const KINDS = [
  // hunters under hide tents, a wide yard
  { name: 'hides', tent: 'hide', fire: [5, 1], tents: [[-8, -6, 1, 0], [-8, 6, 1, 0], [4, -10, 0, 1]], ways: 4, turn: 0, stump: [-3, -2], dummy: [10, 7], range: [2.5, 7.5], field: [-1.5, 8], show: [1.5, -4.5] },
  // a war band: four tents in rows, watchtowers, banners, a high palisade with two gates
  { name: 'war', tent: 'war', fire: [-5, 1], tents: [[8, -5, -1, 0], [8, 5, -1, 0], [-1, -10, 0, 1], [-2, 10, 0, -1]], ways: 2, turn: 26, stump: [3, -4], dummy: [-11, -2], range: [-4.5, -6.5], field: [3.5, 5], show: [4.5, .5] },
  // the shaman's ring: round huts, totems, a big fire opposite the middle one, mushrooms and lanterns
  { name: 'shaman', tent: 'round', fire: [0, 6], tents: [[-9, 0, 1, 0], [9, 0, -1, 0], [0, -10, 0, 1]], ways: 4, turn: 5, stump: [5, -5], dummy: [-7, 8], range: [-5.5, -5.5], field: [6.5, 6.5], show: [-3.5, -4] },
  // trappers: open lean-tos, racks of hides and fish, stacks of wood
  { name: 'trappers', tent: 'lean', fire: [5, -3], tents: [[-8, -7, 1, 0], [-9, 3, 1, 0], [3, 10, 0, -1]], ways: 4, turn: 0, stump: [-2, 5], dummy: [11, 5], range: [3.5, 4.5], field: [-2.5, -6], show: [-3.5, 1.5] },
];
const cell = (x, z, q) => { for (; q > 0; q--) [x, z] = [-z, x]; return [x + 0, z + 0]; }, spot = ([x, z], q) => { const [a, b] = cell(x - .5, z - .5, q); return [a + .5, b + .5]; };
export const PLANS = []; for (const k of KINDS) for (let q = 0; q < 4; q++) {
  const fire = cell(...k.fire, q), step = POSTS / k.ways;
  PLANS.push({ name: k.name, kind: k, q, radius: R, posts: POSTS, fire, tent: k.tent, tents: k.tents.map(([x, z, dx, dz]) => { const [a, b] = cell(x, z, q), [c, d] = cell(dx, dz, q); return { x: a, z: b, dx: c, dz: d }; }),
    gaps: Array.from({ length: k.ways }, (_, n) => (k.turn + 2 + n * step) / POSTS * 6.2832 + q * 1.5708), seats: [0, 1, 2, 3, 4, 5].map(i => [fire[0] + .5 + Math.cos(i * 1.0472 + .5) * 2.9, fire[1] + .5 + Math.sin(i * 1.0472 + .5) * 2.9]),
    stump: cell(...k.stump, q), dummy: cell(...k.dummy, q), range: spot(k.range, q), field: spot(k.field, q), show: spot(k.show, q) });
}
/** the plain plan: what a camp without a number has */
export const CAMP = PLANS[0];
/** where somebody lies in tent i of a plan (two to a tent) and the way the body points */
export const bed = (plan, i, second) => { const t = plan.tents[i % plan.tents.length], s = second ? .75 : -.75; return { x: t.x + .5 + t.dz * s - t.dx * .4, z: t.z + .5 + t.dx * s - t.dz * .4, yaw: Math.atan2(t.dx, t.dz) }; };

const SKINS = [   // leather, rim, ridge, cloth, light
  { hide: 'acacia', rim: 'darkoak', top: 'acacia_planks', cloth: 'terracotta_red', light: 'jack_lantern' }, { hide: 'palm', rim: 'jungle', top: 'palm_planks', cloth: 'terracotta_yellow', light: 'paper_lantern' },
  { hide: 'maple', rim: 'darkoak', top: 'maple_planks', cloth: 'terracotta_orange', light: 'jack_lantern' }, { hide: 'spruce', rim: 'darkoak', top: 'spruce_planks', cloth: 'terracotta_white', light: 'lamp' },
];
const TENTS = {   // l = front (1) to back (-2), w = across (-3..3); put(l, y, w, block, state); side = stairs rising to the ridge
  hide(put, side, s) { for (let l = -2; l <= 1; l++) for (let w = -3; w <= 3; w++) { const h = 4 - Math.abs(w), edge = l === 1 || l === -2; if (w) put(l, h, w, (edge ? s.rim : s.hide) + '_stairs', side(w)); else { put(l, h, w, edge ? 'darkoak_planks' : s.top); if (l === 1) put(l, h + 1, w, 'beam'); } if (l === -2) for (let y = 1; y < h; y++) put(l, y, w, s.top); } },
  war(put, side, s) { TENTS.hide(put, side, s); for (const w of [-3, 3]) { for (let y = 1; y <= 4; y++) put(2, y, w, 'beam'); put(2, 3, w > 0 ? 2 : -2, s.cloth); put(2, 2, w > 0 ? 2 : -2, s.cloth); } put(1, 4, 0, s.cloth); put(0, 4, 0, s.cloth); put(-1, 4, 0, s.cloth); },
  round(put, side, s) { for (let l = -2; l <= 1; l++) for (let w = -3; w <= 3; w++) for (let y = 1; y <= 5; y++) { const d = ((l + .5) / 2.2) ** 2 + (w / 3.5) ** 2 + ((y - 1) / 4.1) ** 2, inner = ((l + .5) / 1.2) ** 2 + (w / 2.5) ** 2 + ((y - 1) / 3) ** 2; if (d <= 1.02 && inner > 1 && !(l >= 0 && Math.abs(w) < 2 && y < 3)) put(l, y, w, y === 3 ? s.cloth : (w + y) % 3 ? 'hay' : s.top); } put(-1, 5, 0, 'beam'); put(0, 5, 0, 'beam'); },
  lean(put, side, s) { for (let l = -2; l <= 1; l++) for (let w = -3; w <= 3; w++) { const y = l + 3 - (l > 0 ? 0 : 0); put(l, y, w, Math.abs(w) === 3 ? s.rim + '_planks' : s.top); if (l === -2) continue; } for (const w of [-3, 3]) { for (let y = 1; y < 4; y++) put(1, y, w, 'beam'); put(-1, 1, w, s.rim + '_planks'); } for (let w = -2; w <= 2; w++) if (w % 2) put(1, 3, w, 'moss'); },
};
export const goblin_camp = { down: true, variants: PLANS.length, build(set, over, r, k, v) {
  const plan = PLANS[v], K = plan.kind, s = SKINS[(v * 7 + (v >> 2)) % SKINS.length], Q = R, C = (x, z) => cell(x, z, plan.q), at = (x, y, z, b, st) => { const [a, c] = C(x, z); set(a, y, c, b, st); }, col = (x, z, h, b) => { for (let y = 1; y <= h; y++) at(x, y, z, b); };
  for (let x = -Q; x <= Q; x++) for (let z = -Q; z <= Q; z++) { const d = Math.hypot(x, z); if (d < Q - .5 + (r() - .5) * 1.6) over(x, 0, z, d < 3 || r() < .5 ? 'podzol' : 'dirt'); }   // trodden ground
  // the fire: embers in a ring of stones (logs, flames and the roast are drawn by vanilla/goblins/client.js)
  const [fx, fz] = plan.fire; over(fx, 0, fz, 'magma'); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) over(fx + a, 0, fz + b, 'cobblestone');
  for (const t of plan.tents) {
    const P = (l, w) => [t.x + t.dx * l + t.dz * w, t.z + t.dz * l + t.dx * w]; for (let l = -2; l <= 1; l++) for (let w = -2; w <= 2; w++) { const [x, z] = P(l, w); over(x, 0, z, 'hay'); }
    TENTS[plan.tent]((l, y, w, b, st) => { const [x, z] = P(l, w); set(x, y, z, b, st); }, w => { const d = -Math.sign(w); return RISE(t.dz * d, t.dx * d); }, s);
  }
  const totem = (x, z, h, top) => { col(x, z, h, 'darkoak_log'); at(x, h + 1, z, top); at(x, h + 2, z, 'beam'); }, banner = (x, z, h) => { col(x, z, h, 'beam'); const [a, c] = C(x + 1, z); for (let y = h - 2; y < h; y++) set(a, y, c, s.cloth); };
  // the fence: sharpened posts, lower and broken, or a high palisade
  const step = POSTS / K.ways; for (let i = 0; i < POSTS; i++) { const a = i / POSTS * 6.2832, n = ((i - K.turn) % step + step) % step, war = K.name === 'war', skip = K.name === 'shaman' ? i % 4 !== 1 : K.name === 'trappers' ? r() < .45 : war ? false : r() < .2; const h = war ? 3 + (i & 1) : 2 + (r() < .4 ? 1 : 0); if (n < 5 || skip) continue; for (let y = 1; y <= h; y++) at(Math.round(Math.cos(a) * Q), y, Math.round(Math.sin(a) * Q), war && y < 3 ? s.rim + '_log' : 'beam'); }
  const [sx, sz] = K.stump, [dx, dz] = K.dummy; at(sx, 1, sz, 'darkoak_log'); at(dx, 1, dz, 'hay'); at(dx, 2, dz, 'pumpkin');
  if (K.name === 'hides') {
    for (const [x, z] of [[11, -5], [-12, 0], [1, 12]]) totem(x, z, 3, s.light); at(-4, 1, 11, 'hay'); at(-5, 1, 11, 'hay'); at(-4, 2, 11, 'pumpkin'); at(11, 1, 3, 'bone_pile'); at(-6, 1, 0, 'torch_orange'); at(6, 1, 9, 'torch_orange'); at(0, 1, -8, 'torch_orange');
  } else if (K.name === 'war') {
    for (const [x, z] of [[-9, 7], [-8, -9]]) { for (const [a, b] of [[0, 0], [2, 0], [0, 2], [2, 2]]) col(x + a, z + b, 6, 'beam'); for (let a = -1; a <= 3; a++) for (let b = -1; b <= 3; b++) { at(x + a, 7, z + b, s.top); if ((a === -1 || a === 3 || b === -1 || b === 3) && (a + b) % 2 === 0) at(x + a, 8, z + b, 'beam'); } at(x + 1, 8, z + 1, s.light); }
    for (const [x, z] of [[-11, 3], [-11, -5], [11, 1], [11, -1]]) banner(x, z, 5); at(3, 1, -7, 'torch_orange'); at(3, 1, 8, 'torch_orange'); at(-8, 1, 4, 'bone_pile');
  } else if (K.name === 'shaman') {
    for (let i = 0; i < 8; i++) { const a = i * .7854 + .3927, x = Math.round(Math.cos(a) * 10.6), z = Math.round(Math.sin(a) * 10.6); if (Math.hypot(x - dx, z - dz) > 2.5) totem(x, z, 2 + (i * 3) % 4, i & 1 ? s.light : 'bone'); }
    for (const [x, z] of [[-4, -7], [5, -8], [-5, 4], [4, -2]]) at(x, 1, z, 'glow_mushroom'); at(-3, 1, -1, 'red_mushroom'); at(4, 1, 1, 'torch_green'); at(-4, 1, 1, 'torch_green');
  } else {
    const rack = (x, z, a, b) => { col(x, z, 3, 'beam'); col(x + a * 3, z + b * 3, 3, 'beam'); for (let i = 0; i <= 3; i++) at(x + a * i, 4, z + b * i, s.top); for (const i of [1, 2]) { at(x + a * i, 3, z + b * i, i & 1 ? s.cloth : 'terracotta_brown'); at(x + a * i, 2, z + b * i, i & 1 ? s.cloth : 'terracotta_brown'); } };
    rack(8, -9, 1, 1); rack(-3, -11, 1, 0); for (const [x, z] of [[-6, 9], [-5, 9], [-4, 9]]) { at(x, 1, z, s.rim + '_log'); at(x, 2, z, s.rim + '_log'); } at(-5, 3, 9, s.rim + '_log'); totem(11, -2, 2, s.light); totem(-12, -2, 2, s.light); at(8, 1, 8, 'torch_orange'); at(-3, 1, -3, 'torch_orange');
  }
} };
