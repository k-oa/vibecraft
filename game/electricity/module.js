// electricity: a shock spreads as a wave through connected conducting cells (materials with "conducts": iron, water).
// Cell-state layer `charge`: a cell is electrified while it is set (rules.shock.glowSeconds), so the server knows
// what is live (later: shocking entities in water, triggering devices). Client: the glow of charged cells.
export default {
  name: 'electricity',
  requires: ['core', 'player'],
  sides: ['server', 'client'],
  cellStates: { charge: { type: 'u8' } },
};
