// Liquids (liquids.json). A cell's liquid byte = level (0..8) | type << 4; type 0 = no liquid.
export class LiquidRegistry {
  constructor(json, blocks) {
    this.defs = []; this.byName = new Map();
    this.conducts = new Uint8Array(8); this.extinguishes = new Uint8Array(8); this.tile = new Uint16Array(8); this.lightOpacity = new Uint8Array(8);
    for (const d of json.liquids) {
      if (d.id < 1 || d.id > 7 || this.defs[d.id]) throw new Error('Bad or duplicate liquid id ' + d.id);
      this.defs[d.id] = d; this.byName.set(d.name, d);
      this.conducts[d.id] = d.conducts ? 1 : 0; this.extinguishes[d.id] = d.extinguishes ? 1 : 0;
      const t = blocks.tiles.indexOf(d.tile); if (t < 0) throw new Error('Liquid ' + d.name + ': unknown tile ' + d.tile);
      this.tile[d.id] = t; this.lightOpacity[d.id] = d.lightOpacity ?? 1;
    }
    this.WATER = this.id('water');
  }
  id(name) { const d = this.byName.get(name); if (!d) throw new Error('Unknown liquid ' + name); return d.id; }
  def(id) { return this.defs[id]; }
}
