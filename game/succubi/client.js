// Succubi (client): every one gets what a player has (transform, body, model), so the character system walks her. This file says which clip belongs to which act (client/anim/clips/succubus.js), draws the red haze,
// the kiss on its way, what flows from him to her, and does to the player what her charm does: his feet walk to her (body.led), later nothing moves (body.stun), and the picture loses its colour.
// The camera is never turned or shaken by it: pink edges and hearts say it instead.
import { THREE } from '../../client/lib/three.js';
import { disposeCharacter } from '../../client/render/models/character.js';
import { CLIPS, feelAt } from '../../client/anim/index.js';
import { sm } from '../../client/anim/pose.js';
import { faceCode } from '../../client/render/models/face.js';
import { succubusModel } from './client/looks.js';
import { ACTS, A, LURE_SPEED, KISS_AT, LEAP_AT, CLAW_AT, HOLD_OF, STYLES } from './shared.js';
const VIEW = 72, S = Math.sin, C = Math.cos, R = (a, b) => a + Math.random() * (b - a), PINK = [0xff5fae, 0xff8fc8, 0xe0408a], HELL = [0x3a0d1c, 0x5a1226, 0x7a1f3a, 0x2a0a18], EMBER = [0xff9a2e, 0xff5a3c, 0xffd34d], LIFE = [0xffd0e6, 0xff8fc8, 0xffffff];

const succubusView = {
  name: 'succubusView', order: 67.3, deps: ['ecs', 'renderer', 'net', 'resources', 'sound', 'particles', 'player', 'events', 'replica', 'system:character', 'system:critterView', 'system:lighting', 'terrainRenderer'],
  create({ ecs, renderer, net, resources, sound, particles: P, player, events, replica, 'system:character': character, 'system:critterView': crit, 'system:lighting': light, terrainRenderer }) {
    const c = ecs.c, opts = resources.appearance, face = faceCode(Object.fromEntries(opts.expressions.map((x, i) => [x.id, i]))), view = new Map(), cam = renderer.cam, local = id => id ? replica.toLocal.get(id - 1) : undefined, at = e => c.transform.get(e)?.pos || c.rpos.get(e) || c.pos.get(e);
    const drop = e => { const g = view.get(e); if (!g) return; view.delete(e); if (c.model.get(e) === g.m) { c.model.delete(e); c.transform.delete(e); c.body.delete(e); c.expression.delete(e); } if (g.m.baked) g.m.baked.tex.dispose(); disposeCharacter(g.m); };
    ecs.onRemove('succubus', drop);
    function make(e, D, r) { const m = succubusModel(D.look, opts, renderer.scene), yaw = c.critter.get(e).yaw, g = { m, act: 0, at: 0, at0: 0, n: -1, near: 0 }; c.transform.set(e, { pos: new THREE.Vector3(r.x, r.y, r.z), yaw }); c.body.set(e, { vx: 0, vy: 0, vz: 0, ground: true, wet: false, face: yaw }); m.succubus = g; m.voice = .92 + (D.look >>> 9 & 15) / 90; c.model.set(e, m); view.set(e, g); return g; }
    // ---- haze: a ring of embers on the ground, red smoke that climbs, a light from below
    function haze(p, t, dt, out) {
      const k = out ? sm(t / .5) * (1 - sm((t - 1.3) / .5)) : 1 - sm((t - .7) / .9), rate = (n, f) => { let q = n * dt * (.4 + .6 * P.O.particles) * k; while (q > 0) { if (Math.random() < q) f(); q--; } };
      rate(70, () => { const a = R(0, 6.283), r = R(.1, .75); P.add({ x: p.x + C(a) * r, y: p.y + R(0, .5), z: p.z + S(a) * r, vx: -S(a) * 1.3, vz: C(a) * 1.3, vy: R(.7, 2.3), color: HELL[Math.random() * 4 | 0], size: R(.22, .4), size2: R(.5, .95), life: R(.7, 1.3), kind: 2, a: .6, drag: .6, sway: .3 }); });
      rate(46, () => { const a = R(0, 6.283), r = 1.05 + R(-.06, .06); P.add({ x: p.x + C(a) * r, y: p.y + .05, z: p.z + S(a) * r, vx: -S(a) * .7, vz: C(a) * .7, vy: R(.3, 1.7), color: EMBER[Math.random() * 3 | 0], size: .09, size2: .02, life: R(.5, 1), kind: 1 }); });
      // the sign on the ground: a heart with wings, drawn by running sparks
      rate(60, () => { const w = R(-3.1416, 3.1416), x = .034 * 16 * S(w) ** 3, z = -.034 * (13 * C(w) - 5 * C(2 * w) - 2 * C(3 * w) - C(4 * w)); P.add({ x: p.x + x, y: p.y + .06, z: p.z + z, color: 0xff4fa6, size: .1, size2: .05, life: .22, kind: 1 }); });
      light.addSource(p.x, p.y + .4, p.z, [Math.round(14 * k), Math.round(3 * k), Math.round(7 * k)]);
    }
    /** the smoke glows from within, where she goes and where she steps out, and the light lingers for a moment: {x, y, z, v (0..1)} */
    const glow = [];
    function shine(p, u) { let g = glow.find(g => Math.abs(g.x - p.x) + Math.abs(g.y - p.y) + Math.abs(g.z - p.z) < 1); if (!g) glow.push(g = { x: p.x, y: p.y, z: p.z, v: 0 }); g.v = Math.max(g.v, sm(u)); }
    function glows(dt) { for (let i = glow.length; i--;) { const g = glow[i], k = g.v; light.addSource(g.x, g.y + 1, g.z, [Math.round(15 * k), Math.round(7 * k), Math.round(12 * k)]); P.add({ x: g.x, y: g.y + .95, z: g.z, color: 0xff6ab8, size: 1.5 * k, size2: 1.4 * k, life: .05, kind: 1, a: .3 * k }); if ((g.v -= dt * 1.5) <= 0) glow.splice(i, 1); } }
    const ROSE = [0xffa4d4, 0xf0689c, 0xffd0e6, 0xc8508c];
    /** the same smoke as a trail behind a flying heart, from where it was a frame ago to p */
    const trails = new Map();
    function trail(e, p, dt) {
      const o = trails.get(e) || { x: p.x, y: p.y, z: p.z }; let q = 75 * dt * (.4 + .6 * P.O.particles);
      while (q > 0) { if (Math.random() < q) { const k = Math.random(), x = o.x + (p.x - o.x) * k, y = o.y + (p.y - o.y) * k, z = o.z + (p.z - o.z) * k; P.add({ x: x + R(-.1, .1), y: y + R(-.1, .1), z: z + R(-.1, .1), vx: R(-.25, .25), vy: R(-.05, .35), vz: R(-.25, .25), color: ROSE[Math.random() * 4 | 0], size: R(.13, .22), size2: R(.28, .46), life: R(.45, .85), kind: 2, a: .6, drag: 1, sway: .2 }); if (Math.random() < .45) P.add({ x: x + R(-.15, .15), y: y + R(-.15, .15), z: z + R(-.15, .15), vy: R(0, .4), color: 0xffb0dc, size: .08, size2: .02, life: R(.4, .8), kind: 1 }); } q--; }
      trails.set(e, { x: p.x, y: p.y, z: p.z });
    }
    ecs.onRemove('kiss', e => trails.delete(e));
    /** rose smoke, thickest at u = 1 */
    function rose(p, u, dt) { shine(p, u); let q = 90 * dt * Math.max(0, Math.min(1, u)) * (.4 + .6 * P.O.particles); while (q > 0) { if (Math.random() < q) { const a = R(0, 6.283), d = R(.05, .5); P.add({ x: p.x + C(a) * d, y: p.y + R(.1, 1.7), z: p.z + S(a) * d, vx: -S(a) * 1.1, vz: C(a) * 1.1, vy: R(.1, .8), color: ROSE[Math.random() * 4 | 0], size: R(.2, .34), size2: R(.45, .8), life: R(.5, .95), kind: 2, a: .68, drag: 1, sway: .3 }); } if (Math.random() < q * .4) P.add({ x: p.x + R(-.45, .45), y: p.y + R(.1, 1.8), z: p.z + R(-.45, .45), vx: R(-.3, .3), vy: R(.3, 1.2), vz: R(-.3, .3), color: 0xffb0dc, size: .08, size2: .02, life: R(.4, .9), kind: 1 }); if (Math.random() < q * .25) P.add({ x: p.x + R(-.4, .4), y: p.y + R(.2, 1.7), z: p.z + R(-.4, .4), vy: .5, color: 0xff4fa6, size: .1, size2: .03, life: .7, kind: 4, sway: .4 }); q--; } }
    const hearts = (p, n, o = {}) => { for (let i = 0; i < n; i++) P.add({ x: p.x + R(-.25, .25), y: p.y + R(-.2, .3), z: p.z + R(-.25, .25), vx: R(-.5, .5), vy: R(.4, 1.1), vz: R(-.5, .5), color: PINK[Math.random() * 3 | 0], size: R(.1, .2), size2: .06, life: R(.6, 1.1), kind: 4, sway: .3, fade: .4, ...o }); };
    net.on('succubus_fx', m => {
      const p = { x: m.x, y: m.y, z: m.z }, e = replica.toLocal.get(m.id);
      if (m.fx === 1) { hearts(p, 14); sound.play('charm', { ...p, vol: .9, gap: 0 }); P.add({ ...p, color: 0xff8fc8, size: .3, size2: 1.3, life: .25, kind: 1, a: .8 }); if (e === player) events.emit('flash', [1, .45, .75], .35, 2); }
      else if (m.fx === 2) { hearts(p, 4, { size: .1 }); P.burst(8, { ...p, color: PINK, size: .06, life: .4, g: 3 }, { p: .06, v: 1.6 }); }
      else if (m.fx === 3) {   // three lines in the air, one after the other
        const y = e !== undefined ? c.critter.get(e)?.yaw ?? 0 : 0; for (const [side, wait] of [[-1, 0], [1, .14]]) for (let k = 0; k < 3; k++) for (let i = 0; i < 9; i++) { const u = i / 8, a = y + side * (.75 - 1.5 * u), R0 = 1.15 + .1 * S(u * 3.14), h = 1.75 - u * 1.15 - k * .16; P.add({ x: p.x + S(a) * R0, y: p.y + h, z: p.z + C(a) * R0, vx: S(a) * .6, vz: C(a) * .6, color: k === 1 ? 0xffffff : 0xff5fae, size: .1 - Math.abs(u - .5) * .08, size2: .02, life: .16 + wait + u * .07, kind: 1 }); } sound.play('claw', { ...p, y: p.y + 1.2, vol: .9, gap: 0 });
      }
      else if (m.fx === 6) { sound.play('whisper', { ...p, y: p.y + 1.5, vol: 1, gap: 0 }); if (e !== undefined && !(e === player && c.view.get(player).cur < .8)) hearts({ x: p.x, y: p.y + 1.7, z: p.z }, 4, { size: .1 }); }
      else if (m.fx === 4 && e !== undefined) { const M = c.model.get(e), b = c.body.get(e); if (M) character.animOf(M).play('tripped'); if (e === player && b) b.stun = Math.max(b.stun || 0, .95); P.burst(9, { ...p, y: p.y + .1, color: [0xe8e0d0, 0xb8a890], size: .16, size2: .4, life: .5, kind: 2, a: .4, lit: true }, { p: .2, v: 1.5, py: .04 }); sound.play('thud', { ...p, vol: .5, gap: 0 }); }
      else if (m.fx === 5 && e !== undefined) for (let i = 0; i < 16; i++) flow.push({ x: p.x + R(-.4, .4), y: p.y + R(.3, 1.6), z: p.z + R(-.4, .4), to: e, t: -i * .05, bx: R(-1, 1), by: R(.4, 1.6), bz: R(-1, 1) });
    });
    /** how high somebody's face is over his feet */
    const tall = e => { const m = c.model.get(e); return m && m.dims ? (m.dims.height - .25) * (m.size || 1) : 1.55; };
    // ---- lights that travel from one body to another
    const flow = [];
    function flowing(dt) { for (let i = flow.length; i--;) { const f = flow[i], q = at(f.to); f.t += dt * 1.15; if (f.t >= 1 || !q) { flow.splice(i, 1); continue; } if (f.t < 0) continue; const u = sm(f.t), h = S(f.t * 3.1416), y = q.y + 1.35; P.add({ x: f.x + (q.x - f.x) * u + f.bx * h * .45, y: f.y + (y - f.y) * u + f.by * h * .35, z: f.z + (q.z - f.z) * u + f.bz * h * .45, color: LIFE[i % 3], size: .085, size2: .02, life: .24, kind: 1 }); } }
    // ---- clips
    character.direct((e, m, t, b, dt, an) => {
      const C0 = c.charm.get(e); if (C0 && !m.dead && !m.succubus) { if (C0.k === 2) { const H = HOLD_OF[c.succubus.get(local(C0.by))?.act]; an.add(H ? H.his : 'drained', m.time, { a: { far: C0.grey / 100 } }); m.busy = 1; } else if (C0.k === 1) an.add('charmed', m.time); }
      const g = m.succubus; if (!g) return; const cr = c.critter.get(e), D = c.succubus.get(e), V = crit.of(e); if (!cr || !D) return; const tm = m.time + (D.look & 63), name = ACTS[g.act][0], go = sm((m.sp - .2) / 1.2);
      if (!name && b.ground) {   // she plays; whom the kiss has caught, she creeps up to
        const n = 'suc.' + (STYLES[D.style] || 'flirt'), run = sm((m.sp - 3) / 1.4); g.go = (g.go || 0) + (go - (g.go || 0)) * Math.min(1, dt * 8); if (g.go < .98) an.add(n, tm, { k: 1 - g.go }); if (g.go < .5) m.busy = 1; m.strideK = D.style ? 1.35 : 1.22; const u = m.phase / 6.2832; if (g.go > .02 && run < .98) an.add(n + '.walk', u * CLIPS.get(n + '.walk').dur, { k: g.go * (1 - run), a: { k: 1, sway: 1 - .65 * sm((m.sp - 1.5) / 1.2) } });   /* in a hurry the hips keep still */
        if (run > .02) an.add('suc.hunter.run', u, { k: run, a: { k: 1 } });
      } const w = c.succubus.get(e).who, q = at(local(w)); if (q && !(name && (CLIPS.get(name).full && !['suc.beckon', 'suc.perch', 'suc.step'].includes(name)))) { const a = Math.atan2(S(Math.atan2(q.x - t.pos.x, q.z - t.pos.z) - t.yaw), C(Math.atan2(q.x - t.pos.x, q.z - t.pos.z) - t.yaw)); an.add('gaze', 0, { a: { x: Math.max(-.4, Math.min(.5, -Math.atan2(q.y - t.pos.y, Math.hypot(q.x - t.pos.x, q.z - t.pos.z)))) * .7, y: Math.max(-.9, Math.min(.9, a)) * .7 } }); }
      if (name) { const K = CLIPS.get(name); an.add(name, K.loop ? g.at : Math.min(g.at, K.dur - .001), { id: 'act', a: { sink: Math.min(1, -(b.vy || 0) / 4), low: q ? Math.max(-.25, Math.min(.75, t.pos.y + 1.55 - q.y - tall(local(w)))) : 0 } }); if (K.full) m.busy = 1; } if (V && V.dizzy > 0 && !name) an.add('dizzy', tm); if (c.burning.has(e) && cr.state !== 8) an.add('on.fire', tm);
    });
    const mood = (g, cr, V, e) => { const n = ACTS[g.act][0]; if (V && V.flash > .3) return 'neutral+shut'; if (!n && c.succubus.get(e)?.style === 1) return 'neutral'; /* he shall see the hearts */ if (c.burning.has(e) || V && V.zap > 0) return 'surprised'; if (n) return feelAt(CLIPS.get(n).feel, CLIPS.get(n).loop ? g.at % CLIPS.get(n).dur : g.at) || 'happy'; if (V && V.dizzy > 0) return 'tired'; if (cr.hp < 40) return 'angry'; const s = 'suc.' + (g.style & 4 ? 'hunter' : STYLES[g.style & 3] || 'queen'), K = CLIPS.get(s); return feelAt(K.feel, g.m.time % K.dur) || 'neutral'; };
    // ---- the edges of the picture and its colour
const veil = document.createElement('canvas'); veil.style.cssText = 'position:fixed;left:-4%;top:-4%;width:108%;height:108%;pointer-events:none;opacity:0;z-index:3;image-rendering:pixelated'; document.body.appendChild(veil);
    /** the picture is seen through a heart: pink outside it, a bright line along its edge, in big pixels like everything else. Wider than high on a wide screen, so that it hides little */
    function heart() {
      const px = 5, W = veil.width = Math.max(60, Math.ceil(innerWidth * 1.08 / px)), H = veil.height = Math.max(40, Math.ceil(innerHeight * 1.08 / px)), g = veil.getContext('2d'), I = g.createImageData(W, H), d = I.data, sy = H * .395, sx = Math.min(W * .4, Math.max(H * .395, H * .6)), B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = (i + .5 - W / 2) / sx, y = (H * .54 - j - .5) / sy, f = x * x + y * y - 1 - Math.cbrt(x * x * y * y * y), k = (j * W + i) * 4, rim = f > -.05 && f < .05, a = rim ? .85 : f < 0 ? sm((f + .3) / .3) * .16 : .26 + .42 * sm(f / 1.5), q = rim ? a : (Math.floor(a * 9 + (B[(j & 3) * 4 + (i & 3)] + .5) / 16)) / 9; d[k] = rim ? 255 : 240; d[k + 1] = rim ? 150 : 74 + 26 * (f < 0); d[k + 2] = rim ? 205 : 152; d[k + 3] = 255 * q; }
      g.putImageData(I, 0, 0);
    }
    let drawn = ''; let pink = 0, dull = 0, shownPink = -1, shownDull = -1, sip = 0, ours = false, beat = 0;
    const canvas = renderer.R.domElement;
    function mine(dt) {
      const C0 = c.charm.get(player), b = c.body.get(player), t = c.transform.get(player), v = c.view.get(player), her = C0 ? at(local(C0.by)) : null; if (!b || !t || !v) return;
      if (C0 && C0.k === 1 && her && !(b.stun > 0)) { const dx = her.x - t.pos.x, dz = her.z - t.pos.z, d = Math.hypot(dx, dz) || 1, k = d < .8 ? 0 : LURE_SPEED / 4.4, s = S(v.yaw), o = C(v.yaw), x = dx / d * k, z = dz / d * k; b.led = { mx: x * o - z * s, mz: x * s + z * o, jump: false, down: false }; b.crouch = false; b.sprinting = false; ours = true; if ((beat -= dt) < 0) { beat = .75; sound.play('heart', { vol: .5, gap: 0 }); } }
      else { if (b.led && ours) { b.led = null; ours = false; } if (C0 && C0.k === 2) { b.stun = Math.max(b.stun || 0, .15); b.vx = b.vz = 0; if (her) b.face = Math.atan2(her.x - t.pos.x, her.z - t.pos.z) + (HOLD_OF[c.succubus.get(local(C0.by))?.act]?.back ? Math.PI : 0); ours = true; } else if (ours) { b.face = null; ours = false; } }
      if (C0 && Math.random() < dt * 5 && v.cur < .8) { const a = v.yaw + R(-.7, .7); P.add({ x: cam.position.x - S(a) * 1.6, y: cam.position.y + R(-.7, .2), z: cam.position.z - C(a) * 1.6, vy: .5, color: PINK[Math.random() * 3 | 0], size: .09, size2: .05, life: 1.2, kind: 4, a: .75, sway: .3, fade: .4 }); }
      const hp = c.vitals.get(player)?.hp ?? 10, dead = (c.plight.get(player)?.d & 15) === 9; pink += ((C0 ? C0.k === 2 ? .75 : 1 : 0) - pink) * Math.min(1, dt * 4); dull += ((dead ? 1 : C0 && C0.k === 2 ? .15 + .8 * (1 - hp / 10) : 0) - dull) * Math.min(1, dt * (C0 || dead ? 3 : 1)); const a = Math.round(pink * 50) / 50, g = Math.round(dull * 25) / 25;
      if (a > 0 && drawn !== innerWidth + 'x' + innerHeight) { drawn = innerWidth + 'x' + innerHeight; heart(); } if (a !== shownPink) { shownPink = a; veil.style.opacity = a; } if (a > 0) veil.style.transform = `scale(${(1 + .022 * Math.max(0, C0 ? S(Math.max(0, beat) / .75 * 3.1416) : 0)).toFixed(3)})`; if (g !== shownDull) { shownDull = g; canvas.style.filter = g > .02 ? `grayscale(${g})` : ''; }
    }
    let made = 0; const tint = { t: 0 };
    return {
      view,
      update(dt) {
        made = 0; const eye = terrainRenderer.frozen || cam; mine(dt); flowing(dt); glows(dt); tint.t += dt;
        // colour goes, and comes back slowly
        for (const [e, m] of c.model) { const K = c.charm.get(e); if (K) m.grey = (m.grey || 0) + (K.grey / 100 - (m.grey || 0)) * Math.min(1, dt * 4); else if (m.grey > 0 && !m.dead && c.critter.get(e)?.state !== 8 && !(c.plight.get(e)?.d)) { m.grey -= dt * .16; if (m.grey < .01) m.grey = 0; } }
        for (const [e, K] of c.charm) { const p = at(e); if (!p || Math.hypot(p.x - cam.position.x, p.z - cam.position.z) > 50) continue; const first = e === player && c.view.get(player).cur < .8; if (K.k === 1 && !first && Math.random() < dt * 5) hearts({ x: p.x, y: p.y + 1.9, z: p.z }, 1, { vy: .5 }); if (K.k === 2) { const h = local(K.by); if (h !== undefined && Math.random() < dt * 20) flow.push({ x: p.x + R(-.2, .2), y: p.y + R(.6, 1.6), z: p.z + R(-.2, .2), to: h, t: 0, bx: R(-1, 1), by: R(-.4, 1), bz: R(-1, 1) }); if ((sip -= dt) < 0) { sip = .9; sound.play('purr', { x: p.x, y: p.y + 1.3, z: p.z, vol: .8, gap: 0 }); sound.play('sip', { x: p.x, y: p.y + 1.3, z: p.z, vol: .35, gap: 0 }); if (e === player) sound.play('heart', { vol: .8, gap: 0, pitch: .8 }); } } }
        for (const [e] of c.kiss) { const p = c.rpos.get(e); if (!p) continue; const u = 1 + .18 * S(tint.t * 16); P.add({ x: p.x, y: p.y, z: p.z, color: 0xff4fa6, size: .42 * u, size2: .4 * u, life: .05, kind: 4 }); P.add({ x: p.x, y: p.y, z: p.z, color: 0xff8fc8, size: .5, size2: .3, life: .05, kind: 1, a: .45 }); if (Math.random() < dt * 34) hearts(p, 1, { size: .1, vy: .15, life: .55 }); trail(e, p, dt); light.addSource(p.x, p.y, p.z, [13, 6, 11]); }
        for (const [e, D, r] of ecs.query('succubus', 'rpos')) {
          const cr = c.critter.get(e); if (!cr) continue; const d = Math.hypot(r.x - eye.position.x, r.y - eye.position.y, r.z - eye.position.z); let g = view.get(e); if (!g) { if (d > VIEW || made) continue; made = 1; g = make(e, D, r); } else if (d > VIEW * 1.25) { drop(e); continue; }
          const m = g.m, t = c.transform.get(e), b = c.body.get(e), V = crit.of(e), k = V && V.freeze > 0 ? 0 : 1; if (!t || !b) continue; g.near = d; t.pos.x += (r.x - t.pos.x) * k; t.pos.y += (r.y - t.pos.y) * k; t.pos.z += (r.z - t.pos.z) * k; const live = cr.state === 8 ? 0 : 1; b.vx = r.vx * live * k; b.vz = r.vz * live * k; b.vy = r.vy; b.face = cr.yaw; m.flash = V ? V.flash : 0;
          if (D.n !== g.n || D.act !== g.act) { const first = g.n < 0; g.act = D.act; g.n = D.n; g.at = g.at0 = first && D.act !== A.arrive ? 9 : 0; } else { g.at0 = g.at; g.at += dt * k; } const n = g.act, hit = s => g.at0 < s && g.at >= s || s === 0 && g.at0 === 0 && g.at > 0 && !g.once && (g.once = true), say = (x, o) => sound.play(x, { x: r.x, y: r.y + 1.4, z: r.z, vol: .8, pitch: m.voice, gap: 0, ...o }); if (g.at0 === 0 && g.at === 0) g.once = false;
          b.ground = Math.abs(r.vy) < 1.5 && ![A.glide, A.dive].includes(n) && !(n === A.leap && g.at > LEAP_AT);
          m.size = 1; if (n === A.arrive) { haze(r, g.at, dt, false); m.size = Math.max(.01, sm((g.at - .25) / .4)); if (hit(0)) say('haze'); if (hit(1.45)) say('laugh', { vol: .5 }); } else if (n === A.leave || n === A.fall) { const L = n === A.fall ? .35 : 0; haze(r, g.at - L, dt, true); m.size = Math.max(.01, 1 - sm((g.at - .85 - L * .3) / .4)); if (hit(L ? .3 : 0)) say('haze', { pitch: 1.2 }); }
          if (n === A.fade || n === A.step) { rose(r, n === A.fade ? g.at / .55 : 1 - g.at / .4, dt); m.size = n === A.fade ? Math.max(.01, 1 - sm((g.at - .3) / .22)) : Math.max(.01, sm((g.at - .04) / .2)); if (hit(0)) say('poof', { pitch: n === A.fade ? .8 : 1.15, vol: .7 }); }
          if (n === A.beckon && hit(.15)) say('mrrp'); if (n === A.tease) { for (const [s0, x, y] of [[.05, 0, 1.75], [.55, .32, 1.95], [1.0, -.32, 1.95], [1.38, .1, 2.1]]) if (hit(s0)) { const Y = cr.yaw; P.add({ x: r.x + S(Y) * .55 + C(Y) * x, y: r.y + y, z: r.z + C(Y) * .55 - S(Y) * x, vy: .25, vx: -C(Y) * x * 1.4, vz: S(Y) * x * 1.4, color: 0xff4fa6, size: .22, size2: .2, life: .5, kind: 4 }); if (s0 > .1) say('dodge', { vol: .25, pitch: 1.7 }); } if (hit(1.8)) { hearts({ x: r.x, y: r.y + 2.1, z: r.z }, 6); say('mrrp', { vol: .6 }); } } if (n === A.preen && hit(.6)) say('purr', { vol: .4 }); if (n === A.leap && hit(.2)) say('mrrp', { vol: .7, pitch: m.voice * .85 });
          if (n === A.kiss) { if (hit(.12)) say('kiss'); if (hit(KISS_AT)) { const y = cr.yaw; hearts({ x: r.x + S(y) * .7, y: r.y + 1.45, z: r.z + C(y) * .7 }, 5, { vx: S(y) * 1.6, vz: C(y) * 1.6 }); say('dodge', { vol: .35, pitch: 1.5 }); } } if (n === A.leap && hit(LEAP_AT) || (n === A.glide || n === A.dive) && hit(0)) { say('dodge', { pitch: .5, vol: .9 }); P.burst(10, { x: r.x, y: r.y + .1, z: r.z, color: [0xe8e0d0, 0xb8a890], size: .18, size2: .5, life: .5, kind: 2, a: .4, lit: true }, { p: .4, v: 2.4, py: .04 }); }
          if (n === A.laugh && hit(.15)) say('laugh'); if (n === A.glide && d < 40 && Math.random() < dt * 14) for (const s of [-1, 1]) P.add({ x: r.x + C(cr.yaw) * 1.1 * s, y: r.y + 1.6, z: r.z - S(cr.yaw) * 1.1 * s, vy: .3, color: PINK[Math.random() * 3 | 0], size: .06, size2: .02, life: .5, kind: 1 });
          if (m.face) m.face.love += ((live && (D.style === 1 || HOLD_OF[g.act]) ? 1 : 0) - m.face.love) * Math.min(1, dt * 9);   /* her kiss has caught somebody: bigger eyes, beating hearts */
          const id = face(mood(g, cr, V, e)), E = c.expression.get(e); if (id) { if (E) { E.id = id; E.t = .5; } else c.expression.set(e, { id, t: .5 }); } else if (E) c.expression.delete(e);
        }
      },
    };
  },
};
export default { systems: [succubusView] };
