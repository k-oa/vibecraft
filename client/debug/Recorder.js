// The flight recorder: always running, keeps the last two minutes of what happened so that a bug can be sent and played again.
//   - segments of 20 s: a snapshot of the player and the edited blocks around at the start, then every frame's length and
//     every touch (what, where, when) and console command. tools/dev/vc.mjs replay <file> puts it all back and plays the touches again.
//   - acts: what the player did (every message to the server: placed, broke, tapped, struck, ...), which blocks changed near them and which machines came and went
//   - pulse: every 5 s how fast it all ran (Measure.js), for the last ten minutes
//   - a log: errors, messages, commands, selected items, slow frames, hits, deaths
// "Report a problem" (settings, or /report) adds a note, a small picture, the seed, settings and device, and hands over one file
// (Android: the share sheet; elsewhere: a download). Nothing leaves the device by itself. Costs: a few numbers per frame.
import { VERSION } from '../../shared/version.js';
import { cellId, cellState, cellLiquid } from '../../shared/world/coords.js';
import { Pulse, PULSE, measure, inShort } from './Measure.js';
const QUIET = new Set(['player_state', 'sync_radius', 'command', 'hello']);   // sent all the time, or in the log anyway
const SEG = 20, KEEP = 7, r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000, KINDS = { pointerdown: 0, pointermove: 1, pointerup: 2, pointercancel: 3 };

export class Recorder {
  constructor(k) {
    this.k = k; this.segs = []; this.log = []; this.t = 0; this.slow = 0; this.want = null; this.moved = new Map(); this.paused = false; this.acts = []; this.cells = []; this.cellT = 0; this.pulse = new Pulse(k); this.onFrame = null;
    const g = n => k.get(n), ev = g('events'), net = g('net');
    for (const t of Object.keys(KINDS)) addEventListener(t, e => this.touch(t, e), { capture: true, passive: true });
    addEventListener('error', e => this.note('error', e.message + ' ' + (e.error && e.error.stack || e.filename + ':' + e.lineno))); addEventListener('unhandledrejection', e => this.note('error', String(e.reason && e.reason.stack || e.reason)));
    const ce = console.error; console.error = (...a) => { this.note('error', a.map(x => x && x.stack || String(x)).join(' ')); ce.apply(console, a); };
    // what held the page up (Chrome tells which script, if it was one): a stall may lie outside the game's own frame
    try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (e.blockingDuration > 150 && !globalThis.vibecraft?.paused) this.note('held up', `${Math.round(e.duration)} ms: ` + (e.scripts.filter(q => q.duration > 20).slice(0, 4).map(q => `${Math.round(q.duration)} ms ${q.invoker} ${q.sourceFunctionName} ${q.sourceURL.split('/').pop()}:${q.sourceCharPosition}`).join(', ') || 'no script')); }).observe({ type: 'long-animation-frame' }); } catch { /* an older browser */ }
    ev.on('note', (kind, text) => this.note(kind, text));   // any system can write a line into the report: events.emit('note', kind, text)
    ev.on('tool', () => this.note('item', g('hotbar').current().name || g('hotbar').current().label)); ev.on('panel', t => this.note('panel', t));
    net.on('say', m => this.note('say', m.text)); net.on('command_result', m => this.note('result', m.text)); net.on('faint', m => this.note('died', m.kind)); net.on('correct', () => this.note('corrected', ''));
    for (const n of ['lightning', 'explosion']) net.on(n, m => this.note(n, `${r2(m.x)} ${r2(m.y)} ${r2(m.z)}`));
    const send = net.send.bind(net); net.send = (n, f) => { if (!QUIET.has(n)) this.act(n, brief(f)); return send(n, f); };
    g('world').onChange((x, y, z, v, old) => { if (this.cells.length < 400) this.cells.push([x, y, z, v, old]); });
    const c = g('ecs').c, where = e => { const q = c.rpos.get(e) || c.pos.get(e); return q ? `${r2(q.x)} ${r2(q.y)} ${r2(q.z)}` : ''; };
    g('ecs').onAdd('grid', e => setTimeout(() => this.act('machine +', `#${c.net.get(e)?.id ?? e} ${where(e)}`), 60)); g('ecs').onRemove('grid', e => this.act('machine -', `#${c.net.get(e)?.id ?? e} ${where(e)}`));
    g('console').onRun = line => { this.note('command', line); const seg = this.segs[this.segs.length - 1]; if (seg && !this.paused && !this.replaying && !/^\/?report/.test(line)) seg.ev.push([seg.dt.length, 9, 0, 0, 0, line]); };
  }
  note(kind, text) { const l = this.log, s = String(text ?? '').slice(0, 1500), last = l[l.length - 1]; if (last && last[1] === kind && last[2] === s) { last[3] = (last[3] || 1) + 1; return; } l.push([r2(this.t), kind, s]); if (l.length > 400) l.splice(0, 100); }
  /** what happened to the world, by whose hand: [seconds, what, details, how often in a row] */
  act(what, text) { if (this.replaying) return; const l = this.acts, last = l[l.length - 1]; if (last && last[1] === what && (last[2] === text || this.t - last[4] < .25)) { last[2] = text; last[3]++; last[4] = this.t; return; } l.push([r2(this.t), what, text, 1, this.t]); if (l.length > 900) l.splice(0, 200); }
  /** blocks that changed within 24 blocks of the player, twice a second in one line */
  blocks() {
    const q = this.k.get('ecs').c.transform.get(this.k.get('player')).pos, reg = this.k.get('registry'), name = v => { const id = cellId(v), l = cellLiquid(v); return (id ? reg.def(id).name + (cellState(v) ? ':' + cellState(v) : '') : 'air') + (l ? '~' + l : ''); };
    const near = this.cells.filter(([x, y, z]) => Math.abs(x - q.x) < 24 && Math.abs(z - q.z) < 24 && Math.abs(y - q.y) < 24); this.cells.length = 0; if (near.length) this.act('blocks', near.slice(0, 6).map(([x, y, z, v, old]) => `${x} ${y} ${z} ${name(old)} > ${name(v)}`).join(', ') + (near.length > 6 ? ` and ${near.length - 6} more` : ''));
  }
  touch(type, e) {
    const seg = this.segs[this.segs.length - 1]; if (!seg || this.paused || this.replaying) return;
    if (type === 'pointermove') { this.moved.set(e.pointerId, [seg.dt.length, 1, e.pointerId, Math.round(e.clientX), Math.round(e.clientY)]); return; }   // one per frame
    this.flush(seg); const el = e.target; seg.ev.push([seg.dt.length, KINDS[type], e.pointerId, Math.round(e.clientX), Math.round(e.clientY), el && (el.id || el.className || el.tagName) + '' || '']);
  }
  flush(seg) { for (const m of this.moved.values()) seg.ev.push(m); this.moved.clear(); }
  /** what a replay needs to begin here */
  snapshot() {
    const k = this.k, c = k.get('ecs').c, p = k.get('player'), t = c.transform.get(p), b = c.body.get(p), v = c.view.get(p), L = k.get('lighting'), H = k.get('hotbar'), w = k.get('world'), reg = k.get('registry'), ab = c.abilities.get(p) || {}, near = [], edits = [], q = t.pos;
    for (const [key, cell] of w.edits) { const [x, y, z] = w.unkey(key); if (Math.abs(x - q.x) > 16 || Math.abs(z - q.z) > 16 || Math.abs(y - q.y) > 12) continue; const id = cellId(cell); edits.push([x, y, z, id ? reg.def(id).name : 'air', cellState(cell), cellLiquid(cell)]); if (edits.length >= 1500) break; }
    for (const [e, r] of c.rpos) { const d = Math.hypot(r.x - q.x, r.y - q.y, r.z - q.z); if (d < 32 && near.length < 60) near.push([c.prefab.get(e)?.name || '?', c.critter.get(e)?.kind ?? null, r2(r.x), r2(r.y), r2(r.z)]); }
    const st = k.get('system:weather').state;
    return { t: r2(this.t), pos: [r3(q.x), r3(q.y), r3(q.z)], yaw: r3(t.yaw), vel: [r2(b.vx), r2(b.vy), r2(b.vz)], view: [r3(v.yaw), r3(v.pitch), v.first, r2(v.dist)], stamina: r2(b.stamina ?? 1), flying: !!k.get('flight').flying, abilities: { ...ab }, items: H.slots.slice(), sel: H.index, vitals: { ...c.vitals.get(p) }, wet: c.wet.get(p)?.v || 0, clock: [r2(L.time || 0), L.cycle || 0], weather: st.cfg.kinds[st.v.kind]?.name, near, edits };
  }
  /** once per frame, after everything was drawn */
  frame(dt, real, used = 0) {
    if (this.onFrame) this.onFrame(real, used, dt); if (real > 0 && real < 5000) this.pulse.frame(real, used, this.t); if (this.cells.length && this.t - this.cellT > .5) { this.cellT = this.t; this.blocks(); }
    if (this.want) { const f = this.want; this.want = null; f(this.picture()); }
    if (this.paused || this.replaying) return; this.t += dt; let seg = this.segs[this.segs.length - 1];
    if (!seg || this.t - seg.key.t >= SEG) { try { this.segs.push(seg = { key: this.snapshot(), dt: [], ev: [] }); } catch (err) { this.paused = true; console.error('[recorder] off:', err); return; } while (this.segs.length > KEEP) this.segs.shift(); }
    this.flush(seg); seg.dt.push(Math.round(dt * 1e4)); if (real > 120) { this.slow++; if (real > 300) this.note('slow frame', Math.round(real) + ' ms'); }
  }
  picture() { try { const s = this.k.get('renderer').R.domElement, c = document.createElement('canvas'); c.width = 720; c.height = Math.round(720 * s.height / s.width); c.getContext('2d').drawImage(s, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .72); } catch (e) { return null; } }
  /** everything about the last two minutes as one object */
  async report(text = '', extra = {}) {
    const k = this.k, R = k.get('renderer').R, gl = R.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info'), T = k.get('scheduler'), c = k.get('ecs').c;
    this.segs.push({ key: this.snapshot(), dt: [], ev: [] }); const segs = this.segs.slice(); this.segs = [];
    const picture = await Promise.race([new Promise(f => { this.want = f; k.get('renderer').bump(); }), new Promise(f => setTimeout(() => f(null), 1500))]);
    return {
      format: 'vibecraft-report', formatVersion: 1, version: VERSION, when: new Date().toISOString(), note: text, seed: k.get('welcome').seed, mode: k.get('net').mode, device: navigator.userAgent, gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '', screen: [innerWidth, innerHeight, devicePixelRatio],
      cores: navigator.hardwareConcurrency, memory: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) + ' MB' : null, options: { ...k.get('options').values }, appearance: { ...c.appearance.get(k.get('player')) }, slowFrames: this.slow, slowest: [...T.timing].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n, ms]) => [n, r2(ms)]), log: this.log.slice(), acts: this.acts.map(a => a.slice(0, a[3] > 1 ? 4 : 3)), pulse: { keys: PULSE, rows: this.pulse.rows.slice() }, segs, picture, ...extra,
    };
  }
  /** make the file and hand it over. Resolves to a line for the player */
  async send(text, extra) {
    const rep = await this.report(text, extra), name = `vibecraft-${VERSION}-${rep.when.slice(0, 19).replace(/[T:]/g, '-')}.json`, body = JSON.stringify(rep);
    if (globalThis.Droid && Droid.share) { Droid.share(name, body, 'VibeCraft ' + VERSION + ': ' + (text || 'problem report')); return 'Choose where to send ' + name; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return 'Saved as ' + name;
  }
}

/** /measure and the button: about a minute, then a report file with the numbers */
export async function measureSpeed(k, opts = {}) {
  const say = t => k.get('ui').say(t), m = await measure(k, { say, ...opts }), rec = k.get('recorder'); say(inShort(m)); const line = await rec.send('Measured: ' + inShort(m), { measure: m }); k.get('console').print?.(line); return m;
}
/** a message in a few words */
function brief(f) { const v = (x, d) => typeof x === 'number' ? r2(x) : typeof x === 'string' ? x.slice(0, 80) : x === null || x === undefined || typeof x === 'boolean' ? x : Array.isArray(x) || ArrayBuffer.isView(x) ? [...x].slice(0, 8).map(y => v(y, d + 1)) : d > 2 ? '..' : Object.fromEntries(Object.entries(x).map(([k, y]) => [k, v(y, d + 1)])); return JSON.stringify(v(f || {}, 0)).replace(/"/g, '').slice(1, 260).replace(/}$/, ''); }

/** the window that asks what went wrong */
export function reportDialog(recorder, say) {
  if (document.getElementById('report')) return; const d = document.createElement('div'); d.id = 'report';
  d.innerHTML = '<form class="panel"><b>Report a problem</b><p>The last minutes (your touches, what you built and broke, the blocks around you, errors, how fast it ran), a small picture and your device type go into one file. You choose who gets it.</p><textarea rows="3" placeholder="What went wrong? What did you expect?"></textarea><div class="btns"><button type="button" class="btn2" data-no>Cancel</button><button class="btn2 on">Create report</button></div></form>';
  document.body.append(d); recorder.paused = true; const close = () => { recorder.paused = false; d.remove(); }, area = d.querySelector('textarea'); area.onkeydown = e => e.stopPropagation();
  d.querySelector('[data-no]').onclick = close; d.querySelector('form').onsubmit = async e => { e.preventDefault(); const text = area.value.trim(); d.style.visibility = 'hidden'; try { say(await recorder.send(text)); } catch (err) { say('Could not make the report: ' + err.message); } close(); };
}
