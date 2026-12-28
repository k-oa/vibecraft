// What lies in the hotbar and which slot is selected. In creative (/debug) it is a list of one's own choice (items.json "hotbar") that never runs out;
// otherwise it is the first seven slots of the inventory (vanilla/player/inventory.js), and an empty slot is the bare hand.
import { HOTBAR, stackAt } from '../inventory.js';

export class Hotbar {
  constructor({ items, events, ecs, player }) {
    Object.assign(this, { items, events, ecs, player });
    this.own = items.hotbar.slice();
    this.index = 0;
    this.hand = items.id('hand');
    this.last = this.slots[0];
    const changed = e => {
      if (e === player && this.current().id !== this.last) this.select(this.index);
    };
    events.on('replica:inventory', changed);
    events.on('replica:abilities', changed);
  }
  get creative() {
    return !!this.ecs.c.abilities.get(this.player)?.creative;
  }
  /** the ids of the things in it */
  get slots() {
    if (this.creative) return this.own;
    return Array.from({ length: HOTBAR }, (_, at) => {
      const s = this.stack(at);
      return s ? this.inHand(s.name).id : this.hand;
    });
  }
  /** what lies in a slot: { name, count, fresh }, or null. In creative nothing is counted */
  stack(at) {
    return this.creative ? null : stackAt(this.ecs.c.inventory.get(this.player), at);
  }
  /** what one holds when that is chosen: an apple is held to be thrown */
  inHand(name) {
    return this.items.list.find(t => t.consumes === name) || this.items.byName.get(name);
  }
  current() {
    return this.items.get(this.slots[this.index]);
  }
  select(i) {
    this.index = i;
    this.last = this.current().id;
    this.events.emit('tool');
  }
  /** takes a thing into the hand: selects it if it is in the bar, otherwise (creative) it replaces the selected one */
  choose(itemId) {
    const i = this.slots.indexOf(itemId);
    if (i >= 0) this.index = i;
    else if (this.creative) this.own[this.index] = itemId;
    this.select(this.index);
  }
}
