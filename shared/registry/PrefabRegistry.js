// Entity prefabs (entities.json): named component sets. The server spawns entities from them
// (game/entities: prefabs.spawn('apple', {x,y,z}, overrides)); the prefab name is replicated, so clients pick the
// right view without per-kind messages.
export class PrefabRegistry {
  constructor(json, materials) {
    this.byName = new Map();
    for (const [name, p] of Object.entries((json && json.prefabs) || {})) {
      this.byName.set(name, { name, material: p.material || 'none', props: materials ? materials.props(p) : {}, persist: !!p.persist, components: p.components || {} });
    }
  }
  get(name) { const p = this.byName.get(name); if (!p) throw new Error('Unknown prefab ' + name); return p; }
  has(name) { return this.byName.has(name); }
}
