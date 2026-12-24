// Goblins (client): every goblin animal gets what a player has (transform, body, model), so the character system walks it, faces blink and
// smile, hair, skirts and chests swing. This file says which clip (client/anim) each of their acts is; there is no goblin animation, only animations goblins play.
// It adds speech bubbles with pictures and nine kinds of weapons (which burn, go out, get dropped).
// They also look at whoever is interesting, and bounce a little in everything. Views of the stash, the ball, dropped weapons and shots.
import { THREE } from '../../client/lib/three.js';
import { disposeCharacter, PX } from '../../client/render/models/character.js';
import { GNAMES, GESTURES } from '../../client/anim/clips/gestures.js';
import { sm, mix } from '../../client/anim/pose.js';
import { tintObject } from '../../client/render/lighting/Lighting.js';
import { goblinModel, SCALE } from './client/looks.js';
import { tool, arrow, pebble, meat, stash, campfire, ball } from './client/things.js';
import { bubble } from '../../client/render/models/bubble.js';
import { faceCode } from '../../client/render/models/face.js';
import { PLANS } from '../../shared/worldgen/goblincamp.js';
import { ACT, SPEAR, BOW, CLUB, TORCH, ROD, LEG, PAN, STOWED, LIT, WEAPONS, kind, actOf, gest, isFemale, SAY } from './shared.js';
const VIEW = 64, FIRE = [0xfbff86, 0xf9c22b, 0xfb6b1d, 0xe83b3b], G = Object.fromEntries(GNAMES.map((n, i) => [n, i])), S = Math.sin;
const HANDS = new Set(['whittle', 'fish', 'look', 'nod', 'taunt', 'sneeze', 'flinch', 'yawn', 'hum', 'bored', 'tap', 'shrug', 'kick', 'salute', 'joy', 'wave', 'hips', 'trip', 'shock'].map(n => G[n]));   // the weapon stays in the hand

const FEEL = { laugh: 'happy', joy: 'happy', spinaround: 'happy', clap: 'happy', taunt: 'happy', cartwheel: 'happy', wave: 'happy', drum: 'happy', hum: 'happy+shut', juggle: 'neutral', whittle: 'neutral', fish: 'neutral', headstand: 'neutral', pushup: 'neutral', wrestle: 'angry', flex: 'happy', salute: 'neutral', warm: 'happy+shut', bored: 'tired', tap: 'angry', shrug: 'surprised',
  yawn: [[0, 'tired'], [.45, 'tired+shut'], [1.9, 'tired']], stretch: [[.4, 'happy+shut'], [2.1, 'happy']], sneeze: [[0, 'surprised+shut'], [.92, 'neutral+shut'], [1.25, 'neutral']], trip: [[0, 'surprised'], [.4, 'neutral+shut'], [1.3, 'happy']] };
const goblinView = {
  name: 'goblinView', order: 67, deps: ['ecs', 'renderer', 'net', 'resources', 'sound', 'particles', 'arcs', 'player', 'system:character', 'system:critterView', 'terrainRenderer', 'system:lighting', 'system:elementsView', 'events'],
  create({ ecs, renderer, net, resources, sound, particles: P, player, 'system:character': character, 'system:critterView': crit, terrainRenderer, 'system:lighting': light, 'system:elementsView': elements, events }) {
    const c = ecs.c, opts = resources.appearance, face = faceCode(Object.fromEntries(opts.expressions.map((x, i) => [x.id, i]))), view = new Map(), cam = renderer.cam, V3 = new THREE.Vector3(), W3 = new THREE.Vector3(), string = new THREE.MeshBasicMaterial({ color: 0xf3e6cc });
    const flames = (x, y, z, k = 1, vx = 0, vz = 0) => { P.add({ x: x + (Math.random() - .5) * .12, y, z: z + (Math.random() - .5) * .12, vx: vx * .5, vz: vz * .5, vy: 1.3 + Math.random() * .8, color: FIRE[Math.random() * 4 | 0], size: .26 * k, size2: .05, life: .42, kind: 0, a: .95 }); if (Math.random() < .06) P.add({ x, y: y + .3, z, vy: 1.1, color: 0x5a4a5e, size: .14, size2: .45, life: 1.3, kind: 2, a: .35, lit: true }); };
    function drop(e) { const g = view.get(e); if (!g) return; view.delete(e); const m = c.model.get(e); if (m === g.m) { c.model.delete(e); c.transform.delete(e); c.body.delete(e); c.expression.delete(e); } g.bubble.dispose(); if (g.line) renderer.scene.remove(g.line, g.bob); if (g.m.baked) g.m.baked.tex.dispose(); disposeCharacter(g.m); }
    ecs.onRemove('goblin', drop); elements.own(e => c.loot.has(e));   // a burning weapon has its flames at the tip (show)
    function make(e, D, r) {
      const m = goblinModel(D.look, opts, renderer.scene), g = { m, act: 0, at: 0, key: -1, w: 0, bubble: bubble(renderer.scene, SAY), female: isFemale(D.look), size: SCALE * (.94 + (D.look >>> 8 & 15) / 15 * .12), fall: 0, chat: Math.random() * 9, ear: 2 + Math.random() * 5, lefty: (D.look >>> 5 & 7) === 0, poi: null, poiT: Math.random(), hx: 0, hy: 0, beat: 0, sweat: 0 };
      g.food = meat(); g.food.visible = false; m.hand.add(g.food); g.stone = pebble(); g.stone.visible = false; m.hand.add(g.stone); g.back = new THREE.Group(); g.back.position.set(0, -4 * PX, -3.4 * PX); g.back.rotation.set(0, 0, .6); m.attach.body.add(g.back); g.stones = [0, 1, 2].map(() => { const s = pebble(); s.visible = false; m.upper.add(s); return s; });
      const yaw = c.critter.get(e).yaw; c.transform.set(e, { pos: new THREE.Vector3(r.x, r.y, r.z), yaw }); c.body.set(e, { vx: 0, vy: 0, vz: 0, ground: true, wet: false, face: yaw }); m.goblin = g; c.model.set(e, m); view.set(e, g); return g;
    }
    /** the weapon in the hand, or on the back while the hands have something nicer to do */
    function arm(g, D) {
      const A = actOf(D.act), k = kind(D.weapon), busy = A.g !== undefined ? !HANDS.has(A.g) || (A.g === G.whittle && ![SPEAR, CLUB, 6].includes(k)) : [ACT.sit, ACT.eat, ACT.sleep, ACT.chat, ACT.dance].includes(A.a), away = (busy && !(k === LEG && A.a === ACT.eat)) || (D.weapon & STOWED) !== 0, lit = D.weapon & LIT, key = D.weapon & ~STOWED | (away ? 256 : 0);
      if (key === g.key) return; if (lit && !(g.w & LIT) && g.key >= 0) sound.play('fizz', { ...g.xyz, vol: .5, pitch: 1.4 }); g.key = key; g.w = D.weapon; g.away = away; if (g.tool) g.tool.removeFromParent(); g.tool = null; if (!k) return;
      g.tool = tool(D.weapon); if (away) { g.back.add(g.tool); g.tool.rotation.z = k === BOW ? 1.2 : 0; if (k !== BOW && k !== SPEAR) g.tool.position.y = -3 * PX; } else (k === BOW ? g.m.left : g.m.hand).add(g.tool);
    }
    const voice = (g, r, name = 'chatter', o = {}) => sound.play(name, { x: r.x, y: r.y + 1, z: r.z, f: g.female ? 420 : 250, pitch: .85 + Math.random() * .4, vol: .55, gap: 90, far: 18, ...o });
    net.on('goblin_fx', m => { for (const [e, n] of c.net) if (n.id === m.id && view.has(e)) { const g = view.get(e), p = tipOf(g) || g.xyz; P.burst(m.fx === 1 ? 10 : 8, { ...p, color: m.fx === 1 ? [0xffffff, 0xdfe6f5] : [0x2e222f, 0x5a4a5e, 0xfb6b1d], size: .16, size2: .5, life: .9, vy: 1.1, kind: 2, a: .5 }, { p: .12, v: .5 }); sound.play('fizz', { ...p, vol: .6 }); } });
    function tipOf(g) { if (!g.tool || g.tool.userData.tip === undefined && kind(g.w) !== SPEAR && kind(g.w) !== BOW) return null; const y = g.tool.userData.tip ?? (kind(g.w) === SPEAR ? 18 * PX : 0); g.tool.updateWorldMatrix(true, false); V3.set(0, y, 0).applyMatrix4(g.tool.matrixWorld); return { x: V3.x, y: V3.y, z: V3.z }; }

    // ---- what it does -> clips
    const GUARD = ['fists', 'spear', 'bow', 'club', 'torch', 'stick', 'stick', 'club', 'pan'], HELD = { [SPEAR]: 'hold.spear', [TORCH]: 'hold.torch' }, STILL = new Set(['headstand', 'pushup', 'cartwheel', 'trip']);
    const CLIP = { [ACT.eat]: 'eat', [ACT.sleep]: 'sleep', [ACT.pick]: 'pick.up', [ACT.throw]: 'throw', [ACT.draw]: 'bow.draw', [ACT.loose]: 'bow.loose', [ACT.take]: 'take', [ACT.alert]: 'alert', [ACT.dance]: 'dance.hop', [ACT.light]: 'light.up', [ACT.cast]: 'cast', [ACT.crank]: 'crank' };
    character.direct((e, m, t, b, dt, an) => {
      const g = m.goblin; if (!g) return; const cr = c.critter.get(e), D = c.goblin.get(e); if (!cr || !D) return; const V = crit.of(e), { sit, a, g: gi } = actOf(g.act), T = g.at, tm = m.time + g.chat, w = kind(D.weapon), held = g.away ? 0 : w, W = WEAPONS[w], name = gi !== undefined ? GNAMES[gi] : null, angry = cr.state === 6 || cr.state === 7, busy = a || name, run = sm((m.sp - 2) / 1.2), k5 = Math.min(1, dt * 5);
      m.size = g.size; if (m.sp > .4) an.add('goblin.trot', m.phase / 6.2832, { k: Math.min(1, m.sp / 2.5) * (1 - m.air) }); if (!busy && !angry) an.add('idle.weight', tm, { k: 1 - sm(m.sp / 2.2) });
      const look = a !== ACT.sleep && !STILL.has(name) && cr.state !== 8 ? 1 : 0; g.hy = mix(g.hy, look && g.poi ? g.poi.yaw : 0, k5); g.hx = mix(g.hx, look && g.poi ? g.poi.pitch : 0, k5); an.add('gaze', 0, { id: 'poi', a: { x: g.hx * .6, y: g.hy * .75, body: .26 } });   // eyes on whoever is near
      if (g.sit > .01) an.add('sit.ground', tm, { k: sm(g.sit) }); if (cr.state === 8) { an.add('knocked.out', Math.min(.899, g.fall = Math.min(.9, g.fall + dt))); m.busy = 0; return; }
      // a weapon in the hand is carried its own way: ready for a fight, or at ease
      if (!a && angry && !name) an.add('guard.' + GUARD[held], tm, { id: 'guard', a: { run } }); else if (held && held !== BOW && (!busy || held === SPEAR)) an.add(HELD[held] || 'hold.tool', tm, { id: 'guard', a: { tilt: held === CLUB || held === LEG ? .75 : .45 } });
      if (name) an.add(name, GESTURES[name].loop ? T : Math.min(T, GESTURES[name].dur - .001), { mirror: g.lefty && !w }); else if (a === ACT.chat) an.add(D.say ? 'talk' : 'listen', tm); else if (a === ACT.wind) an.add('wind.' + (held && held !== BOW && W.move || 'punch'), T, { a: { over: Math.min(.3, W.wind * .5) } });
      else if (a === ACT.stab || a === ACT.punch || a === ACT.whip) { const n = 'hit.' + (a === ACT.punch ? 'punch' : a === ACT.whip ? 'swing' : W.move || 'stab'); an.add(n, T); } else if (CLIP[a]) an.add(CLIP[a], T, { a: a === ACT.sleep ? { side: sm(S(tm * .13) * 6) } : undefined });
      if (V && V.dizzy > 0) an.add('dizzy', tm); if (c.burning.has(e)) an.add('on.fire', tm);
      g.pose = { w, held }; if (a === ACT.eat) crumbs(g, m, t, T, dt); g.aim = a === ACT.draw ? sm(T / .25) : a === ACT.loose ? 1 - sm((T - .22) / .18) : g.aim || 0; g.pull = a === ACT.cast ? sm((T - .36) / .1) : a === ACT.crank ? 1 : 0;
      g.food.visible = a === ACT.eat && !(held === LEG); g.food.rotation.x = 1.3; g.stone.visible = (a === ACT.pick && !w && T > .3) || (a === ACT.throw && T < .27);
      const jug = name === 'juggle'; g.stones.forEach((s, i) => { s.visible = jug && T > .3; if (!jug) return; const u = ((T * 1.43 + i / 3) % 1 + 1) % 1, side = Math.floor(T * 1.43 + i / 3) & 1 ? 1 : -1; s.position.set(mix(-.24, .24, u) * side, .32 + S(u * 3.1416) * .75, .34); s.rotation.set(T * 7 + i, T * 5, 0); });
      if ((g.ear -= dt) < 0) { g.ear = 1.5 + Math.random() * 5; const x = m.ears[Math.random() * 2 | 0]; for (const s of m.secondary) if (s.obj === x) s.v[2] += (Math.random() < .5 ? -1 : 1) * 7; }
    });
    function crumbs(g, m, t, T, dt) { const u = T % 1.5 / 1.5; if (sm(u * 4) * (1 - sm((u - .6) * 4)) > .85 && Math.random() < dt * 9) { m.P.head.getWorldPosition(W3); P.add({ x: W3.x + S(t.yaw) * .3, y: W3.y + .15, z: W3.z + Math.cos(t.yaw) * .3, vx: Math.random() - .5, vy: 1, vz: Math.random() - .5, color: 0xb5503a, size: .06, life: .5, g: 9, floor: true, lit: true }); } }
    /** after the joints have settled (order 73): the tool keeps its angle to the world, the fishing line, flames */
    function finish(dt) {
      for (const [e, g] of view) {
        const m = g.m, p = m.P, D = c.goblin.get(e), cr = c.critter.get(e), Q = g.pose; if (!D || !cr || !Q) continue; const r = g.xyz;
        if (g.tool && !g.away) { if (Q.w !== BOW) { const q = m.anim.pose, to = q.pointK > 0 ? mix(.12, q.point, q.pointK) : .12; g.tilt = mix(g.tilt ?? to, to, Math.min(1, dt * 26)); g.tool.rotation.x = -(p.armR.rotation.x + p.armR.lower.rotation.x + m.upper.rotation.x + m.hips.rotation.x) + g.tilt; g.tool.rotation.z = -p.armR.rotation.z * .8; } else { const k = sm(g.aim || 0); g.tool.rotation.y = mix(Math.PI / 2, 0, k); g.tool.userData.draw(m.anim.pose.pull); if (g.act !== ACT.draw && g.act !== ACT.loose) g.aim = Math.max(0, (g.aim || 0) - dt * 6); } }
        if ((D.weapon & LIT) && g.tool && g.near < 50) { const q = tipOf(g); if (q) { if (Math.random() < dt * (g.near < 24 ? 46 : 18)) flames(q.x, q.y, q.z, kind(D.weapon) === TORCH ? 1.1 : 1, r.vx, r.vz); const f = 1 + .15 * S(m.time * 17); light.addSource(q.x, q.y + .2, q.z, [14 * f, 9 * f, 3 * f]); } }
        const A = actOf(g.act), out = A.g === G.fish || (A.a === ACT.cast && g.at > .36) || A.a === ACT.crank; if (!(kind(D.weapon) === ROD && g.tool && !g.away && out)) { if (g.line) g.line.visible = g.bob.visible = false; continue; }
        if (!g.line) { g.line = new THREE.Mesh(new THREE.BoxGeometry(.01, .01, 1), string); g.line.userData.noTint = true; g.bob = new THREE.Mesh(new THREE.BoxGeometry(.12, .12, .12), new THREE.MeshLambertMaterial({ color: 0xe83b3b })); renderer.scene.add(g.line, g.bob); }
        g.tool.updateWorldMatrix(true, true); g.tool.userData.end.getWorldPosition(V3); let x, y, z; if (A.g === G.fish) { const d = Math.min(1, g.at / 1.1) * 2.6, dip = S(m.time * .9) > .985 ? .2 : 0; x = r.x + S(cr.yaw) * (1.3 + d); z = r.z + Math.cos(cr.yaw) * (1.3 + d); y = r.y - .35 + S(m.time * 2.3) * .03 - dip; g.tool.userData.bend(dip * 3 + .15); } else { const o = nearestPlayer(r), k = A.a === ACT.cast ? sm((g.at - .36) / .12) : 1; x = mix(V3.x, o ? o.x : V3.x, k); y = mix(V3.y, o ? o.y + 1 : V3.y, k); z = mix(V3.z, o ? o.z : V3.z, k); g.tool.userData.bend(A.a === ACT.crank ? 1 : .2); }
        W3.set(x, y, z); g.bob.position.copy(W3); g.line.visible = g.bob.visible = true; g.line.scale.z = V3.distanceTo(W3); g.line.position.copy(V3).add(W3).multiplyScalar(.5); g.line.lookAt(W3);
      }
    }
    function nearestPlayer(r) { let b = null, bd = 14; for (const [e, t] of c.transform) { if (e !== player && !c.player.has(e)) continue; const d = Math.hypot(t.pos.x - r.x, t.pos.z - r.z); if (d < bd) { bd = d; b = t.pos; } } return b; }
    /** what a goblin feels: what happens to it, what it does, what it says */
    function mood(g, D, cr, V, A, say, gn, e) {
      if (g.act === ACT.sleep) return 'neutral'; if (cr.state === 8) return 'neutral+shut'; if (V && V.flash > .3) return 'neutral+shut'; if (V && V.zap > 0 || gn === 'shock' || c.burning.has(e)) return 'surprised'; if (V && V.dizzy > 0) return 'tired'; if (gn === 'flinch' || g.act === ACT.alert || say === 'skull' || say === 'what') return 'surprised';
      if (say === 'tear' || gn === 'cry' || gn === 'cower') return 'sad'; if (FEEL[gn]) return typeof FEEL[gn] === 'string' ? FEEL[gn] : FEEL[gn].reduce((f, x) => g.at >= x[0] ? x[1] : f, 'neutral'); if (A.a === ACT.draw) return 'neutral+wink'; if ([ACT.stab, ACT.punch, ACT.whip, ACT.throw, ACT.wind].includes(A.a)) return 'angry';
      if (cr.state === 6 || cr.state === 7) return 'angry'; if (A.a === ACT.dance || say === 'laugh') return 'happy'; if (A.a === ACT.eat) return 'happy'; if (A.a === ACT.light || A.a === ACT.cast || A.a === ACT.crank) return 'neutral'; if (say === 'angry') return 'angry'; if (A.a === ACT.chat && D.say) return 'happy'; return say ? 'happy' : 'neutral';
    }
    /** somebody or something worth a look: players first, then whoever talks, then animals */
    function interest(e, g, r, yaw) {
      let best = null, bs = 1e9; const see = (x, y, z, w) => { const d = Math.hypot(x - r.x, z - r.z); if (d < .4 || d > 11) return; let a = Math.atan2(x - r.x, z - r.z) - yaw; a = Math.atan2(S(a), Math.cos(a)); if (Math.abs(a) > 1.5) return; const s = d * .35 + Math.abs(a) * 1.5 + w; if (s < bs) { bs = s; best = { yaw: Math.max(-1.05, Math.min(1.05, a)), pitch: Math.max(-.5, Math.min(.5, -Math.atan2(y - r.y - 1.15, d))) }; } };
      const q = nearestPlayer(r); if (q) see(q.x, q.y + 1.5, q.z, 0); for (const [o, h] of view) if (o !== e && h.xyz) see(h.xyz.x, h.xyz.y + 1.1, h.xyz.z, c.goblin.get(o)?.say ? .5 : 2.5); if (!best) for (const [o, x] of c.rpos) if (c.critter.has(o) && !view.has(o)) see(x.x, x.y + .4, x.z, 3); return Math.random() < .25 ? null : best;
    }
    // ---- the stash, the ball, dropped weapons, shots
    const things = new Map(), LC = new THREE.Color(), MAKE = { goblin_arrow: arrow, pebble, goblin_ball: ball, goblin_loot: null, goblin_stash: null };
    ecs.onRemove('prefab', e => { const o = things.get(e); if (o) { renderer.scene.remove(o.o); o.o.traverse(q => q.geometry && q.geometry.dispose()); things.delete(e); } });
    const camp = st => { const g = new THREE.Group(), rack = stash(st.items), f = campfire(); rack.rotation.y = .4; const F = PLANS[st.plan || 0].fire; f.position.set(F[0], 0, F[1]); g.userData.fire = F; g.add(rack, f); g.userData.turn = f.userData.turn; return g; };
    /** the camp's fire: flames, sparks, smoke and light */
    function burn(q, r, dt, t) {
      const x = r.x + q.userData.fire[0], y = r.y, z = r.z + q.userData.fire[1], d = Math.hypot(x - cam.position.x, z - cam.position.z); q.userData.turn.rotation.x += dt * .7; if (d > 60) return; const fl = 1 + .12 * S(t * 13) + .08 * S(t * 7.3); light.addSource(x, y + .9, z, [15 * fl, 9 * fl, 3 * fl]);
      for (let n = dt * (d < 30 ? 34 : 12); n > 0; n--) { if (Math.random() > n) break; const h = Math.random(); P.add({ x: x + (Math.random() - .5) * .75, y: y + .25 + h * .2, z: z + (Math.random() - .5) * .75, vy: 1.3 + Math.random() * 1.1, color: FIRE[Math.random() * 4 | 0], size: .34, size2: .06, life: .62, kind: 0, a: .95 }); }
      if (Math.random() < dt * 5) P.add({ x, y: y + 1.5, z, vy: 1, vx: .15, color: 0x7f708a, size: .3, size2: 1, life: 2.6, kind: 2, a: .3, lit: true }); if (Math.random() < dt * 4) P.add({ x, y: y + .8, z, vx: Math.random() - .5, vz: Math.random() - .5, vy: 2.4, color: 0xfbff86, size: .08, size2: .03, life: 1.2, kind: 1, sway: .5 });
    }
    function show(dt, lighting) {
      for (const [e, pf] of c.prefab) {
        if (!(pf.name in MAKE)) continue; const r = c.rpos.get(e); if (!r) continue; let o = things.get(e); const st = c.stash.get(e), lo = c.loot.get(e), hot = lo && c.burning.has(e), key = st ? st.items.join() : lo ? lo.k | (hot ? LIT : 0) : 1; if ((pf.name === 'goblin_stash' && !st) || (pf.name === 'goblin_loot' && !lo)) continue;
        if (!o || o.key !== key) { if (o) renderer.scene.remove(o.o); const q = st ? camp(st) : lo ? tool(key) : MAKE[pf.name](); renderer.scene.add(q); things.set(e, o = { o: q, key, t: 0, spin: o ? o.spin : Math.random() * 6, q: new THREE.Quaternion(), px: r.x, pz: r.z, vy: 0 }); } o.t += dt; const q = o.o; q.position.set(r.x, r.y, r.z);
        if (st) burn(q, r, dt, o.t); else if (lo) { const fly = Math.abs(r.vy) > .6; if (fly) o.spin += dt * 11; q.rotation.set(Math.PI / 2, 0, o.spin); q.position.y += .04; if (hot) { const d = (q.userData.tip ?? .9), x = r.x - S(o.spin) * d * (fly ? 0 : 1), z = r.z + Math.cos(o.spin) * d * (fly ? 0 : 1); if (Math.random() < dt * 40) flames(x, r.y + .1, z); light.addSource(x, r.y + .5, z, [12, 7, 2]); } }
        else if (pf.name === 'goblin_ball') { const dx = r.x - o.px, dz = r.z - o.pz, d = Math.hypot(dx, dz); if (d > 1e-4 && d < 3) { W3.set(dz / d, 0, -dx / d); q.quaternion.premultiply(o.q.setFromAxisAngle(W3, d / .2)); } o.px = r.x; o.pz = r.z; if (o.vy < -2.5 && r.vy > -.5) { P.burst(5, { x: r.x, y: r.y - .15, z: r.z, color: 0xb8a890, size: .14, size2: .3, life: .35, kind: 2, a: .4, lit: true }, { p: .1, v: 1 }); sound.play('thud', { x: r.x, y: r.y, z: r.z, vol: .35, pitch: 1.9, gap: 80 }); o.sq = 1; } o.vy = r.vy; o.sq = Math.max(0, (o.sq || 0) - dt * 5); const s = S(o.sq * 3.1416) * .25; q.scale.set(1 + s, 1 - s, 1 + s); }
        else if (pf.name === 'pebble') { o.spin += dt * 14 * Math.min(1, Math.hypot(r.vx, r.vy, r.vz)); q.rotation.set(o.spin, o.spin * .7, 0); } else if (!c.stuck.has(e) && (r.vx || r.vy || r.vz)) q.lookAt(r.x + r.vx, r.y + r.vy, r.z + r.vz); tintObject(q, lighting.lightColor(r.x, r.y + .5, r.z, LC));
      }
    }
    // what a gesture sounds like and throws about: [time, function]
    const near = (g, r, t0, dt) => g.at >= t0 && g.at - dt < t0;
    function props(e, g, r, gi, dt, D) {
      const n = GNAMES[gi], T = g.at, yaw = c.critter.get(e).yaw, fx = S(yaw), fz = Math.cos(yaw), y = r.y + 1.05; if (g.near > 26) return;
      if (n === 'drum') { const k = Math.floor(T * 9.6 / 3.1416); if (k !== g.beat) { g.beat = k; sound.play('drum', { x: r.x, y: r.y, z: r.z, vol: k & 1 ? .4 : .75, pitch: k & 1 ? 1.25 : 1, gap: 0, far: 26 }); if (k % 4 === 0) note(r); } }
      else if (n === 'clap') { const k = Math.floor((T * 15 - 1.57) / 6.2832); if (k !== g.beat) { g.beat = k; sound.play('clapp', { x: r.x, y: r.y, z: r.z, vol: .4, gap: 30 }); } } else if (n === 'hum') { if (Math.random() < dt * .8) note(r); }
      else if (n === 'sneeze' && near(g, r, .95, dt)) { voice(g, r, 'sneeze', { vol: .8, gap: 0 }); P.burst(12, { x: r.x + fx * .45, y, z: r.z + fz * .45, vx: fx * 4, vz: fz * 4, vy: .4, color: [0xffffff, 0xdff5c8, 0xbfe9ff], size: .06, life: .5, g: 6 }, { p: .05, v: 1.3 }); for (const s of g.m.secondary) if (g.m.ears.includes(s.obj)) s.v[0] -= 9; }
      else if (n === 'laugh' && near(g, r, .1, dt)) voice(g, r, 'giggle'); else if (n === 'cry') { if (Math.random() < dt * 9) { const s = Math.random() < .5 ? -1 : 1; P.add({ x: r.x + fx * .25 + fz * .15 * s, y: y + .1, z: r.z + fz * .25 - fx * .15 * s, vx: fz * s * .9, vz: -fx * s * .9, vy: 1.3, color: 0x8fd3ff, size: .07, life: .7, g: 8, floor: true }); } }
      else if (n === 'trip' && near(g, r, .28, dt)) { sound.play('thud', { x: r.x, y: r.y, z: r.z, vol: .7, gap: 0 }); P.burst(12, { x: r.x + fx * .6, y: r.y + .1, z: r.z + fz * .6, color: [0xe8e0d0, 0xb8a890], size: .2, size2: .5, life: .6, kind: 2, a: .45, lit: true }, { p: .3, v: 1.8 }); if (V_(e)) V_(e).dizzy = 0; voice(g, r, 'giggle', { pitch: .6 }); } else if (n === 'kick' && near(g, r, .5, dt)) P.burst(4, { x: r.x + fx * .4, y: r.y + .08, z: r.z + fz * .4, vx: fx * 4, vz: fz * 4, vy: 1.6, color: 0xb8a890, size: .09, life: .5, g: 12, lit: true }, { p: .05, v: .7 });
      else if (n === 'dust') { if (Math.random() < dt * 11) P.add({ x: r.x + (Math.random() - .5) * .4, y: r.y + .4 + Math.random() * .4, z: r.z + (Math.random() - .5) * .4, color: 0xd8c8b0, size: .12, size2: .3, life: .6, kind: 2, a: .35, lit: true }); } else if (n === 'whittle') { if (Math.random() < dt * 6) P.add({ x: r.x + fx * .4, y: r.y + .55, z: r.z + fz * .4, vx: (Math.random() - .5) * 2, vy: 1.2, vz: (Math.random() - .5) * 2, color: 0xe0c8a0, size: .06, life: .6, g: 8, spin: 6, floor: true, lit: true }); }
      else if (n === 'cartwheel' && near(g, r, .15, dt)) sound.play('swing', { x: r.x, y: r.y, z: r.z, pitch: 1.2, vol: .5 }); else if (n === 'yawn' && near(g, r, .5, dt)) voice(g, r, 'meow', { pitch: .32, vol: .35 }); void D;
      if (n === 'fish') { const x = r.x + fx * 3.9, z = r.z + fz * 3.9; if (Math.random() < dt * .7) P.add({ x, y: r.y - .2, z, color: 0xffffff, size: .08, size2: .02, life: .5, vy: .6, a: .7 }); if (near(g, r, 1, dt)) sound.play('drip', { x, y: r.y, z }); }
    }
    const V_ = e => crit.of(e), note = r => P.add({ x: r.x + (Math.random() - .5) * .5, y: r.y + 1.7, z: r.z + (Math.random() - .5) * .5, vx: .15, vy: .7, color: [0xa884f3, 0xff8fb8, 0x8ff8e2, 0xf9c22b][Math.random() * 4 | 0], size: .16, size2: .1, life: 1.5, sway: .5, kind: 6, a: 1, fade: .5 });
    let made = 0;
    return {
      show, view, make: goblinModel, finish,
      update(dt) {
        made = 0; const eye = terrainRenderer.frozen || cam;
        for (const [e, D, r] of ecs.query('goblin', 'rpos')) {
          const cr = c.critter.get(e); if (!cr) continue; const d = Math.hypot(r.x - eye.position.x, r.y - eye.position.y, r.z - eye.position.z); let g = view.get(e);
          if (!g) { if (d > VIEW || made) continue; made = 1; g = make(e, D, r); } else if (d > VIEW * 1.25) { drop(e); continue; } g.xyz = r; g.near = d;
          const m = g.m, t = c.transform.get(e), b = c.body.get(e), V = crit.of(e); arm(g, D); if (!t || !b) continue;
          const k = V && V.freeze > 0 ? 0 : 1; t.pos.x += (r.x - t.pos.x) * k; t.pos.y += (r.y - t.pos.y) * k; t.pos.z += (r.z - t.pos.z) * k; const run = cr.state === 7 || cr.state === 8 ? 0 : 1; b.vx = r.vx * run * k; b.vz = r.vz * run * k; b.vy = r.vy; b.ground = Math.abs(r.vy) < 1.5; b.face = cr.yaw; m.flash = V ? V.flash : 0;
          if (D.act !== g.act) { const o = actOf(g.act), n = actOf(D.act); { const low = x => x.sit || [ACT.sit, ACT.eat, ACT.sleep].includes(x.a); if (low(o) && !low(n)) { m.lt = .1; m.ll = o.a === ACT.sleep ? 1.9 : 1.4; } } g.act = D.act; g.at = 0; g.beat = 0;   // (up from the ground: the knees push it up)
            if (GNAMES[n.g] === 'wave' && g.near < 12) events.emit('waved', e); const X = { x: r.x, y: r.y, z: r.z }; if ([ACT.throw, ACT.stab, ACT.punch, ACT.whip, ACT.cast].includes(n.a)) sound.play('swing', { ...X, pitch: n.a === ACT.stab && WEAPONS[kind(D.weapon)].move === 'smash' ? .75 : 1.35, vol: .6 }); if (n.a === ACT.loose) sound.play('swing', { ...X, pitch: 2, vol: .7 }); if (n.a === ACT.stab && WEAPONS[kind(D.weapon)].move === 'smash' && V) setTimeout(() => { P.burst(10, { x: r.x + S(cr.yaw), y: r.y + .1, z: r.z + Math.cos(cr.yaw), color: [0xe8e0d0, 0xb8a890], size: .2, size2: .5, life: .45, kind: 2, a: .4, lit: true }, { p: .2, v: 2 }); sound.play(kind(D.weapon) === PAN ? 'clang' : 'thud', { ...X, vol: .6, gap: 0 }); }, 90); if (n.a === ACT.pick) P.burst(4, { x: r.x + S(cr.yaw) * .4, y: r.y + .1, z: r.z + Math.cos(cr.yaw) * .4, color: 0xb8a890, size: .1, size2: .05, life: .4, g: 8, lit: true }, { p: .1, v: 1.4, vy: 1 }); } else g.at += dt * k;
          const A = actOf(g.act), sit = A.sit || A.a === ACT.sit || A.a === ACT.eat ? 1 : 0; g.sit = Math.max(0, Math.min(1, (g.sit || 0) + (sit ? dt : -dt) * 3.5)); if (g.act === ACT.sleep) { m.asleep = .1; if (d < 14 && Math.floor(m.time / 3.7) !== g.sn) { g.sn = Math.floor(m.time / 3.7); voice(g, r, 'snore', { vol: .35 }); } } if (A.g !== undefined) props(e, g, r, A.g, dt, D);
          if ((g.poiT -= dt) < 0) { g.poiT = .5 + Math.random() * 1.4; g.poi = m.lookAt = A.a === ACT.chat || cr.state === 6 || cr.state === 7 || m.sp > 2.5 ? null : interest(e, g, r, cr.yaw); }
          if (cr.state === 6 && m.sp > 3 && d < 24 && (g.sweat -= dt) < 0) { g.sweat = .5 + Math.random(); P.add({ x: r.x, y: r.y + 1.3, z: r.z, vx: -S(cr.yaw), vy: 1.4, vz: -Math.cos(cr.yaw), color: 0xbfe9ff, size: .07, life: .5, g: 8 }); }
          // faces: what it says and does
          const say = SAY[D.say], gn = A.g !== undefined ? GNAMES[A.g] : '', ex = mood(g, D, cr, V, A, say, gn, e), id = face(ex); const E = c.expression.get(e); if (id) { if (E) { E.id = id; E.t = .5; } else c.expression.set(e, { id, t: .5 }); } else if (E) c.expression.delete(e);
          if (D.say && D.say !== g.said && SAY[D.say] === 'horn') sound.play('horn', { x: r.x, y: r.y + 1, z: r.z, far: 90, gap: 0 }); else if (D.say && D.say !== g.said && d < 18) voice(g, r); g.said = D.say; const h = g.act === ACT.sleep ? .8 : gn === 'pushup' ? 1 : (g.sit > .5 ? 1.2 : 1.62) * g.size / SCALE; g.bubble.update(d < 30 ? D.say : 0, r.x, r.y + h, r.z, dt, m.time); if (cr.state === 8) g.bubble.sprite.visible = false;
        }
      },
    };
  },
};
const goblinThings = { name: 'goblinThings', order: 73, deps: ['system:goblinView', 'lighting'], create({ 'system:goblinView': v, lighting }) { return { update(dt) { v.finish(dt); v.show(dt, lighting); } }; } };
export default { systems: [goblinView, goblinThings] };
