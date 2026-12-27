// Client side of the debug module: view-only console commands, debug overlays, and the 'debug' flags they share.
import commands from './client/commands.js';
import debugDraw from './client/debugDraw.js';

export default {
  services: {
    // view-only debug flags: freeze (culling + LOD stay at the camera), hitbox, chunk (borders)
    debug: () => ({ freeze: false, hitbox: false, chunk: false }),
  },
  systems: [commands, debugDraw],
};
