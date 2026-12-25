// mermaids: two or three to a rock, off the shore of the sea and in big lakes (shared/worldgen/mermaidrock.js). They sit on it, comb their hair, look into the mirror and sing; whoever hears it forgets to be angry.
// They are shy of people: come slowly and without a sword, or bring something, and they get curious; then they are friends, and friends are played tricks on: a splash with the tail, a thing snatched out of the hand
// (catch her, or wait: you always get it back), a tug at the feet. They like things from the land and dive for a treasure in return (treasure.js). Who has no breath left under water gets a kiss, and with it air: he holds on for nine seconds while she is on her way.
// Their bodies are animals of kind 'mermaid' (game/critters: health, being hurt); here are their minds and how they swim (server.js), their looks (client/looks.js), what one sees and hears (client.js).
export default {
  name: 'mermaids', requires: ['core', 'push', 'player', 'critters', 'entities', 'physics', 'survival', 'combat', 'time', 'weather', 'chemistry', 'avatar', 'goblins', 'succubi'], sides: ['server', 'client'],
  components: {
    mermaid: { sync: 'all', fields: { look: 'u32', act: 'u8', n: 'u8', who: 'u32', seat: 'u8', thing: 'str' } },   // look: seed; act: shared.js, n counts up whenever one begins; who: entity + 1 she is busy with; seat: 1 = sits on a rock; thing: what she holds
    treasure: { sync: 'all', fields: { item: 'str' } },   // something she has brought up
    doused: { sync: 'all', fields: { on: 'u8' } },        // on a player: drenched, no torch burns in his hand until he is drier
    robbed: { sync: 'all', fields: { item: 'str' } },     // on a player: this is not in his hand just now, whatever he has chosen
  },
  messages: { mermaid_fx: { dir: 's2c', fields: { fx: 'u8', x: 'f64', y: 'f64', z: 'f64', id: 'u32' } } },   // 1 = the fin hits the water and id is soaked, 2 = id is pulled down for a moment, 3 = into the water or out of it, 4 = id gets her breath, 5 = a treasure is picked up, 6 = hearts over id
};
