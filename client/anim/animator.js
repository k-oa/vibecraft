// Mixes clips on one body. Every body has one Animator; whoever has something to say about the body says it every frame:
//
//   a.add('run', phase, { k: 1, a: { speed: 4 } })        "this clip, at this moment of it": for whoever keeps the time himself (steps, blows, what the server says)
//   a.play('wave')                                        starts a clip and lets it run by itself until it is over;  a.stop('wave')
//   a.update(dt, at, move)                                mixes what was said, puts it on the body and forgets it. move: 0 standing .. 1 on its way or in the air
//
// Who gets what. MOVE, STATE and CARRY lie over each other in that order. Above them each arm and the legs have ONE owner: the clip of the highest layer, and among equals the one that began last.
// It keeps them until it ends, then they go back to whoever still wants them. Trunk, head and the whole body are shared: there clips add up. So somebody who cries, runs and draws a sword cries
// with the face, the head and one arm, runs with the legs and draws with the other arm, and nobody ever made that animation.
// Clips that are not `full` leave the legs to the walk while the body is on its way.
//
// Changing over. There are no cross-fades to set up. When an owner changes, the joints concerned remember how far they are from the new pose and how fast they move, and that difference dies away
// along one smooth curve (inertialization, as in Gears of War 4: D. Bollo, GDC 2018). The new clip counts from its first frame, so a blow is never softened, and any clip can follow any other.
import { THREE } from '../lib/three.js';
import { turnOf, turnBy, pushed } from '../render/models/arms.js';
import { Pen, newPose, clearPose, clamp } from './pose.js';
import { CLIPS, partsOf, cutAt, ACT, FULL } from './clip.js';
import { wear } from './body.js';
import { Fade } from './fade.js';
const OWNED = ['armR', 'armL', 'legs'], ALL = ['body', 'spine', 'head', 'armR', 'armL', 'legs'], wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), DV = new THREE.Vector3();

export class Animator {
  constructor(body) { this.body = body; this.pen = new Pen(newPose()); this.said = []; this.on = new Map(); this.own = {}; this.playing = []; this.now = 0; this.fades = null; this.list = []; this.names = []; }
  get pose() { return this.pen.p; }
  /** clip `name` at second t. o: { k: how much, a: what the clip is told, mirror, id: when the same clip is used for two things } */
  add(name, t, o) { const c = CLIPS.get(name); if (!c) throw new Error('no clip ' + name); const k = o && o.k !== undefined ? clamp(o.k) : 1; if (k > .002) this.said.push({ c, t, k, a: o && o.a || EMPTY, mirror: !!(o && o.mirror), id: o && o.id || name }); return this; }
  play(name, o = {}) { const c = CLIPS.get(name); if (!c) throw new Error('no clip ' + name); this.stop(o.id || name); const h = { name, t: 0, speed: 1, ...o }; this.playing.push(h); return h; }
  stop(id) { this.playing = this.playing.filter(h => (h.id || h.name) !== id); }
  has(name) { return this.names.includes(name); }
  update(dt, at, move = 0) {
    this.now += dt; for (const h of this.playing) { h.t += dt * h.speed; const c = CLIPS.get(h.name); if (!c.loop && h.t > c.dur) h.over = true; else this.add(h.name, h.t, h); } if (this.playing.some(h => h.over)) this.playing = this.playing.filter(h => !h.over);
    // ---- who is new? (a clip that starts again counts as new)
    const L = this.said, seen = new Set(), pen = this.pen; let changed = null, T = 0; const cut = (parts, t) => { changed ||= new Set(); for (const p of parts) changed.add(p); T = Math.max(T, t); };
    for (const s of L) { let o = this.on.get(s.id); if (!o || o.c !== s.c || !s.c.loop && s.t < o.t - .02) { const old = o; this.on.set(s.id, o = { c: s.c, born: this.now + this.on.size * 1e-6, t: s.t }); if (s.c.layer >= ACT || old) cut(partsOf(s.c).concat('body'), s.c.in); } if (s.c.round && Math.floor(s.t / s.c.dur) !== Math.floor(o.t / s.c.dur)) cut(partsOf(s.c).concat('body'), .25); const part = cutAt(s.c, o.t, s.t); if (part) cut(partsOf(s.c).concat('body'), part); o.t = s.t; o.mirror !== undefined && o.mirror !== s.mirror && s.c.layer >= ACT && cut(['armR', 'armL', 'legs'], s.c.in); o.mirror = s.mirror; s.born = o.born; seen.add(s.id); }
    for (const [id, o] of this.on) if (!seen.has(id)) { this.on.delete(id); if (o.c.layer >= ACT) cut(partsOf(o.c).concat('body'), o.c.out); }
    L.sort((x, y) => x.c.layer - y.c.layer || x.born - y.born);
    // ---- who owns what
    const own = this.own; for (const p of OWNED) { let best = null, weak = null; for (const s of L) if (s.c.layer >= ACT && partsOf(s.c).includes(p) && !(p === 'legs' && move > .5 && !s.c.full)) { if (s.c.soft.includes(p)) weak = s; else best = s; } best ||= weak; const id = best ? best.id : ''; if (own[p] !== undefined && own[p] !== id) cut([p], best ? best.c.in : .2); own[p] = id; }
    const full = L.length && L[L.length - 1].c.layer === FULL ? L[L.length - 1] : null;
    // ---- mix
    clearPose(pen.p); pen.p.free = false; this.names.length = 0;
    for (const s of L) {
      if (full && s !== full && s.c.layer >= ACT) continue; const g = GATE, act = s.c.layer >= ACT, legs = act && !s.c.full ? 1 - move : 1; for (const p of ALL) g[p] = 1; g.item = 1; if (act) { for (const p of OWNED) g[p] = own[p] === s.id ? 1 : 0; g.legs *= legs; g.body *= legs; }
      pen.open(s.k, g); pen.mirror = s.mirror; s.c.pose(pen, s.t, s.a); this.names.push(s.c.name); }
    this.list = L.slice(); L.length = 0; wear(this.body, pen.p, at);
    if (this.body.clear && !pen.p.free) ['armR', 'armL'].forEach((n, i) => { const o = this.push || (this.push = [new THREE.Vector3(), new THREE.Vector3()]); if (dt > 0 && o[i].distanceTo(pushed[i]) > .2) cut([n], .12); o[i].copy(pushed[i]); });   // an arm that is suddenly on the other side of the head goes there, it does not appear there
    this.blend(dt, changed, Math.max(.05, T));
  }
  /** the joints, after everything else: [part, object, key, is it an angle] or an arm as a whole turn */
  joints() { const b = this.body, a = (part, o, ...k) => k.map(n => ({ part, o, k: n, angle: true, f: new Fade(), y: 0, v: 0 })), l = (part, o, ...k) => k.map(n => ({ part, o, k: n, angle: false, f: new Fade(), y: 0, v: 0 })), t = (part, o) => ({ part, o, turn: true, f: [new Fade(), new Fade(), new Fade()], q: new THREE.Quaternion(), v: new THREE.Vector3(), off: new THREE.Vector3() });
    return [t('body', b.hips), ...l('body', b.hips.position, 'x', 'y', 'z'), t('spine', b.upper), t('head', b.head), ...l('head', b.head.position, 'y'), t('armR', b.armR), t('armL', b.armL), ...a('armR', b.armR.lower.rotation, 'x', 'z'), ...a('armL', b.armL.lower.rotation, 'x', 'z'), ...l('armR', b.armR.position, 'x', 'y', 'z'), ...l('armL', b.armL.position, 'x', 'y', 'z'), ...a('legs', b.legR.rotation, 'x', 'z'), ...a('legs', b.legL.rotation, 'x', 'z'), ...a('legs', b.legR.lower.rotation, 'x', 'z'), ...a('legs', b.legL.lower.rotation, 'x', 'z')]; }
  blend(dt, changed, T) {
    const first = !this.fades, J = this.fades || (this.fades = this.joints()), step = Math.max(dt, 1e-4); if (this.cutNow) { changed = null; this.cutNow = false; for (const j of J) if (j.turn) j.f.forEach(f => { f.T = 0; }); else j.f.T = 0; }
    for (const j of J) {
      const hit = !first && changed && changed.has(j.part);
      if (j.turn) { const q = j.o.quaternion; if (hit) { turnOf(j.q, q, DV); ['x', 'y', 'z'].forEach((n, i) => j.f[i].start(DV[n], j.v[n], T)); } let any = false; ['x', 'y', 'z'].forEach((n, i) => { if (j.f[i].T > 0) any = true; j.off[n] = j.f[i].step(dt); }); if (any) turnBy(q, j.off, 1); if (dt > 0) { turnOf(q, j.q, DV); if (first) DV.set(0, 0, 0); j.v.copy(DV).multiplyScalar(1 / step); j.q.copy(q); } continue; }
      let y = j.o[j.k]; if (!Number.isFinite(y)) y = j.y; if (hit) j.f.start(j.angle ? wrap(j.y - y) : j.y - y, j.v, T); y += j.f.step(dt); if (j.f.T > 0 || !Number.isFinite(j.o[j.k])) j.o[j.k] = y; if (dt > 0) { j.v = first ? 0 : (j.angle ? wrap(y - j.y) : y - j.y) / step; j.y = y; }
    }
  }
  /** the next pose counts at once (teleported, the zoo jumps to another second) */
  cut() { this.cutNow = true; }
}
const EMPTY = {}, GATE = {};
