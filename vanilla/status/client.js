// Status (client): what a player's own body does under it (feet that do not obey, or walk to somebody by themselves), and what one sees of the charmed: hearts, a dreamy walk, the picture through a heart.
import { namesOf } from './shared.js';
import { sm } from '../../client/anim/pose.js';
const S = Math.sin, C = Math.cos;

const status = {
  name: 'status', order: 19.9, deps: ['ecs', 'resources', 'renderer', 'player', 'replica', 'sound', 'system:character', 'system:effects'],
  create({ ecs, resources, renderer, player, replica, sound, 'system:character': character, 'system:effects': effects }) {
    const T = resources.status, bit = new Map(namesOf(T).map((n, i) => [n, 1 << i])), c = ecs.c, cam = renderer.cam, has = (e, name) => !!((c.status.get(e)?.on || 0) & bit.get(name)), by = e => { const b = c.status.get(e)?.by; return b ? replica.toLocal.get(b - 1) : undefined; }, at = e => e === undefined ? null : c.transform.get(e)?.pos || c.rpos.get(e) || c.pos.get(e);
    character.direct((e, m, t, b, dt, an) => { if (has(e, 'charmed') && !m.dead) an.add('charmed', m.time); });
    // the picture is seen through a heart: pink outside it, a bright line along its edge, in big pixels like everything else. Wider than high on a wide screen, so that it hides little
    const veil = document.createElement('canvas'); veil.style.cssText = 'position:fixed;left:-4%;top:-4%;width:108%;height:108%;pointer-events:none;opacity:0;z-index:3;image-rendering:pixelated'; document.body.appendChild(veil);
    function heart() {
      const px = 5, W = veil.width = Math.max(60, Math.ceil(innerWidth * 1.08 / px)), H = veil.height = Math.max(40, Math.ceil(innerHeight * 1.08 / px)), g = veil.getContext('2d'), I = g.createImageData(W, H), d = I.data, sy = H * .395, sx = Math.min(W * .4, Math.max(H * .395, H * .6)), B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = (i + .5 - W / 2) / sx, y = (H * .54 - j - .5) / sy, f = x * x + y * y - 1 - Math.cbrt(x * x * y * y * y), k = (j * W + i) * 4, rim = f > -.05 && f < .05, a = rim ? .85 : f < 0 ? sm((f + .3) / .3) * .16 : .26 + .42 * sm(f / 1.5), q = rim ? a : (Math.floor(a * 9 + (B[(j & 3) * 4 + (i & 3)] + .5) / 16)) / 9; d[k] = rim ? 255 : 240; d[k + 1] = rim ? 150 : 74 + 26 * (f < 0); d[k + 2] = rim ? 205 : 152; d[k + 3] = 255 * q; }
      g.putImageData(I, 0, 0);
    }
    let drawn = '', pink = 0, shown = -1, led = false, beat = 0;
    function mine(dt) {
      const b = c.body.get(player), t = c.transform.get(player), v = c.view.get(player); if (!b || !t || !v) return; b.slowed = 1; for (const [n, i] of bit) if (T[n].slows && c.status.get(player)?.on & i) b.slowed *= T[n].slows; const still = () => { b.stun = Math.max(b.stun || 0, dt + .001); };   /* for this picture: movement.js takes the time off it */ if (has(player, 'stunned')) still();
      const under = has(player, 'charmed'), held = has(player, 'held'), who = at(by(player)); if (held) { still(); b.vx = b.vz = 0; }
      if (under && !held && who && !(b.stun > 0)) { const dx = who.x - t.pos.x, dz = who.z - t.pos.z, d = Math.hypot(dx, dz) || 1, k = d < .8 ? 0 : T.charmed.leads / 4.4, s = S(v.yaw), o = C(v.yaw), x = dx / d * k, z = dz / d * k; b.led = { mx: x * o - z * s, mz: x * s + z * o, jump: false, down: false }; b.crouch = false; b.sprinting = false; led = true; if ((beat -= dt) < 0) { beat = .75; sound.play('heart', { vol: .5, gap: 0 }); } }
      else if (under && !who) still();
      else if (led) { b.led = null; b.face = null; led = false; }
      if ((under || api.blush) && Math.random() < dt * 5 && v.cur < .8) { const a = v.yaw + Math.random() * 1.4 - .7; effects.show('smitten.eyes', { x: cam.position.x - S(a) * 1.6, y: cam.position.y - .25, z: cam.position.z - C(a) * 1.6 }); }
      pink += (Math.max(under ? 1 : 0, api.blush) - pink) * Math.min(1, dt * 4); const a = Math.round(pink * 50) / 50; if (a > 0 && drawn !== innerWidth + 'x' + innerHeight) { drawn = innerWidth + 'x' + innerHeight; heart(); } if (a !== shown) { shown = a; veil.style.opacity = a; } if (a > 0) veil.style.transform = `scale(${(1 + .022 * Math.max(0, under || api.blush ? S(Math.max(0, beat) / .75 * 3.1416) : 0)).toFixed(3)})`; api.blush = 0;
    }
    const api = {
      has, by, /** 0..1: how pink the picture is for another reason, said anew with every picture (vanilla/succubi: she drinks) */ blush: 0,
      update(dt) {
        mine(dt); for (const e of c.status.keys()) { if (!has(e, 'charmed')) continue; const p = at(e); if (!p || Math.hypot(p.x - cam.position.x, p.z - cam.position.z) > 50 || e === player && c.view.get(player).cur < .8) continue; if (Math.random() < dt * 5) effects.show('smitten', p); }
      },
    };
    return api;
  },
};
export default { systems: [status] };
