// critters: ambient animals. The server spawns them around players by biome, moves them with a small brain, and replicates
// kind, state and heading; clients draw and animate them (vanilla/critters/client). Tap one to pet it; hold an apple and the
// ones that like it follow you, tap to feed it and it stays with you for a while.
export default {
  name: 'critters', requires: ['core', 'status', 'push', 'use', 'effects', 'player', 'harm', 'entities', 'chemistry', 'time', 'weather', 'electricity', 'fire', 'ambience', 'survival', 'arrows'], sides: ['server', 'client'], resources: ['critters'],
  components: { critter: { sync: 'all', fields: { kind: 'u8', variant: 'u8', state: 'u8', yaw: 'f32', hp: 'u8' } } },   // state: ST in server.js; hp = health left in percent. Wet, burning, live: components of vanilla/chemistry
};
