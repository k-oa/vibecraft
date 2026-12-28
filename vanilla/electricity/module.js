// electricity: a shock spreads as a wave through whatever conducts and touches: blocks and water of the world, blocks of machines, players,
// goblins and animals (made of flesh, or wet, or carrying metal). Rubber (material property "insulates", made of it or wearing it) stops it.
// Cell-state layer `charge`: a cell is electrified while it is set (rules.shock.glowSeconds); on bodies the same element is the component `charged`
// (vanilla/chemistry) and, on blocks of machines, gridState. The shock power throws a bolt at what you tap; it leaps from there to metal and water close by and from
// body to body. Things with the property "electric" (an eel) discharge by themselves.
// Event 'shocked' (e, {by, power, from}): somebody was hit; vanilla/weather jolts players, vanilla/critters hurts animals.
// Small blocks (shape chunks) conduct piece by piece: only pieces that touch by a face are connected, also inside one cell.
// Client: arcs that crawl over the live surfaces.
export default {
  name: 'electricity',
  requires: ['core', 'player', 'chemistry'],
  sides: ['server', 'client'],
  messages: { zap: { dir: 's2c', fields: { entity: 'u32', from: 'f32[]', pts: 'f32[]', kind: 'u8' } } },   // a discharge: from somebody's hand (entity) or `from`, through pts (x, y, z...); kind 1 = from the sky, along the ground
  cellStates: { charge: { type: 'u16' } },   // number of the wave | live pieces of small blocks << 8 (0 = the whole cell)
};
