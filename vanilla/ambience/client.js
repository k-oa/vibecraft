// Client side of ambience: one system per theme (vanilla/ambience/client/). They share the services particles, decals, fall
// (client/render/fx) and sound (client/audio), which other modules use too.
import air from './client/air.js';
import water from './client/water.js';
import feet from './client/feet.js';
import building from './client/building.js';
import drifting from './client/drifting.js';
import sounds from './client/sounds.js';
import volcano from './client/volcano.js';
export default { systems: [volcano, air, water, feet, building, drifting, sounds] };
