// Hotbar state: which items are in the bar (items.json "hotbar") and which slot is selected.
// Choosing an item in the inventory selects it if it is in the bar, otherwise it replaces the selected slot.
export class Hotbar {
  constructor({ items, events }) { this.items = items; this.events = events; this.slots = items.hotbar.slice(); this.index = 0; }
  current() { return this.items.get(this.slots[this.index]); }
  select(i) { this.index = i; this.events.emit('tool'); }
  choose(itemId) {
    const i = this.slots.indexOf(itemId);
    if (i >= 0) this.index = i; else this.slots[this.index] = itemId;
    this.events.emit('tool');
  }
}
