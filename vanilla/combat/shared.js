// The moves. dur = seconds, hits = when the blade is sharp, next = from when a buffered blow or a dodge may cut it short,
// arc = half angle in radians, reach = blocks from the skin of both, dmg, kb / up = knock-back, stop = hit-stop (the attacker and the
// one who was hit freeze for that long: this is what makes a blow feel heavy, there is no screen shake), lunge = first
// speed of the step forward (blocks/s). push = how heavy a body (critters.json mass) this blow still throws like a light one; what is heavier than a blow can move
// stays where it is (vanilla/critters hurt). water = made while swimming. over = comes from above, so it lands on the head of whoever stands within that angle.
// Angles: 0 = ahead, + = to the left. tilt / from / to / r = the trail: its plane and the angles it sweeps. The body: poses.js.
// Every blow does dmg * BODY, on the head dmg * HEAD (twice as much).
export const BODY = .5, HEAD = 1, ENERGY = .5;
const WH = Array.from({ length: 14 }, (_, i) => .4 + i * .2);
export const MOVES = [
  { name: 'slash', dur: .62, hits: [.115], next: .3, arc: 1.3, reach: 2.6, dmg: 6, kb: 3.4, stop: .06, lunge: 5.6, tilt: .16, from: -1.8, to: 1.7, r: 2.2 },
  { name: 'back', dur: .62, hits: [.115], next: .3, arc: 1.3, reach: 2.6, dmg: 6, kb: 3.4, stop: .06, lunge: 5.6, tilt: -.22, from: 1.8, to: -1.7, r: 2.2 },
  { name: 'chop', dur: .74, hits: [.19], next: .38, arc: .8, reach: 2.9, dmg: 8, kb: 4.4, stop: .09, lunge: 7.4, tilt: 1.45, from: 2.1, to: -.85, r: 2.4, over: .5 },
  { name: 'finish', dur: 1.12, hits: [.3], next: .62, arc: 3.2, reach: 3, dmg: 12, kb: 10, up: 5, stop: .13, lunge: 7.4, tilt: .14, from: -2.6, to: 4.8, r: 2.7 },
  { name: 'spin', dur: 1.05, hits: [.15, .38], next: .62, arc: 3.2, reach: 3.2, dmg: 9, kb: 7, up: 3.6, stop: .09, lunge: 6.5, tilt: 0, from: -2.4, to: 9.6, r: 2.9 },
  { name: 'slam', dur: .82, hits: [0], next: .42, arc: 3.2, reach: 3.7, dmg: 14, kb: 12, up: 6, stop: .13, lunge: 0, tilt: 1.5, from: 1.6, to: -1.1, r: 2.6, over: .6, push: 5 },
  { name: 'flurry', dur: .19, hits: [.05], next: .125, arc: .9, reach: 3.2, dmg: 5, kb: .5, up: .3, stop: .02, lunge: 2.4, tilt: .5, from: 1.2, to: -1.2, r: 2.1 },
  // three seconds of storm: it drags everybody in, and the last blow throws them out
  { name: 'whirlwind', dur: 3.75, hits: [...WH, 3.22], next: 3.45, arc: 3.2, reach: 4.4, dmg: 7, kb: -2.4, up: 1.6, stop: .018, lunge: 6, tilt: 0, from: -2.4, to: 25, r: 3.9, last: { dmg: 22, kb: 15, up: 8, stop: .16 } },
  // in the water everything is slower and longer: a thrust with the whole body behind it, and a wide draw across with a turn of the hips
  { name: 'thrust', dur: .86, hits: [.24], next: .5, arc: .75, reach: 3.2, dmg: 7, kb: 3, stop: .07, lunge: 10, tilt: .1, from: -.5, to: .35, r: 2.7, water: true },
  { name: 'draw', dur: .95, hits: [.3], next: .56, arc: 1.7, reach: 2.8, dmg: 8, kb: 4, stop: .08, lunge: 5.5, tilt: -.25, from: 2, to: -2, r: 2.4, water: true },
];
export const M = Object.fromEntries(MOVES.map((m, i) => [m.name, i]));
export const DODGE = { dur: .56, iframes: .4, speed: 22.9, cost: .5, wait: .08 };
/** the numbers of the nth sharp moment (the last one of the whirlwind is different) */
export const blowOf = (mv, n) => mv.last && n === mv.hits.length - 1 ? { ...mv, ...mv.last } : mv;
/** how far the whole body has turned (radians) after T seconds of a move: the pose, the trail and the light all follow this */
export function turned(name, T) {
  const TAU = 6.2832;
  if (name === 'whirlwind') { const w = TAU * 9 / 2.95, a = .5, b = 3.05, c = .4; if (T <= 0) return 0; if (T < a) return w * T * T / (2 * a); if (T < b) return w * (T - a / 2); const u = Math.min(1, (T - b) / c); return w * (b - a / 2) + (TAU * 9 - w * (b - a / 2)) * (u * 1.6 + u * u * .4 - u * u * u); }
  const [t0, t1, n] = name === 'finish' ? [.13, .47, 1] : name === 'spin' ? [.03, .6, 2] : [0, 1, 0]; const u = Math.max(0, Math.min(1, (T - t0) / (t1 - t0))); return TAU * n * (1 - (1 - u) * (1 - u) * (1 + .6 * u));
}
/** does a move by someone at p looking along yaw touch a body (q = its feet, half width w, height h)? slack for the network */
export function touches(mv, p, yaw, q, w, h, slack = 0) {
  const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz); if (d - w > mv.reach + slack || q.y > p.y + 2.6 + slack || q.y + h < p.y - 1.1 - slack) return false; if (d < w + .6 || mv.arc > 3) return true;
  const a = Math.atan2(dx, dz) - yaw; return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) <= mv.arc + Math.atan2(w, d) + slack * .2;
}
/** the middle and radius of an animal's head in the world: k = its kind (head: [forward, height, radius]), q = its feet */
export function headOf(k, q, yaw, out) { const [f, y, r] = k.head; out.x = q.x + Math.sin(yaw) * f; out.y = q.y + y; out.z = q.z + Math.cos(yaw) * f; out.r = r; return out; }
const HD = { x: 0, y: 0, z: 0, r: 0 };
/** a blow from above that comes down on the head: within `over` radians and reach of the blade, and not too high */
export function onHead(mv, p, yaw, k, q, kyaw, slack = 0) {
  if (!mv.over || !k.head) return false; const h = headOf(k, q, kyaw, HD), dx = h.x - p.x, dz = h.z - p.z, d = Math.hypot(dx, dz), L = (mv.name === 'slam' ? 2.1 : mv.reach) + h.r + slack * .4; if (d > L || h.y - h.r > p.y + 2.7 || h.y + h.r < p.y + .1) return false;
  const a = Math.atan2(dx, dz) - yaw; return d < h.r + .5 || Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) <= mv.over + Math.atan2(h.r, d);
}
