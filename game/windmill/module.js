// windmill: a box with an axle in it. Its two ends stand, the four sides between them turn, and whatever blocks hang on those sides are its sails: any shape, any blocks, up to
// `reach` blocks from it in its own plane (13 x 13). Nobody checks what they look like.
//   - tap it (with anything but a block or the wrench): the sails leave the grid of the world and turn as one machine on its axle; crouching: the other way round. Tap again: they
//     turn back upright and are blocks of the world again. They only start when there is room for the whole round
//   - what a block is worth comes from its weight (materials.json density): cotton 1, planks a half, stone a tenth, iron a twentieth. The sum n: 8 = one turn a minute, 128 = 16 (as in Create)
//   - times the wind: more of it higher up and in a storm, next to none in a closed room. Speed and strength both follow it. Hot air pushes only sails that lie flat over it, a little
//   - blocks can be attached and mined while it turns
//   - the axle is a rotor like others (game/rotation): shafts, cogs, generators go on both ends
//   - it works on machines too (a joint with a motor). When the windmill goes, its sails come loose and fall
// The sails are a grid (game/physics) with one block more, `windmill_hub`, in the cell of the windmill: it keeps them together and is drawn as the four sides. Numbers: rules.json "rotation.windmill".
export default {
  name: 'windmill', requires: ['core', 'player', 'physics', 'rotation', 'weather'], sides: ['server', 'client'],
  messages: { windmill: { dir: 'c2s', fields: { back: 'bool', e: 'u32', x: 'i32', y: 'i32', z: 'i32' } } },   // start or stop; e = its machine (0 = the world), x, y, z = its cell
};
