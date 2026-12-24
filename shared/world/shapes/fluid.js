// A block that flows (sand in layers, switched off: blocks.json "layeredSand"). State 1..8: eighths; full height under more of the same.
// Its height depends on the block above, so Shapes.info (shapes.js) makes its box, not `boxes`.
import { LEVELS } from './common.js';
export default { id: 5, name: 'fluid', boxes() { throw new Error('shapeBoxes: fluids use fluidBoxes'); }, place: () => LEVELS, icon: ({ all, top }) => all(top) };
