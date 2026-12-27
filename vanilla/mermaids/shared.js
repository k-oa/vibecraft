// What server and client both know about the mermaids: their acts and the moments in them.
/** act -> [clip, seconds (0 = until it is over)] */
export const ACTS = [['', 0], ['mer.comb', 0], ['mer.sing', 0], ['mer.giggle', 1.7], ['mer.shy', 0], ['mer.nap', 0], ['mer.splash', 1.2], ['mer.kiss', 2.4], ['mer.tug', 0], ['mer.snatch', .6], ['mer.taunt', 0], ['mer.gift', 2], ['mer.peek', 0], ['mer.dive', 1], ['wave', 1.9], ['mer.foam', 1.6], ['mer.arch', 0]];
export const A = Object.fromEntries(ACTS.map(([n], i) => [n.replace('mer.', '') || 'none', i]));
export const SPLASH_AT = .42, KISS_FROM = .5, KISS_TO = 1.9, SNATCH_AT = .2, GIFT_AT = .9;
/** how far her feet are under the water when she treads water, and when only the eyes look out */
export const FLOAT = .84, PEEK = 1.5;
/** how far the song carries */
export const SONG = 26;
