// glue: the slimeball. Tap a side of a machine, then a side of another machine or of the world: they are pulled together, side to side, and are one from then on.
// After the merging glue of Create Aeronautics (tap, tap, half a second of pulling, snap to a quarter turn, the lighter one becomes part of the heavier one); new here
// is that it also joins the world, where things fall: blocks that came with glue hold on to whatever they touch, however far that reaches (layer `glue`, read by
// vanilla/structure). The glue goes with its block: what is broken or falls has none any more.
export default {
  name: 'glue', requires: ['core', 'use', 'player', 'structure', 'physics', 'rotation'], sides: ['server', 'client'],
  cellStates: { glue: { type: 'u8', persist: true } },
  messages: {
    // a side of a block: e = the machine (0 = the world), face as everywhere (0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z; of the machine itself)
    glue_pick: { dir: 's2c', fields: { on: 'bool', e: 'u32', x: 'i32', y: 'i32', z: 'i32', face: 'u8' } },                         // the first side this player tapped (on = false: forgotten)
    glue_pull: { dir: 's2c', fields: { a: 'i32[]', b: 'i32[]', t: 'f32' } },                                                         // two sides [e, x, y, z, face] on their way to each other
    glue_done: { dir: 's2c', fields: { x: 'f32', y: 'f32', z: 'f32', ok: 'bool' } },
  },
};
