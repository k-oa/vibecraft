// Items = every placeable block (kind 'block') + the tool items from items.json. Index in `list` is the item id
// used in the protocol. The hotbar order comes from items.json.
export class ItemRegistry {
  constructor(json, blocks) {
    this.list = [];
    this.byName = new Map();
    for (const b of blocks.placeable()) this._add({ name: b.name, label: b.label || b.name, icon: b.icon, kind: 'block', block: b.id });
    for (const it of json.items) this._add({ ...it });
    this.hotbar = json.hotbar.map(n => this.id(n));
  }
  _add(it) {
    if (this.byName.has(it.name)) throw new Error('Duplicate item ' + it.name);
    it.id = this.list.length; this.list.push(it); this.byName.set(it.name, it);
  }
  id(name) { const it = this.byName.get(name); if (!it) throw new Error('Unknown item ' + name); return it.id; }
  get(id) { return this.list[id]; }
}
