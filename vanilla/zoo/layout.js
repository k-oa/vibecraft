// The plan of the hall: who stands where, and which blocks it is made of. Shared by the server (builds it) and the client (puts the figures on it). A new kind of body gets a section here.
//   x: -HALF..HALF across, z: 0..LENGTH along; y 0 = on the floor. Everything of one kind has one colour: the floor band where its section begins, the stands, the signs.
import { CLIPS } from '../../client/anim/clip.js';
export const HALF = 10, AISLE = 3, TOP = 7;
/** groups: groups of clips (client/anim/clips), or [title, clip, clip...] for a stand with a choice of its own, or { who, group, block, color } for somebody else between them. The hall must fit into the land that is
 *  loaded around a player (about 135 blocks long: tools/tests/zoo.test.mjs), so two who need one stand each share a section */
export const SECTIONS = [
  { who: 'player', label: 'Player', block: 'terracotta_orange', color: '#f5a15a', gap: 5, groups: ['moving', 'air', 'states', 'water', 'climbing', 'items', 'sword', 'with a thing', 'greetings', 'dances', 'sitting', 'moods', 'passing time', 'tricks', 'jolts', 'under a spell', 'going down'] },
  { who: 'goblin', label: 'Goblins', block: 'moss', color: '#8fcf5a', gap: 5, groups: ['camp', 'busy', 'throwing', 'fighting', 'dances', 'moods'] },
  { who: 'mime', label: 'Mimes', block: 'coral_pink', color: '#ff8fb8', gap: 6, groups: [['walls', 'wall', 'box', 'boxin', 'shield', 'bump', 'door'], ['ropes and ladders', 'rope', 'tug', 'lasso', 'ladder', 'brace', 'stairs'], ['furniture', 'chair', 'bed', 'lean', 'umbrella', 'lift', 'dog'], ['up in the air', 'air.walk', 'balloon', 'float', 'plop', 'fly', 'wind'], ['heart and soul', 'flower', 'heart', 'gift', 'sob', 'bow', 'applaud', 'freeze', 'die'], ['all pantomime', '*pantomime']] },
  { who: 'succubus', label: 'Succubus and mermaid', block: 'black_marble', color: '#e0408a', gap: 6, groups: ['succubus', { who: 'mermaid', group: 'mermaid', block: 'coral_blue', color: '#5ad0c8' }] },
  { who: 'troll', label: 'Trolls', block: 'terracotta_red', color: '#e0634f', gap: 8, groups: ['troll', 'dances'] },
];
/** '*water' = every clip of the group */
export const expand = list => list.flatMap(n => n[0] === '*' ? [...CLIPS.values()].filter(c => c.group === n.slice(1)).map(c => c.name) : [n]);
/** the yard before the hall: things of a known size to try one's own body on. [x, z, w, d, h, label] (blocks) */
export const GYM = 17, STEPS = [[-9, 2, 2, 2, 1, '1 m'], [-6, 2, 2, 2, 2, '2 m'], [-3, 2, 2, 2, 3, '3 m'], [-9, 7, 7, 1, 1, 'a ledge'], [-9, 11, 3, 3, 5, 'to climb: 5 m']], POOL = { x: 3, z: 3, w: 6, d: 6, deep: 3 };
export function plan() {
  const stands = [], bands = []; let z = GYM + 4;
  for (const s of SECTIONS) { bands.push({ ...s, z }); z += 3; s.groups.forEach((g, i) => { const own = Array.isArray(g), o = g.who ? g : { who: s.who, color: s.color, block: s.block, group: g }; stands.push({ who: o.who, color: o.color, block: o.block, title: own ? g[0] : o.group, clips: own ? g.slice(1) : ['*' + o.group], x: i % 2 ? AISLE + 3.5 : -AISLE - 2.5, z: Math.floor(z + s.gap / 2 + Math.floor(i / 2) * s.gap) + .5, yaw: i % 2 ? -Math.PI / 2 : Math.PI / 2 }); }); z += Math.ceil(s.groups.length / 2) * s.gap + 1; }
  return { stands, bands, length: z + 1 };
}
/** calls set(x, y, z, block name) for every block of the hall; y -1 = the floor, above it is air */
export function blocks(set) {
  const { stands, bands, length } = plan(), P = POOL;
  for (let x = -HALF; x < HALF; x++) for (let z = 0; z < length; z++) {
    const edge = x === -HALF || x === HALF - 1 || z === length - 1, band = bands.find(b => z === b.z || z === b.z + 1), pool = x >= P.x && x < P.x + P.w && z >= P.z && z < P.z + P.d;
    for (let y = -4; y < TOP; y++) {   // the walls are a ruler: one row of blocks, one metre, in two shades
      let n = 'air'; if (y < -1) n = pool && y >= -1 - P.deep ? 'water' : 'stone_bricks'; else if (y === -1) n = pool ? 'water' : band && !edge ? band.block : (x + z) & 1 ? 'marble' : 'clay'; else if (edge && y < 4 && z > GYM) n = y === 3 && z % 6 === 3 ? 'lamp' : y & 1 ? 'marble' : 'clay'; else if (edge && y < 1) n = 'marble';
      set(x, y, z, n);
    }
  }
  for (const [x, z, w, d, h] of STEPS) for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) for (let y = 0; y < h; y++) set(x + i, y, z + j, y & 1 ? 'terracotta_white' : 'terracotta_yellow');
  for (let i = 0; i < 3; i++) set(-1 + i, 0, 12, 'stone_stairs');
  for (const s of stands) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) set(Math.floor(s.x) + i, -1, Math.floor(s.z) + j, s.block);   // the ground each figure stands on
}
/** where a visitor arrives, and which way he looks (camera yaw) */
export const ENTRY = { x: 0, z: GYM + 1, yaw: Math.PI };
