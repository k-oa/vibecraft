// What server and client both know about the succubus: her acts and their moments, and how far things reach.
/** act -> [clip, seconds (0 = until it is over)] */
export const ACTS = [['', 0], ['suc.arrive', 2], ['suc.leave', 1.5], ['suc.kiss', 1.15], ['suc.beckon', 0], ['suc.drain', 0], ['suc.whip', .85], ['suc.leap', .55], ['suc.glide', 0], ['suc.dive', 0], ['suc.perch', 0], ['suc.preen', 3.4], ['suc.stretch', 2.8], ['suc.laugh', 1.9], ['suc.tease', 2.4], ['suc.sit', 0], ['suc.fall', 1.3]];
export const A = Object.fromEntries(ACTS.map(([n], i) => [n.slice(4) || 'none', i]));
/** the kiss leaves her hand and the tail lands at these seconds of their clips */
export const KISS_AT = .5, WHIP_AT = .36, LEAP_AT = .16;
/** seconds one walks to her, how fast (blocks a second), seconds a whole life lasts */
export const LURE = 4, LURE_SPEED = 1.6, DRAIN = 7;
/** the kiss: blocks a second, how far, how wide; how far the tail reaches; from how close she drinks */
export const KISS = { speed: 9, far: 17, r: .55 }, WHIP = 3.4, CLOSE = .72;
export const HUMANS = new Set(['goblin', 'mime']);
