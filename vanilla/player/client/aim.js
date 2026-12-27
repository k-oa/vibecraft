// Aim mode for charge items (bow, throw) (Project 2). begin(): remember the 3rd-person orbit, switch to first person.
// end(): after release, wait 1 s, then ease back (position + orientation) to the saved 3rd-person view.
// While drawing (drawing {t} on the player, set by input) the ui shows the crosshair and the power (ui 'power' 0..1).
// view.aim / view.saved / view.ret live on the view component. Gyro aim while drawing: Android's Native.gyro() returns
// radians turned since the last poll ("yaw,pitch").
const GYRO = 1.4;

export default {
  name: 'aim', order: 79, deps: ['ecs', 'player', 'ui'],
  create({ ecs, player, ui }) {
    const c = ecs.c;
    return {
      begin() {
        const v = c.view.get(player);
        if (!v.aim) { v.saved = { yaw: v.yaw, pitch: v.pitch, third: !v.first }; v.aim = true; }
        v.ret = null; ui.set('crosshair', true);
      },
      end() {
        const v = c.view.get(player); ui.set('crosshair', false);
        if (v.saved && v.saved.third) v.ret = { wait: 1, look: true }; else v.aim = false;
      },
      update(dt) {
        const v = c.view.get(player), d = c.drawing.get(player);
        if (d) { d.t += dt; ui.set('power', .25 + d.t * .75); } else ui.set('power', null);
        if (globalThis.Native && Native.gyro) {
          const g = Native.gyro().split(',');                  // always poll so old motion is discarded
          if (v.aim && c.drawing.has(player)) { v.yaw += +g[0] * GYRO; v.pitch = Math.max(-1.56, Math.min(1.56, v.pitch - +g[1] * GYRO)); }
        }
        const r = v.ret; if (!r || (r.wait -= dt) > 0) return;
        v.aim = false;
        if (r.look) {
          const k = Math.min(1, dt * 2.5), dy = Math.atan2(Math.sin(v.saved.yaw - v.yaw), Math.cos(v.saved.yaw - v.yaw));
          v.yaw += dy * k; v.pitch += (v.saved.pitch - v.pitch) * k;
          if (Math.abs(dy) > .01 || Math.abs(v.saved.pitch - v.pitch) > .01) return;
        }
        if (Math.abs(v.cur - v.dist) > .05) return;
        v.ret = null;
      },
    };
  },
};
