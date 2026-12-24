// Cogs, water wheels: a disc 6/16 thick across its axis (state 0 y, 1 x, 2 z) and the axle through it. Where it goes and how it turns: ../rotors.js.
import { COORD_OF_AXIS } from './common.js';
export default {
  id: 12, name: 'cog',
  boxes(st) {
    const ax = COORD_OF_AXIS[st % 3] ?? 1, disc = [0, 0, 0, 1, 1, 1], end = s => { const b = [5 / 16, 5 / 16, 5 / 16, 11 / 16, 11 / 16, 11 / 16]; b[ax] = s ? 11 / 16 : 0; b[ax + 3] = s ? 1 : 5 / 16; return b; }; disc[ax] = 5 / 16; disc[ax + 3] = 11 / 16;
    return [disc, end(0), end(1)];
  },
};
