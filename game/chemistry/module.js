// chemistry: the Breath of the Wild-style interaction engine. Elements (fire, electricity... each its own module)
// keep their state in cell-state layers and emit events; materials (materials.json) say what things are made of;
// reactions (reactions.json) connect the two: "when fire ticks, ice around it melts". The effects are code,
// registered by name (chemistry.effect('melt', fn)), everything else is data. Entities take part too: an entity
// overlapping a cell whose layer is set "touches" it (touch:fire cooks an apple).
export default {
  name: 'chemistry',
  requires: ['core', 'entities'],
  sides: ['server'],
  resources: ['reactions'],
  components: {
    // an entity cooked by fire (apples): drawn darker, picked up as the cooked item
    cooked: { sync: 'all', persist: true, fields: {} },
  },
};
