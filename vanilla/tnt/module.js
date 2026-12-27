// tnt: a block (anything made of an `explosive` material) that, lit by the fire item, fire next to it, electricity or lightning, hops out of its place as a hissing
// entity and explodes: blocks around are blown away (weaker ones further out), other TNT nearby goes off a moment
// later, dry things catch fire, bodies, machines, creatures and players are thrown. Under water it only makes a wave.
export default {
  name: 'tnt', requires: ['core', 'push', 'effects', 'player', 'entities', 'chemistry', 'fire', 'electricity', 'physics', 'structure'], sides: ['server', 'client'],
  components: { primed: { sync: 'all', fields: { fuse: 'f32' } } },
  messages: { explosion: { dir: 's2c', fields: { x: 'f32', y: 'f32', z: 'f32', power: 'f32', wet: 'bool', ids: 'u16[]' } } },
};
