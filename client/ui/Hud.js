// DOM HUD: hotbar, the panels (inventory, crafting, emotes, door to the character creator) and button icons. It reads the hotbar, the player's
// inventory component (replicated from the server), UiState and events; other widgets: ui/widgets.js. Slots are built once
// and then only updated, so presses and transitions are never cut off by a re-render.
//   'panel' event (tab) when one opens    'creator:open' event -> character creator (game/avatar)    ui 'emotes' = entries of the emote wheel (game/player emote.js)
import { LIQ_EIGHTH } from '../../shared/world/coords.js';
import { icon } from './icons.js';

const CATS = [['all', 'All'], ['tools', 'Tools'], ['nature', 'Nature'], ['stone', 'Stone'], ['wood', 'Wood'], ['plants', 'Plants'], ['build', 'Building'], ['light', 'Lights'], ['machine', 'Machines'], ['fantasy', 'Magic'], ['cute', 'Cute']];
export class Hud {
  constructor({ hotbar, items, itemViews, events, ecs, player, ui }) {
    Object.assign(this, { hotbar, items, views: itemViews, events, ecs, player, ui });
    const $ = id => document.getElementById(id);
    this.bar = $('bar'); this.picked = $('picked'); this.tab = 'items'; this.cat = 'all'; this.html = [];
    for (const [id, name] of [['cam', 'camera'], ['dbgBtn', 'graphics'], ['jump', 'jump'], ['down', 'down'], ['attack', 'sword'], ['dodge', 'dodge'], ['target', 'target'], ['runLock', 'sprint']]) $(id).innerHTML = icon(name);
    this.panel = document.createElement('div'); this.panel.id = 'inv'; document.body.append(this.panel);
    // the bag opens when the finger is lifted: opened by the press, the panel would take the release as a tap on itself and close (or pick an item)
    this.bar.onclick = e => { if (e.target.closest('.more')) this.open('items'); };
    this.bar.onpointerdown = e => { const d = e.target.closest('[data-i]'); if (d) hotbar.select(+d.dataset.i); };
    this.panel.onclick = e => {
      const t = e.target.closest('[data-t]'), k = e.target.closest('[data-k]'), ct = e.target.closest('[data-c]'), em = e.target.closest('[data-e]');
      if (e.target.closest('[data-char]')) { this.close(); events.emit('creator:open'); }   // game/avatar
      else if (t) { this.tab = t.dataset.t; this.render(); }
      else if (ct) { this.cat = ct.dataset.c; this.render(true); }
      else if (k) { hotbar.choose(+k.dataset.k); this.close(); }
      else if (em) { this.close(); ui.get('emotes')[+em.dataset.e].run(); }
      else if (e.target.closest('.x') || e.target === this.panel) this.close();
    };
    events.on('tool', () => { this.renderBar(); this.showPicked(); });
    events.on('replica:inventory', () => { this.renderBar(); if (this.isOpen) this.render(); });
    events.on('atlas', () => { this.views.refresh(); this.html = []; this.renderBar(); });
    this.renderBar();
  }
  get inv() { return this.ecs.c.inventory.get(this.player); }
  get isOpen() { return this.panel.style.display === 'flex'; }
  eighths() { return Math.round((this.inv.bucket || 0) / LIQ_EIGHTH) + '/8'; }
  renderBar() {
    const H = this.hotbar, n = H.slots.length;
    if (this.bar.children.length !== n + 1) { this.bar.innerHTML = H.slots.map((_, i) => `<div class="hs" data-i="${i}"></div>`).join('') + `<div class="hs more">${icon('bag')}</div>`; this.html = []; }
    H.slots.forEach((id, i) => {
      const it = this.items.get(id), d = this.bar.children[i], h = this.views.iconHTML(it) + (it.kind === 'bucket' ? `<em>${this.eighths()}</em>` : '');
      if (this.html[i] !== h) { this.html[i] = h; d.innerHTML = h; } const on = i === H.index; if (on && !d.classList.contains('on') && this.live) { d.classList.remove('hop'); void d.offsetWidth; d.classList.add('hop'); } d.classList.toggle('on', on);
    }); this.live = true;
  }
  showPicked() { this.picked.textContent = this.hotbar.current().label; this.picked.classList.add('show'); clearTimeout(this.pickT); this.pickT = setTimeout(() => this.picked.classList.remove('show'), 1100); }
  /** inventory filter of an item: its block's cat (blocks.json), tools otherwise */
  catOf(t) { return t.kind === 'block' ? this.views.reg.def(t.block).cat || 'build' : 'tools'; }
  render(top = false) {
    const slot = (h, label, n, attr = '', cls = '') => `<div class="slot ${cls}" ${attr}>${h}${n ? `<em>${n}</em>` : ''}<small>${label}</small></div>`, cur = this.hotbar.current();
    const PANES = {
      items: () => `<div class="cats">${CATS.map(([k, l]) => `<b data-c="${k}" class="${this.cat === k ? 'on' : ''}">${l}</b>`).join('')}</div><div class="grid">${this.items.list.filter(t => !t.hideInInventory && (this.cat === 'all' || this.catOf(t) === this.cat)).map(t => slot(this.views.iconHTML(t), t.label, t.kind === 'bucket' ? this.eighths() : '', `data-k="${t.id}"`, t === cur ? 'on' : '')).join('')}${this.inv.items.filter(s => s.count && this.items.byName.has(s.name)).map(s => { const t = this.items.byName.get(s.name); return slot(this.views.iconHTML(t), t.label, s.count); }).join('')}</div>`,
      craft: () => `<div class="craft"><div class="grid">${'<div class="slot bare"></div>'.repeat(9)}</div>${icon('craft')}<div class="slot bare"></div><span>No recipes yet.</span></div>`,
      social: () => `<div class="grid">${(this.ui.get('emotes') || []).map((e, i) => slot(icon(e.icon), e.label, '', `data-e="${i}"`)).join('')}</div>`,
    };
    const old = this.panel.querySelector('.pane'), scroll = old && !top ? old.scrollTop : 0;
    const html = `<div class="tabs">${[['items', 'bag', 'Inventory'], ['craft', 'craft', 'Crafting'], ['social', 'social', 'Emotes']].map(([k, ic, l]) => `<b data-t="${k}" class="${this.tab === k ? 'on' : ''}">${icon(ic)}${l}</b>`).join('')}<b data-char>${icon('wardrobe')}Character</b><button class="b x" aria-label="Close">${icon('close')}</button></div><div class="pane">${PANES[this.tab]()}</div>`;
    const p = this.panel.querySelector('.panel');
    if (p) { p.innerHTML = html; p.querySelector('.pane').scrollTop = scroll; } else this.panel.innerHTML = `<div class="panel">${html}</div>`;
  }
  open(tab) { this.tab = tab; this.panel.innerHTML = ''; this.render(); this.panel.style.display = 'flex'; this.events.emit('panel', tab); }
  close() { this.panel.style.display = 'none'; }
}
