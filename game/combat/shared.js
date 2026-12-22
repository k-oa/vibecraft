// The moves. dur = seconds, hits = when the blade is sharp, next = from when a buffered blow or a dodge may cut it short,
// arc = half angle in radians, reach = blocks from the skin of both, dmg, kb / up = knock-back, stop = hit-stop (the attacker and the
// one who was hit freeze for that long: this is what makes a blow feel heavy, there is no screen shake), lunge = first
// speed of the step forward (blocks/s). Angles: 0 = ahead, + = to the left. tilt / from / to / r = the trail: its plane and the angles it sweeps.
export const MOVES = [
  { name: 'slash', dur: .36, hits: [.085], next: .2, arc: 1.25, reach: 2.6, dmg: 6, kb: 3.4, stop: .055, lunge: 5, tilt: .16, from: -1.7, to: 1.5, r: 2.1 },
  { name: 'back', dur: .36, hits: [.085], next: .2, arc: 1.25, reach: 2.6, dmg: 6, kb: 3.4, stop: .055, lunge: 5, tilt: -.22, from: 1.7, to: -1.5, r: 2.1 },
  { name: 'chop', dur: .4, hits: [.115], next: .25, arc: .75, reach: 2.9, dmg: 8, kb: 4.4, stop: .07, lunge: 6.8, tilt: 1.45, from: 1.9, to: -.75, r: 2.3 },
  { name: 'finish', dur: .58, hits: [.15], next: .44, arc: 3.2, reach: 2.8, dmg: 12, kb: 9, up: 4.4, stop: .11, lunge: 4.6, tilt: .05, from: -2.4, to: 4.6, r: 2.5 },
  { name: 'spin', dur: .62, hits: [.12, .3], next: .48, arc: 3.2, reach: 3.2, dmg: 9, kb: 7, up: 3.6, stop: .08, lunge: 5.5, tilt: 0, from: -2.4, to: 9.6, r: 2.9 },
  { name: 'slam', dur: .5, hits: [0], next: .34, arc: 3.2, reach: 2.7, dmg: 14, kb: 7, up: 5, stop: .12, lunge: 0, tilt: 1.5, from: 1.6, to: -1.1, r: 2.4 },
  { name: 'flurry', dur: .15, hits: [.045], next: .12, arc: .9, reach: 3.2, dmg: 5, kb: .5, up: .3, stop: .02, lunge: 2.4, tilt: .5, from: 1.2, to: -1.2, r: 2.1 },
  { name: 'whirlwind', dur: 1.05, hits: [.1, .3, .5, .7, .88], next: .95, arc: 3.2, reach: 4.2, dmg: 8, kb: 5, up: 3, stop: .05, lunge: 7, tilt: 0, from: -2.4, to: 25, r: 3.8 },
];
export const M = Object.fromEntries(MOVES.map((m, i) => [m.name, i]));
export const DODGE = { dur: .36, iframes: .34, speed: 12, cost: .16, wait: .1 };
/** does a move by someone at p looking along yaw touch a body (q = its feet, half width w, height h)? slack for the network */
export function touches(mv, p, yaw, q, w, h, slack = 0) {
  const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz); if (d - w > mv.reach + slack || q.y > p.y + 2.6 + slack || q.y + h < p.y - 1.1 - slack) return false; if (d < w + .6 || mv.arc > 3) return true;
  const a = Math.atan2(dx, dz) - yaw; return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) <= mv.arc + Math.atan2(w, d) + slack * .2;
}
