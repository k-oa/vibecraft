// First person: the hands. They are drawn in their own scene after the world with a cleared depth buffer (renderer.overlays), so they never stick in a wall and keep their size while the camera zooms.
// What they do comes from the same Animator as the body: the first-person clip of whatever it plays (client/anim/fp.js), at the same second. Nothing is started here.
// What this file adds is weight: the hands are late when the view turns, dip when one takes off or lands, and swing home. The camera itself stays still.
import { THREE } from '../../../client/lib/three.js';
import { addLights } from '../../../client/render/Renderer.js';
import { Hands } from '../../../client/render/models/hands.js';
import { wrapAngle as wrap } from '../../../shared/util/math.js';
import { count } from '../inventory.js';
const lim = (x, a) => Math.max(-a, Math.min(a, x)), CALM = .35;   // what is left of the lag when the option "Camera shake" is off

/** a damped spring towards 0 or a target */
class Spring { constructor(k, z) { this.x = 0; this.v = 0; this.k = k; this.c = 2 * Math.sqrt(k) * z; } step(dt, to = 0) { const n = Math.max(1, Math.ceil(dt / .008)), h = dt / n; for (let i = 0; i < n; i++) { this.v += ((to - this.x) * this.k - this.v * this.c) * h; this.x += this.v * h; } return this.x; } }

export default {
  name: 'viewmodel', order: 87, deps: ['ecs', 'player', 'events', 'hotbar', 'atlas', 'registry', 'renderer', 'itemViews', 'options'],
  create({ ecs, player, events, hotbar, atlas, registry, renderer, itemViews, options }) {
    const c = ecs.c, cam = renderer.cam, scene = new THREE.Scene(), eye = new THREE.PerspectiveCamera(70, 1, .01, 10), hands = new Hands({ atlas, registry, itemViews }); addLights(scene); scene.add(hands.root); scene.visible = false;
    const sx = new Spring(90, .7), sy = new Spring(90, .7), dip = new Spring(120, .55), tip = new Spring(130, .42), lag = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0 }; let due = true, last = { yaw: 0, pitch: 0, tk: 9, lt: 9 }, was = false; const size = new THREE.Vector2();
    events.on('tool', () => { due = true; }); events.on('atlas', () => { due = true; });
    renderer.overlays.push(R => { if (!scene.visible) return; const w = api.watch?.width ?? 1, z = R.getSize(size); eye.aspect = cam.aspect * w; eye.updateProjectionMatrix();
      R.autoClear = false; R.clearDepth(); if (w < 1) R.setViewport(0, 0, z.x * w, z.y); R.render(scene, eye); if (w < 1) R.setViewport(0, 0, z.x, z.y); R.autoClear = true; });
    const api = {
      root: hands.root, hands,
      /** somebody else's clips before the eyes: { m: model, list: () => clips, speed, width: the part of the screen that is free } (the zoo), or null */
      watch: null,
      update(dt) {
        const v = c.view.get(player), W = api.watch, m = W ? W.m : c.model.get(player), d = c.drawing.get(player); if (!m) return; const show = !!W || v.cur < .8 && !m.dead; scene.visible = show;
        // the picture narrows while the bow is drawn, and widens at speed (view.fov)
        const pull = !W && d && hands.kind === 'bow' ? 1 - (1 - lim(Math.max(0, (d.t - .1) / .9), 1)) ** 2 : 0, want = 70 + (v.fov || 0) - 10 * pull; if (Math.abs(cam.fov - want) > .01) { cam.fov += (want - cam.fov) * Math.min(1, dt * (want < cam.fov ? 6 : 4)); cam.updateProjectionMatrix(); }
        hands.body(m); if (due && !m.next) { due = false; const it = hotbar.current(); hands.hold(c.robbed?.get(player)?.item === it.name ? null : it); }   // (m.next: the hand is still on its way to the new thing)
        if (!show) { was = false; return; } if (!was) { was = true; hands.eye.cut(); dip.x = -.34; dip.v = 0; }   // comes up from below
        const b = c.body.get(player), inv = 1 / Math.max(dt, 1e-3), K = options.values.shake ? 1 : CALM, dy = wrap(v.yaw - last.yaw), dp = v.pitch - last.pitch; last.yaw = v.yaw; last.pitch = v.pitch;
        if (!W) { if (m.tk <= dt * 1.5 && last.tk > m.tk) dip.v -= .2 * K; if (m.lt <= dt * 1.5 && last.lt > m.lt) { dip.v -= .55 * (m.ll || 0) * K; tip.v -= 1.6 * (m.ll || 0) * K; } last.tk = m.tk; last.lt = m.lt; }
        const x = sx.step(dt, W ? 0 : lim(dy * inv * .007, .04) * K), y = sy.step(dt, W ? 0 : (lim(-dp * inv * .007, .035) - lim((b.ground ? 0 : b.vy) * .0022, .022)) * K); lag.x = x; lag.y = y + dip.step(dt); lag.tx = tip.step(dt) + y * 1.2; lag.ty = -x * 1.6;
        const inv0 = c.inventory.get(player); if (hands.apple) hands.apple.visible = count(inv0, hands.what.name) > 0 && !m.anim.has('loose.throw'); if (hands.bucket) hands.bucket.userData.setLevel((inv0.bucket || 0) / 30);
        hands.update(W ? dt * (W.speed ?? 1) : dt, W ? W.list() : m.anim.list, { lag, hide: W ? !!W.bare : !m.hand.visible });
      },
    };
    return api;
  },
};
