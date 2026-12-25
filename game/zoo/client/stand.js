// One figure and the clips it shows. Knows nothing about the hall or the panel: play(names), speed, paused, step(seconds), seek(second), bones(on). The time of a clip is all there is to set: clips have no memory.
import { CLIPS, demoOf, partsOf } from '../../../client/anim/index.js';
import { LAYERS, MOVE } from '../../../client/anim/clip.js';
import { GAITS } from '../../../client/anim/clips/move.js';
import { Stage, stillFor } from '../../mimes/client/props.js';
import { castOf } from './cast.js';
import { gear } from './gear.js';
import { expand } from '../layout.js';
const AT = { x: 0, y: 0, z: 0, yaw: 0, scale: 1 };
export class Stand {
  constructor(def, env) { Object.assign(this, { def, env, who: def.who, list: expand(def.clips), i: 0, t: 0, speed: 1, paused: false, solo: false, mix: [], turn: 0, x: def.x, y: def.y, z: def.z, yaw: def.yaw }); this.T = 0; this.seed = def.seed || 0; }
  get clip() { return CLIPS.get(this.list[this.i]); }
  /** how long it is shown: loops go round a few times */
  get length() { const c = this.clip; return c.loop && !c.hold ? Math.max(c.dur, this.solo ? c.dur : Math.ceil(2.6 / c.dur) * c.dur) : c.dur; }
  get built() { return !!this.b; }
  build() { const e = this.env; this.b = castOf(this.who, this.seed, e.scene, e.opts, e.mine()); this.stage = new Stage(e.scene, this.x, this.y, this.z, this.yaw); this.b.bones(!!this.showBones); this.gear = gear(this.b, e); this.b.anim.cut(); }
  drop() { if (this.b) { this.gear.dispose(); this.b.dispose(); this.stage.dispose(); this.b = null; } }
  /** another body, the same clips */
  become(who) { if (who === this.who) return; this.drop(); this.who = who; }
  bones(on) { this.showBones = on; if (this.b) this.b.bones(on); }
  play(name) { const i = this.list.indexOf(name); if (i < 0) { this.list = [name]; this.i = 0; } else this.i = i; this.solo = true; this.t = 0; if (this.b) { this.stage.dispose(); this.stage = new Stage(this.env.scene, this.x, this.y, this.z, this.yaw); } }
  toggleMix(name) { this.mix = this.mix.includes(name) ? this.mix.filter(n => n !== name) : [...this.mix, name].slice(-4); }
  seek(t) { this.t = Math.max(0, Math.min(this.length - 1e-3, t)); this.b?.anim.cut(); this.show(0); }
  step(dt) { this.paused = true; const L = this.length; this.t = (this.t + dt + L) % L; this.b?.anim.cut(); this.show(0); }
  restart() { this.t = 0; this.T = 0; this.paused = false; this.b?.anim.cut(); }
  /** what plays right now: [clip, second] for the panel and the hands */
  now() { const out = [[this.clip, this.t]]; for (const n of this.mix) { const c = CLIPS.get(n); out.push([c, this.T % Math.max(.3, c.loop ? c.dur : c.dur + .4)]); } return out; }
  update(dt) {
    if (!this.b) return; dt *= this.paused ? 0 : this.speed; this.t += dt; this.T += dt; const rest = this.clip.loop ? 0 : .45;
    if (this.t >= this.length + rest) { if (this.solo) this.t = this.clip.loop ? this.t % this.length : 0; else { this.t = 0; this.i = (this.i + 1) % this.list.length; this.stage.release(); this.stage.left = 0; } } this.show(dt);
  }
  show(dt) {
    const b = this.b; if (!b) return; const a = b.anim, all = this.now(), legs = all.some(([c]) => c.layer === MOVE || c.name === 'move'); if (this.stage.over && this.stage.left <= 0) { this.stage.dispose(); this.stage = new Stage(this.env.scene, this.x, this.y, this.z, this.yaw); }
    for (const [c, t] of all) { if (!c.loop && t > c.dur) continue; const d = demoOf(c, t); a.add(c.name, t, { a: c.group === 'pantomime' ? { ...d, place: this.stage.place } : c.name === 'move' ? { ...d, gait: GAITS[this.who] } : d }); if (c.layer !== MOVE && c.group === 'moving' && !legs) a.add('move', this.T / .62, { k: ['sprint', 'turn.lean', 'crouch'].includes(c.name) ? 1 : 0, a: { move: 1, run: 1, fast: 0, strafe: 0, stride: 1, sp: 4.4, gait: GAITS[this.who], T: this.T } }); }
    this.gear.update(all[all.length - 1][0].name, all.map(q => q[0].name)); AT.x = this.x; AT.y = this.y + (this.b.lift || 0); AT.z = this.z; AT.yaw = this.yaw + this.turn; a.update(dt, AT, legs && all.length > 1 ? 1 : 0); b.after(this.T, a.pose); this.gear.after(a.pose);
    const main = this.clip; if (main.uses && !a.pose.props.length) this.stage.show(stillFor(main.name === 'air.walk' ? 'floor' : main.name).map(([k, o]) => [k, { ...o, a: .6 }]));
    this.stage.show(a.pose.props.map(([k, o]) => [k, { ...o, a: Math.max(.6, o.a ?? 0) }])); this.stage.update(Math.max(dt, .001));
  }
}
/** one line about a clip for the panel */
export const about = c => `${LAYERS[c.layer]} · ${c.dur.toFixed(2)} s${c.loop ? ', goes round' : ''}${c.full ? ', whole body' : ''} · ${partsOf(c).filter(p => p !== 'item').join(' ')}`;
