// DOM HUD: hotbar, the big button for what is in the hand, the bag and the menu. It reads the hotbar, the player's inventory component (replicated from the server), UiState and
// events; other widgets: ui/widgets.js. Slots are built once and then only updated, so presses and transitions are never cut off by a re-render.
//   'panel' event (name) when one opens    'creator:open' event -> character creator (game/avatar)    ui 'emotes' = what the menu lists under Emotes (game/player emote.js)
//   body.busy while a window covers the world: the HUD is away and nothing explains itself (game/player/client/coach.js)
import { LIQ_EIGHTH } from '../../shared/world/coords.js';
import { count } from '../../game/player/inventory.js';
import { PAGE } from '../../game/player/client/Hotbar.js';
import { icon } from './icons.js';
import { glyph } from './glyphs.js';

// groups of the bag: [key, name, picture (an item, or a sign with *), the blocks' own groups (blocks.json cat) with a heading each]
const GROUPS = [
  ['all', 'All', '*bag', null], ['tools', 'Tools', 'sword', { tools: '' }], ['land', 'Land', 'grass', { nature: 'Ground', fantasy: 'Strange places' }], ['plants', 'Plants', 'leaves', { plants: '' }],
  ['build', 'Building', 'stairs', { wood: 'Wood', stone: 'Stone', build: 'Other', light: 'Lights' }], ['machine', 'Machines', 'wheel', { machine: '' }],
];
const HOW = { block: 'Tap to build. Hold to dig.', sword: 'Tap to strike. Hold for a strong blow.', charge: 'Hold to aim, let go to shoot.', bucket: 'Tap water to fill it, tap the ground to pour.', liquid: 'Tap to pour.' };
/** what a thing does in this world, from what it is made of (materials.json, blocks.json): [sign, words, colour] */
function traits(t, def) {
  const p = t.props || {}, out = [], say = (g, text, col) => out.push([g, text, col]);
  if (p.explosive) say('bomb', 'Explodes', '#ff8a5c'); if (def?.hot || p.hot) say('fire', 'Always hot', '#ff9a4d'); if (p.flammable) say('fire', 'Burns', '#ff9a4d'); if (p.extinguishes) say('drop', 'Puts out fire', '#7cc8ff');
  if (p.melts) say('drop', 'Melts when warm', '#7cc8ff'); if (p.cooks) say('food', 'Can be cooked', '#ffb45c'); if (p.insulates) say('shield', 'Stops electricity', '#ffe06b'); else if (p.conducts) say('bolt', 'Carries electricity', '#ffe06b');
  if (p.fuses) say('bolt', 'Lightning turns it to ' + p.fuses.into, '#ffe06b'); if (def && p.density) say(p.density < 1 ? 'float' : 'sink', p.density < 1 ? 'Floats' : 'Sinks', '#7cc8ff');
  if (def && p.brittle) say('crack', 'Breaks when it falls'); if (def && p.support >= 5 && !p.brittle) say('bridge', `Holds a bridge of ${p.support} blocks`);
  return out;
}
const pips = d => { const n = d < .2 ? 1 : d < .7 ? 2 : d < 1.4 ? 3 : d < 3 ? 4 : 5; return `<li>Weight<span class="pips">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span></li>`; };

export class Hud {
  constructor({ hotbar, items, itemViews, events, ecs, player, ui }) {
    Object.assign(this, { hotbar, items, views: itemViews, events, ecs, player, ui });
    const $ = id => document.getElementById(id);
    this.bar = $('bar'); this.picked = $('picked'); this.act = $('attack'); this.cat = 'all'; this.find = ''; this.page = 0; this.html = [];
    for (const [id, name] of [['menuBtn', 'menu'], ['down', 'down'], ['dodge', 'dash'], ['sneak', 'sneak'], ['target', 'eye'], ['runLock', 'run']]) $(id).innerHTML = glyph(name);
    ui.on('jumpDoes', does => { $('jump').innerHTML = glyph(does || 'jump'); document.body.classList.toggle('air', does !== 'jump'); }); /* in the air and in water one cannot sneak */ if (!ui.get('jumpDoes')) $('jump').innerHTML = glyph('jump');
    ui.on('sneaking', on => $('sneak').classList.toggle('on', !!on));
    this.panel = document.createElement('div'); this.panel.id = 'inv'; document.body.append(this.panel);
    $('menuBtn').onclick = () => this.open('menu');
    // windows open when the finger is lifted: opened by the press, they would take the release as a tap on themselves
    this.bar.onclick = e => { if (e.target.closest('.more')) return this.isOpen ? this.close() : this.open('items'); if (e.target.closest('.flip')) this.flip(1); };
    // a slot answers to the press; if the finger then goes up or down it wanted the other seven, and the choice is taken back
    let from = null; this.bar.onpointerdown = e => { const d = e.target.closest('[data-i]'); from = { y: e.clientY, was: hotbar.index, d }; if (d) hotbar.select(+d.dataset.i); };
    this.bar.onpointermove = e => { if (!from || Math.abs(e.clientY - from.y) < 26) return; const f = from; from = null; if (f.d) hotbar.select(f.was); this.flip(e.clientY < f.y ? 1 : -1); };
    this.bar.onpointerup = this.bar.onpointercancel = () => { from = null; };
    this.panel.onclick = e => {
      const at = k => e.target.closest(`[data-${k}]`)?.dataset[k], c = at('c'), k = at('k'), go = at('go'), em = at('e');
      if (c) { this.cat = c; this.find = ''; this.render(true); }
      else if (k !== undefined) { if (+k === this.hotbar.current().id && this.shown === +k) return this.close(); this.shown = +k; if (!this.items.get(+k).hideInInventory) hotbar.choose(+k); else this.render(); }   // the first tap takes it in the hand, a second one closes the bag
      else if (em !== undefined) { this.close(); ui.get('emotes')[+em].run(); }
      else if (go === 'moods') { this.moods = !this.moods; this.render(); }
      else if (go) { this.close(); if (go === 'creator') events.emit('creator:open'); else if (go !== 'play') this.onGo?.(go); }
      else if (e.target.closest('.x') || e.target === this.panel) this.close();
    };
    this.panel.oninput = e => { if (!e.target.closest('.find')) return; this.find = e.target.value; this.pane(); }; this.panel.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); });
    events.on('tool', () => { this.page = Math.floor(hotbar.index / PAGE); this.shown = hotbar.current().id; this.renderBar(); if (this.isOpen && this.tab === 'items') this.render(); else this.showPicked(); });
    events.on('replica:inventory', () => { this.renderBar(); if (this.isOpen && this.tab === 'items') this.render(); });
    events.on('atlas', () => { this.views.refresh(); this.html = []; this.renderBar(); });
    this.renderBar();
  }
  get inv() { return this.ecs.c.inventory.get(this.player); }
  get isOpen() { return this.panel.style.display === 'block'; }
  eighths() { return Math.round((this.inv.bucket || 0) / LIQ_EIGHTH) + '/8'; }
  note(t) { return t.kind === 'bucket' ? this.eighths() : t.consumes ? count(this.inv, t.consumes) : t.kind === 'food' ? count(this.inv, t.name) : ''; }
  flip(by) { const n = this.hotbar.pages; this.page = (this.page + by + n) % n; this.bar.classList.remove('flip-up', 'flip-down'); void this.bar.offsetWidth; this.bar.classList.add(by > 0 ? 'flip-up' : 'flip-down'); this.renderBar(); }
  renderBar() {
    const H = this.hotbar, first = this.page * PAGE;
    if (this.bar.children.length !== PAGE + 2) { this.bar.innerHTML = '<div class="hs"></div>'.repeat(PAGE) + `<div class="hs flip" aria-label="More"></div><div class="hs more" aria-label="Bag">${glyph('bag')}</div>`; this.html = []; }
    for (let i = 0; i < PAGE; i++) {
      const id = H.slots[first + i], d = this.bar.children[i], it = id === undefined ? null : this.items.get(id), n = it ? this.note(it) : '', h = it ? this.views.iconHTML(it) + (n !== '' ? `<em>${n}</em>` : '') : '';
      if (it) d.dataset.i = first + i; else delete d.dataset.i; if (this.html[i] !== h) { this.html[i] = h; d.innerHTML = h; } d.classList.toggle('on', first + i === H.index);
    }
    const f = this.bar.children[PAGE], dots = glyph('flip') + `<span>${this.page + 1}</span>`; if (this.dots !== dots) f.innerHTML = this.dots = dots; f.style.display = H.pages > 1 ? '' : 'none';
    // the big button: only for what is not simply tapped into the world
    const it = H.current(), use = it.kind === 'sword' || it.kind === 'charge', n = this.note(it), h = use ? this.views.iconHTML(it) + (n !== '' ? `<em>${n}</em>` : '') : ''; this.act.classList.toggle('on', use); this.act.classList.toggle('none', n === 0); if (this.actH !== h) this.act.innerHTML = this.actH = h;
  }
  showPicked() { this.picked.textContent = this.hotbar.current().label; this.picked.classList.add('show'); clearTimeout(this.pickT); this.pickT = setTimeout(() => this.picked.classList.remove('show'), 1100); }
  /** the group an item says it belongs to: its block's cat (blocks.json), tools otherwise */
  catOf(t) { return t.kind === 'block' ? this.views.reg.def(t.block).cat || 'build' : t.cat || 'tools'; }
  slots(list) { const cur = this.hotbar.current(); return `<div class="grid">${list.map(t => { const n = this.note(t); return `<div class="slot${(t.id === cur.id) ? ' on' : ''}" data-k="${t.id}" aria-label="${t.label}">${this.views.iconHTML(t)}${n !== '' ? `<em>${n}</em>` : ''}</div>`; }).join('')}</div>`; }
  things() {
    const mine = this.inv.items.filter(s => s.count).map(s => this.items.byName.get(s.name)).filter(Boolean), all = this.items.list.filter(t => !t.hideInInventory), q = this.find.trim().toLowerCase();
    if (q) { const hit = [...mine, ...all].filter(t => t.label.toLowerCase().includes(q)); return hit.length ? this.slots(hit) : `<p>Nothing is called “${q.replace(/[<&]/g, '')}”.</p>`; }
    const G = GROUPS.find(g => g[0] === this.cat), part = cats => Object.entries(cats).map(([c, name]) => { const l = all.filter(t => this.catOf(t) === c); return l.length ? (name ? `<h5>${name}</h5>` : '') + this.slots(l) : ''; }).join('');
    if (G[3]) return (this.cat === 'tools' && mine.length ? '<h5>Gathered</h5>' + this.slots(mine) + '<h5>Tools</h5>' : '') + part(G[3]);
    return (mine.length ? '<h5>Gathered</h5>' + this.slots(mine) : '') + GROUPS.slice(1).map(g => `<h5>${g[1]}</h5>` + this.slots(all.filter(t => this.catOf(t) in g[3]))).join('');
  }
  about() {
    const t = this.items.get(this.shown ?? this.hotbar.current().id), def = t.kind === 'block' ? this.views.reg.def(t.block) : null, L = traits(t, def);
    return `${this.views.iconHTML(t).replace('<img', '<img class="pic"')}<h4>${t.label}</h4><div class="how">${t.how || def?.how || HOW[t.kind] || ''}</div><ul>${L.map(([g, text, col]) => `<li${col ? ` style="--t:${col}"` : ''}>${glyph(g)}${text}</li>`).join('')}${def && t.props.density ? pips(t.props.density) : ''}</ul>`;
  }
  pane(top = false) { const p = this.panel.querySelector('.pane'), y = p.scrollTop; p.innerHTML = this.things(); p.scrollTop = top ? 0 : y; }
  render(top = false) {
    const words = this.tab === 'menu'; this.panel.className = words ? 'menu-list' : 'bag'; document.body.classList.toggle('bag', !words);
    if (words) {
      this.panel.innerHTML = `<div class="words">${[['play', 'back', 'Back to the game'], ['creator', 'person', 'Character'], ['moods', 'wave', 'Emotes'], ['settings', 'gear', 'Settings'], ['report', 'report', 'Report a problem']].map(([k, g, l]) => `<b data-go="${k}">${glyph(g)}${l}</b>`).join('')}${this.where ? `<p>${this.where}</p>` : ''}</div>`
        + (this.moods ? `<div class="moods">${(this.ui.get('emotes') || []).map((e, i) => `<b data-e="${i}">${icon(e.icon)}${e.label}</b>`).join('')}</div>` : '');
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
  /** 'items' = the bag, 'menu' = the menu, 'social' = the menu with the emotes open */
  open(tab) { this.tab = tab === 'social' ? 'menu' : tab === 'craft' ? 'items' : tab; this.moods = tab === 'social'; this.find = ''; this.shown = this.hotbar.current().id; this.panel.innerHTML = ''; this.render(); this.panel.style.display = 'block'; document.body.classList.add('busy'); this.events.emit('panel', tab); }
  close() { this.panel.style.display = 'none'; document.activeElement?.blur?.(); document.body.classList.remove('busy', 'bag'); }
}
