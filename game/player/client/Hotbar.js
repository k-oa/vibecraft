// Hotbar state: which items are in the bar (items.json "hotbar") and which slot is selected. The bar shows PAGE slots at a time (client/ui/Hud.js).
// Choosing an item in the bag selects it if it is in the bar, otherwise it replaces the selected slot.
export const PAGE = 7;
export class Hotbar {
  constructor({ items, events }) { this.items = items; this.events = events; this.slots = items.hotbar.slice(); this.index = 0; }
  current() { return this.items.get(this.slots[this.index]); }
  get pages() { return Math.ceil(this.slots.length / PAGE); }
  select(i) { this.index = i; this.events.emit('tool'); }
  choose(itemId) {
    const i = this.slots.indexOf(itemId);
    if (i >= 0) this.index = i; else this.slots[this.index] = itemId;
    this.events.emit('tool');
  }
}
