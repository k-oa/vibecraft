// What a figure holds while it shows a clip: a sword for the sword clips, a spear for the spear. gear(b, env) -> { update(clip name), after(pose), dispose() }
import { CLIPS } from '../../../client/anim/index.js';
import { tool } from '../../goblins/client/things.js';
import { SPEAR, BOW, CLUB, TORCH, ROD, STICK, PAN } from '../../goblins/shared.js';
import { REST } from '../../../client/anim/clips/hands.js';
const ITEM = { 'aim.bow': 'bow', 'loose.bow': 'bow', 'draw.bow': 'bow', pluck: 'bow', 'aim.throw': 'throw', 'loose.throw': 'throw', toss: 'throw', tinker: 'wrench', use: 'wrench', place: 'stone', draw: 'stone', carry: 'stone', 'draw.sword': 'sword', 'carry.sword': 'sword', edge: 'sword', twirl: 'sword' };
const TOOL = { spear: SPEAR, stab: SPEAR, bow: BOW, club: CLUB, smash: CLUB, swing: CLUB, torch: TORCH, pan: PAN, stick: STICK, tool: CLUB, throw: SPEAR, fish: ROD, cast: ROD, crank: ROD, stir: STICK, whittle: STICK };
const goblinTool = n => { const c = CLIPS.get(n); return ['fighting', 'throwing', 'items', 'busy'].includes(c.group) ? TOOL[n.split('.').pop()] ?? (n.startsWith('bow.') ? BOW : 0) : 0; };
export function gear(b, env) {
  const m = b.m; let key = '', it = null, bow = false; const off = () => { if (it) it.removeFromParent(); it = null; if (m) m.item = null; };
  return {
    get key() { return key; },
    update(name, all) {
      if (!m) return; const names = all.length > 1 ? [...all].reverse() : [name]; let k = ''; for (const n of names) { if (k) break; const c = CLIPS.get(n); if (b.who === 'goblin') { const t = goblinTool(n); if (t) k = 'tool:' + t; } if (!k && ITEM[n]) k = 'item:' + ITEM[n]; if (!k && c.group === 'sword') k = 'item:sword'; }
      if (k === key) return; key = k; off(); bow = false; if (!k) return; const [kind, id] = k.split(':');
      if (kind === 'item') { it = env.itemViews.held(env.items.byName.get(id)); if (it) m.hand.add(it); m.item = it; } else { bow = +id === BOW; it = tool(+id); (bow ? m.left : m.hand).add(it); it.userData.tool = true; }
    },
    after(p) {
      if (!it) return; if (it.userData.sword) it.rotation.x = (p.itemK > 0 ? p.item : REST) - p.twirl;
      else if (it.userData.tool && !bow) { const A = m.P.armR, to = p.pointK > 0 ? .12 + (p.point - .12) * p.pointK : .12; it.rotation.x = -(A.rotation.x + A.lower.rotation.x + m.upper.rotation.x + m.hips.rotation.x) + to; it.rotation.z = -A.rotation.z * .8; } else if (bow) { it.rotation.y = 0; it.userData.draw?.(p.pull); }
    },
    dispose: off,
  };
}
