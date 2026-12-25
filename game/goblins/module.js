// goblins: small adults with big ears who live in camps (shared/worldgen/goblincamp.js) and roam at night. They sit, eat, sleep, stroll and
// chat until they notice you; then they fight with what they have: spears, bows, pebbles, fists. Their bodies are animals of kind
// 'goblin' (game/critters: health, collisions, being hurt); this module is their brain (server) and their looks (client: the same
// character model as the players, so hair, clothes and chest move by the same physics).
export default {
  name: 'goblins', requires: ['core', 'use', 'player', 'harm', 'critters', 'arrows', 'chemistry', 'fire', 'weather', 'electricity', 'entities', 'avatar', 'survival', 'combat', 'time'], sides: ['server', 'client'],
  messages: { goblin_fx: { dir: 's2c', fields: { id: 'u32', fx: 'u8' } } },                     // 1 = its fire went out (steam), 2 = burnt down
  components: {
    goblin: { sync: 'all', fields: { look: 'u32', weapon: 'u8', act: 'u8', say: 'u8' } },   // look = seed of its appearance (odd: female); see shared.js
    stash: { sync: 'all', fields: { items: 'u8[]', plan: 'u8' } },                                          // the weapon rack in the middle of a camp: how many of each kind
    loot: { sync: 'all', fields: { k: 'u8' } },                                                 // a weapon lying on the ground (kind + flags)
  },
};
