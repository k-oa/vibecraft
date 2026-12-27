// Shared by both sides: the axles, the ring of paddles, and speeds as they are sent.
export { AXLE } from '../../shared/world/rotors.js';
export const RING = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];   // in steps of u and w
export const toSpin = w => { const v = Math.round(w * 10); return v ? Math.max(1, Math.min(255, 128 + v)) : 0; };   // what is faster than 12.7 is sent as that: the client knows it from its slower neighbours
export const fromSpin = v => v ? (v - 128) / 10 : 0;
