// electricity: a shock spreads as a wave through connected conducting cells (materials with "conducts": iron, water).
// Cell-state layer `charge`: a cell is electrified while it is set (rules.shock.glowSeconds), so the server knows
// what is live: whoever stands in it or on it is shocked (players: game/weather, animals: game/critters). The shock power throws a bolt at
// what you tap; it leaps from there to metal and water close by and from body to body (event 'zap': others add themselves to the chain).
// Client: arcs that crawl over the live surfaces.
export default {
  name: 'electricity',
  requires: ['core', 'player'],
  sides: ['server', 'client'],
  messages: { zap: { dir: 's2c', fields: { entity: 'u32', from: 'f32[]', pts: 'f32[]', kind: 'u8' } } },   // a discharge: from somebody's hand (entity) or `from`, through pts (x, y, z...); kind 1 = from the sky, along the ground
  cellStates: { charge: { type: 'u8' } },
};
