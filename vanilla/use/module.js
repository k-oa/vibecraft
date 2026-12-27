// use: what a tap does. A block says it itself (blocks.json "tap": {does: which handler, but: kinds of items in the hand that keep their own use}), on the ground and aboard a machine alike; an
// item says it with "action" (items.json, services/Actions.js); an animal or a goblin is offered what one holds out (food). A new lever, door or bell is one entry in blocks.json and one handler.
//   server  system:use   block(does, {start(session, place, back), stop(session)})     food(session), feed(session)
//   client  system:use   own.set(does, hit => ...)   for what is held on to instead of tapped (a crank)
export default {
  name: 'use', requires: ['core', 'player', 'chemistry'], sides: ['server', 'client'],
  // on: false = lets go of what it held on to; back = crouching (the other way round); e = the machine the block is on (0 = the world), x, y, z = its cell there
  messages: { use_block: { dir: 'c2s', fields: { on: 'bool', back: 'bool', e: 'u32', x: 'i32', y: 'i32', z: 'i32' } } },
};
