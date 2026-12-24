// BlockRegistry: blocks.json turned into flat typed arrays for hot loops (meshing, physics, simulation) plus the
// original definitions for everything else. Pure data, no browser APIs: used by the client, its workers and the server.
//
// Face order everywhere in the project: 0 +x, 1 -x, 2 +y (top), 3 -y (bottom), 4 +z, 5 -z.
// RENDER.MODEL: not meshed with the terrain, drawn by its own client system (torches: client/systems/torches.js)
// RENDER.CUTOUT: drawn with the opaque terrain, but texels with alpha < .5 are holes (leaves, grass): neighbours' faces
// behind it stay visible. SHAPE.CROSS: two crossed diagonal planes (plants), no collision box. SHAPE.CHUNKS: 2 x 2 x 2 small pieces (shared/world/pieces.js).
// SHAPE.PISTON, PISTON_HEAD: boxes made of parts with a tile each (blocks.json "parts", boxTile), so that they can look any way.
export const SHAPE = { NONE: 0, CUBE: 1, SLAB: 2, STAIRS: 3, LAYER: 4, FLUID: 5, TORCH: 6, POST: 7, CROSS: 8, CHUNKS: 9, PISTON: 10, PISTON_HEAD: 11, COG: 12, BELT: 13, CRANK: 14, SWITCH: 15 };
export const RENDER = { NONE: 0, OPAQUE: 1, TRANSPARENT: 2, MODEL: 3, CUTOUT: 4 };
const SHAPE_NAMES = { none: 0, cube: 1, slab: 2, stairs: 3, layer: 4, fluid: 5, torch: 6, post: 7, cross: 8, chunks: 9, piston: 10, piston_head: 11, cog: 12, belt: 13, crank: 14, switch: 15 };
const RENDER_NAMES = { none: 0, opaque: 1, transparent: 2, model: 3, cutout: 4 };
/** per-tile flags (blocks.json "tileFlags"): rotate = random 90 degree turn + mirror per block, mirror = random left/right
 * flip per block (side tiles with an up direction), cutout = alpha holes */
export const TILE = { ROTATE: 1, MIRROR: 2, CUTOUT: 4, GLOW: 8 };
const TILE_NAMES = { rotate: 1, mirror: 2, cutout: 4 };
/** packed block light: r << 8 | g << 4 | b (4 bits each) */
export const packRGB = (r, g, b) => (r & 15) << 8 | (g & 15) << 4 | (b & 15);
export const MAX_BLOCKS = 256;
/** how hot a block is (registry.heat): FLAME = a small open flame (torch): lights and cooks what touches it. STOVE = a lit burner: also melts and
 * cooks around it. EMBERS = glowing (magma): also sets blocks on fire and burns whoever stands on it */
export const HEAT = { NONE: 0, FLAME: 1, STOVE: 2, EMBERS: 3 };
const EMPTY = Object.freeze({});

export class BlockRegistry {
  /** materials: MaterialRegistry (optional: render workers do not need chemistry) */
  constructor(json, materials = null) {
    this.json = json;
    this.tiles = json.tiles.slice();
    const tileIndex = new Map(this.tiles.map((t, i) => [t, i]));
    this.tileFlags = new Uint8Array(this.tiles.length);
    for (const [n, f] of Object.entries(json.tileFlags || {})) {
      if (!tileIndex.has(n)) throw new Error('tileFlags: unknown tile ' + n);
      for (const k of [].concat(f)) { if (!TILE_NAMES[k]) throw new Error('tileFlags: unknown flag ' + k); this.tileFlags[tileIndex.get(n)] |= TILE_NAMES[k]; }
    }
    this.defs = [];
    this.byName = new Map();
    this.shape = new Uint8Array(MAX_BLOCKS);
    this.render = new Uint8Array(MAX_BLOCKS);
    this.flows = new Uint8Array(MAX_BLOCKS);
    this.flammable = new Uint8Array(MAX_BLOCKS);   // 1 = can burn (material flammable), 2 = fire also spreads onto it (flammable.catches)
    this.conducts = new Uint8Array(MAX_BLOCKS);
    this.replaceable = new Uint8Array(MAX_BLOCKS);
    this.hardness = new Float32Array(MAX_BLOCKS);
    this.collision = new Uint8Array(MAX_BLOCKS);
    // light (shared/lighting/LightEngine.js): opacity 15 = blocks light, 0..14 = extra loss when light enters (Minecraft rule:
    // light drops by max(1, opacity) per block); emit = packed rgb (packRGB)
    this.lightOpacity = new Uint8Array(MAX_BLOCKS); this.lightEmit = new Uint16Array(MAX_BLOCKS);
    this.breaksInLiquid = new Uint8Array(MAX_BLOCKS); this.attached = new Uint8Array(MAX_BLOCKS);
    // feel underfoot (shared/physics/movement.js): slip 0..1, bounce 0..1, slow = speed multiplier; hot, thorns; aquatic = lives in water
    this.slip = new Float32Array(MAX_BLOCKS); this.bounce = new Float32Array(MAX_BLOCKS); this.slow = new Float32Array(MAX_BLOCKS).fill(1); this.hot = new Uint8Array(MAX_BLOCKS); this.thorns = new Uint8Array(MAX_BLOCKS); this.aquatic = new Uint8Array(MAX_BLOCKS);
    this.sticky = new Uint8Array(MAX_BLOCKS); this.mire = new Uint8Array(MAX_BLOCKS); this.magnet = new Uint8Array(MAX_BLOCKS);   // inside it: cobweb holds you, quicksand swallows you slowly; magnet = pulls metal
    this._heat = new Uint8Array(MAX_BLOCKS);   // HEAT level, or 16 = a stove while its state bit 4 is set
    this.faceTile = new Uint16Array(MAX_BLOCKS * 6);
    for (let d of json.blocks) {
      // SAND LAYERS ARE OFF FOR NOW (blocks.json "layeredSand": true brings them back). Nothing was deleted: partial sand is the
      // "fluid" shape + "flows" (game/fluids moves it, shapes.js and the mesher draw its 8 levels). Off, sand is an ordinary cube.
      if (d.shape === 'fluid' && !json.layeredSand) d = { ...d, shape: 'cube', flows: false };
      if (d.id < 0 || d.id >= MAX_BLOCKS || this.defs[d.id]) throw new Error('Bad or duplicate block id ' + d.id);
      const def = { ...d };
      def.shapeId = SHAPE_NAMES[d.shape || 'cube'];
      def.renderId = RENDER_NAMES[d.render || 'opaque'];
      if (def.shapeId === undefined || def.renderId === undefined) throw new Error('Unknown shape/render in block ' + d.name);
      def.props = materials ? materials.props(d) : {};   // chemistry properties (materials.json + block props)
      this.defs[d.id] = def;
      this.byName.set(d.name, def);
      this.shape[d.id] = def.shapeId;
      this.render[d.id] = def.renderId;
      this.flows[d.id] = d.flows ? 1 : 0;
      this.conducts[d.id] = def.props.conducts ? 1 : 0;
      this.flammable[d.id] = def.props.flammable ? (def.props.flammable.catches ? 2 : 1) : 0;
      this.replaceable[d.id] = d.replaceable ? 1 : 0;
      this.hardness[d.id] = d.hardness ?? 0.8;
      this.collision[d.id] = def.shapeId !== SHAPE.NONE && d.collision !== false ? 1 : 0;
      const L = d.light || {}, fullOpaque = def.shapeId === SHAPE.CUBE && def.renderId === RENDER.OPAQUE;
      this.lightOpacity[d.id] = Math.max(0, Math.min(15, L.opacity ?? (fullOpaque ? 15 : 0)));
      if (L.emit) this.lightEmit[d.id] = packRGB(L.emit[0], L.emit[1], L.emit[2]);
      this.breaksInLiquid[d.id] = d.breaksInLiquid ? 1 : 0; this.attached[d.id] = d.attached ? 1 : 0;
      this.slip[d.id] = d.slip || 0; this.bounce[d.id] = d.bounce || 0; this.slow[d.id] = d.slow ?? 1; this.hot[d.id] = d.hot || def.props.hot ? 1 : 0; this._heat[d.id] = this.hot[d.id] ? HEAT.EMBERS : d.lit ? 16 : def.shapeId === SHAPE.TORCH ? HEAT.FLAME : 0; this.thorns[d.id] = d.thorns ? 1 : 0; this.aquatic[d.id] = d.aquatic ? 1 : 0; this.sticky[d.id] = d.sticky ? 1 : 0; this.mire[d.id] = d.mire ? 1 : 0; this.magnet[d.id] = d.magnet ? 1 : 0;
      const t = d.textures || {};
      const pick = f => t[f] ?? (f === 'top' || f === 'bottom' ? t.all ?? t.side : t.all) ?? t.top;
      const names = [pick('side'), pick('side'), pick('top'), pick('bottom'), pick('side'), pick('side')];
      names.forEach((n, f) => {
        if (n === undefined) return;
        if (!tileIndex.has(n)) throw new Error(`Block ${d.name}: unknown tile ${n}`);
        this.faceTile[d.id * 6 + f] = tileIndex.get(n);
      });
    }
    for (const def of this.defs) if (def && def.parts) def.partTiles = def.parts.map(n => { if (!tileIndex.has(n)) throw new Error(`Block ${def.name}: unknown tile ${n}`); return tileIndex.get(n); });
    for (const def of this.defs) if (def && def.fullBlock) def.fullBlockId = this.id(def.fullBlock);
    // tiles of blocks that give light shine by themselves, also in full darkness (tile flag 8; terrain shader)
    // (only tiles that no unlit block shares: glowing grass has plain dirt below it)
    const plain = new Uint8Array(this.tiles.length), shines = d => !!(d && d.renderId !== RENDER.MODEL && d.light?.emit && Math.max(...d.light.emit) >= 6);
    for (const d of this.defs) if (d && d.id && !shines(d)) for (let f = 0; f < 6; f++) plain[this.faceTile[d.id * 6 + f]] = 1;
    for (const d of this.defs) if (shines(d)) for (let f = 0; f < 6; f++) { const t = this.faceTile[d.id * 6 + f]; if (!plain[t]) this.tileFlags[t] |= TILE.GLOW; }
    this.AIR = 0;
    this.SAND = this.idOr('sand', -1);
  }
  id(name) { const d = this.byName.get(name); if (!d) throw new Error('Unknown block ' + name); return d.id; }
  idOr(name, fallback) { const d = this.byName.get(name); return d ? d.id : fallback; }
  def(id) { return this.defs[id]; }
  /** resolved chemistry properties of a block id (materials.json merged with the block's props) */
  props(id) { const d = this.defs[id]; return d ? d.props : EMPTY; }
  /** HEAT level of a packed cell (id | state << 12) */
  heat(v) { const h = this._heat[v & 4095]; return h === 16 ? (v >>> 16 & 1 ? HEAT.STOVE : 0) : h; }
  /** tile of face f of one box of a shape: boxes of pistons know which part they are (shapes.js: [..6 numbers, part, the way it looks, sticky]) */
  boxTile(id, b, f) { const P = b.length > 6 && this.defs[id].partTiles; return !P ? this.faceTile[id * 6 + f] : b[6] === 1 && b[7] === f ? P[b[8] ? 4 : 2] : P[b[6] === 2 ? 3 : b[6]]; }
  /** the state in which a block is shown in the hand and in icons */
  shownState(id) { const s = this.shape[id], d = this.defs[id]; return d.rotor === 'gearbox' ? d.upright ? 1 : 3 /* both cogs to be seen */ : s === SHAPE.LAYER ? 4 : s === SHAPE.CHUNKS ? 1 : s === SHAPE.PISTON ? 2 : 0; }
  tile(id, face) { return this.faceTile[id * 6 + face]; }
  /** blocks that take part in collision (player, apples, arrows, camera) */
  hasCollision(id) { return this.collision[id] === 1; }
  isOpaqueCube(id) { return this.shape[id] === SHAPE.CUBE && this.render[id] === RENDER.OPAQUE; }
  /** full cube with alpha holes (leaves) */
  isCutoutCube(id) { return this.shape[id] === SHAPE.CUBE && this.render[id] === RENDER.CUTOUT; }
  /** every block except air can be held and placed */
  placeable() { return this.defs.filter(d => d && d.id !== 0 && !d.hidden); }
}
