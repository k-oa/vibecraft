import { LIQ_EIGHTH } from '../../shared/world/coords.js';
// DOM HUD (Project 2): hotbar and the inventory overlay (•••) with an empty Crafting tab and the 👤 Character button
// (emits 'creator:open', handled by game/avatar). It reads the hotbar, the
// player's inventory component (replicated from the server) and events; messages and other widgets: ui/widgets.js.
export class Hud {
  constructor({ hotbar, items, itemViews, events, ecs, player, ui }) {
    Object.assign(this, { hotbar, items, views: itemViews, events, ecs, player, ui });
    this.bar = document.getElementById('bar'); this.tab = 'items'; this.msgT = 0;
    this.panel = document.createElement('div'); this.panel.id = 'inv'; document.body.append(this.panel);
    this.bar.onpointerdown = e => { if (e.target.closest('#more')) return this.openInv(); const d = e.target.closest('[data-i]'); if (d) hotbar.select(+d.dataset.i); };
    this.panel.onpointerdown = e => {
      const t = e.target.closest('[data-t]'), k = e.target.closest('[data-k]');
      if (e.target.closest('[data-char]')) { this.panel.style.display = 'none'; events.emit('creator:open'); return; }   // game/avatar
      if (t) { this.tab = t.dataset.t; this.renderInv(); }
      else if (k) { hotbar.choose(+k.dataset.k); this.panel.style.display = 'none'; }
      else if (e.target.closest('[data-x]') || e.target === this.panel) this.panel.style.display = 'none';
    };
    events.on('tool', () => this.renderBar());
    events.on('replica:inventory', () => { this.renderBar(); if (this.panel.style.display === 'flex') this.renderInv(); });
    events.on('atlas', () => { this.views.refresh(); this.renderBar(); });
    this.renderBar();
  }
  renderBar() {
    const it = id => this.items.get(id);
    const inv = this.ecs.c.inventory.get(this.player), eighths = () => Math.round((inv.bucket || 0) / LIQ_EIGHTH), label = t => t.kind === 'bucket' ? `${t.label} ${eighths()}/8` : t.label;
    this.bar.innerHTML = this.hotbar.slots.map((id, i) => `<div class="b${i === this.hotbar.index ? ' on' : ''}" data-i="${i}">${this.views.iconHTML(it(id))}<small>${label(it(id))}</small></div>`).join('') + '<div class="b" id="more">•••</div>';
  }
  renderInv() {
    const inv = this.ecs.c.inventory.get(this.player), slot = (h, n, k) => `<div class="slot" ${k != null ? `data-k="${k}"` : ''}>${h}${n ? `<em>${n}</em>` : ''}</div>`;
    const list = this.items.list.filter(t => !t.hideInInventory);
    const items = list.map(t => slot(this.views.iconHTML(t), t.kind === 'charge' ? '' : t.kind === 'bucket' ? Math.round((inv.bucket || 0) / LIQ_EIGHTH) + '/8' : '∞', t.id)).join('')
      + inv.items.filter(s => s.count && this.items.byName.has(s.name)).map(s => slot(this.views.iconHTML(this.items.byName.get(s.name)), s.count)).join('');
    const filled = list.length + inv.items.length;
    const pane = this.tab === 'items' ? `<div class="grid" style="grid-template-columns:repeat(10,40px)">${items}${slot('').repeat(Math.max(0, 30 - filled))}</div>`
      : `<div style="display:flex;align-items:center;gap:14px"><div class="grid" style="grid-template-columns:repeat(3,40px)">${slot('').repeat(9)}</div><b style="font-size:26px">➜</b>${slot('')}<span style="max-width:140px;font-size:13px">No recipes yet.</span></div>`;
    this.panel.innerHTML = `<div class="panel"><div class="tabs"><b data-t="items" class="${this.tab === 'items' ? 'on' : ''}">Inventory</b><b data-t="craft" class="${this.tab === 'craft' ? 'on' : ''}">Crafting</b><b data-char>👤 Character</b><span data-x>✕</span></div>${pane}</div>`;
  }
  openInv() { this.renderInv(); this.panel.style.display = 'flex'; }
}
