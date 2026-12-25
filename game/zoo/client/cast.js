// Everybody who can play clips, made for show: the zoo, the sheets of tools/dev/vc.mjs and the tests all get their bodies here. A new kind of humanoid is one more entry in CAST.
//   castOf(who, seed, scene, opts, mine)   { m?, root, body, anim, height, after(T, pose), bones(on), dispose() }
import { THREE } from '../../../client/lib/three.js';
import { Animator, humanoid } from '../../../client/anim/index.js';
import { updateJoint, disposeCharacter } from '../../../client/render/models/character.js';
import { makeModel } from '../../avatar/client/models.js';
import { goblinModel } from '../../goblins/client/looks.js';
import { mimeModel } from '../../mimes/client/looks.js';
import { succubusModel } from '../../succubi/client/looks.js';
import { mermaidModel } from '../../mermaids/client/looks.js';
import { buildTroll } from '../../trolls/client/model.js';
import { Bones } from './bones.js';
const LIMBS = ['armL', 'armR', 'legL', 'legR'], person = m => ({ m, root: m.root, body: humanoid(m), height: m.dims.height, after() { for (const k of LIMBS) updateJoint(m.P[k]); if (m.wings) for (const o of m.secondary) if (o.kind === 'swing') o.obj.rotation.set(...o.base); }, gone: () => disposeCharacter(m) });
export const CAST = {
  player: (seed, scene, opts, mine) => person(makeModel(mine, opts, scene)),
  goblin: (seed, scene, opts) => person(goblinModel(seed * 2654435769 >>> 0, opts, scene)),
  mime: (seed, scene, opts) => person(mimeModel(seed * 2654435769 >>> 0, opts, scene)),
  succubus: (seed, scene, opts) => person(succubusModel(seed, opts, scene)),
  /** she stands on the tip of her tail here: the hall has no water */
  mermaid: (seed, scene, opts) => { const b = person(mermaidModel(seed * 2654435769 >>> 0, opts, scene)), after = b.after; return { ...b, after(T, p) { after(T, p); b.m.comb(b.anim?.names?.includes('mer.comb') ?? false); for (const o of b.m.secondary) if (o.kind === 'swing') o.obj.rotation.set(...o.base); } }; },
  troll(seed, scene) { const b = buildTroll(seed * 7 + 6, scene); b.spots.forEach(s => { if (s) s.visible = false; }); b.J.club.rotation.x = .9; return { root: b.root, body: b.body, height: 4.3, troll: b, after(T, p) { b.J.jaw.rotation.x = .04 + p.jaw * .62; for (let i = 0; i < 5; i++) b.J['tail' + i].rotation.set(i ? .02 : -.75, (p.tail * .5 + Math.sin(T * .9 - i * .7) * .1) * (.5 + i * .15), 0); }, gone: () => b.dispose() }; },
};
export function castOf(who, seed, scene, opts, mine) {
  const b = CAST[who](seed + 1, scene, opts, mine); b.who = who; b.anim = new Animator(b.body); let bones = null; b.bones = on => { if (on && !bones) scene.add((bones = new Bones(b.body)).o); if (bones) bones.o.visible = on; b.showBones = on; }; const after = b.after; b.after = (T, p) => { after(T, p); if (bones && bones.o.visible) bones.update(); };
  b.dispose = () => { if (bones) bones.dispose(); b.gone(); }; return b;
}
