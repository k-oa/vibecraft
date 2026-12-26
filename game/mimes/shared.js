// Shared by server and client: what a mime is doing. dur: seconds; loop: until something else begins. Numbers are sent: add at the end.
// An act that lasts has three parts: how it begins (start: seconds), what goes round (once begun it goes on as long as there is a reason: rain, night), and how it ends (end: seconds, the clip `<name>.end`).
import { GI } from '../../client/anim/clips/gestures.js';
export const ACTS = {
  none: {}, wall: { loop: true }, box: { loop: true }, rope: { loop: true }, ladder: { dur: 7.4 }, wind: { loop: true, start: .9, end: 1.4 }, flower: { dur: 7 }, balloon: { dur: 7.5 }, dog: { loop: true, start: 1.3, end: 1.9 }, chair: { loop: true, start: 2.2, end: 1.9 },
  lean: { loop: true }, umbrella: { loop: true, start: 3, end: 2.1 }, bed: { loop: true, start: 3, end: 2.6 }, mirror: { loop: true }, shadow: { loop: true }, freeze: { loop: true }, bow: { dur: 2.6 }, tug: { loop: true }, catch: { loop: true }, hush: { dur: 1.7 },
  heart: { dur: 2.8 }, build: { dur: .9 }, boxin: { dur: 1.1 }, lasso: { dur: 1.3 }, hammer: { dur: 1.25 }, shield: { loop: true }, sob: { dur: 2.6 }, point: { dur: 2.4 }, gift: { dur: 3.2 }, stairs: { dur: 5 },
  lift: { dur: 6.6 }, bump: { dur: 1.7 }, nono: { dur: 1.4 }, clap: { dur: 2.2 }, die: { dur: 3 }, door: { dur: 1 }, jeer: { dur: 2.6 }, fly: { loop: true }, twist: { dur: 2.45 },
  brace: { loop: true, end: .9 }, floor: { loop: true }, plop: { dur: 1.9 }, float: { loop: true },
};
export const NAMES = Object.keys(ACTS), A = Object.fromEntries(NAMES.map((n, i) => [n, i]));
/** gestures everybody knows (client/anim/clips/gestures.js) follow the acts */
export const GEST = 64, gest = n => GEST + GI[n];
/** when something happens in an act (seconds): the server does it, the client shows it */
export const BEAT = { build: .55, boxin: [.45, .85], lasso: .6, hammer: .72, gift: 1.9, door: .4, fly: 1.5, twist: 2.15 };
/** animals of balloons (balloons.js): what comes out of the hands is settled by who it is and how many acts it has done, so both sides know */
export const PETS = ['balloon_dog', 'balloon_rabbit', 'balloon_giraffe', 'balloon_bird'], MOST = 3, petOf = (look, n) => { const h = Math.imul(look ^ n * 40503, 2654435761) >>> 0; return { kind: (h >>> 9) % 4, colour: (h >>> 17) % 5 }; };
/** how long glass lasts that is put up in a fight (seconds): a pane held up as a shield, a door slammed shut, a box one is caught in, one that missed */
export const LIFE = { shield: 5, door: 14, trap: 10, miss: 6.6 };
/** how long one round of a number that goes round is; tug: until the bows */
export const LAST = { wall: 26.5, box: 14, rope: 10.6, lean: 8.8, tug: 11.3 };
export const CATCH = 1.5, THROW = 2 * CATCH;   // an invisible ball: from one to the other, and there and back
export { dice, isFemale } from '../goblins/shared.js';
export const KIND = ['showman', 'copycat', 'trickster'], kindOf = look => (look >>> 3) % 3;

// ---- things that are not there but have a place in the world: entities with the component `mimeprop` {k, q: yaw, left: seconds until it is gone when nobody uses it}. Nobody but mimes can use
// them; every mime may use everybody's. still: how it looks when nobody plays with it (client/props.js). slots: where one stands to use it, and for which act: [x, z, yaw, act], in the space of the prop.
/** a thing nobody uses is gone at once, unless another mime is this near and could take it up: then it stays for LINGER seconds */
export const LINGER = 6, COMPANY = 12;
export const PROP = [
  { name: 'rope', still: [['rope', { from: [0, .05, -2.4], to: [0, .05, 2.4], a: .3 }]], slots: [[0, -2.5, 0, 'rope'], [0, 2.5, Math.PI, 'rope'], [0, -1.5, 0, 'tug'], [0, 1.5, Math.PI, 'tug']] },
  { name: 'ladder', still: [['ladder', { a: .34 }]], slots: [[0, -.5, 0, 'ladder'], [0, .5, Math.PI, 'brace']] },
  { name: 'bed', still: [['bed', { a: .3 }]], slots: [[-.95, 0, 0, 'bed'], [1.1, -.5, -Math.PI / 2, 'hush']] },
  { name: 'chair', still: [['chair', { a: .3 }]], slots: [[0, .06, 0, 'chair']] },
  { name: 'counter', still: [['counter', { a: .3 }]], slots: [[-.72, 0, 0, 'lean'], [.72, 0, Math.PI, 'lean'], [-.5, 0, Math.PI / 2, 'stairs']] },
  { name: 'floor', still: [['floor', { a: .3 }]], slots: [[0, -.4, 0, 'floor'], [0, 9.2, Math.PI, 'floor']] },
], KP = Object.fromEntries(PROP.map((p, i) => [p.name, i]));
/** the prop an act needs: [kind, slots that will do] */
export const NEEDS = {}; PROP.forEach((p, k) => p.slots.forEach((s, i) => { const n = NEEDS[s[3]] || (NEEDS[s[3]] = [k, []]); n[1].push(i); }));
/** a floor in the air: steps up, a way across, steps down (z along the prop: 0 .. FLOOR.long). How high it is there */
export const FLOOR = { steps: 4, rise: .32, run: .45, flat: 5.2, wide: .9 }; FLOOR.long = FLOOR.steps * FLOOR.run * 2 + FLOOR.flat; FLOOR.top = FLOOR.steps * FLOOR.rise;
export const floorY = z => { const a = Math.min(z, FLOOR.long - z); return a <= 0 ? 0 : Math.min(FLOOR.steps, Math.ceil(a / FLOOR.run)) * FLOOR.rise; };
/** where a slot of the prop q at p is in the world */
export function slotAt(q, p, i) { const [x, z, yaw] = PROP[q.k].slots[i], s = Math.sin(q.q), c = Math.cos(q.q); return { x: p.x + x * c + z * s, y: p.y, z: p.z - x * s + z * c, yaw: q.q + yaw }; }
/** the balloon a mime hangs on or holds (act balloon, fly): its middle over the feet and radius at second t, or null. Arrows pop it */
export const balloonAt = (name, t) => name === 'fly' ? (t > 1.5 ? [3.05, .48] : null) : name === 'balloon' && t > 2.6 && t < 6.45 ? [2.86 + .95 * Math.max(0, Math.min(1, (t - 3) / 1.6)), .36] : null;

// ---- glass. k 0: a wall, 1: a box, 2: a door that is open (nothing is in the way yet; shut, it is a wall). Boxes are axis-aligned, so a wall faces one of four ways (q quarter turns)
export const WALL = { w: 1.3, h: 2.6, d: .07 }, BOX = { r: 1.02, h: 2.45, d: .07 };
const cache = new WeakMap(), NONE = [];
/** the solid parts of a piece of glass standing at p = {x, y, z}: [[x0, y0, z0, x1, y1, z1], ...]; each one is marked .glass = e */
export function panes(g, p, e) {
  if (g.k === 2) return NONE; const c = cache.get(g); if (c && c.x === p.x && c.y === p.y && c.z === p.z && c.k === g.k && c.q === g.q) return c.list; let L;
  if (g.k === 0) { const { w, h, d } = WALL, X = g.q & 1 ? d : w, Z = g.q & 1 ? w : d; L = [[p.x - X, p.y, p.z - Z, p.x + X, p.y + h, p.z + Z]]; }
  else { const { r, h, d } = BOX, R = r + d * 2; L = [[p.x - R, p.y, p.z + r, p.x + R, p.y + h, p.z + R], [p.x - R, p.y, p.z - R, p.x + R, p.y + h, p.z - r], [p.x + r, p.y, p.z - R, p.x + R, p.y + h, p.z + R], [p.x - R, p.y, p.z - R, p.x - r, p.y + h, p.z + R], [p.x - R, p.y + h, p.z - R, p.x + R, p.y + h + .1, p.z + R]]; }
  L.forEach((b, i) => { b.glass = e; if (i < 4) b[1] -= .6; }); /* a little into the ground: on a slope nobody slips out underneath */ cache.set(g, { x: p.x, y: p.y, z: p.z, k: g.k, q: g.q, list: L }); return L;
}
/** makes the glass of `c.glass` solid for everything that asks this physics (shared/physics/VoxelPhysics.js: extraBoxes), on top of what is there already (machines). at(e) = its place */
export function solidGlass(physics, c, at) {
  const other = physics.extraBoxes, none = [];
  physics.extraBoxes = (lo, hi) => {
    let out = other ? other(lo, hi) : none; if (!other) none.length = 0; if (!c.glass.size || physics.noGlass) return out;
    for (const [e, g] of c.glass) { const p = at(e); if (!p || p.x + 2 < lo[0] || p.x - 2 > hi[0] || p.z + 2 < lo[2] || p.z - 2 > hi[2]) continue; for (const b of panes(g, p, e)) if (b[0] <= hi[0] && b[3] >= lo[0] && b[1] <= hi[1] && b[4] >= lo[1] && b[2] <= hi[2] && b[5] >= lo[2]) out.push(b); }
    return out;
  };
}
/** where the way from a to b (points) first meets glass: {e, b, t (0..1), x, y, z}, or null */
export function through(c, at, a, b, r = 0) {
  let best = null; const d = [b.x - a.x, b.y - a.y, b.z - a.z], o = [a.x, a.y, a.z];
  for (const [e, g] of c.glass) { const p = at(e); if (!p || Math.abs(p.x - a.x) > 6 + Math.abs(d[0]) || Math.abs(p.z - a.z) > 6 + Math.abs(d[2])) continue;
    for (const q of panes(g, p, e)) { let t0 = 0, t1 = 1, ok = true; for (let i = 0; i < 3 && ok; i++) { const l = q[i] - r, h = q[i + 3] + r; if (Math.abs(d[i]) < 1e-9) { if (o[i] < l || o[i] > h) ok = false; continue; } let u = (l - o[i]) / d[i], v = (h - o[i]) / d[i]; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) ok = false; } if (ok && (!best || t0 < best.t)) best = { e, b: q, t: t0, x: o[0] + d[0] * t0, y: o[1] + d[1] * t0, z: o[2] + d[2] * t0 }; } }
  return best;
}
