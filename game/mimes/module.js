// mimes: silent performers in striped shirts. They play with things that are not there, and what they build out of nothing is really there: their glass (walls, boxes) stops
// players, goblins, arrows and apples alike. Three kinds of character: the showman performs for whoever watches, the copycat does what you do (in front of you like a mirror, or
// behind your back), the trickster puts a wall in your way and laughs without a sound. Bodies are animals of kind 'mime' (game/critters: health, collisions, being hurt); here are
// their minds (server.js), the glass (glass.js: the same boxes on both sides), their looks (client/looks.js) and their acting (client/acts.js, client.js).
export default {
  name: 'mimes', requires: ['core', 'player', 'critters', 'entities', 'physics', 'survival', 'combat', 'time', 'weather', 'fire', 'avatar', 'chemistry', 'goblins'], sides: ['server', 'client'],
  components: {
    mime: { sync: 'all', fields: { look: 'u32', act: 'u8', n: 'u8', who: 'u32' } },     // look: seed (odd: a woman); act: shared.js, n counts up whenever one begins; who: entity + 1 it plays with or copies
    glass: { sync: 'all', fields: { k: 'u8', q: 'u8', hp: 'u8' } },                     // k: 0 wall, 1 box, 2 an open door; q: quarter turns; hp: blows it still takes
  },
  messages: { mime_fx: { dir: 's2c', fields: { fx: 'u8', x: 'f64', y: 'f64', z: 'f64' } } },   // 1 = something struck glass here, 2 = this glass broke, 4 = the air goes out of a balloon animal, 10 + colour = one pops
};
