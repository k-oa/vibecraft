// belts: tap a shaft, then another one that lies the same way: a belt runs over both, up to rules.belts.max blocks long, straight or at 45 degrees. After the Create mod:
//   - it turns all its shafts the same way at the same speed (shared/world/rotors.js: kind "belt"), also upright or lying on its side
//   - level or sloping it carries what is on it: players, animals, things, whole machines (service `carry`, shared/physics/Carry.js), at the speed of its band
//   - a shaft put on its middle becomes one more axle; a belt that loses a cell is gone, its shafts stay
// It hangs between its axles however long it is (vanilla/structure). On machines it works the same; there it carries players only.
// Shape and states: shared/world/belts.js. Drawn by vanilla/rotation/client.js.
export default {
  name: 'belts', requires: ['core', 'use', 'player', 'structure', 'physics', 'rotation'], sides: ['server', 'client'],
  messages: { belt_pick: { dir: 's2c', fields: { on: 'bool', e: 'u32', x: 'i32', y: 'i32', z: 'i32' } } },   // the first shaft this player tapped (e = its machine, 0 = the world)
};
