// A torch. State 0: on the block below, 1..4: on a wall, the block it hangs on is at TORCH_WALL[state - 1].
// Only on a face the block fills completely, never below a ceiling, never into water. Its box is only for the finger (no collision); drawn by vanilla/torches.
import { canHang } from './common.js';
export const TORCH_WALL = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
// tapped face -> torch state (the tapped block is the support): +x face -> support at -x = state 2, ...
export const TORCH_STATE_OF_FACE = [2, 1, 0, -1, 4, 3];
/** offset to the block a torch (state) hangs on, and the face of that block it touches */
export const torchSupport = st => st ? TORCH_WALL[st - 1] : [0, -1, 0];
export const torchSupportFace = st => st ? [1, 0, 5, 4][st - 1] : 2;
/** a wall torch after quarter turns around y (a machine that becomes part of the world again) */
export const turnTorch = (st, turns) => { for (let t = (turns % 4 + 4) % 4; st && t > 0; t--) st = [0, 4, 3, 1, 2][st]; return st; };

export default {
  id: 6, name: 'torch', light: 'through',
  boxes(st) {   // Minecraft's torch hit boxes: 4/16 wide, 10/16 tall standing; on a wall raised and leaning out
    if (!st) return [[6 / 16, 0, 6 / 16, 10 / 16, 10 / 16, 10 / 16]];
    const [dx, , dz] = TORCH_WALL[(st - 1) & 3], b = [5.5 / 16, 3 / 16, 5.5 / 16, 10.5 / 16, 13 / 16, 10.5 / 16];
    if (dx) { b[0] = dx > 0 ? 11 / 16 : 0; b[3] = dx > 0 ? 1 : 5 / 16; } else { b[2] = dz > 0 ? 11 / 16 : 0; b[5] = dz > 0 ? 1 : 5 / 16; }
    return [b];
  },
  hangs: { to: torchSupport, face: torchSupportFace },
  hang(q) { const st = TORCH_STATE_OF_FACE[q.hit.face]; return st >= 0 && canHang(q) ? st : null; },
  turn: turnTorch,
};
