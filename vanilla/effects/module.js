// effects: moments one sees and hears. Each has a name and one entry in shared/resources/effects.json (sound, particles, a tremble of the ground, what the drawing of an animal does), so a stomp is the
// same stomp for whoever stamps, and a new monster only names what it needs.
//   server  system:effects   play(name, entity, v)     at(name, {x, y, z}, {id, v})     told to everybody; an unknown name is an error
//   client  system:effects   show(name, {x, y, z, h, w, yaw}, {e, tint, k})             here and now, for what this client works out itself
//                            on(name, fn(at, {e, v}))    what a table cannot say, on top of it      place(name, fn(e) -> at)    it happens elsewhere than in the middle of the body
//                            body(fn(e) -> {x, y, z, h, w, yaw, view, cry} or null)                 whoever draws bodies says how big they are
export default {
  name: 'effects', requires: ['core', 'player'], sides: ['server', 'client'], resources: ['effects'],
  messages: {
    // n = the place of its name in effects.json; v = a variant (the color of a balloon)
    effect: { dir: 's2c', fields: { n: 'u8', id: 'u32', v: 'u8' } },                                         // happens to entity id
    effect_at: { dir: 's2c', fields: { n: 'u8', x: 'f64', y: 'f64', z: 'f64', id: 'u32', v: 'u8' } },        // happens at a place; id = whom it concerns (0 = nobody)
  },
};
