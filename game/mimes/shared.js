// Shared by server and client: what a mime is doing. dur: seconds; loop: until something else begins. Numbers are sent: add at the end.
import { GI } from '../../client/render/models/gestures.js';
export const ACTS = {
  none: {}, wall: { loop: true }, box: { loop: true }, rope: { loop: true }, ladder: { dur: 7.4 }, wind: { loop: true }, flower: { dur: 7 }, balloon: { dur: 7.5 }, dog: { loop: true }, chair: { loop: true },
  lean: { loop: true }, umbrella: { loop: true }, bed: { loop: true }, mirror: { loop: true }, shadow: { loop: true }, freeze: { loop: true }, bow: { dur: 2.6 }, tug: { loop: true }, catch: { loop: true }, hush: { dur: 1.7 },
  heart: { dur: 2.8 }, build: { dur: .9 }, boxin: { dur: 1.1 }, lasso: { dur: 1.3 }, hammer: { dur: 1.25 }, shield: { loop: true }, sob: { dur: 2.6 }, point: { dur: 2.4 }, gift: { dur: 3.2 }, stairs: { dur: 5 },
  lift: { dur: 6.6 }, bump: { dur: 1.7 }, nono: { dur: 1.4 }, clap: { dur: 2.2 }, die: { dur: 3 }, door: { dur: 1 }, jeer: { dur: 2.6 }, fly: { loop: true }, twist: { dur: 2.45 },
};
export const NAMES = Object.keys(ACTS), A = Object.fromEntries(NAMES.map((n, i) => [n, i]));
/** gestures everybody knows (client/render/models/gestures.js) follow the acts */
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
    let out = other ? other(lo, hi) : none; if (!other) none.length = 0; if (!c.glass.size) return out;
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
