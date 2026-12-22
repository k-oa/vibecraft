// Shared by server and client: what a goblin is doing (one byte, replicated), the things it fights with and the things it says.
import { GI } from '../../client/render/models/gestures.js';
export const ACT = { none: 0, sit: 1, eat: 2, sleep: 3, chat: 4, pick: 5, throw: 6, draw: 7, loose: 8, wind: 9, stab: 10, punch: 11, take: 12, alert: 13, dance: 14, light: 15, cast: 16, whip: 17, crank: 18 };
/** gestures (client/render/models/gestures.js) follow the acts: GEST + index; SIT = sitting on the ground while doing it */
export const GEST = 32, SITTING = 128, gest = (name, sitting) => GEST + GI[name] + (sitting ? SITTING : 0);
export const actOf = a => { const sit = a & SITTING ? 1 : 0, b = a & 127; return b >= GEST ? { sit, g: b - GEST } : { sit, a: b }; };

// ---- weapons. The replicated byte: kind + flags. burns = seconds a burning one lasts (0: does not burn), metal = conducts
export const BARE = 0, SPEAR = 1, BOW = 2, CLUB = 3, TORCH = 4, ROD = 5, STICK = 6, LEG = 7, PAN = 8, STOWED = 16, LIT = 32, DONE = 64;   // DONE: a leg that is roasted
export const kind = w => w & 15;
export const WEAPONS = [
  { name: 'fists', reach: 1.55, dmg: 1, wind: .42, rest: [.9, 1.5], kb: 5.6 },
  { name: 'spear', reach: 2.5, dmg: 2, wind: .52, rest: [1.1, 1.9], kb: 7, burns: 16, move: 'stab' },
  { name: 'bow', reach: 1.55, dmg: 1, wind: .42, rest: [.9, 1.5], kb: 5.6, burns: 12 },
  { name: 'club', reach: 1.95, dmg: 3, wind: .78, rest: [1.6, 2.5], kb: 12, burns: 22, move: 'smash' },
  { name: 'torch', reach: 1.8, dmg: 1, wind: .4, rest: [.9, 1.6], kb: 5, burns: 90, move: 'swing' },
  { name: 'rod', reach: 1.9, dmg: 1, wind: .36, rest: [.8, 1.4], kb: 4, burns: 9, move: 'swing' },
  { name: 'stick', reach: 1.9, dmg: 1, wind: .3, rest: [.55, 1.1], kb: 4, burns: 11, move: 'swing' },
  { name: 'leg', reach: 1.6, dmg: 1, wind: .42, rest: [.8, 1.4], kb: 6, burns: 6, food: true, move: 'smash' },
  { name: 'pan', reach: 1.7, dmg: 2, wind: .55, rest: [1, 1.8], kb: 11, burns: 0, metal: true, move: 'smash' },
];
export const SAY = ['', 'alert', 'what', 'meat', 'heart', 'laugh', 'sleep', 'skull', 'star', 'fire', 'bow', 'spear', 'music', 'fish', 'sun', 'moon', 'flower', 'angry', 'dots', 'mushroom', 'sheep', 'hat', 'tear', 'bolt', 'rain', 'ball', 'club', 'cold', 'swirl', 'thumb'];
export const S = Object.fromEntries(SAY.map((n, i) => [n || 'none', i]));
export const TALK = ['meat', 'heart', 'laugh', 'skull', 'star', 'fire', 'bow', 'spear', 'music', 'fish', 'sun', 'moon', 'flower', 'angry', 'dots', 'mushroom', 'sheep', 'hat', 'ball', 'club', 'thumb', 'swirl', 'what'].map(n => S[n]);
/** small repeatable random numbers from a goblin's `look` */
export function dice(seed) { let s = (Math.imul(seed ^ 0x5bd1e995, 2654435761) >>> 0) % 2147483646 + 1; const r = () => (s = s * 16807 % 2147483647) / 2147483647; r(); r(); return r; }
export const isFemale = look => (look & 1) === 1;
