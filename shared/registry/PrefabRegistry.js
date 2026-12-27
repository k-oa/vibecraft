// Entity prefabs (entities.json): named component sets. The server spawns entities from them
// (vanilla/entities: prefabs.spawn('apple', {x,y,z}, overrides)); the prefab name is replicated, so clients pick the
// right view without per-kind messages.
/** [half width, height, bottom above the position]: how far a thing reaches (chemistry contact, flames, drips) */
function sizeOf(p) {
  if (p.size) return [p.size[0], p.size[1], p.size[2] || 0];
  const r = p.components?.rigid?.radius ?? p.components?.phys?.radius ?? 0; return [r, r * 2, -r];
}

export class PrefabRegistry {
  constructor(json, materials) {
    this.byName = new Map();
    for (const [name, p] of Object.entries((json && json.prefabs) || {})) {
      this.byName.set(name, { name, material: p.material || 'none', props: materials ? materials.props(p) : {}, persist: !!p.persist, alive: !!p.alive, size: sizeOf(p), components: p.components || {} });
    }
  }
  get(name) { const p = this.byName.get(name); if (!p) throw new Error('Unknown prefab ' + name); return p; }
  has(name) { return this.byName.has(name); }
}
