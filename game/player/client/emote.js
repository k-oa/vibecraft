// Emotes (Project 2): radial menu opened by holding a finger at the screen centre (input), slide to a slot, release.
// An emote = {icon, label, dur, pose(m, t, dur)}; pose() runs inside the character system AFTER the base animation.
// m = model {P:{head,body,armL,armR,legL,legR}, upper, hand, ...}. The player keeps facing and the camera goes 3rd
// person while an emote plays. Moving or jumping cancels it.
// Other modules add wheel entries with addRadial({icon, label, run()}) (game/avatar: facial expressions). The wheel
// shows emotes first, then the added entries, in a circle.

export const EMOTES = [
  { icon: '👋', label: 'Hi', dur: 2, pose(m, t, d) {
    const k = Math.min(1, t / .3, (d - t) / .3), e = k * k * (3 - 2 * k);
    m.upper.rotation.z = -.28 * e; m.P.head.rotation.z = .12 * e;                         // torso tilts to the opposite side
    m.P.armR.rotation.x *= 1 - e; m.P.armR.rotation.z = (-2.3 + Math.sin(t * 9) * .15) * e;   // right arm up
    m.P.armR.lower.rotation.x = 0; m.P.armR.lower.rotation.z = (-.35 + Math.sin(t * 9) * .55) * e;   // forearm waves from the elbow
  } },
];

export default {
  name: 'emote', order: 66, deps: ['ecs', 'player', 'ui', 'net', 'replica'],
  create({ ecs, player, ui, net, replica }) {
    const c = ecs.c; let rsel = -1;
    const radial = EMOTES.map((e, i) => ({ icon: e.icon, label: e.label, on: true, run: () => play(i) }));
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
