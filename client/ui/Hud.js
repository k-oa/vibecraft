// DOM HUD: hotbar, the big button for what is in the hand, the bag and the menu. It reads the hotbar, the player's inventory component (replicated from the server), UiState and
// events; other widgets: ui/widgets.js. Slots are built once and then only updated, so presses and transitions are never cut off by a re-render.
//   'panel' event (name) when one opens    'creator:open' event -> character creator (vanilla/avatar)    ui 'emotes' = what the menu lists under Emotes (vanilla/player emote.js)
//   body.busy while a window covers the world: the HUD is away and nothing explains itself (vanilla/player/client/coach.js)
import { LIQ_EIGHTH } from '../../shared/world/coords.js';
import { count } from '../../vanilla/player/inventory.js';
import { icon } from './icons.js';
import { glyph } from './glyphs.js';

// groups of the bag: [key, name, picture (an item, or a sign with *), the blocks' own groups (blocks.json cat) with a heading each]
const GROUPS = [
  ['all', 'All', '*bag', null], ['tools', 'Tools', 'sword', { tools: '' }], ['land', 'Land', 'grass', { nature: 'Ground', fantasy: 'Strange places' }], ['plants', 'Plants', 'leaves', { plants: '' }],
  ['build', 'Building', 'stairs', { wood: 'Wood', stone: 'Stone', build: 'Other', light: 'Lights' }], ['machine', 'Machines', 'wheel', { machine: '' }],
];
const HOW = { block: 'Tap to build. Hold to dig.', sword: 'Tap to strike. Hold for a strong blow.', charge: 'Hold to aim, let go to shoot.', bucket: 'Tap water to fill it, tap the ground to pour.', liquid: 'Tap to pour.', food: 'Tap it here to take it in the hand.' };
/** what a thing does in this world, from what it is made of (materials.json, blocks.json): [sign, words, colour] */
function traits(t, def) {
  const p = t.props || {}, out = [], say = (g, text, col) => out.push([g, text, col]);
  if (p.explosive) say('bomb', 'Explodes', '#f68181'); if (def?.hot || p.hot) say('fire', 'Always hot', '#f57d4a'); if (p.flammable) say('fire', 'Burns', '#f57d4a'); if (p.extinguishes) say('drop', 'Puts out fire', '#8fd3ff');
  if (p.melts) say('drop', 'Melts when warm', '#8fd3ff'); if (p.cooks) say('food', 'Can be cooked', '#fbb954'); if (p.insulates) say('shield', 'Stops electricity', '#fbff86'); else if (p.conducts) say('bolt', 'Carries electricity', '#fbff86');
  if (p.fuses) say('bolt', 'Lightning turns it to ' + p.fuses.into, '#fbff86'); if (def && p.density) say(p.density < 1 ? 'float' : 'sink', p.density < 1 ? 'Floats' : 'Sinks', '#8fd3ff');
  if (def && p.brittle) say('crack', 'Breaks when it falls'); if (def && p.support >= 5 && !p.brittle) say('bridge', `Holds a bridge of ${p.support} blocks`);
  return out;
}
const pips = d => { const n = d < .2 ? 1 : d < .7 ? 2 : d < 1.4 ? 3 : d < 3 ? 4 : 5; return `<li>Weight<span class="pips">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span></li>`; };

export class Hud {
  constructor({ hotbar, items, itemViews, events, ecs, player, ui, options }) {
    Object.assign(this, { hotbar, items, views: itemViews, events, ecs, player, ui, options });
    const $ = id => document.getElementById(id);
    this.bar = $('bar'); this.picked = $('picked'); this.act = $('attack'); this.cat = 'all'; this.find = ''; this.html = [];
    for (const [id, name] of [['menuBtn', 'menu'], ['down', 'down'], ['dodge', 'dash'], ['sneak', 'sneak'], ['target', 'eye'], ['runLock', 'run']]) $(id).innerHTML = glyph(name);
    ui.on('jumpDoes', does => { $('jump').innerHTML = glyph(does || 'jump'); document.body.classList.toggle('air', does !== 'jump'); }); /* in the air and in water one cannot sneak */ if (!ui.get('jumpDoes')) $('jump').innerHTML = glyph('jump');
    ui.on('sneaking', on => $('sneak').classList.toggle('on', !!on));
    this.panel = document.createElement('div'); this.panel.id = 'inv'; document.body.append(this.panel);
    this.corner($('menuBtn'), $('quick'));
    // windows open when the finger is lifted: opened by the press, they would take the release as a tap on themselves
    this.bar.onclick = e => { if (e.target.closest('.more')) return this.isOpen ? this.close() : this.open('items'); };
    this.bar.onpointerdown = e => { const d = e.target.closest('[data-i]'); if (d) hotbar.select(+d.dataset.i); };   // a slot answers to the press
    this.panel.onclick = e => {
      const at = k => e.target.closest(`[data-${k}]`)?.dataset[k], c = at('c'), k = at('k'), go = at('go'), em = at('e');
      if (c) { this.cat = c; this.find = ''; this.render(true); }
      else if (k !== undefined) { if (+k === this.hotbar.current().id && this.shown === +k) return this.close(); this.shown = +k; const t = this.items.get(+k), use = t.hideInInventory ? this.items.list.find(x => x.consumes === t.name) : t; if (use) hotbar.choose(use.id); else this.render(); }   // the first tap takes it in the hand, a second one closes the bag
      else if (em !== undefined) { this.close(); ui.get('emotes')[+em].run(); }
      else if (go) { this.close(); if (go === 'creator') events.emit('creator:open'); else if (go !== 'play') this.onGo?.(go); }
      else if (e.target.closest('.x') || e.target === this.panel) this.close();
    };
    this.panel.oninput = e => { if (!e.target.closest('.find')) return; this.find = e.target.value; this.pane(); }; this.panel.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); });
    events.on('tool', () => { this.shown = hotbar.current().id; this.renderBar(); if (this.isOpen && this.tab === 'items') this.render(); else this.showPicked(); });
    events.on('replica:abilities', () => this.renderBar());
    events.on('replica:inventory', () => { this.renderBar(); if (this.isOpen && this.tab === 'items') this.render(); });
    events.on('atlas', () => { this.views.refresh(); this.html = []; this.renderBar(); });
    this.renderBar();
  }
  get inv() { return this.ecs.c.inventory.get(this.player); }
  get isOpen() { return this.panel.style.display === 'block' || !!this.survivalBag?.isOpen; }
  eighths() { return Math.round((this.inv.bucket || 0) / LIQ_EIGHTH) + '/8'; }
  /** the number on a slot of the bar */
  noteAt(t, i) { const s = this.hotbar.stack(i); return !s || t.kind === 'bucket' ? (t.kind === 'none' ? '' : this.note(t)) : s.count > 1 ? s.count : ''; }
  note(t) { return t.kind === 'bucket' ? this.eighths() : t.consumes ? count(this.inv, t.consumes) : t.kind === 'food' ? count(this.inv, t.name) : ''; }
  renderBar() {
    const H = this.hotbar, n = H.slots.length;
    if (this.bar.children.length !== n + 1) { this.bar.innerHTML = H.slots.map((_, i) => `<div class="hs" data-i="${i}"></div>`).join('') + `<div class="hs more" aria-label="Bag">${glyph('bag')}</div>`; this.html = []; }
    H.slots.forEach((id, i) => { const it = this.items.get(id), c = this.noteAt(it, i), d = this.bar.children[i], h = it.kind === 'none' ? '' : this.views.iconHTML(it) + (c !== '' ? `<em>${c}</em>` : ''); if (this.html[i] !== h) { this.html[i] = h; d.innerHTML = h; d.classList.toggle('empty', c === 0); } d.classList.toggle('on', i === H.index); d.classList.toggle('none', it.kind === 'none'); });
    // the big button: the sword's, and with the option "Use button" everything else's
    const it = H.current(), use = it.kind === 'sword' || !!this.options.values.handButton, c = this.noteAt(it, H.index), h = use && it.kind !== 'none' ? this.views.iconHTML(it) + (c !== '' ? `<em>${c}</em>` : '') : ''; this.act.classList.toggle('on', use); this.act.classList.toggle('none', c === 0); if (this.actH !== h) this.act.innerHTML = this.actH = h;
  }
  showPicked() { if (this.hotbar.current().kind === 'none') { this.picked.classList.remove('show'); return; } this.picked.textContent = this.hotbar.current().label; this.picked.classList.add('show'); clearTimeout(this.pickT); this.pickT = setTimeout(() => this.picked.classList.remove('show'), 1100); }
  /** the group an item says it belongs to: its block's cat (blocks.json), tools otherwise */
  catOf(t) { return t.kind === 'block' ? this.views.reg.def(t.block).cat || 'build' : t.cat || 'tools'; }
  slots(list) { const cur = this.hotbar.current(); return `<div class="grid">${list.map(t => { const n = this.note(t); return `<div class="slot${(t.id === cur.id) ? ' on' : ''}" data-k="${t.id}" aria-label="${t.label}">${this.views.iconHTML(t)}${n !== '' ? `<em>${n}</em>` : ''}</div>`; }).join('')}</div>`; }
  things() {
    const mine = [...new Set(this.inv.items.map(s => this.items.byName.get(s.name)))].filter(t => t?.kind === 'food'), all = this.items.list.filter(t => !t.hideInInventory), q = this.find.trim().toLowerCase();
    if (q) { const hit = [...mine, ...all].filter(t => t.label.toLowerCase().includes(q)); return hit.length ? this.slots(hit) : `<p>Nothing is called “${q.replace(/[<&]/g, '')}”.</p>`; }
    const G = GROUPS.find(g => g[0] === this.cat), part = cats => Object.entries(cats).map(([c, name]) => { const l = all.filter(t => this.catOf(t) === c); return l.length ? (name ? `<h5>${name}</h5>` : '') + this.slots(l) : ''; }).join('');
    if (G[3]) return (this.cat === 'tools' && mine.length ? '<h5>Gathered</h5>' + this.slots(mine) + '<h5>Tools</h5>' : '') + part(G[3]);
    return (mine.length ? '<h5>Gathered</h5>' + this.slots(mine) : '') + GROUPS.slice(1).map(g => `<h5>${g[1]}</h5>` + this.slots(all.filter(t => this.catOf(t) in g[3]))).join('');
  }
  about() {
    const t = this.items.get(this.shown ?? this.hotbar.current().id), def = t.kind === 'block' ? this.views.reg.def(t.block) : null, L = traits(t, def);
    return `<div class="card">${this.views.iconHTML(t).replace('<img', '<img class="pic"')}</div><h4>${t.label}</h4><div class="how">${t.how || def?.how || HOW[t.kind] || ''}</div><ul>${L.map(([g, text, col]) => `<li${col ? ` style="--t2:${col}"` : ''}>${glyph(g)}${text}</li>`).join('')}${def && t.props.density ? pips(t.props.density) : ''}</ul>`;
  }
  pane(top = false) { const p = this.panel.querySelector('.pane'), y = p.scrollTop; p.innerHTML = this.things(); p.scrollTop = top ? 0 : y; }
  render(top = false) {
    const words = this.tab === 'menu'; this.panel.className = words ? 'menu-list' : 'bag'; document.body.classList.toggle('bag', !words); this.skin?.(words ? null : this.cat);
    if (words) {
      this.panel.innerHTML = `<div class="words">${[['creator', 'person', 'Character'], ['settings', 'gear', 'Settings'], ['report', 'report', 'Report a problem']].map(([k, g, l]) => `<b data-go="${k}">${glyph(g)}${l}</b>`).join('')}${this.where ? `<p>${this.where}</p>` : ''}</div><button class="b x" aria-label="Close">${glyph('close')}</button>`
        + `<div class="arc">${this.arc()}</div>`;
      return;
    }
    if (!this.panel.querySelector('.bagbox')) {
      this.panel.innerHTML = `<div class="bagbox"><div class="rail"></div><div class="pane"></div><div class="about"></div><button class="b x" aria-label="Close">${glyph('close')}</button></div>`;
      const pic = n => { const t = this.items.byName.get(n) || this.items.list.find(t => t.kind === 'block' && this.views.reg.def(t.block).name.includes(n)); return t ? this.views.iconHTML(t) : glyph('bag'); };
      this.panel.querySelector('.rail').innerHTML = `<label class="find">${glyph('search')}<input type="text" placeholder="Find" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"></label>` + GROUPS.map(([k, l, p]) => `<b data-c="${k}">${p[0] === '*' ? glyph(p.slice(1)) : pic(p)}${l}</b>`).join('');
    }
    this.panel.querySelector('.find input').value = this.find; for (const b of this.panel.querySelectorAll('.rail b')) b.classList.toggle('on', b.dataset.c === this.cat && !this.find);
    this.pane(top); this.panel.querySelector('.about').innerHTML = this.about();
  }
  /** the emotes on a quarter of a circle, from left of the corner to below it */
  arc() { const l = this.ui.get('emotes') || [], n = l.length, R = Math.max(84, (n - 1) * 42); return l.map((e, i) => { const a = (n > 1 ? i / (n - 1) : .5) * Math.PI / 2; return `<b data-e="${i}" style="left:${Math.round(-Math.cos(a) * R)}px;top:${Math.round(Math.sin(a) * R)}px">${icon(e.icon)}${e.label}</b>`; }).join(''); }
  /** the corner button: a tap opens the menu. Held, or pulled away from, it shows the emotes: slide to one and let go; back on the button or somewhere else it is nothing */
  corner(btn, box) {
    let id = null, sel = -1, timer = 0, open = false, left = false, done = 0; const ui = this.ui;
    const show = () => { if (open || id === null) return; open = true; box.innerHTML = this.arc(); box.style.display = 'block'; ui.set('quick', true); };
    const end = () => { clearTimeout(timer); id = null; if (open) { open = false; box.style.display = 'none'; ui.set('quick', false); } };
    btn.addEventListener('pointerdown', e => { if (id !== null) return; id = e.pointerId; sel = -1; left = false; done = 0; try { btn.setPointerCapture(id); } catch (err) { /* pointer already gone */ } timer = setTimeout(show, 220); });
    btn.addEventListener('pointermove', e => { if (e.pointerId !== id) return; const r = btn.getBoundingClientRect(), x = r.left + r.width / 2 - e.clientX, y = e.clientY - r.top - r.height / 2, d = Math.hypot(x, y), n = ui.get('emotes')?.length || 0;
      if (d > 28) { left = true; show(); } const a = Math.atan2(y, x) / (Math.PI / 2); sel = d > 40 && a > -.3 && a < 1.3 ? Math.max(0, Math.min(n - 1, Math.round(a * (n - 1)))) : -1; [...box.children].forEach((b, i) => b.classList.toggle('sel', i === sel)); });
    btn.addEventListener('pointerup', e => { if (e.pointerId !== id) return; end(); if (!left) return; done = performance.now(); if (sel >= 0) ui.get('emotes')[sel].run(); });
    btn.addEventListener('pointercancel', e => { if (e.pointerId === id) end(); });
    btn.onclick = () => { if (!(performance.now() - done < 400)) this.open('menu'); };
  }
  /** 'items' = the bag, 'menu' = the menu */
  open(tab) {
    if (tab !== 'menu' && this.survivalBag && !this.hotbar.creative) { this.close(); this.survivalBag.open(tab === 'craft' ? 'craft' : 'bag'); this.events.emit('panel', tab); return; }   // who survives has a bag of his own (vanilla/bag)
    this.tab = tab === 'craft' ? 'items' : tab; this.find = ''; this.shown = this.hotbar.current().id; this.panel.innerHTML = ''; this.render(); this.panel.style.display = 'block'; document.body.classList.add('busy'); this.events.emit('panel', tab); }
  close() { this.survivalBag?.close(); this.panel.style.display = 'none'; this.skin?.(null); document.activeElement?.blur?.(); document.body.classList.remove('busy', 'bag'); }
}
