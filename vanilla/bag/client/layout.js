// Where everything in the bag window stands. The window is 408 units high; its left part is counted from the left edge, its right part from the right
// edge (negative), so that wider screens only get more world in between.
import { RANGES, WORN } from '../../player/inventory.js';

export const HEIGHT = 408;
export const CELL = 46, STEP = 48, WORN_CELL = 50, BORDER = 8;
export const PANEL = { x: -362, w: 350 };
const FIRST = PANEL.x + BORDER;
export const HOT_Y = 350, POCKET_Y = 186;

/** worn things: place -> [x, y, the picture an empty slot shows] */
export const WORN_AT = {
  head: [66, 112, 'iron_helmet'],
  body: [66, 165, 'iron_chestplate'],
  legs: [66, 218, 'iron_leggings'],
  back: [338, 112, 'backpack'],
  belt: [338, 165, 'belt_pouch'],
};

/** left upper corner of a slot, and its size */
export function cellAt(at, rows) {
  const worn = Object.entries(WORN).find(([, n]) => n === at);
  if (worn) return [...WORN_AT[worn[0]].slice(0, 2), WORN_CELL];
  const [hot, pockets, back, belt] = [RANGES.hot[0], RANGES.pockets[0], RANGES.back[0], RANGES.belt[0]];
  if (at >= belt) return [FIRST - STEP - 6, POCKET_Y + (at - belt) * STEP, CELL];
  if (at >= back) return [FIRST + (at - back) % 7 * STEP, POCKET_Y - 6 - (rows - Math.floor((at - back) / 7)) * STEP, CELL];
  if (at >= pockets) return [FIRST + (at - pockets) % 7 * STEP, POCKET_Y + Math.floor((at - pockets) / 7) * STEP, CELL];
  return [FIRST + (at - hot) * STEP, HOT_Y, CELL];
}

export const GROUND = { x: 20, columns: 6, step: 50, most: 12 };
export const groundHeight = n => n ? n > GROUND.columns ? 114 : 64 : 0;
