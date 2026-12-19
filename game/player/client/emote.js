// Emotes (Project 2): radial menu opened by holding a finger at the screen centre (input), slide to a slot, release.
// An emote = {icon, label, dur, pose(m, t, dur)}; pose() runs inside the character system AFTER the base animation.
// m = model {P:{head,body,armL,armR,legL,legR}, upper, hand, ...}. Entries without pose() show as "coming soon".
// The player keeps facing and the camera goes 3rd person while an emote plays. Moving or jumping cancels it.

export const EMOTES = [
  { icon: '👋', label: 'Hi', dur: 2, pose(m, t, d) {
    const k = Math.min(1, t / .3, (d - t) / .3), e = k * k * (3 - 2 * k);
    m.upper.rotation.z = -.28 * e; m.P.head.rotation.z = .12 * e;                         // torso tilts to the opposite side
    m.P.armR.rotation.x *= 1 - e; m.P.armR.rotation.z = (-2.3 + Math.sin(t * 9) * .15) * e;   // right arm up
    m.P.armR.lower.rotation.x = 0; m.P.armR.lower.rotation.z = (-.35 + Math.sin(t * 9) * .55) * e;   // forearm waves from the elbow
  } },
  { icon: '💃', label: 'Dance' }, { icon: '🙏', label: 'Bow' }, { icon: '😂', label: 'Laugh' },
];
const RADIAL = EMOTES.map(e => ({ icon: e.icon, label: e.label, on: !!e.pose }));

export default {
  name: 'emote', order: 66, deps: ['ecs', 'player', 'ui', 'net', 'replica'],
  create({ ecs, player, ui, net, replica }) {
    const c = ecs.c; let rsel = -1;
    net.on('emote_play', m => { const e = replica.local(m.entity); if (e !== undefined && c.model.has(e)) play(m.id, e); });
    function play(i, who = player) {
      const e = EMOTES[i]; if (!e) return;
      if (!e.pose) { if (who === player) ui.say(e.label + ': coming soon'); return; }
      if (c.climb.has(who)) return;
      const v = c.view.get(who);
      c.emote.set(who, { id: i, t: 0, dur: e.dur, wasFirst: v ? v.first : false });
      if (v) v.first = false;
      if (who === player) net.send('emote', { id: i });
    }
    return {
      list: EMOTES, play,
      isOpen: () => !!ui.get('radial'),
      open() { rsel = -1; ui.set('radial', { items: RADIAL, sel: -1 }); },
      aim(dx, dy) {
        rsel = Math.hypot(dx, dy) < 30 ? -1 : Math.round((Math.atan2(dy, dx) + Math.PI / 2) / (Math.PI / 2) + 4) % 4;
        ui.set('radial', { items: RADIAL, sel: rsel });
      },
      close(ok) { ui.set('radial', null); if (ok && rsel >= 0) play(rsel); },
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
