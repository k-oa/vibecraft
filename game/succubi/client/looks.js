// What a succubus looks like: a tall grown woman on the players' own body (game/avatar) in one of three outfits: corset and boots over the knee (the one players can wear, too), a shiny suit
// with cut-outs, a black gown with a slit. Horns, jointed bat wings and the tail belong to the outfits (parts.js); how they are held is part of the pose (client/anim, Pen.wings). The seed decides.
import { defaults, sanitize } from '../../avatar/appearance.js';
import { makeModel } from '../../avatar/client/models.js';
import { bake } from '../../goblins/client/looks.js';
import { dice } from '../../goblins/shared.js';
const SKIN = [0xf6c2c6, 0xf0b0bd, 0xeebdd6, 0xd9abdd, 0xc79fd4, 0xe29c9f, 0xb783a8], HAIR = [0x7a1f3a, 0x241a2b, 0xf2e9f5, 0x5a2a6e, 0xc9507a, 0x3a1a1a], EYES = [0xe0409a, 0xb050ff, 0xff4a5a, 0xf9a22b], CLOTH = [[0x2e222f, 0xc7285a], [0x2e222f, 0x9b3ad0], [0x3a1226, 0xe0408a], [0x1f1a3a, 0xc7285a], [0x2b1a2e, 0xb3244f]];
import { OUTFITS } from '../outfits.js';
export function appearanceOf(look, opts) {
  const r = dice(look), pick = l => l[Math.floor(r() * l.length)], id = (l, x) => Math.max(0, opts[l].findIndex(e => e.id === x)), sl = (a, b) => Math.round(a + r() * (b - a)), hair = pick(HAIR), [A, B] = pick(CLOTH);
  return sanitize({ ...defaults(opts, 1), size: 2, skin: pick(SKIN), eyes: id('eyes', pick(['soft', 'sleepy', 'soft'])), eyeColor: pick(EYES), eyeY: 0, eyeGap: 0, cheeks: id('cheeks', r() < .6 ? 'blush' : 'none'),
    hair: id('hair', pick(['long', 'wavy', 'hime', 'long', 'twintails'])), hairColor: hair, hairAccent: id('hairAccents', pick(['none', 'tips', 'inner', 'none'])), accentColor: B, ears: id('ears', r() < .5 ? 'elf' : 'none'), tail: 0, headwear: id('headwear', 'temptress'),
    outfit: id('outfits', OUTFITS[look % 3]), outfitColor: A, outfitAccent: B, bust: sl(78, 98), bustSep: sl(20, 50), bustHeight: sl(48, 60), bustLift: sl(50, 75), bustPhysics: true, bustBounce: sl(30, 55), bustFloppy: sl(20, 40) }, opts);
}
export function succubusModel(look, opts, scene) { const m = makeModel(appearanceOf(look, opts), opts, scene); m.look = look; bake(m); m.gl = 1; m.strideK = 1.1; m.soft = 1; return m; }
