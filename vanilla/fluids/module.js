// fluids: water (liquid layer) and sand (flowing blocks) automaton, displacement, the bucket and the infinite water
// item. Server only: clients see the result as block changes (the liquid is part of each cell).
export default {
  name: 'fluids',
  requires: ['core', 'player'],
  sides: ['server'],
};
