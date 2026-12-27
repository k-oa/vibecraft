// torches: blocks that hang on a neighbour or fear liquids (blocks.json "attached", "breaksInLiquid"), and the torch
// models (blocks with "render": "model", drawn with instancing instead of being meshed). Their light is the light
// engine's job (shared/lighting/LightEngine.js).
export default {
  name: 'torches',
  requires: ['core'],
  sides: ['server', 'client'],
};
