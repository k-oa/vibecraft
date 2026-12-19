// Materials (materials.json): what blocks, liquids and entities are made of. Chemistry reads properties from here,
// never from block names: props(def) merges a thing's own "props" over its material's properties.
export class MaterialRegistry {
  constructor(json) {
    this.json = json || { materials: {} };
    this.byName = new Map(Object.entries(this.json.materials || {}).map(([n, p]) => [n, { name: n, ...p }]));
    if (!this.byName.has('none')) this.byName.set('none', { name: 'none' });
  }
  get(name) { const m = this.byName.get(name || 'none'); if (!m) throw new Error('Unknown material ' + name); return m; }
  /** resolved properties of a block / liquid / prefab definition: material properties with def.props merged over them */
  props(def) {
    const m = this.get(def.material), out = {};
    for (const [k, v] of Object.entries(m)) if (k !== 'name') out[k] = v;
    for (const [k, v] of Object.entries(def.props || {})) out[k] = v && typeof v === 'object' && out[k] && typeof out[k] === 'object' ? { ...out[k], ...v } : v;
    out.material = m.name;
    return out;
  }
}

/** read a dotted property path ('melts.after') from resolved props; undefined when missing */
export function propAt(props, path) {
  let v = props; for (const k of path.split('.')) { if (v == null) return undefined; v = v[k]; } return v;
}
