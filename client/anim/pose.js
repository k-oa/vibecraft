// A pose that belongs to nobody. Clips (client/anim/clips/) write it through a Pen; body.js puts it on a body of any size. Nothing here knows three.js, a mob or a model.
//
// Units: angles in radians, lengths in metres of the reference body (1.8 m, hips at .675 m, arms .675 m). Another body multiplies them by its own legs and arms.
// Signs: x of an arm or a leg: - = ahead, + = behind. Arms go up to -3.1. Elbow: - = bent. Knee: + = bent. Everything faces +z, its left is +x.
//
//   R(x, z, e)  L(x, z, e)      an arm: x, z (to the side: right arm - = out, left arm + = out), elbow
//   both(x, z, e)               both arms alike, z as for the right one (- = out)
//   hand(side, x, y, z, pole)   the hand goes to a point in front of the body (feet 0, side 1 = left, -1 = right); the elbow bends towards pole [out, up, ahead]
//   rh lh rt lt (x, y, z)       a hand on the own head, in head pixels (x out to that side, y from the chin, z ahead: 4 = the face); rt, lt: over the hat
//   grip(side, point)           the hand holds a point of the world (a prop, a ledge, the back of a troll) wherever the body goes
//   knee(side, of, x, y, z)     the hand lies on a knee (of: whose, 1 or -1), in pixels from it
//   legs(rx, rk, lx, lk)        thigh and knee of the right, then of the left leg;  spread(r, l): legs apart (both + = out)
//   foot(side, x, y, z)         a foot goes to a point (pixels, feet 0);  footGrip(side, point): to a point of the world
//   torso(x, y, z)  head(x, y, z)        ADDED: bends what is there. trunk(...), look(...): set instead
//   tilt(y, z)  pitch(a)  roll(a)        ADDED: the whole body, round the hips
//   side(d)  fwd(d)  up(d)               ADDED: moves the whole body
//   down(d)                              ADDED: the hips sink by d because both knees bend (less than nothing: up)
//   shrug(side, x, y, z)                 a shoulder leaves its place (pixels): reach and weight
//   squash(s)                            + = flatter and wider, - = longer
//   air(k)  seat(y)                      k: how far the body has left the ground;  seat: hips at a height (pixels)
//   wings(open, up, wrap)                bodies that have them: open 1 = spread wide, -1 = folded at the back; up: raised (a beat goes from .7 to -.5); wrap 1 = closed round somebody in front
//   coil(k)  lash(a)                     a long tail: wound round what stands in front;  swung out straight to a side
//   item(tilt)  twirl(a)  toss(h, t)     the thing in the hand: against the forearm, round the finger, thrown up
//
// NOBODY HAS TO KEEP FEET ON THE FLOOR. Whatever a clip does to legs and trunk, the body is set down on its lowest point: feet, a knee, the seat, the back, the head
// (body.js, rest). Bend the knees and it crouches; bend them right back and it kneels; pitch(-1.57) and it lies down. up() lifts it off.
export const PX = 1.8 / 32, TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k, sm = t => { t = clamp(t); return t * t * (3 - 2 * t); }, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
/** the parts of a body a clip can use. armR, armL and legs have one owner at a time; the others add up */
export const PARTS = ['armR', 'armL', 'legs', 'spine', 'head', 'body', 'item'];
const NUM = ['x', 'y', 'z', 'rx', 'ry', 'rz', 'spin', 'ux', 'uy', 'uz', 'nx', 'ny', 'nz', 'ns', 'Rx', 'Ry', 'Rz', 'Re', 'Rf', 'Rsx', 'Rsy', 'Rsz', 'Lx', 'Ly', 'Lz', 'Le', 'Lf', 'Lsx', 'Lsy', 'Lsz',
  'rt', 'ro', 'rk', 'rf', 'lt', 'lo', 'lk', 'lf', 'air', 'seat', 'seatK', 'sq', 'item', 'itemK', 'twirl', 'toss', 'tossT', 'jaw', 'tail', 'point', 'pointK', 'pull', 'wing', 'wingUp', 'wrap', 'coil', 'lash'];
export function newPose() { const p = { holds: [], feet: [], props: [], fx: [] }; for (const n of NUM) p[n] = 0; return p; }
export function clearPose(p) { for (const n of NUM) p[n] = 0; p.Rz = -.06; p.Lz = .06; p.Re = p.Le = -.1; p.holds.length = p.feet.length = p.props.length = p.fx.length = 0; return p; }
const DOWN = [.75, -1, -.2];

export class Pen {
  constructor(pose = newPose()) { this.p = pose; this.gate = {}; this.mirror = false; this.seen = null; this.open(1); }
  /** how much of each part the next clip gets */
  open(k, gates = null) { for (const n of PARTS) this.gate[n] = gates ? gates[n] * k : k; this.mirror = false; return this; }
  g(part, k) { if (this.seen && k > .02) this.seen.add(part); return this.gate[part] * clamp(k); }
  arm(s, x, z, e, k) { const p = this.p, right = s < 0, w = this.g(right ? 'armR' : 'armL', k); if (w <= 0) return; if (right) { p.Rx = mix(p.Rx, x, w); p.Ry *= 1 - w; p.Rz = mix(p.Rz, z, w); p.Re = mix(p.Re, e, w); p.Rf *= 1 - w; } else { p.Lx = mix(p.Lx, x, w); p.Ly *= 1 - w; p.Lz = mix(p.Lz, z, w); p.Le = mix(p.Le, e, w); p.Lf *= 1 - w; } for (const h of p.holds) if (h.s === s) h.k *= 1 - w; }
  R(x, z, e, k = 1) { if (this.mirror) this.arm(1, x, -z, e, k); else this.arm(-1, x, z, e, k); }
  L(x, z, e, k = 1) { if (this.mirror) this.arm(-1, x, -z, e, k); else this.arm(1, x, z, e, k); }
  both(x, z, e, k = 1) { this.arm(-1, x, z, e, k); this.arm(1, x, -z, e, k); }
  /** added to an arm that is already posed */
  sway(s, x, z = 0, e = 0) { if (this.mirror) { s = -s; z = -z; } const p = this.p, r = s < 0, w = this.g(r ? 'armR' : 'armL', 1); if (r) { p.Rx += x * w; p.Rz += z * w; p.Re += e * w; } else { p.Lx += x * w; p.Lz += z * w; p.Le += e * w; } }
  hold(s, space, x, y, z, k, pole, of) { if (this.mirror) { s = -s; if (space === 'body') x = -x; if (of) of = -of; } const w = this.g(s < 0 ? 'armR' : 'armL', k); if (w < .004) return; for (const h of this.p.holds) if (h.s === s) h.k *= 1 - w; this.p.holds.push({ s, space, x, y, z, k: w, pole: pole || DOWN, of }); }
  hand(s, x, y, z, k = 1, pole) { this.hold(s, 'body', x, y, z, k, pole); }
  rh(x, y, z, k = 1, pole) { this.hold(-1, 'head', x, y, z, k, pole); } lh(x, y, z, k = 1, pole) { this.hold(1, 'head', x, y, z, k, pole); }
  rt(x, y, z, k = 1, pole) { this.hold(-1, 'top', x, y, z, k, pole); } lt(x, y, z, k = 1, pole) { this.hold(1, 'top', x, y, z, k, pole); }
  grip(s, q, k = 1, pole) { if (q) this.hold(s, 'world', q.x ?? q[0], q.y ?? q[1], q.z ?? q[2], k, pole); }
  knee(s, of, x, y, z, k = 1, pole) { this.hold(s, 'knee', x, y, z, k, pole, of); }
  legs(rx, rk, lx, lk, k = 1) { const p = this.p, w = this.g('legs', k); if (w <= 0) return; if (this.mirror) [rx, rk, lx, lk] = [lx, lk, rx, rk]; p.rt = mix(p.rt, rx, w); p.rk = mix(p.rk, rk, w); p.lt = mix(p.lt, lx, w); p.lk = mix(p.lk, lk, w); p.rf *= 1 - w; p.lf *= 1 - w; for (const f of p.feet) f.k *= 1 - w; }
  spread(r, l = r, k = 1) { const p = this.p, w = this.g('legs', k); if (this.mirror) [r, l] = [l, r]; p.ro = mix(p.ro, r, w); p.lo = mix(p.lo, l, w); }
  /** a shin turned in (cross-legged) */
  fold(s, a, k = 1) { const p = this.p, w = this.g('legs', k); if (this.mirror) s = -s; if (s < 0) p.rf = mix(p.rf, a, w); else p.lf = mix(p.lf, a, w); }
  /** added to the legs */
  step(rx, rk, lx, lk) { const p = this.p, w = this.g('legs', 1); if (this.mirror) [rx, rk, lx, lk] = [lx, lk, rx, rk]; p.rt += rx * w; p.rk += rk * w; p.lt += lx * w; p.lk += lk * w; }
  foot(s, x, y, z, k = 1) { if (this.mirror) { s = -s; x = -x; } const w = this.g('legs', k); if (w > .004) this.p.feet.push({ s, x, y, z, k: w }); }
  footGrip(s, q, k = 1) { const w = this.g('legs', k); if (w > .004) this.p.feet.push({ s, x: q.x ?? q[0], y: q.y ?? q[1], z: q.z ?? q[2], k: w, world: true }); }
  crouch(b, k = 1) { const a = 1.05 * b; this.legs(-a, a * 1.9, -a * .92, a * 1.85, k); }
  torso(x, y = 0, z = 0) { const p = this.p, s = this.mirror ? -1 : 1, w = this.g('spine', 1); p.ux += x * w; p.uy += y * s * w; p.uz += z * s * w; }
  trunk(x, y = 0, z = 0, k = 1) { const p = this.p, s = this.mirror ? -1 : 1, w = this.g('spine', k); p.ux = mix(p.ux, x, w); p.uy = mix(p.uy, y * s, w); p.uz = mix(p.uz, z * s, w); }
  head(x, y = 0, z = 0) { const p = this.p, s = this.mirror ? -1 : 1, w = this.g('head', 1); p.nx += x * w; p.ny += y * s * w; p.nz += z * s * w; }
  look(x, y = 0, z = 0, k = 1) { const p = this.p, s = this.mirror ? -1 : 1, w = this.g('head', k); p.nx = mix(p.nx, x, w); p.ny = mix(p.ny, y * s, w); p.nz = mix(p.nz, z * s, w); }
  tilt(y = 0, z = 0) { const p = this.p, s = this.mirror ? -1 : 1, w = this.g('body', 1); p.ry += y * s * w; p.rz += z * s * w; }
  pitch(a) { this.p.rx += a * this.g('body', 1); } roll(a) { this.p.rz += a * (this.mirror ? -1 : 1) * this.g('body', 1); } spin(a) { this.p.spin += a * (this.mirror ? -1 : 1) * this.g('body', 1); }
  side(d) { this.p.x += d * (this.mirror ? -1 : 1) * this.g('body', 1); } fwd(d) { this.p.z += d * this.g('body', 1); } up(d) { this.p.y += d * this.g('body', 1); }
  down(d) { if (d <= 0) return this.up(-d); const b = Math.acos(clamp(1 - d / .675, -1, 1)); this.step(-b, 2 * b, -b, 2 * b); }
  /** hips stay where they are: takes back what the layers under it did to the whole body */
  level(k = 1) { const p = this.p, w = 1 - this.g('body', k); p.x *= w; p.y *= w; p.z *= w; p.rx *= w; p.ry *= w; p.rz *= w; p.sq *= w; }
  shrug(s, x, y, z) { if (this.mirror) { s = -s; x = -x; } const p = this.p, r = s < 0, w = this.g(r ? 'armR' : 'armL', 1); if (r) { p.Rsx += x * w; p.Rsy += y * w; p.Rsz += z * w; } else { p.Lsx += x * w; p.Lsy += y * w; p.Lsz += z * w; } }
  nod(d) { this.p.ns += d * this.g('head', 1); }
  squash(s) { this.p.sq += s * this.g('body', 1); }
  wings(open, up = 0, wrap = 0) { const p = this.p, w = this.g('body', 1); p.wing += open * w; p.wingUp += up * w; p.wrap = mix(p.wrap, wrap, w); }
  coil(k) { this.p.coil += k * this.g('body', 1); } lash(a) { this.p.lash += a * (this.mirror ? -1 : 1) * this.g('body', 1); }
  air(k = 1) { const w = this.gate.body; this.p.air = mix(this.p.air, 1, clamp(k) * w); }
  land(k = 1) { this.p.air = mix(this.p.air, 0, clamp(k) * this.gate.body); this.p.seatK *= 1 - clamp(k) * this.gate.body; }
  seat(y, k = 1) { const w = this.g('body', k), p = this.p; p.seat = p.seatK > .001 ? mix(p.seat, y, w) : y; p.seatK = mix(p.seatK, 1, w); }
  /** sitting on the ground, legs out */
  sit(k = 1, lean = .05) { this.legs(-1.45, .2, -1.52, .32, k); this.spread(.2, .2, k); this.trunk(lean, 0, 0, k); }
  item(tilt, k = 1) { const p = this.p, w = this.g('item', k); p.item = p.itemK > .001 ? mix(p.item, tilt, w) : tilt; p.itemK = mix(p.itemK, 1, w); }
  /** a tool that keeps an angle to the world instead (0 = upright, 1.57 = level ahead) */
  point(a, k = 1) { const p = this.p, w = this.g('item', k); p.point = p.pointK > .001 ? mix(p.point, a, w) : a; p.pointK = mix(p.pointK, 1, w); } pull(k) { this.p.pull = k; }
  /** a thing that belongs to the act and has a place on its stage (docs/ANIMATION.md, Props);  something that goes on: wind, tears */
  prop(name, o) { if (this.gate.body > 0) this.p.props.push([name, o]); } fx(name, ...o) { if (this.gate.body > 0) this.p.fx.push([name, ...o]); }
  twirl(a) { this.p.twirl += a * this.g('item', 1); } toss(h, t) { this.p.toss = h * this.g('item', 1); this.p.tossT = t; }
  jaw(o, k = 1) { this.p.jaw = mix(this.p.jaw, o, clamp(k)); } tail(a) { this.p.tail += a; }
}
