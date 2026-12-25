// Mermaids (client): each gets what a player has (transform, body, model), so the character system poses her; the tail does what the legs would do (client/looks.js). This file says which clip belongs to what she does
// (client/anim/clips/mermaid.js): sitting, treading water, swimming (tilted along the way), leaping; it sings, splashes, blows bubbles, draws the treasures, and lets the player drift while he is kissed or pulled.
import { THREE } from '../../client/lib/three.js';
import { disposeCharacter } from '../../client/render/models/character.js';
import { tintObject } from '../../client/render/lighting/Lighting.js';
import { CLIPS, feelAt } from '../../client/anim/index.js';
import { sm } from '../../client/anim/pose.js';
import { faceCode } from '../../client/render/models/face.js';
import { mermaidModel } from './client/looks.js';
import { ACTS, A, SPLASH_AT, SNATCH_AT, GIFT_AT, KISS_FROM } from './shared.js';
const VIEW = 72, S = Math.sin, C = Math.cos, R = (a, b) => a + Math.random() * (b - a), NOTE = [0xffd0e6, 0xa6f0d8, 0xffffff, 0xb8a6ff, 0xffe08a], AIR = [0xd8f6ff, 0xffffff];
/** the song: a slow tune over eight beats, a second voice a third above; [beat, half tones over a', beats long] */
const TUNE = [[[0, 0, 2], [2, 3, 1], [3, 5, 1], [4, 7, 3], [7, 5, 1]], [[0, 3, 2], [2, 5, 1], [3, 3, 1], [4, 0, 3], [7, -2, 1]], [[0, -4, 2], [2, 0, 1], [3, 3, 1], [4, 5, 2], [6, 7, 2]], [[0, 8, 2], [2, 7, 1], [3, 3, 1], [4, 5, 4]]], BEAT = .62;

const mermaidView = {
  name: 'mermaidView', order: 67.4, deps: ['ecs', 'renderer', 'net', 'resources', 'sound', 'particles', 'splashes', 'player', 'events', 'replica', 'items', 'itemViews', 'lighting', 'movement', 'system:character', 'system:critterView', 'system:lighting', 'terrainRenderer'],
  create({ ecs, renderer, net, resources, sound, particles: P, splashes, player, events, replica, items, itemViews, lighting, movement, 'system:character': character, 'system:critterView': crit, 'system:lighting': light, terrainRenderer }) {
    const c = ecs.c, opts = resources.appearance, face = faceCode(Object.fromEntries(opts.expressions.map((x, i) => [x.id, i]))), view = new Map(), cam = renderer.cam, local = id => id ? replica.toLocal.get(id - 1) : undefined, at = e => c.transform.get(e)?.pos || c.rpos.get(e) || c.pos.get(e), L = new THREE.Color();
    const drop = e => { const g = view.get(e); if (!g) return; view.delete(e); if (c.model.get(e) === g.m) { c.model.delete(e); c.transform.delete(e); c.body.delete(e); c.expression.delete(e); } if (g.m.baked) g.m.baked.tex.dispose(); disposeCharacter(g.m); };
    ecs.onRemove('mermaid', drop);
    function make(e, D, r) { const m = mermaidModel(D.look, opts, renderer.scene), yaw = c.critter.get(e).yaw, g = { m, act: 0, at: 0, at0: 0, n: -1, near: 0, thing: '', sit: 0, swim: 0, pitch: 0, wave: Math.random() * 9 }; c.transform.set(e, { pos: new THREE.Vector3(r.x, r.y, r.z), yaw }); c.body.set(e, { vx: 0, vy: 0, vz: 0, ground: true, wet: true, face: yaw }); m.mermaid = g; m.voice = .94 + (D.look >>> 9 & 15) / 100; c.model.set(e, m); view.set(e, g); return g; }
    /** height of the water over a point, or null */
    function surf(p) { let y = Math.floor(p.y + .4), X = Math.floor(p.x), Z = Math.floor(p.z), h = movement.waterHeight(X, y, Z); if (!h) { h = movement.waterHeight(X, --y, Z); if (!h) return null; } while (h >= 1 && y < p.y + 30) { const n = movement.waterHeight(X, y + 1, Z); if (!n) break; h = n; y++; } return y + h; }
    const burst = (p, k = 1) => { splashes.crown(p.x, p.y, p.z, .3 * k, .9 * k, .8 * k, .5); splashes.drops(Math.round(22 * k), { x: p.x, y: p.y + .05, z: p.z, vy: 3.6 * k, size: .1 }, { p: .3 * k, v: 1.8 * k }); P.burst(Math.round(8 * k), { x: p.x, y: p.y + .1, z: p.z, vy: 1.2, color: 0xffffff, size: .2, size2: .5, life: .6, kind: 2, a: .5, lit: true }, { p: .35 * k, v: 1.4 }); };
    net.on('mermaid_fx', m => {
      const p = { x: m.x, y: m.y, z: m.z }, e = replica.toLocal.get(m.id), q = e !== undefined ? at(e) : null;
      if (m.fx === 1) {   // a fin full of water, right into the face
        burst(p, 1.5); sound.play('splash', { ...p, vol: 1.1, gap: 0 }); if (q) { for (let i = 0; i < 46; i++) { const T = R(.42, .6), x = p.x + R(-.5, .5), z = p.z + R(-.5, .5); P.add({ x, y: p.y + R(0, .5), z, vx: (q.x - x + R(-.5, .5)) / T, vy: (q.y + 1.1 - p.y) / T + 5 * T + R(-.6, .6), vz: (q.z - z + R(-.5, .5)) / T, color: i % 3 ? 0x9fd8ff : 0xffffff, size: R(.07, .16), size2: .05, life: T + .25, g: 10, floor: true }); }
          setTimeout(() => { sound.play('splash', { x: q.x, y: q.y + 1, z: q.z, vol: .8, pitch: 1.3, gap: 0 }); if (e === player) { events.emit('flash', [.6, .85, 1], .4, 2.2); } const r = c.remote.get(e), name = e === player ? '' : r?.held; void name; if (lightOf(e)) { sound.play('fizz', { x: q.x, y: q.y + 1, z: q.z, vol: .8, gap: 0 }); P.burst(12, { x: q.x, y: q.y + 1.4, z: q.z, vy: 1, color: [0x8b8792, 0xc9c4d0], size: .16, size2: .5, life: 1.2, kind: 2, a: .5 }, { p: .15, v: .5 }); } }, 460); }
      } else if (m.fx === 2 && e !== undefined) { const M = c.model.get(e); if (M) M.tugT = 1.25; sound.play('bubble', { ...p, vol: .9, gap: 0 }); if (e === player) events.emit('face', 'surprised', 1.2); }
      else if (m.fx === 3) { burst(p, .9); sound.play('splash', { ...p, vol: .7, pitch: 1.15, gap: 0 }); }
      else if (m.fx === 4 && e !== undefined) { const M = c.model.get(e), b = c.body.get(e); if (M) character.animOf(M).play('kissed'); if (e === player && b) { b.stun = Math.max(b.stun || 0, 2); kissT = 2.2; } }
      else if (m.fx === 5) { sound.play('chime', { ...p, vol: .8, gap: 0 }); P.burst(12, { ...p, vy: 1.4, color: [0xffe08a, 0xffffff, 0xa6f0d8], size: .1, size2: .02, life: .7, kind: 1 }, { p: .15, v: 1.3 }); }
      else if (m.fx === 6 && q) for (let i = 0; i < 6; i++) P.add({ x: q.x + R(-.3, .3), y: q.y + R(1.5, 1.9), z: q.z + R(-.3, .3), vx: R(-.3, .3), vy: R(.5, 1), vz: R(-.3, .3), color: [0xff7ab0, 0xffb0d0][i & 1], size: .17, size2: .1, life: 1.1, kind: 4, sway: .3, fade: .4 });
    });
    const lightOf = e => { const n = e === player ? c.model.get(player)?.heldName : c.remote.get(e)?.held; return n && /torch|lantern/.test(n); }; let kissT = 0;
    // things that are not in the hand just now, torches that are out
    ecs.onAdd('robbed', e => { if (e === player) { events.emit('tool'); sound.play('dodge', { vol: .6, gap: 0 }); } }); ecs.onRemove('robbed', e => { if (e === player) events.emit('tool'); });
    // ---- clips
    character.direct((e, m, t, b, dt, an) => {
      if (m.tugT > 0) { m.tugT -= dt; an.add('tugged', m.time); m.busy = 1; }
      const g = m.mermaid; if (!g) return; const D = c.mermaid.get(e), cr = c.critter.get(e), V = crit.of(e); if (!D || !cr) return; const tm = m.time + (D.look & 63), name = ACTS[g.act][0], K = name && CLIPS.get(name), h = Math.hypot(b.vx, b.vz), v = Math.hypot(h, b.vy || 0); m.busy = 1;
      const go = D.seat || D.act === A.arch ? 0 : sm((h - .7) / 1.3) || sm((v - 1.6) / 1.2); g.swim += (go - g.swim) * Math.min(1, dt * 5); g.wave += dt * (.75 + v * .16); const up = Math.atan2(h, b.vy || 0); g.pitch += (Math.max(.35, Math.min(2.7, h < .4 && Math.abs(b.vy) < .4 ? 1.2 : up)) - g.pitch) * Math.min(1, dt * 5);
      if (D.seat && !(K && K.full)) an.add('mer.sit', tm); else if (D.act !== A.arch) { an.add('mer.float', tm, { k: 1 }); if (g.swim > .01 && !(K && K.full)) an.add('mer.swim', g.wave * 1.1, { k: g.swim, a: { pitch: g.pitch, fast: Math.min(1, h / 6), lean: Math.max(-.5, Math.min(.5, -(m.turnRate || 0) * .18)) } }); }
      if (name) an.add(name, K.loop ? g.at : Math.min(g.at, K.dur - .001), { id: 'act', a: { vy: b.vy } }); const q = at(local(D.who)) || g.poi; if (q && g.swim < .4 && ![A.comb, A.sing, A.nap, A.kiss, A.foam, A.arch, A.dive, A.tug].includes(g.act)) { const a = Math.atan2(S(Math.atan2(q.x - t.pos.x, q.z - t.pos.z) - t.yaw), C(Math.atan2(q.x - t.pos.x, q.z - t.pos.z) - t.yaw)); if (Math.abs(a) < 1.7) an.add('gaze', 0, { a: { x: Math.max(-.45, Math.min(.45, -Math.atan2(q.y - t.pos.y, Math.hypot(q.x - t.pos.x, q.z - t.pos.z)))) * .8, y: Math.max(-1, Math.min(1, a)) * .8 } }); }
      if (V && V.dizzy > 0 && !name) an.add('dizzy', tm);
    });
    const mood = (g, cr, V) => { const n = ACTS[g.act][0], K = n && CLIPS.get(n); if (V && V.flash > .3) return 'neutral+shut'; if (K && K.feel) return feelAt(K.feel, K.loop ? g.at % K.dur : g.at) || 'happy'; if (cr.hp < 45) return 'sad'; return g.act === A.wave || g.m.mermaid.swim > .6 ? 'happy' : 'neutral'; };
    // ---- the song: who sings on one rock sings together
    let songT = 0, bar = -1; function sing(dt, eye) {
      let first = null, n = 0, d = 1e9; for (const [e, g] of view) if (g.act === A.sing && g.at > .4) { n++; if (g.near < d) { d = g.near; first = at(e); } } if (!first || d > 48) { songT = 0; bar = -1; return; } songT += dt; const beat = Math.floor(songT / BEAT); if (beat === bar) return; bar = beat; const line = TUNE[(beat >> 3) % TUNE.length], b = beat & 7; void eye;
      for (const [at0, tone, long] of line) if (at0 === b) { const f = 440 * 2 ** (tone / 12); sound.play('aah', { ...first, y: first.y + 1.4, f, d: long * BEAT * 1.25, vol: .8, far: 52, pitch: 1, gap: 0 }); if (n > 1) sound.play('aah', { ...first, y: first.y + 1.4, f: f * (tone === 0 || tone === 7 ? 1.26 : 1.189), d: long * BEAT * 1.25, vol: .42, far: 52, gap: 0 }); if (n > 2 && at0 === 0) sound.play('aah', { ...first, y: first.y + 1.4, f: 220, d: 4 * BEAT, vol: .4, far: 52, gap: 0 }); }
      for (const [e, g] of view) if (g.act === A.sing) { const p = at(e); for (let i = 0; i < 2; i++) P.add({ x: p.x + S(g.yaw) * .4 + R(-.2, .2), y: p.y + 1.05, z: p.z + C(g.yaw) * .4 + R(-.2, .2), vx: S(g.yaw) * .5 + R(-.4, .4), vy: R(.5, .9), vz: C(g.yaw) * .5 + R(-.4, .4), color: NOTE[Math.random() * 5 | 0], size: .19, size2: .13, life: 2.4, kind: 6, a: .95, sway: .5, fade: .5 }); }
    }
    // ---- treasures: turn slowly in the air, or bob on the water
    const loot = new Map(); ecs.onRemove('treasure', e => { const o = loot.get(e); if (o) { renderer.scene.remove(o); loot.delete(e); } });
    function treasures(dt, T) { for (const [e, t] of c.treasure) { const p = c.rpos.get(e); if (!p) continue; let o = loot.get(e); if (!o) { const it = items.byName.get(t.item), v = it && itemViews.held(it); o = new THREE.Group(); if (v) o.add(v); renderer.scene.add(o); loot.set(e, o); } o.position.set(p.x, p.y + .1, p.z); o.rotation.y = T * 2.2; lighting.lightColor(p.x, p.y + .5, p.z, L); L.r = Math.max(L.r, .7); L.g = Math.max(L.g, .7); L.b = Math.max(L.b, .7); tintObject(o, L); if (Math.random() < dt * 7) P.add({ x: p.x + R(-.25, .25), y: p.y + R(0, .4), z: p.z + R(-.25, .25), vy: .3, color: [0xffe08a, 0xffffff][Math.random() * 2 | 0], size: .08, size2: .01, life: .5, kind: 1 }); } }
    /** what she holds: in the right hand */
    function holds(g, name) { if (g.thing === name) return; g.thing = name; const m = g.m; if (m.item) m.hand.remove(m.item); m.item = null; const it = name && items.byName.get(name), v = it && itemViews.held(it); if (v) { m.item = v; m.hand.add(v); } }
    let made = 0, T = 0;
    return {
      view, surf,
      update(dt) {
        made = 0; T += dt; const eye = terrainRenderer.frozen || cam; treasures(dt, T); sing(dt, eye); const me = at(player);
        if (kissT > 0) { kissT -= dt; if (Math.random() < dt * 9 && c.view.get(player).cur < .8) { const y = c.view.get(player).yaw, a = y + R(-.6, .6); P.add({ x: cam.position.x - S(a) * 1.3, y: cam.position.y - .5, z: cam.position.z - C(a) * 1.3, vy: .9, color: AIR[Math.random() * 2 | 0], size: .08, size2: .14, life: 1.3, kind: 2, a: .7, sway: .4 }); } }
        for (const [e, D, r] of ecs.query('mermaid', 'rpos')) {
          const cr = c.critter.get(e); if (!cr) continue; const d = Math.hypot(r.x - eye.position.x, r.y - eye.position.y, r.z - eye.position.z); let g = view.get(e); if (!g) { if (d > VIEW || made) continue; made = 1; g = make(e, D, r); } else if (d > VIEW * 1.25) { drop(e); continue; }
          const m = g.m, t = c.transform.get(e), b = c.body.get(e), V = crit.of(e), k = V && V.freeze > 0 ? 0 : 1; if (!t || !b) continue; g.near = d; t.pos.x += (r.x - t.pos.x) * k; t.pos.y += (r.y - t.pos.y) * k; t.pos.z += (r.z - t.pos.z) * k; b.vx = r.vx * k; b.vz = r.vz * k; b.vy = r.vy; b.wet = true; b.ground = false; b.face = cr.yaw; g.yaw = cr.yaw; m.flash = V ? V.flash : 0; m.wetness = D.seat ? Math.max(.15, (m.wetness || 0) - dt * .05) : .6;
          if (D.n !== g.n || D.act !== g.act) { const first = g.n < 0; g.act = D.act; g.n = D.n; g.at = g.at0 = first && ACTS[D.act][1] ? 9 : 0; g.once = false; } else { g.at0 = g.at; g.at += dt * k; } const n = g.act, hit = s => s === 0 ? !g.once && g.at < .5 && (g.once = true) : g.at0 < s && g.at >= s, say = (x, o) => sound.play(x, { x: r.x, y: r.y + 1.4, z: r.z, vol: .7, pitch: m.voice, gap: 0, ...o });
          m.comb(n === A.comb && !D.thing); holds(g, D.thing); g.poi = me && d < 13 ? me : null; const top = D.seat ? null : surf(r);
          if ((n === A.giggle || n === A.taunt && Math.random() < dt * .7) && (n === A.taunt || hit(.05))) say('giggle', { vol: .6 }); if (n === A.kiss && hit(KISS_FROM)) { say('kiss', { vol: .9 }); say('bubble', { vol: .6 }); } if (n === A.kiss && g.at > KISS_FROM && g.at < 2 && Math.random() < dt * 24) { const y = cr.yaw; P.add({ x: r.x + S(y) * .36 + R(-.08, .08), y: r.y + 1.5, z: r.z + C(y) * .36 + R(-.08, .08), vx: R(-.3, .3), vy: R(.7, 1.3), vz: R(-.3, .3), color: AIR[Math.random() * 2 | 0], size: R(.05, .1), size2: .16, life: 1.4, kind: 2, a: .75, sway: .5 }); if (Math.random() < .12) P.add({ x: r.x + S(y) * .36, y: r.y + 1.7, z: r.z + C(y) * .36, vy: .7, color: 0xff7ab0, size: .13, size2: .1, life: 1.2, kind: 4, sway: .3, fade: .4 }); }
          if (n === A.kiss || g.kissed !== undefined) { const h = n === A.kiss && g.at < 2.3 ? local(D.who) : undefined, o = h ?? g.kissed, B = o !== undefined && c.body.get(o), q = o !== undefined && at(o); if (B && q) B.face = h !== undefined ? Math.atan2(r.x - q.x, r.z - q.z) : null; g.kissed = h; }
          if (n === A.splash && hit(SPLASH_AT - .12)) say('dodge', { pitch: .7, vol: .6 }); if (n === A.snatch && hit(SNATCH_AT)) { say('dodge', { vol: .8, pitch: 1.5 }); } if (n === A.gift && hit(GIFT_AT)) say('chime', { vol: .5 }); if (n === A.comb && d < 20 && Math.random() < dt * 1.2) P.add({ x: r.x + R(-.3, .3), y: r.y + R(.8, 1.5), z: r.z + R(-.3, .3), color: 0xffffff, size: .1, size2: .02, life: .4, kind: 1 }); if (n === A.nap && Math.random() < dt * .5) P.add({ x: r.x, y: r.y + .7, z: r.z, vy: .35, color: 0xffffff, size: .12, size2: .22, life: 1.8, kind: 5, a: .8, sway: .3, fade: .4 });
          if (n === A.wave && g.at0 === 0 && d < 14) events.emit('waved', e); m.size = 1; if (n === A.foam) { m.size = Math.max(.01, 1 - sm((g.at - .7) / .8)); if (hit(.1)) say('bubble', { vol: 1 }); if (Math.random() < dt * 70) P.add({ x: r.x + R(-.35, .35), y: r.y + R(0, 1.7), z: r.z + R(-.35, .35), vx: R(-.4, .4), vy: R(.5, 1.6), vz: R(-.4, .4), color: AIR[Math.random() * 2 | 0], size: R(.07, .16), size2: .24, life: R(.9, 1.7), kind: 2, a: .8, sway: .5 }); }
          // bubbles under water, drops in the air, rings where she breaks the surface
          const sp = Math.hypot(r.vx, r.vy, r.vz); if (d < 40) { if (top !== null && r.y + 1.7 < top && Math.random() < dt * (1 + sp * 1.4)) P.add({ x: r.x + R(-.3, .3), y: r.y + R(.6, 1.6), z: r.z + R(-.3, .3), vy: 1.1, color: 0xd8f6ff, size: .05, size2: .11, life: 1.3, sway: .3, kind: 2, a: .6 }); if (n === A.arch && Math.random() < dt * 60) P.add({ x: r.x + R(-.3, .3), y: r.y + R(.1, 1.4), z: r.z + R(-.3, .3), vx: r.vx * .3, vy: 0, vz: r.vz * .3, color: 0xbfe9ff, size: .07, life: .7, g: 10, floor: true }); if (top !== null && r.y + 1.75 > top && r.y < top && (g.ring = (g.ring || 0) - dt * (.6 + sp * .5)) < 0) { g.ring = 1; splashes.ring?.(r.x, top, r.z, .25, .9); if (sp > 2) splashes.drops(5, { x: r.x, y: top + .02, z: r.z, vx: r.vx * .3, vz: r.vz * .3, vy: 1.6, size: .07 }, { p: .2, v: .8 }); } if (D.seat && m.wetness > .3 && Math.random() < dt * 5) P.add({ x: r.x + R(-.3, .3), y: r.y + R(.2, 1), z: r.z + R(-.3, .3), color: 0xbfe9ff, size: .05, life: .7, g: 11, floor: true }); }
          const id = face(mood(g, cr, V)), E = c.expression.get(e); if (id) { if (E) { E.id = id; E.t = .5; } else c.expression.set(e, { id, t: .5 }); } else if (E) c.expression.delete(e);
        } void light;
      },
    };
  },
};
export default { systems: [mermaidView] };
