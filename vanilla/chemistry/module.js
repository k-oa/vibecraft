// chemistry: the Breath of the Wild-style interaction engine. Everything is made of a material (materials.json): blocks in the world, blocks of
// machines and falling trees, animals, goblins, players, arrows, dropped things, what one holds and wears. Elements (fire, electricity...
// each its own module) act on all of them by the same rules:
//   matter.js   what a thing is made of, how wet it is, what it touches; one question for every kind of thing ("does this touch fire?")
//   server.js   reactions (reactions.json): "when fire ticks, ice around it melts", for all of them. The effects are code, registered by
//               name (chemistry.effect('melt', fn)), everything else is data
//   client.js   flames, drips, wet prints and sparks on whatever burns, is wet or live
export default {
  name: 'chemistry',
  simulationVersion: 2,
  requires: ['core', 'player', 'entities'],
  sides: ['server', 'client'],
  resources: ['reactions'],
  cellStates: { moisture: { type: 'u8', persist: true } },
  components: {
    // food that fire has cooked (apples): drawn darker, picked up as the cooked item
    cooked: { sync: 'all', persist: true, fields: {} },
    // the state of a thing or creature, whatever it is. wet = 0..100 (rain, water; dries by itself, faster by a fire): heavier, slower gliding, hard to
    // set on fire, conducts, drips and leaves wet prints
    wet: { sync: 'all', fields: { v: 'u8' } },
    burning: { sync: 'all', fields: {} },
    charged: { sync: 'all', fields: {} },
  },
};
