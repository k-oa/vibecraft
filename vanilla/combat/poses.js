// The body of a sword fighter: says which clip (client/anim/clips/hands.js, sword) the blow of combat.acts is, and at which second. Any blow may cut into any other: the Animator joins them.
import { M, DODGE, turned } from './shared.js';
export const CLIP = { draw: 'draw.cut' };   // moves whose clip has another name

export const combatPoses = {
  name: 'combatPoses', order: 71, deps: ['system:character', 'system:combat', 'player'],
  create({ 'system:character': character, 'system:combat': combat, player }) {
    character.direct((e, m, t, b, dt, an) => {
      if (m.dead) return; const a = combat.acts.get(e), me = e === player, S = combat.S, it = m.item && m.item.userData.sword ? m.item : null;
      if (a && a.mv && (a.t >= 0 || a.i !== M.slam)) { const n = a.mv.name; an.add(CLIP[n] || n, a.t, { id: 'blow', a: { turn: turned(n, a.t) } }); if (!a.mv.water) m.busy *= a.t > a.mv.next ? 1 : 0; }
      else if (a && a.dodge) an.add(['dodge.back', 'dodge.side', 'dodge.roll'][a.dodge.kind], Math.min(a.dodge.t, DODGE.dur), { id: 'blow', a: { s: a.dodge.s } });
      else if (a && a.i === M.slam) an.add('slam.air', a.air = (a.air || 0) + dt, { id: 'blow' });
      else if (me && S.held) { m.guard = (m.guard || 0) + ((S.lock !== null ? 1 : 0) - (m.guard || 0)) * Math.min(1, dt * 8); if (m.guard > .02) an.add('guard', m.time, { k: m.guard }); if (S.charge > 0) an.add('sword.charge', m.time, { a: { k: S.charge / combat.CHARGE * .42 } }); }
      if (it && me && it.userData.glow) { const w = a && a.i === M.whirlwind; it.userData.glow(S.rage > 0 || w ? 1 : S.energy >= 100 ? .75 + .25 * Math.sin(m.time * 7) : S.energy / 260 + (S.charge > 0 ? Math.min(1, S.charge / combat.CHARGE) * .6 : 0), (S.energy >= 100 || w) && S.rage <= 0); }
    });
    return {};
  },
};

// ---- after-images: for a blink the fighter leaves flat, bright copies of the body behind (only the ten boxes of the body, no hair or cloth)
export function ghosts({ scene }, THREE) {
  const list = [], colours = [0x8ff8e2, 0x8fd3ff, 0xc8a8ff];
  return {
    add(m, k = 0) {
      let g = list.find(x => x.t <= 0); if (!g) { if (list.length >= 6) return; g = { t: 0, o: new THREE.Group(), mat: new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: .4 }), box: [] }; g.o.userData.noTint = true; g.o.renderOrder = 35; scene.add(g.o); list.push(g); }
      const src = [m.P.head, m.P.body, ...['armL', 'armR', 'legL', 'legR'].flatMap(n => [m.P[n], m.P[n].lower])]; m.root.updateMatrixWorld(true);
      src.forEach((s, i) => { let b = g.box[i]; if (!b) { b = g.box[i] = new THREE.Mesh(s.geometry, g.mat); b.matrixAutoUpdate = false; b.frustumCulled = false; g.o.add(b); } b.geometry = s.geometry; b.matrix.copy(s.matrixWorld); b.matrixWorldNeedsUpdate = true; });
      g.mat.color.setHex(colours[k % 3]); g.t = g.d = .26; g.o.visible = true;
    },
    update(dt) { let any = false; for (const g of list) { if (g.t <= 0) continue; g.t -= dt; any = true; g.mat.opacity = .42 * Math.max(0, g.t / g.d); if (g.t <= 0) g.o.visible = false; } return any; },
  };
}
