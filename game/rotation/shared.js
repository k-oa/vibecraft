// Shared by both sides: the axles, the ring of paddles, and speeds as they are sent.
/** axis state (0 y, 1 x, 2 z) -> the axle and the two directions across it: axle = u x w */
export const AXLE = [
  { a: [0, 1, 0], u: [0, 0, 1], w: [1, 0, 0] },
  { a: [1, 0, 0], u: [0, 1, 0], w: [0, 0, 1] },
  { a: [0, 0, 1], u: [1, 0, 0], w: [0, 1, 0] },
];
export const RING = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];   // in steps of u and w
export const toSpin = w => { const v = Math.round(w * 10); return v ? Math.max(1, Math.min(255, 128 + v)) : 0; };
export const fromSpin = v => v ? (v - 128) / 10 : 0;
