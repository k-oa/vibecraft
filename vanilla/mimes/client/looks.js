// What a mime looks like: a player's body (vanilla/avatar) in a striped shirt, braces and white gloves, the face painted white (cheeks: mime, tear), a beret, a bowler or nothing.
// The seed decides who it is. bake() (../../goblins/client/looks.js) melts the many small boxes of a body part into one mesh.
import { THREE } from '../../../client/lib/three.js';
import { PX } from '../../../client/render/models/character.js';
import { defaults, sanitize } from '../../avatar/appearance.js';
import { makeModel } from '../../avatar/client/models.js';
import { bake } from '../../goblins/client/looks.js';
import { dice, isFemale } from '../shared.js';
const HAIR = [0x2e222f, 0x3e2731, 0x5a3a2e, 0x8a4a2a, 0xb5503a, 0xe0b060, 0x4a4a66], EYES = [0x4d9be6, 0x239063, 0x9e4539, 0x905ea9, 0x5a6988, 0x0b8a8f], SKIN = [0xffe6d8, 0xf6d2b8, 0xe8b88e, 0xd29b72, 0xb0764e, 0x8a5640], TROUSERS = [0x2e222f, 0x2e222f, 0x35304f, 0x484a77, 0x7a3045, 0x1f4a4f], RED = [0xe83b3b, 0xe83b3b, 0xb33831, 0xf9c22b, 0x30a7b0];
export function appearanceOf(look, opts) {
  const r = dice(look), f = isFemale(look), pick = l => l[Math.floor(r() * l.length)], id = (l, x) => Math.max(0, opts[l].findIndex(e => e.id === x)), sl = (a, b) => Math.round(a + r() * (b - a)), A = pick(TROUSERS), B = pick(RED);
  /* (all of one height: they share the same rope, ladder and bed) */ const hat = pick(['beret', 'beret', 'beret', 'bowler', 'bowler', f ? 'ribbon' : 'bowler', 'none', f ? 'flowers' : 'none']);
  return sanitize({ ...defaults(opts, f ? 1 : 0), size: (r(), 2), skin: pick(SKIN), eyes: id('eyes', pick(['dot', 'round', 'soft', 'soft'])), eyeColor: pick(EYES), eyeY: 0, eyeGap: 0, cheeks: id('cheeks', r() < .65 ? 'mime' : 'tear'),
    hair: id('hair', pick(f ? ['bob', 'bun', 'short', 'ponytail', 'braid', 'wavy'] : ['short', 'messy', 'short'])), hairColor: pick(HAIR), hairAccent: 0, accentColor: B, ears: 0, tail: 0, headwear: id('headwear', hat), outfit: id('outfits', 'mime'), outfitColor: A, outfitAccent: B,
    bust: f ? sl(8, 60) : 0, bustSep: sl(10, 60), bustHeight: sl(40, 65), bustLift: sl(30, 70), bustPhysics: true, bustBounce: sl(30, 60), bustFloppy: sl(20, 50) }, opts);
}
export function mimeModel(look, opts, scene) {
  const app = appearanceOf(look, opts), m = makeModel(app, opts, scene); m.look = look; bake(m); m.gl = 1; m.left = new THREE.Group(); m.left.position.y = -(m.dims.segPx - 1) * PX; m.P.armL.lower.add(m.left); return m;
}
