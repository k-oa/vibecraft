// structure: structural integrity, after 7 Days to Die. Blocks must be held: by natural ground (terrain never
// collapses), by a block below them, or sideways by a held neighbour within their material's support span (stone
// reaches 8 blocks out, wood 6, foliage 5...). When a change leaves blocks unheld (a cut tree trunk, a pillar taken out
// from under a bridge, a block placed in mid-air) they fall: falling blocks are entities that land as blocks again
// (brittle ones, like leaves, break; blocks that fall onto leaves crash through them). Spans and ground/brittle flags are material properties (materials.json).
// Later: contraptions (flying machines) will be their own grids, not part of the world's structures.
export default {
  name: 'structure',
  requires: ['core', 'entities'],
  sides: ['server', 'client'],
  components: {
    fallingBlock: { sync: 'all', fields: { id: 'u16', state: 'u8' } },
  },
};
