// trolls: big, slow and not very bright (after the pictures of Theodor Kittelsen and John Bauer, and the old tales: things grow on them, they carry
// a tree as a club, and the sun turns them to stone). Bodies are animals of kind 'troll' (vanilla/critters: health, collisions, being hurt); here is their mind
// (server.js: moods, fighting, eating), how something so large finds its way (path.js), their looks and acting (client.js, client/model.js), and climbing on
// them (client/ride.js: anywhere on the moving body).
export default {
  name: 'trolls', requires: ['core', 'status', 'relations', 'senses', 'spawner', 'use', 'effects', 'player', 'harm', 'critters', 'entities', 'survival', 'combat', 'time', 'weather', 'ambience'], sides: ['server', 'client'],
  // look: seed, kind = look % 3; act: ACT in shared.js, n counts up whenever one begins; temper: hungry, neutral, playful; say: the bubble; spot: which weak place glows; held: entity of the player in its hand
  components: { troll: { sync: 'all', fields: { look: 'u32', act: 'u8', n: 'u8', mood: 'u8', temper: 'u8', say: 'u8', spot: 'u8', held: 'u32' } } },
  messages: {
    troll_ride: { dir: 'c2s', fields: { id: 'u32', on: 'bool' } },                                    // somebody climbs on it, or left it
    troll_stab: { dir: 'c2s', fields: { id: 'u32', k: 'f32', spot: 'u8' } },                          // a sword goes in while climbing. k: how far it was raised, spot: the glowing place it hit
    troll_steer: { dir: 'c2s', fields: { x: 'f32', z: 'f32', run: 'bool', hit: 'bool' } },            // sitting on a friend's shoulders: the way it should go (x, z: 0..1 long), and whether it shall strike
    troll_wriggle: { dir: 'c2s', fields: { n: 'u8' } },                                               // in its hand: struggling
    troll_off: { dir: 's2c', fields: { vx: 'f32', vy: 'f32', vz: 'f32' } },                           // you fly off, or out of its hand
    troll_rock: { dir: 's2c', fields: { x: 'f64', y: 'f64', z: 'f64', vx: 'f32', vy: 'f32', vz: 'f32', look: 'u8' } },   // a boulder is on its way
  },
};
