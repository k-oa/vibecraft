// Liquids (liquids.json). A cell's liquid = amount | type << 8 (shared/world/coords.js); type 0 = no liquid.
// Chemistry properties (conducts, extinguishes) come from the liquid's material (materials.json).
export class LiquidRegistry {
  constructor(json, blocks, materials = null) {
    this.defs = []; this.byName = new Map();
    this.conducts = new Uint8Array(8); this.extinguishes = new Uint8Array(8); this.tile = new Uint16Array(8); this.lightOpacity = new Uint8Array(8);
    for (const d of json.liquids) {
      if (d.id < 1 || d.id > 7 || this.defs[d.id]) throw new Error('Bad or duplicate liquid id ' + d.id);
      const def = { ...d, props: materials ? materials.props(d) : {} };
      this.defs[d.id] = def; this.byName.set(d.name, def);
      this.conducts[d.id] = def.props.conducts ? 1 : 0; this.extinguishes[d.id] = def.props.extinguishes ? 1 : 0;
      const t = blocks.tiles.indexOf(d.tile); if (t < 0) throw new Error('Liquid ' + d.name + ': unknown tile ' + d.tile);
      this.tile[d.id] = t; this.lightOpacity[d.id] = d.lightOpacity ?? 1;
    }
    this.WATER = this.id('water'); this.FALLING = this.id('falling_water');
  }
  id(name) { const d = this.byName.get(name); if (!d) throw new Error('Unknown liquid ' + name); return d.id; }
  def(id) { return this.defs[id]; }
}
