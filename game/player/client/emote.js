// Emotes (Project 2): radial menu opened by holding a finger at the screen centre (input), slide to a slot, release.
// An emote = {icon, label, dur, pose(m, t, dur)}; pose() runs inside the character system AFTER the base animation.
// m = model {P:{head,body,armL,armR,legL,legR}, upper, hand, ...}. The player keeps facing and the camera goes 3rd
// person while an emote plays. Moving or jumping cancels it.
// Other modules add wheel entries with addRadial({icon, label, run()}) (game/avatar: facial expressions). The wheel
// shows emotes first, then the added entries, in a circle.

const ease = (t, d, a = .3) => { const k = Math.max(0, Math.min(1, t / a, (d - t) / a)); return k * k * (3 - 2 * k); };
const arm = (a, x, z, lx, lz, e) => { a.rotation.x += (x - a.rotation.x) * e; a.rotation.z += (z - a.rotation.z) * e; a.lower.rotation.x += (lx - a.lower.rotation.x) * e; a.lower.rotation.z += (lz - a.lower.rotation.z) * e; };
export const EMOTES = [
  { icon: 'wave', label: 'Hi', dur: 2, pose(m, t, d) {
    const e = ease(t, d);
    m.upper.rotation.z = -.28 * e; m.P.head.rotation.z = .12 * e;                         // torso tilts to the opposite side
    arm(m.P.armR, 0, -2.3 + Math.sin(t * 9) * .15, 0, -.35 + Math.sin(t * 9) * .55, e);   // right arm up, forearm waves from the elbow
  } },
  { icon: 'cheer', label: 'Cheer', dur: 2.2, pose(m, t, d) {
    const e = ease(t, d, .2), hop = Math.abs(Math.sin(t * 7));
    m.hips.position.y += hop * .16 * e; m.P.head.rotation.x = -.25 * e;
    for (const [a, s] of [[m.P.armL, 1], [m.P.armR, -1]]) arm(a, 0, s * (2.55 + hop * .3), 0, 0, e);
    for (const l of [m.P.legL, m.P.legR]) { l.rotation.x = -hop * .35 * e; l.lower.rotation.x = hop * .7 * e; }
  } },
  { icon: 'curtsy', label: 'Bow', dur: 2.2, pose(m, t, d) {
    const e = ease(t, d, .5); m.upper.rotation.x = .85 * e; m.P.head.rotation.x = .3 * e;
    arm(m.P.armR, -.9, .15, -1.7, 0, e); arm(m.P.armL, .35, .2, -.2, 0, e);
  } },
  { icon: 'dance', label: 'Dance', dur: 6, pose(m, t, d) {
    const e = ease(t, d, .3), b = t * 7.4, s = Math.sin(b), s2 = Math.sin(b / 2);
    m.hips.position.y += (Math.abs(s) * .07 - .03) * e; m.hips.rotation.z = s2 * .1 * e; m.upper.rotation.z = -s2 * .18 * e; m.upper.rotation.y = s2 * .3 * e; m.P.head.rotation.z = s2 * .16 * e;
    arm(m.P.armL, -1.2 - s * .5, .5, -1.3 + s * .3, 0, e); arm(m.P.armR, -1.2 + s * .5, -.5, -1.3 - s * .3, 0, e);
    m.P.legL.rotation.x = -Math.max(0, s2) * .55 * e; m.P.legL.lower.rotation.x = Math.max(0, s2) * .95 * e; m.P.legR.rotation.x = -Math.max(0, -s2) * .55 * e; m.P.legR.lower.rotation.x = Math.max(0, -s2) * .95 * e;
  } },
  { icon: 'sit', label: 'Sit', dur: 1e9, pose() {} },   // the pose is part of the body's own life (life.js, sitting.js); lasts until one moves
];
export const SIT = EMOTES.length - 1;

export default {
  name: 'emote', order: 66, deps: ['ecs', 'player', 'ui', 'net', 'replica'],
  create({ ecs, player, ui, net, replica }) {
    const c = ecs.c; let rsel = -1;
    const radial = EMOTES.map((e, i) => ({ icon: e.icon, label: e.label, on: true, run: () => play(i) }));
    ui.set('emotes', radial);   // the social panel lists the same entries (client/ui/Hud.js)
    net.on('emote_play', m => { const e = replica.local(m.entity); if (e !== undefined && c.model.has(e)) play(m.id, e); });
    function play(i, who = player) {
      const e = EMOTES[i]; if (!e) return;
      if (c.climb.has(who)) return;
      const v = c.view.get(who);
      c.emote.set(who, { id: i, t: 0, dur: e.dur, wasFirst: v ? v.first : false });
      if (v) v.first = false;
      if (who === player) net.send('emote', { id: i });
    }
    return {
      list: EMOTES, play,
      addRadial(entry) { radial.push({ on: true, ...entry }); },
      isOpen: () => !!ui.get('radial'),
      open() { rsel = -1; ui.set('radial', { items: radial, sel: -1 }); },
      aim(dx, dy) {
        const n = radial.length;   // slot 0 at the top, clockwise
        rsel = Math.hypot(dx, dy) < 30 ? -1 : Math.round((Math.atan2(dy, dx) + Math.PI / 2) / (2 * Math.PI / n) + n) % n;
        ui.set('radial', { items: radial, sel: rsel });
      },
      close(ok) { ui.set('radial', null); if (ok && rsel >= 0) radial[rsel].run(); },
      update(dt) {
        for (const [e, em] of c.emote) {
          em.t += dt;
          const i = c.intent.get(e), v = c.view.get(e);
          if (em.t >= em.dur || (i && (Math.hypot(i.mx, i.mz) > .25 || i.jump))) { c.emote.delete(e); if (v && em.wasFirst) v.first = true; }
        }
      },
    };
  },
};
