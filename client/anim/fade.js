// How one pose becomes another without a cross-fade (inertialization, D. Bollo, GDC 2018): used for bodies (animator.js) and for the hands before one's own eyes (fp.js).
/** a difference that dies away: starts at x with speed v and is 0 after t seconds, smoothly */
export class Fade {
  constructor() { this.t = 1; this.T = 0; }
  start(x, v, T) { if (Math.abs(x) < 1e-5) { this.T = 0; this.x = 0; return; } const s = this.s = Math.sign(x); x = Math.abs(x); v = Math.min(0, v * s); if (v < 0) T = Math.min(T, -5 * x / v); const a = Math.max(0, (-8 * v * T - 20 * x) / (T * T)); this.t = 0; this.T = T; this.x0 = x; this.v = v; this.a = a; this.A = -(a * T * T + 6 * v * T + 12 * x) / (2 * T ** 5); this.B = (3 * a * T * T + 16 * v * T + 30 * x) / (2 * T ** 4); this.C = -(3 * a * T * T + 12 * v * T + 20 * x) / (2 * T ** 3); this.x = x * s; }
  step(dt) { if (this.T <= 0) return 0; const t = this.t += dt; if (t >= this.T) { this.T = 0; return this.x = 0; } return this.x = this.s * ((((this.A * t + this.B) * t + this.C) * t + this.a / 2) * t * t + this.v * t + this.x0); }
}
