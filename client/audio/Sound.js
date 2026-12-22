// All sound is synthesised (service 'sound'): no files to load. One-shots are short recipes of filtered noise and tones;
// loops (wind, rain, water, fire, night) are always running and only change volume. Positions pan and fade with distance.
// Under water a low-pass filter closes over everything. It starts with the first touch (browsers require that).
//   sound.play('place', {x, y, z, mat, pitch, vol})     sound.loop('rain', 0..1)     sound.under(0..1)
const MAT = { stone: [900, .05, .7], wood: [420, .07, .8], earth: [260, .09, .6], sand: [2600, .1, .4], snow: [1800, .11, .45], plant: [3200, .08, .35], metal: [1900, .16, .5], glass: [3600, .14, .4], cloth: [500, .08, .35], slime: [180, .14, .7], ice: [2600, .07, .5] };
export const soundOf = m => ({ stone: 'stone', crystal: 'glass', glass: 'glass', wood: 'wood', timber: 'wood', earth: 'earth', grass: 'earth', sand: 'sand', snow: 'snow', foliage: 'plant', metal: 'metal', cloth: 'cloth', slime: 'slime', candy: 'glass', fungus: 'cloth', ice: 'ice', explosive: 'cloth' })[m] || 'stone';

export class Sound {
  constructor({ options, renderer }) {
    this.O = options.values; this.cam = renderer.cam; this.ctx = null; this.loops = {}; this.want = {}; this.last = {}; this.u = 0; this.noteT = 6;
    const start = () => { try { if (!this.ctx) this._start(); this.ctx.resume(); } catch (e) { /* no audio on this device: play silently */ } }; addEventListener('pointerdown', start, true); addEventListener('keydown', start, true);
    document.addEventListener('visibilitychange', () => { if (this.ctx) document.hidden ? this.ctx.suspend() : this.ctx.resume(); });
  }
  _start() {
    const c = this.ctx = new (globalThis.AudioContext || globalThis.webkitAudioContext)(), len = c.sampleRate * 3, b = this.noise = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.master = c.createGain(); this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 18000; const comp = c.createDynamicsCompressor(); this.master.connect(this.lp); this.lp.connect(comp); comp.connect(c.destination); this.master.gain.value = this.O.volume;
    const ir = c.createBuffer(2, c.sampleRate * 1.8, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const q = ir.getChannelData(ch); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * (1 - i / q.length) ** 3; } this.verb = c.createConvolver(); this.verb.buffer = ir; const vg = c.createGain(); vg.gain.value = .35; this.verb.connect(vg); vg.connect(this.master);
    const loop = (n, type, f, q, g) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = .9 + Math.random() * .2; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const ga = c.createGain(); ga.gain.value = 0; s.connect(fl); fl.connect(ga); ga.connect(this.master); s.start(0, Math.random() * 2); this.loops[n] = { ga, fl, g, f }; };
    loop('wind', 'bandpass', 420, .7, .5); loop('gust', 'bandpass', 900, 1.6, .28); loop('rain', 'highpass', 2200, .3, .16); loop('water', 'lowpass', 380, .6, .4); loop('fire', 'bandpass', 1100, .5, .22); loop('sand', 'bandpass', 2400, .8, .3);
  }
  loop(n, v) { this.want[n] = v; }
  under(v) { this.u = v; }
  update(dt) {
    const c = this.ctx; if (!c) return; const t = c.currentTime; this.master.gain.setTargetAtTime(this.O.volume, t, .1); this.lp.frequency.setTargetAtTime(this.u > .5 ? 520 : 18000, t, .12);
    for (const n in this.loops) { const L = this.loops[n], v = this.want[n] || 0; L.ga.gain.setTargetAtTime(v * L.g, t, .35); if (n === 'wind' || n === 'gust') L.fl.frequency.setTargetAtTime(L.f * (.7 + .6 * Math.sin(t * .37) * Math.sin(t * .23 + 1) + v * .5), t, .6); }
  }
  _out(o) {   // volume and pan from the position
    const c = this.ctx, g = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : null; let v = o.vol ?? 1;
    if (o.x !== undefined) { const e = this.cam.position, dx = o.x - e.x, dy = o.y - e.y, dz = o.z - e.z, d = Math.hypot(dx, dy, dz); if (!Number.isFinite(d)) return null; const far = o.far || 24; v *= Math.max(0, 1 - d / far) ** 1.6; const a = this.cam.rotation.y; if (p) p.pan.value = Math.max(-.8, Math.min(.8, (dx * Math.cos(a) - dz * Math.sin(a)) / Math.max(4, d))); }
    if (v < .004) return null; g.gain.value = v; if (p) { g.connect(p); p.connect(this.master); if (o.verb) p.connect(this.verb); } else g.connect(this.master); return g;
  }
  _noise(out, f, dur, vol, type = 'bandpass', q = 1, f2 = f, at = 0) { const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t); fl.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + dur); s.connect(fl); fl.connect(g); g.connect(out); s.start(t, Math.random() * 2, dur + .05); }
  _tone(out, f, dur, vol, type = 'sine', f2 = f, at = 0, atk = .004) { const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + atk); g.gain.exponentialRampToValueAtTime(.0006, t + dur); o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + .05); }
  play(name, o = {}) {
    if (!this.ctx || this.ctx.state !== 'running' || this.O.volume <= 0) return; const now = performance.now(); if (now - (this.last[name] || 0) < (o.gap ?? 25)) return; this.last[name] = now;
    const out = this._out(o); if (!out) return; const r = .92 + Math.random() * .16, p = (o.pitch || 1) * r, M = MAT[o.mat] || MAT.stone, N = (...a) => this._noise(out, ...a), T = (...a) => this._tone(out, ...a);
    switch (name) {
      case 'step': N(M[0] * p, M[1] * .9, .16 * M[2], 'bandpass', .9); break;
      case 'place': N(M[0] * .8 * p, M[1] * 1.6, .55 * M[2]); T(150 * p, .09, .4, 'sine', 80); if (o.mat === 'metal' || o.mat === 'glass') T(M[0] * .6 * p, .25, .1, 'triangle'); break;
      case 'break': for (let i = 0; i < 3; i++) N(M[0] * (1.2 - i * .25) * p, M[1] * 2, .4 * M[2], 'bandpass', .8, M[0] * .5, i * .035); if (o.mat === 'glass' || o.mat === 'ice') for (let i = 0; i < 4; i++) T((2200 + Math.random() * 2600) * p, .18, .06, 'sine', 1800, i * .03); break;
      case 'dig': N(M[0] * p, M[1], .2 * M[2]); break;
      case 'splash': N(1400 * p, .45, .5, 'lowpass', .5, 300); N(3000, .2, .15, 'highpass', .5); break; case 'swim': N(700 * p, .3, .14, 'lowpass', .5, 250); break; case 'drip': T(1500 * p, .07, .08, 'sine', 2600); break;
      case 'bounce': T(180 * p, .28, .35, 'sine', 520); break; case 'pop': T(600 * p, .08, .2, 'sine', 1300); break; case 'ui': T(880, .05, .07, 'triangle', 1100); break; case 'slide': N(3400, .25, .05, 'bandpass', 2); break;
      case 'jolt': for (let i = 0; i < 5; i++) N(2500 + Math.random() * 3000, .04, .35, 'bandpass', 3, 1500, i * .05); T(90, .35, .3, 'sawtooth', 50); break;
      case 'piston': N(900 * p, .16, .5, 'bandpass', .8, 2600 * p); T(120 * p, .12, .5, 'square', 190 * p); N(2600, .05, .35, 'highpass', .5, 1200, .12); break; case 'pistonback': N(2400 * p, .15, .4, 'bandpass', .8, 700 * p); T(190 * p, .12, .4, 'square', 110 * p); N(700, .06, .4, 'lowpass', .6, 200, .12); break;
      case 'waterwheel': T(92 * p, .16, .16, 'triangle', 70 * p); N(420 * p, .2, .22, 'bandpass', 1.6, 300); N(1500, .25, .1, 'lowpass', .5, 500, .08); break;
      case 'fuse': N(5200, .12, .1, 'highpass', .5); break;
      case 'boom': N(500, 1.6, 1.5, 'lowpass', .4, 40); T(95, .9, 1.2, 'sine', 28); N(2600, .25, .7, 'bandpass', .5, 500); break;
      case 'thunder': N(900, 2.8, 1.1, 'lowpass', .5, 50); for (let i = 0; i < 5; i++) N(300 + Math.random() * 500, .5, .5, 'lowpass', .5, 60, .1 + i * .24 + Math.random() * .1); break; case 'crack': N(4200, .22, 1, 'highpass', .4, 1200); break;
      case 'chirp': { const f = (o.f || 2600) * p, n = 2 + Math.random() * 4 | 0; for (let i = 0; i < n; i++) T(f * (1 + Math.random() * .3), .08, .09, 'sine', f * (1.1 + Math.random() * .4), i * .11); break; }
      case 'baa': { const f = (o.f || 300) * p; for (let i = 0; i < 6; i++) T(f * (1 + (i & 1) * .07), .09, .12, 'sawtooth', f * .97, i * .07, .02); break; } case 'meow': T((o.f || 700) * p, .4, .13, 'triangle', (o.f || 700) * .65, 0, .1); break; case 'yip': T((o.f || 900) * p, .12, .14, 'triangle', 1500); T(1300 * p, .1, .1, 'triangle', 700, .13); break;
      case 'squeak': T((o.f || 1500) * p, .09, .08, 'sine', 2300); break; case 'croak': for (let i = 0; i < 7; i++) T((o.f || 260) * p, .035, .16, 'square', 180, i * .04); break; case 'cluck': for (let i = 0; i < 3; i++) T((o.f || 900) * p, .05, .1, 'triangle', 500, i * .12); break; case 'honk': T((o.f || 620) * p, .22, .12, 'sawtooth', 520, 0, .03); break; case 'boing': T((o.f || 300) * p, .3, .2, 'sine', (o.f || 300) * 2.2); break;
      case 'swing': N(1500 * p, .16, .42, 'bandpass', 1.1, 420, 0); N(3600 * p, .1, .16, 'highpass', .6, 1500, .02); break;
      case 'hit': N(1900 * p, .07, .8, 'bandpass', .8, 500); T(190 * p, .1, .6, 'square', 70); T(2400 * p, .09, .1, 'triangle', 1500); break; case 'hitbig': N(1200 * p, .16, 1.1, 'bandpass', .6, 260); T(130 * p, .2, .9, 'square', 42); T(1900 * p, .22, .14, 'triangle', 900); break;
      case 'clang': T(1240 * p, .5, .3, 'triangle', 1180 * p); T(2310 * p, .35, .18, 'sine', 2250 * p); T(3170 * p, .22, .1, 'sine'); N(4200, .05, .5, 'bandpass', 2); break; case 'drum': T(130 * p, .16, .7, 'sine', 62); N(520, .05, .25, 'lowpass', .7, 200); break; case 'fizz': N(3600, .5, .3, 'highpass', .6, 1400); break; case 'clapp': N(1900 * p, .035, .4, 'bandpass', 1.2, 1200); break; case 'giggle': { const f = (o.f || 330) * p; for (let i = 0; i < 5; i++) T(f * (1.5 - i * .08), .06, .16, 'square', f * (1.2 - i * .06), i * .085, .01); break; } case 'sneeze': N(2600, .1, .1, 'bandpass', 1, 3600); N(3000, .16, .55, 'bandpass', .7, 900, .16); T((o.f || 330) * 1.7 * p, .12, .2, 'square', (o.f || 330) * p, .15); break; case 'snore': { const f = (o.f || 200) * p; N(220, .7, .22, 'lowpass', 2, 120); T(f * .4, .5, .07, 'sawtooth', f * .3, .1, .15); break; }
      case 'crit': T(1760 * p, .12, .3, 'square', 2640 * p); T(3520 * p, .25, .16, 'triangle', 1760, .03); N(3200, .1, .6, 'bandpass', .8, 900); break; case 'chatter': { const f = o.f || 300; T(f * p, .07, .22, 'square', f * 1.35 * p); T(f * 1.2 * p, .06, .18, 'square', f * .9 * p, .09); break; }
      case 'ready': T(880 * p, .3, .16, 'triangle', 1760 * p); T(1320 * p, .4, .1, 'sine', 2640 * p, .05); break; case 'dodge': N(900, .2, .4, 'bandpass', .8, 2600); break; case 'perfect': T(660, .5, .16, 'sine', 1320); T(990, .7, .12, 'triangle', 1980, .06); N(5200, .5, .12, 'highpass', .6); break;
      case 'hurt': T(240, .2, .5, 'square', 90); N(700, .14, .6, 'bandpass', .7, 200); break; case 'poof': N(700, .35, .5, 'lowpass', .6, 180); T(520 * p, .2, .14, 'sine', 1100); break;
      case 'song': { const f = (o.f || 52) * p; T(f * 2, 2.6, .5, 'sine', f * 3.1, 0, .5); T(f * 3, 2.2, .22, 'triangle', f * 4.4, .4, .5); T(f * 4.2, 2.4, .2, 'sine', f * 2.4, 2, .6); break; }
      case 'stomp': N(260 * p, .5, 1.5, 'lowpass', .6, 45); T(72 * p, .45, 1.2, 'sine', 30); N(1400 * p, .14, .3, 'bandpass', .7, 400); break;
      case 'stonecrack': for (let i = 0; i < 6; i++) N((900 + Math.random() * 1800) * p, .08, .7, 'bandpass', 1.4, 500, i * .06 + Math.random() * .04); N(300 * p, .7, .7, 'lowpass', .6, 70, .1); break;
      case 'trollroar': for (const [f, v] of [[78, .5], [117, .34], [61, .5]]) { T(f * p, .45, v, 'sawtooth', f * 1.5 * p, 0, .12); T(f * 1.5 * p, 1.1, v, 'sawtooth', f * .7 * p, .4, .05); } N(520 * p, 1.4, .9, 'bandpass', .8, 240, .1); break;
      case 'trollhum': for (let i = 0; i < 2; i++) { T(74 * p, .32, .42, 'sawtooth', 58 * p, i * .3, .06); T(111 * p, .3, .2, 'triangle', 90 * p, i * .3, .06); N(420 * p, .3, .22, 'bandpass', 2, 260, i * .3); } break;
      case 'pant': N(900 * p, .3, .34, 'bandpass', 1.2, 1500); N(1300 * p, .42, .26, 'bandpass', 1, 600, .34); break; case 'bubble': for (let i = 0; i < 6; i++) T((420 + Math.random() * 500) * p, .09, .14, 'sine', (900 + Math.random() * 700) * p, i * .06); break; case 'burst': T(520 * p, .07, .3, 'sine', 1700 * p); N(2600, .05, .22, 'highpass', .6); break;
      case 'heart': T(62, .16, .7, 'sine', 40); T(56, .2, .55, 'sine', 36, .19); break; case 'zap': for (let i = 0; i < 3; i++) N(3800 + Math.random() * 2600, .03, .3, 'bandpass', 5, 2400, i * .035); break; case 'glass': for (let i = 0; i < 5; i++) T(1700 + Math.random() * 2600, .25, .1, 'triangle', 1500, i * .04); N(5000, .3, .3, 'highpass', .6); break; case 'thud': N(220, .3, .9, 'lowpass', .5, 60); T(80, .3, .6, 'sine', 36); break;
      case 'drip': T((o.f || 1200) * p, .05, .12, 'sine', 2100 * p); T(900 * p, .18, .05, 'sine', 700, .06); break; case 'growl': for (let i = 0; i < 7; i++) T((o.f || 90) * p * (1 + (i % 2) * .12), .1, .2, 'sawtooth', (o.f || 90) * .8, i * .075); N(400, .5, .25, 'lowpass', .6, 150); break; case 'horn': T((o.f || 130) * p, 1.1, .22, 'sawtooth', (o.f || 130) * .86, 0, .08); T((o.f || 130) * p * 1.5, .9, .1, 'triangle', (o.f || 130) * 1.25, .05, .08); break; case 'hiss': N(4200 * p, .35, .28, 'highpass', .7); break;
      case 'cricket': for (let i = 0; i < 4; i++) T(4300 * p, .03, .035, 'sine', 4300, i * .05); break;
      case 'note': T(o.f, 2.6, .07, 'sine', o.f, 0, .02); T(o.f * 2, 1.4, .022, 'triangle', o.f * 2, 0, .01); T(o.f * 1.003, 2.2, .04, 'sine', o.f, 0, .05); break;
    }
  }
  /** a sparse, never repeating tune: a few soft notes of a scale that fits the hour and the place, with long rests */
  music(dt, scale, root) {
    if (!this.O.music || !this.ctx) return; if ((this.noteT -= dt) > 0) return; this.step = (this.step || 0) + 1; const phrase = this.step % 9; this.noteT = phrase === 0 ? 7 + Math.random() * 14 : [.5, .5, 1, 1, 1.5, 2][Math.random() * 6 | 0] * .62;
    this.deg = Math.max(0, Math.min(scale.length * 2 - 1, (this.deg ?? 3) + [-2, -1, -1, 1, 1, 2, 3][Math.random() * 7 | 0])); const s = scale[this.deg % scale.length] + 12 * (this.deg / scale.length | 0), f = root * 2 ** (s / 12); this.play('note', { f, vol: .8, verb: true, gap: 0 }); if (phrase === 1) this.play('note', { f: root / 2, vol: .6, verb: true, gap: 0 });
  }
}
