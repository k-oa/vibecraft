// A hand crank. State = axis (0 y, 1 x, 2 z) + 3 when it is fixed on the positive side. Its axle goes into the block it is fixed to; the handle reaches further.
import { COORD_OF_AXIS } from './common.js';
export default { id: 14, name: 'crank', boxes(st) { const ax = COORD_OF_AXIS[st % 3], lo = st > 2, b = [3 / 16, 3 / 16, 3 / 16, 13 / 16, 13 / 16, 13 / 16]; b[ax] = lo ? 6 / 16 : 0; b[ax + 3] = lo ? 1 : 10 / 16; return [b]; } };
