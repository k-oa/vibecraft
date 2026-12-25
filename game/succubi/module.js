// succubi: women from the hell who come at night, one at a time, in a cloud of red haze. Always an enemy. She stalks people her own size (players, goblins, mimes), springs onto a roof or a tree and glides
// down from there, melts into rose smoke and steps out behind them with a whisper, claws like a cat, and blows a kiss: whoever it meets walks to her for four seconds. Then she drinks his life: he turns grey, bit by bit, and at the end he is dead. A blow, an arrow,
// fire or lightning makes her let go; water does not. When she has had one, or when the sun comes, the haze takes her back. Her body is an animal of kind 'succubus' (game/critters: health, collisions, being
// hurt); here are her mind (server.js), her looks (client/looks.js), what one sees and hears of it (client.js). Clips: client/anim/clips/succubus.js.
export default {
  name: 'succubi', requires: ['core', 'player', 'harm', 'critters', 'entities', 'physics', 'survival', 'combat', 'time', 'weather', 'fire', 'avatar', 'chemistry', 'goblins', 'mimes'], sides: ['server', 'client'],
  components: {
    succubus: { sync: 'all', fields: { look: 'u32', act: 'u8', n: 'u8', who: 'u32', style: 'u8' } },   // look: seed; act: shared.js, n counts up whenever one begins; who: entity + 1 she is busy with; style: how she carries herself (STYLES)
    charm: { sync: 'all', fields: { by: 'u32', k: 'u8', grey: 'u8' } },                   // on her victims. by: entity + 1 of her; k: 1 walks to her, 2 is being drained; grey: how much is gone, 0..100
    kiss: { sync: 'all', fields: { by: 'u32' } },                                          // a kiss on its way
  },
  messages: { succubus_fx: { dir: 's2c', fields: { fx: 'u8', x: 'f64', y: 'f64', z: 'f64', id: 'u32' } } },   // 1 = a kiss lands on id, 2 = a kiss is lost here, 3 = her claws, 4 = id is thrown off his feet, 5 = the life goes back to id, 6 = a whisper at the ear of id
};
