// This pack only describes a material and a block. It knows nothing about electricity.
export default {
  name: 'demo',
  requires: ['core'],
  definitions: {
    materials: { 'demo:copper': { conducts: true } },
    blocks: [{
      name: 'demo:copper_block', id: 244, material: 'demo:copper',
      label: 'Copper', hardness: 2, textures: { all: 'iron' }, cat: 'stone',
    }],
  },
};
