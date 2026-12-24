// The panel of the zoo. It shows and changes one Stand (stand.js) and keeps nothing itself: every button calls the stand, refresh() draws what it is doing.
import { CLIPS } from '../../../client/anim/index.js';
import { icon } from '../../../client/ui/icons.js';
import { CAST } from './cast.js';
import { about } from './stand.js';
const SPEEDS = [.1, .25, .5, 1, 2], CSS = `
#zoo{position:fixed;right:10px;top:10px;bottom:10px;width:min(380px,44vw);z-index:30;display:none;flex-direction:column;background:var(--panel);border-radius:20px;box-shadow:inset 0 0 0 2px var(--line);overflow:hidden;touch-action:manipulation;color:var(--ink,inherit)}
#zoo.open{display:flex}#zoo .head{display:flex;align-items:center;gap:8px;padding:10px 12px 4px}#zoo .head b{flex:1;font-size:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#zoo .note{padding:0 14px 6px;font-size:12px;opacity:.8;min-height:30px}#zoo .row{display:flex;gap:6px;padding:4px 12px;flex-wrap:wrap}#zoo .row.one{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}
#zoo button{font:inherit;font-size:13px;color:inherit;background:#ffffff14;border:0;border-radius:10px;min-height:36px;padding:0 10px;white-space:nowrap}#zoo button.on{background:var(--accent,#8ff8e2);color:#1b1b2b}#zoo .head button{min-width:40px}
#zoo .list{flex:1;overflow-y:auto;padding:4px 12px 12px;display:flex;flex-direction:column;gap:4px}#zoo .clip{display:flex;gap:4px}#zoo .clip button:first-child{flex:1;text-align:left;overflow:hidden;text-overflow:ellipsis}#zoo .clip button:last-child{min-width:44px}
#zoo input[type=range]{flex:1;min-width:0;height:32px}#zoo .time{font-variant-numeric:tabular-nums;font-size:13px;align-self:center;min-width:84px;text-align:right}#zoo .grow{flex:1}
@media (max-height:560px){#zoo button{min-height:30px;font-size:12px}#zoo .row{padding:2px 12px}#zoo .note{min-height:0;padding-bottom:2px}#zoo .head{padding-top:6px}#zoo input[type=range]{height:24px}}@media (max-aspect-ratio:1/1){#zoo{left:10px;top:auto;width:auto;height:52vh}}`;
export class ZooPanel {
  /** eye(stand or null): shows its clips before one's own eyes */
  constructor({ eye, onclose }) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st); const el = this.el = document.createElement('div'); el.id = 'zoo'; document.body.append(el); this.eye = eye; this.onclose = onclose; this.s = null; this.fp = false; this.group = '';
    el.innerHTML = `<div class="head"><b></b><button data-a="close" aria-label="Close">${icon('close')}</button></div><div class="note"></div><div class="row one" data-r="who"></div>
      <div class="row"><button data-a="restart">Restart</button><button data-a="pause" class="grow"></button><button data-a="back">- frame</button><button data-a="next">+ frame</button></div><div class="row"><input type="range" min="0" max="1" step=".001" aria-label="Moment"><span class="time"></span></div>
      <div class="row" data-r="speed"></div><div class="row"><button data-a="bones">Bones</button><button data-a="fp">First person</button><button data-a="turn">Turn</button><button data-a="all">Play all</button><button data-a="unmix">Unmix</button></div><div class="row one" data-r="group"></div><div class="list"></div>`;
    this.$ = q => el.querySelector(q); this.bar = this.$('input'); this.bar.oninput = () => { this.s.paused = true; this.s.seek(+this.bar.value * this.s.length); this.refresh(); };
    el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || !this.s) return; const s = this.s, d = b.dataset;   // (panels act on release: the finger may still slide away)
      if (d.who) { s.become(d.who); this.list(); } else if (d.speed) s.speed = +d.speed; else if (d.group) { this.group = d.group; this.list(); } else if (d.mix) { s.toggleMix(d.mix); this.list(); } else if (d.clip) { s.play(d.clip); this.list(); }
      else if (d.a === 'close') return this.close(); else if (d.a === 'restart') s.restart(); else if (d.a === 'pause') s.paused = !s.paused; else if (d.a === 'back') s.step(-1 / 30); else if (d.a === 'next') s.step(1 / 30); else if (d.a === 'bones') s.bones(!s.showBones);
      else if (d.a === 'turn') s.turn += Math.PI / 4; else if (d.a === 'fp') { this.fp = !this.fp; this.eye(this.fp ? s : null); } else if (d.a === 'all') { s.solo = false; s.paused = false; } else if (d.a === 'unmix') { s.mix = []; this.list(); } this.refresh(); });
  }
  get isOpen() { return !!this.s; }
  open(stand) { this.s = stand; this.group = stand.clip.group; this.el.classList.add('open'); if (this.fp) this.eye(stand); this.list(); this.refresh(); }
  close() { this.s = null; this.fp = false; this.eye(null); this.el.classList.remove('open'); this.onclose?.(); }
  list() {
    const s = this.s, names = [...CLIPS.values()], groups = [...new Set(names.map(c => c.group))]; this.$('[data-r=who]').innerHTML = Object.keys(CAST).map(w => `<button data-who="${w}" class="${w === s.who ? 'on' : ''}">${w[0].toUpperCase() + w.slice(1)}</button>`).join('');
    this.$('[data-r=group]').innerHTML = groups.map(g => `<button data-group="${g}" class="${g === this.group ? 'on' : ''}">${g}</button>`).join('');
    this.$('.list').innerHTML = names.filter(c => c.group === this.group).map(c => `<div class="clip"><button data-clip="${c.name}">${c.name}</button><button data-mix="${c.name}" class="${s.mix.includes(c.name) ? 'on' : ''}" aria-label="Mix in ${c.name}">+</button></div>`).join(''); this.shown = null;
  }
  refresh() {
    const s = this.s; if (!s) return; const c = s.clip, set = (q, on) => this.$(q).classList.toggle('on', !!on); if (this.shown !== c.name + s.mix) { this.shown = c.name + s.mix; this.$('.head b').textContent = [c.name, ...s.mix].join(' + '); this.$('.note').textContent = (c.note ? c.note + '. ' : '') + about(c); for (const b of this.el.querySelectorAll('[data-clip]')) b.classList.toggle('on', b.dataset.clip === c.name); }
    this.$('[data-a=pause]').textContent = s.paused ? 'Play' : 'Pause'; set('[data-a=bones]', s.showBones); set('[data-a=fp]', this.fp); set('[data-a=all]', !s.solo); if (this.sp !== s.speed) { this.sp = s.speed; this.$('[data-r=speed]').innerHTML = SPEEDS.map(v => `<button class="grow${v === s.speed ? ' on' : ''}" data-speed="${v}">${v}x</button>`).join(''); }
    const t = Math.min(s.t, s.length); if (document.activeElement !== this.bar || !s.paused) this.bar.value = t / s.length; this.$('.time').textContent = `${t.toFixed(2)} / ${s.length.toFixed(2)}`;
  }
}
