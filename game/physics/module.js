// physics: rigid-body physics on the server (Rapier, shared/lib/rapier), in the spirit of Create Aeronautics' Sable and
// Zelda's physics. Clients never simulate: they draw what the server replicates and collide with it.
//   Grids      block structures that move as one rigid body: falling trees, collapsed buildings, machines. Each keeps
//              its own blocks (grid.cells), so you can mine, build on and set fire to single blocks of a moving log.
//   Rigid      small entities with a ball body (apples): they roll, bounce, float and get knocked away by arrows.
//   Terrain    built as voxel colliders section by section (16^3), only around bodies that are awake.
//   Machines   wheels turn on joints, balloons lift while a burner aboard is lit, wood floats (buoyancy by density).
// A structure becomes a machine with the wrench (tap one of its blocks); the wrench on a machine that sits level puts
// it back into the world as blocks.
export default {
  name: 'physics',
  requires: ['core', 'player', 'entities', 'chemistry', 'fire', 'structure'],
  sides: ['server', 'client'],
  messages: {
    // a block of a grid (local cell coordinates): break it, place against its face, use an item on it
    grid_break: { dir: 'c2s', fields: { e: 'u32', x: 'u8', y: 'u8', z: 'u8', sub: 'u8' } },
    grid_place: { dir: 'c2s', fields: { e: 'u32', item: 'u16', x: 'u8', y: 'u8', z: 'u8', face: 'u8', sub: 'u8' } },
    grid_use: { dir: 'c2s', fields: { e: 'u32', item: 'u16', x: 'u8', y: 'u8', z: 'u8', face: 'u8', sub: 'u8' } },
  },
  components: {
    rot: { sync: 'all', persist: true, fields: { x: 'f32', y: 'f32', z: 'f32', w: 'f32' } },
    // cells: pairs [x | y << 8 | z << 16, id | state << 12]; rev changes whenever cells change (cheap change detection)
    grid: { sync: 'all', persist: true, revision: 'rev', fields: { rev: 'u32', cells: 'u32[]' } },
    // elements on its blocks (x | y << 8 | z << 16), by cell-state layer: which burn, which are live... parts = which
    // pieces of a small block (0 = all of it)
    gridState: { sync: 'all', fields: { layers: { $list: { name: 'str', cells: 'u32[]', parts: 'u8[]' } } } },
    wheels: { sync: 'all', fields: { a: 'f32[]' } },          // wheel angles (radians), in the grid's wheel order
  },
};
