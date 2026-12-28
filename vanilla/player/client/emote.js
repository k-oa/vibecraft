// Emotes (Project 2): radial menu opened by holding a finger at the screen centre (input), slide to a slot, release.
// An emote = {icon, label, clip}: a clip of client/anim. The player keeps facing and the camera goes to third person when an emote
// begins (you can switch back: it has first-person clips too). Moving or jumping cancels it.
// Three are enough for a thumb: greet, dance, sit. What a body feels it shows by itself (life.js, face.js).
// Other modules add wheel entries with addRadial({icon, label, run()}). The wheel
// shows emotes first, then the added entries, in a circle.

import { CLIPS } from '../../../client/anim/index.js';
/** clip: any clip (client/anim/clips). A new dance: write the clip, add a line here */
export const EMOTES = [
  { icon: 'wave', label: 'Hi', clip: 'emote.hi' },
  { icon: 'dance', label: 'Dance', clip: 'dance.disco' },
  { icon: 'sit', label: 'Sit', dur: 1e9 },   // the poses are part of the body's own life (life.js); lasts until one moves
].map(e => ({ dur: CLIPS.get(e.clip)?.dur, ...e }));
export const SIT = EMOTES.length - 1;

export default {
  name: 'emote', order: 66, deps: ['ecs', 'player', 'ui', 'net', 'replica'],
  create({ ecs, player, ui, net, replica }) {
    const c = ecs.c; let rsel = -1;
    const radial = EMOTES.map((e, i) => ({ icon: e.icon, label: e.label, on: true, run: () => play(i) }));
    ui.set('emotes', radial);   // the corner button shows the same entries (client/ui/Hud.js)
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
