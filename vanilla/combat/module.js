// combat: the sword. Light blows chain into a four-hit combo, holding charges a spin, a blow in the air slams down, dodging in the
// last moment before you are hit freezes the attacker and opens a flurry (Zelda); every hit fills the blade, and a full
// blade turns the next spin into a whirlwind (Hytale's signature moves). The attacker's own client decides when and whom a
// blow hits and shows it at once, so it never waits for the network; the server checks it and does the damage
// (system:critters hurt). Moves and numbers: shared.js.
export default {
  name: 'combat', requires: ['core', 'status', 'player', 'harm', 'critters', 'survival', 'ambience'], sides: ['server', 'client'],
  components: { fighter: { sync: 'owner', fields: { energy: 'u8' } } },          // 0..100, the blade's charge
  messages: {
    swing: { dir: 'c2s', fields: { move: 'u8', yaw: 'f32' } },                   // a move begins (others see it)
    swing_play: { dir: 's2c', fields: { entity: 'u32', move: 'u8', yaw: 'f32' } },
    blow: { dir: 'c2s', fields: { move: 'u8', n: 'u8', yaw: 'f32', ids: 'i32[]' } },   // its sharp moment: the entities it touches
    dodge: { dir: 'c2s', fields: { side: 'i8' } },
    perfect: { dir: 's2c', fields: { id: 'u32' } },                              // dodged just in time
  },
};
