// What mermaids like and what they bring up for it. A small list of things that exist today: change it freely, nothing else has to know (server.js only calls `bring`).
//   WANTS      thing in the hand of whoever offers it -> how much she likes it (1: nice, 2: she has dreamed of it). Things of the land: they have none of it
//   TREASURE   [thing, how many at most, weight, from which value on]
export const WANTS = { apple: 1, baked_apple: 2, strawberry: 1, poppy: 1, dandelion: 1, cornflower: 1, tulip: 1, lavender: 1, daisy: 1, sunflower: 2, rose: 2, star_flower: 2, heart_flower: 2, frost_flower: 2, ember_flower: 2, wheat: 1, pumpkin: 1, paper_lantern: 2, glass: 1, bone: 1, silk: 2, lamp: 2, mushroom_red: 1, jack_lantern: 2 };
export const TREASURE = [
  ['coral_pink', 2, 10, 1], ['coral_blue', 2, 10, 1], ['coral_yellow', 2, 10, 1], ['star_sand', 3, 8, 1], ['pink_sand', 3, 6, 1], ['slimeball', 2, 4, 1],
  ['crystal_aqua', 1, 6, 1], ['amber', 1, 4, 1], ['fossil', 1, 3, 1], ['iron_chunk', 2, 5, 1], ['crystal_rose', 1, 5, 2], ['crystal_violet', 1, 5, 2], ['gold_block', 1, 3, 2], ['storm_crystal', 1, 2, 2], ['lodestone', 1, 2, 2],
];
/** -> { item, n } */
export function bring(value, has = () => true, rnd = Math.random) { const l = TREASURE.filter(t => t[3] <= value && has(t[0])); let r = rnd() * l.reduce((a, t) => a + t[2], 0); for (const [item, n, w] of l) if ((r -= w) <= 0) return { item, n: 1 + Math.floor(rnd() * n) }; return { item: 'coral_pink', n: 1 }; }
