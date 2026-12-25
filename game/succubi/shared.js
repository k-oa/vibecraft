// What server and client both know about the succubus: her acts and their moments, and how far things reach.
/** act -> [clip, seconds (0 = until it is over)] */
export const ACTS = [['', 0], ['suc.arrive', 2], ['suc.leave', 1.5], ['suc.kiss', 1.2], ['suc.beckon', 0], ['suc.drain', 0], ['suc.claw', .95], ['suc.leap', .95], ['suc.glide', 0], ['suc.dive', 0], ['suc.perch', 0], ['suc.preen', 4.4], ['suc.stretch', 3.6], ['suc.laugh', 2], ['suc.tease', 2.8], ['suc.sit', 0], ['suc.fall', 1.4],
  ['suc.fade', .55], ['suc.step', 1.05], ['suc.drain.dip', 0], ['suc.drain.behind', 0], ['suc.drain.lift', 0]];
export const A = Object.fromEntries(ACTS.map(([n], i) => [n.slice(4) || 'none', i]));
/** the kiss leaves her hand, the first claw lands, she leaves the ground at these seconds of their clips */
export const KISS_AT = .5, CLAW_AT = .36, LEAP_AT = .55;
/** seconds one walks to her, how fast (blocks a second), seconds a whole life lasts */
export const LURE = 4, LURE_SPEED = 1.6, DRAIN = 7;
/** the kiss: blocks a second, how far, how wide; how far her claws reach */
export const KISS = { speed: 9, far: 17, r: .55 }, CLAW = 2.3;
/** how she holds him: her act, his clip, how far apart they stand, whether he has his back to her. The first is what she does; the others wait for /succubus dip, behind, lift */
export const HOLDS = { face: { act: A.drain, his: 'drained', near: .6 }, dip: { act: A['drain.dip'], his: 'drained.dip', near: .56 }, behind: { act: A['drain.behind'], his: 'drained.behind', near: .42, back: true }, lift: { act: A['drain.lift'], his: 'drained.lift', near: .62 } };
export const HOLD_OF = Object.fromEntries(Object.values(HOLDS).map(h => [h.act, h]));
/** how she carries herself (component succubus.style): she plays with everybody (flirt), until one is caught by her kiss (hunter). Each is a pair of clips, suc.* and suc.*.walk */
export const STYLES = ['flirt', 'hunter'];
export const HUMANS = new Set(['goblin', 'mime']);
