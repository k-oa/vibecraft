// Trolls (client): which clip (client/anim) each of their acts is, and what is heard and seen of it. A troll wears the same clips as everybody else (client/model.js describes its body);
// heavy blows are clips too (`big.*`), and it can wave and dance like a player. Ears, tail and what grows on it lag behind by themselves. ride.js climbs on the finished body.
import { THREE } from '../../client/lib/three.js';
import { buildTroll, boulder, ahead, U } from './client/model.js';
import { bubble } from '../../client/render/models/bubble.js';
import { Feel, Mark, faceCode } from '../../client/render/models/face.js';
import { Animator } from '../../client/anim/index.js';
import ride from './client/ride.js';
import { ACT, DUR, HIT, MOOD, TEMPER, TSAY, ROCK } from './shared.js';
const S = Math.sin, C = Math.cos, mix = (a, b, k) => a + (b - a) * k, sm = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }, up = (t, a, b) => sm((t - a) / (b - a)), hump = (t, a, b, c, d) => up(t, a, b) * (1 - up(t, c, d)), wrap = a => Math.atan2(S(a), C(a)), R = (a, b) => a + Math.random() * (b - a);
/** acts whose clip has another name (the rest: big.<name>) */
const CLIP = { dance: 'dance.stomp' }, TAU = 6.2832;
import { CLIPS } from '../../client/anim/index.js';
const NAMES = Object.keys(ACT), MOUTH = new Set(['roar', 'eat', 'chew']);
/** what it feels while it does something (rows of appearance.json expressions, the same as people's) */
const FEEL = { roar: 'angry', stomp: 'angry', smash: 'angry', sweep: 'angry', shake: 'angry', swat: 'angry', grab: 'angry', throw: 'angry', eat: 'happy', chew: 'happy', toss: 'happy', ouch: 'neutral+shut', dance: 'happy', wave: 'happy', happy: 'happy', belly: 'sad', puzzled: 'surprised', sniff: 'neutral', pick: 'neutral', yawn: 'tired', scratch: 'happy', wake: 'surprised' };

const trollView = {
  name: 'trollView', order: 67.5, deps: ['ecs', 'net', 'renderer', 'lighting', 'sound', 'particles', 'events', 'player', 'physics', 'arcs', 'system:critterView', 'system:lighting', 'terrainRenderer', 'resources', 'system:effects'],
  create({ resources, ecs, net, renderer, lighting, sound, particles: P, events, player, physics, arcs, 'system:critterView': crit, 'system:lighting': light, terrainRenderer, 'system:effects': effects }) {
    const c = ecs.c, view = new Map(), cam = renderer.cam, L = new THREE.Color(), W = new THREE.Vector3(), fr = new THREE.Frustum(), FM = new THREE.Matrix4(), sph = new THREE.Sphere(), flying = [], chunks = [];
    /** pieces of a broken one */
    function pieces(dt) { for (let i = chunks.length; i--;) { const q = chunks[i]; q.t += dt; q.vy -= 18 * dt; const y = q.y + q.vy * dt; if (physics.pointSolid(q.x, y - q.r, q.z)) { if (q.vy < -3) { sound.play('thud', { x: q.x, y: q.y, z: q.z, vol: .4, gap: 60 }); effects.show('dust', { x: q.x, y: q.y - q.r, z: q.z }); } q.vy *= -.28; q.vx *= .6; q.vz *= .6; q.w *= .55; } else q.y = y; q.x += q.vx * dt; q.z += q.vz * dt; q.g.position.set(q.x, q.y, q.z); q.g.rotation.x += q.w * dt; q.g.rotation.z += q.w * .6 * dt; const o = q.t - q.life; if (o > 0) q.g.position.y -= o * .5; if (o > .8) { renderer.scene.remove(q.g); q.g.userData.free(); chunks.splice(i, 1); } renderer.bump(); } }
    // boulders fly here just as on the server
    net.on('troll_rock', m => { const g = boulder(m.look), r = { ...m, t: 0, g }; g.position.set(r.x, r.y, r.z); renderer.scene.add(g); flying.push(r); sound.play('swing', { x: r.x, y: r.y, z: r.z, pitch: .4, vol: 1.3, gap: 0, far: 50 }); });
    function rocks(dt) { for (let i = flying.length; i--;) { const r = flying[i], p = r.g.position; r.t += dt; r.vy -= ROCK.g * dt; r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt; p.set(r.x, r.y, r.z); r.g.rotation.x += dt * 5; r.g.rotation.z += dt * 2; if (Math.random() < dt * 40) P.add({ ...{ x: r.x, y: r.y, z: r.z }, color: 0xb8a890, size: .3, size2: .6, life: .5, kind: 2, a: .4, lit: true }); let hit = r.t > 6 || physics.pointSolid(r.x, r.y, r.z); if (!hit) for (const [e, t] of c.transform) if (c.model.has(e) && c.avatar?.has(e) && Math.hypot(t.pos.x - r.x, t.pos.y + .9 - r.y, t.pos.z - r.z) < 1.2) hit = true; if (hit) { effects.show('boulder', r); renderer.scene.remove(r.g); r.g.userData.free(); flying.splice(i, 1); } renderer.bump(); } }
    ecs.onRemove('troll', e => { const v = view.get(e); if (v) { v.gone = true; v.say.dispose(); v.b.dispose(); view.delete(e); } });
    const at = (v, name, x, y, z) => { W.set(x * U, y * U, z * U).applyMatrix4(v.b.J[name].matrixWorld); return { x: W.x, y: W.y, z: W.z }; }, near = p => Math.hypot(p.x - cam.position.x, p.y - cam.position.y, p.z - cam.position.z);
    const quake = effects.quake;   // (what it stamps, throws and breaks looks like: effects.json)
    const voice = (v, name, o = {}) => sound.play(name, { ...at(v, 'head', 0, 0, 8), pitch: (v.b.size > 1 ? .9 : 1.02) * (o.p || 1), far: 60, gap: 60, ...o });
    function cues(v, a, t0, t, r) {
      const on = x => t0 < x && t >= x, name = NAMES[a], hit = HIT[a];
      if (name === 'roar' && on(.55)) { voice(v, 'trollroar'); quake(r, .7); v.breath = 1; } if (name === 'roar' && t > .55 && t < 1.7 && Math.random() < .6) { const p = at(v, 'jaw', 0, 1, 8); P.add({ ...p, vx: S(v.yaw) * R(4, 7) + R(-1, 1), vy: R(-.5, 1), vz: C(v.yaw) * R(4, 7) + R(-1, 1), color: 0xffffff, size: .1, size2: .5, life: .5, kind: 2, a: .35, drag: 2 }); }
      if (name === 'stomp') { if (on(.1)) voice(v, 'trollhum', { p: 1.2 }); if (on(hit)) { effects.show('stomp', at(v, 'legL2', 0, -4.6, 2)); effects.show('shockwave', r); } }
      if (name === 'smash') { if (on(.15)) voice(v, 'trollhum', { p: 1.35 }); if (on(.84)) sound.play('swing', { ...r, pitch: .45, vol: 1.3, gap: 0, far: 40 }); if (on(hit)) { const p = { x: r.x + S(v.yaw) * 3.1, y: r.y + .1, z: r.z + C(v.yaw) * 3.1 }; effects.show('club', p, { tint: v.b.chips }); } }
      if (name === 'sweep') { if (on(.1)) voice(v, 'trollhum', { p: 1.25 }); if (on(hit - .1)) sound.play('swing', { ...r, pitch: .4, vol: 1.4, gap: 0, far: 40 }); if (t > hit - .15 && t < hit + .2) { const p = at(v, 'club', 0, 0, 14); P.add({ ...p, color: 0xffffff, size: .5, size2: .1, life: .22, a: .5, kind: 0 }); P.add({ x: p.x, y: r.y + .1, z: p.z, vy: 1, color: 0xd8ccb8, size: .2, size2: .7, life: .5, kind: 2, a: .5, lit: true }); } }
      if (name === 'shake') { if (on(.05)) voice(v, 'trollhum', { p: 1.4 }); if (t > .7 && t < 2.6) { if (Math.random() < .5) { const p = at(v, 'trunk', R(-6, 6), R(6, 15), R(-5, 4)); P.add({ ...p, vx: R(-4, 4), vy: R(1, 4), vz: R(-4, 4), color: v.b.top[Math.random() * v.b.top.length | 0], size: .14, size2: .1, life: 1, g: 9, spin: R(-5, 5), lit: true }); } if (Math.floor(t * 4.8) !== Math.floor(t0 * 4.8)) sound.play('slide', { ...r, pitch: .4, vol: 1.6, gap: 0 }); } }
      if (name === 'swat') { if (on(.05)) voice(v, 'trollhum', { p: 1.5 }); if (on(hit)) { effects.show('swat', at(v, 'armL3', 0, -3, 1), { tint: v.b.top }); } }
      if (name === 'wake') { if (on(.1) || on(.7)) sound.play('stonecrack', { ...r, far: 60, gap: 0 }); if (on(1.1)) voice(v, 'trollhum'); if (t > .1 && t < 1.8) for (let i = 0; i < 2; i++) { const p = at(v, 'trunk', R(-7, 7), R(-6, 16), R(-5, 5)); P.add({ ...p, vx: R(-2, 2), vy: R(.5, 3), vz: R(-2, 2), color: [0x8d94a1, 0x666c7a, 0xaab0ba][Math.random() * 3 | 0], size: R(.1, .26), size2: .1, life: 1.1, g: 13, floor: true, bounce: .3, spin: R(-6, 6), lit: true }); } }
      if (name === 'grab') { if (on(.05)) voice(v, 'trollhum', { p: 1.3 }); if (on(hit - .1)) sound.play('swing', { ...r, pitch: .5, vol: 1.3, gap: 0, far: 40 }); if (on(hit)) { const p = at(v, 'armL3', 0, -4, 1); effects.show('dust', { ...p, y: r.y + .1 }); } }
      if (name === 'eat') { if (on(.9) || on(1.4)) voice(v, 'pant', { p: .7 }); if (on(2.3)) voice(v, 'trollroar', { p: 1.25, vol: .8 }); if (t > 1 && t < 3.3 && Math.random() < .2) drool(v); if (on(hit + .02)) { sound.play('thud', { ...at(v, 'head', 0, 0, 8), pitch: .6, gap: 0, far: 40 }); quake(r, .4); } }
      if (name === 'chew') { if (t < 1.8 && Math.floor(t * 1.75) !== Math.floor(t0 * 1.75)) sound.play('dig', { ...at(v, 'head', 0, 0, 8), mat: 'gravel', pitch: .6, vol: .9, gap: 0 }); if (on(1.95)) voice(v, 'trollhum', { p: .7 }); if (on(hit)) { voice(v, 'trollroar', { p: .8, vol: .9 }); quake(r, .3); for (let i = 0; i < 12; i++) { const p = at(v, 'jaw', 0, 1, 7); P.add({ ...p, vx: S(v.yaw) * R(2, 5) + R(-.6, .6), vy: R(.4, 2), vz: C(v.yaw) * R(2, 5) + R(-.6, .6), color: i < 4 ? 0xb7d56a : 0xf3e6cc, size: i < 4 ? .3 : .1, size2: i < 4 ? .8 : .08, life: .9, g: i < 4 ? 0 : 12, kind: i < 4 ? 2 : 0, a: i < 4 ? .5 : 1, floor: true, bounce: .3 }); } } }
      if (name === 'toss') { if (on(.1)) voice(v, 'trollhum', { p: 1.3 }); if (on(hit)) { sound.play('swing', { ...r, pitch: .45, vol: 1.4, gap: 0, far: 40 }); voice(v, 'trollhum', { p: 1.8 }); } }
      if (name === 'throw') { if (on(.4)) { const p = at(v, 'armL3', 0, -7, 1); effects.show('rip', { ...p, y: r.y + .1 }); } if (on(1.05)) voice(v, 'trollhum', { p: 1.35 }); }
      if (name === 'topple') { if (on(.05)) voice(v, 'trollroar', { p: 1.35, vol: .8 }); if (on(hit)) { effects.show('topple', r); } if (t > 1.1 && t < 4.8 && Math.random() < .5) { const a = t * 5 + (Math.random() * 4 | 0) * 1.57, p = at(v, 'head', 0, 10, 3); P.add({ x: p.x + C(a) * .9, y: p.y, z: p.z + S(a) * .9, color: 0xfbff86, size: .24, size2: .05, life: .35, kind: 1 }); } if (on(5)) voice(v, 'trollhum', { p: 1.1 }); }
      if (name === 'ouch' && on(.03)) voice(v, 'trollroar', { p: 1.6, vol: .8 }); if (name === 'dance') { if (Math.floor(t * 6.4 / 3.1416 + .5) !== Math.floor(t0 * 6.4 / 3.1416 + .5) && t < 3.3) { effects.show('dance.step', r); } if (on(.2) || on(1.2) || on(2.2)) voice(v, 'trollhum', { p: R(1.5, 2) }); }
      if (name === 'wave' && on(.3)) events.emit('waved', v.e ?? e); if (name === 'wave' && on(.3)) voice(v, 'trollhum', { p: 1.9 }); if (name === 'belly' && (on(.4) || on(1.5))) voice(v, 'growl', { f: 60, p: .7, vol: .7 });
      if (name === 'stone' && on(.05)) { sound.play('stonecrack', { ...r, far: 60, gap: 0 }); }
      if (name === 'puzzled' && on(.3)) voice(v, 'trollhum', { p: 1.6 }); if (name === 'happy' && (on(.2) || on(1.1))) voice(v, 'trollhum', { p: 1.8 }); if (name === 'yawn' && on(.7)) voice(v, 'trollhum', { p: .8 }); if (name === 'sniff' && (on(.35) || on(.85) || on(1.35))) voice(v, 'pant', { p: .8, vol: .7 }); if (name === 'scratch' && (on(.6) || on(1.1) || on(1.6))) sound.play('slide', { ...r, pitch: .5, gap: 0 });
      if (name === 'sleep' && t > 2.5) { const b = Math.floor(v.T * .9 / 6.283); if (b !== v.snore) { v.snore = b; voice(v, 'trollhum', { p: .7, vol: .5 }); P.add({ ...at(v, 'head', 0, 7, 6), vy: .5, color: 0xffffff, size: .25, size2: .5, life: 2, sway: .5, kind: 2, a: .4 }); } }
    }
    const face = faceCode(Object.fromEntries(resources.appearance.expressions.map((x, i) => [x.id, i])));
    function mood(v, D, cr) {
      if (cr.state === 8) return v.fall < 1.4 ? 'surprised' : 'sad'; const n = NAMES[D.act]; if (n === 'stone' || n === 'sleep') return 'neutral'; if (n === 'topple') return v.t < 1.1 ? 'surprised' : v.t < 4.6 ? 'tired' : 'angry'; if (v.flash > .3) return 'neutral+shut'; if (FEEL[n]) return FEEL[n];
      if (D.mood === MOOD.angry) return v.rider ? 'surprised' : 'angry'; return 'neutral';
    }
    /** its mouth waters */
    const drool = v => { const p = at(v, 'jaw', R(-2, 2), -1, 5); P.add({ ...p, vy: -.3, color: 0xbfe9ff, size: .13, size2: .06, life: 1, g: 9, floor: true }); };
    const HERE = { x: 0, y: 0, z: 0, yaw: 0, scale: 1 };
    function pose(v, D, cr, dt) {
      const b = v.b, J = b.J, T = v.T, a = v.anim || (v.anim = new Animator(b.body)), move = sm(v.sp / .9), run = sm((v.sp - 1.6) / 1.5), act = NAMES[D.act], stone = act === 'stone', dead = cr.state === 8, k3 = Math.min(1, dt * 3);
      const hun = v.hun = mix(v.hun || 0, D.temper === TEMPER.hungry && !stone ? 1 : 0, k3), play = v.play = mix(v.play || 0, D.temper === TEMPER.playful && !stone ? 1 : 0, k3);
      a.add('lumber', v.ph / TAU, { a: { move, run, play, T } }).add('mood', T, { a: { hungry: hun, playful: play, angry: v.angry, start: Math.max(-.16, Math.min(.2, (v.want - v.sp) * .16)) } }); if (v.turn > .02 && (!D.act || act === 'puzzled')) a.add('shuffle', v.tph / TAU, { k: v.turn, a: { dir: v.tdir } });
      if (!D.act || act === 'sit' || act === 'scratch' || act === 'puzzled') a.add('gaze', 0, { a: { x: v.gx, y: v.gy, body: .25 } });
      if (dead) a.add('big.end', Math.min(3.99, v.fall)); else if (stone) a.add('big.stone', 0, { a: { pose: v.stonePose } });
      else if (D.act) { const c = CLIP[act] || 'big.' + act, C1 = CLIPS.get(c); a.add(c, C1.loop ? v.t : Math.min(v.t, C1.dur - .001), { k: act === 'dance' ? sm(v.t / .3) * sm((3.6 - v.t) / .5) : 1, a: { low: v.swatLow, T, pose: v.stonePose } }); }
      if (v.rise > 0) a.add('big.rise', 1.1 - v.rise); HERE.x = v.x; HERE.y = v.y; HERE.z = v.z; HERE.yaw = v.yaw; HERE.scale = b.size; a.update(dt, HERE, D.act === ACT.none ? move : 0);
      const q = v.q, P_ = a.pose, U_ = b.body.upper.rotation, H_ = b.body.head.rotation; q.tx = U_.x; q.ty = U_.y; q.tz = U_.z; q.nx = H_.x; q.ny = H_.y; q.nz = H_.z; q.tail = P_.tail + S(T * 5) * .35 * play; q.jaw = Math.max(P_.jaw, .04); q.lid = stone ? .55 : act === 'sleep' ? 1 : 0;
      const br = 1 + S(T * 1.25) * (stone || dead ? 0 : .012); J.trunk.scale.set(br, 1, br); J.jaw.rotation.x = q.jaw * .62; J.armR3.rotation.x = J.armL3.rotation.x = .15; J.club.rotation.x = (P_.itemK > 0 ? mix(-.45, P_.item, P_.itemK) : -.45) + 1.35;
      // ears, tail and what grows on it lag behind the movement
      const live = D.act === ACT.stone || cr.state === 8 && v.fall > 2.6 ? 0 : 1, lag = (k, to, st, da) => { const s = v.lag[k] || (v.lag[k] = [to, 0]); s[1] += ((to - s[0]) * st - s[1] * da) * Math.min(dt, .04); s[0] += s[1] * Math.min(dt, .04); return s[0]; }, hy = lag('h', q.ny + q.ty + v.yaw0, 70, 7), hx = lag('hx', q.nx + q.tx, 80, 7), hz = lag('hz', q.nz + q.tz, 80, 7);
      const ey = wrap(hy - (q.ny + q.ty + v.yaw0)), ex = hx - (q.nx + q.tx), ez = hz - (q.nz + q.tz), tw = v.ear > 0 ? S(v.ear * 30) * .25 : 0; J.earR.rotation.set(0, .35 + ey * .8, .42 + ez + ex * .5 + tw - .25 * v.angry + .3 * play - .2 * hun); J.earL.rotation.set(0, -.35 + ey * .8, -.42 + ez - ex * .5 + .25 * v.angry - .3 * play + .2 * hun);
      J.grow.rotation.set(ex * .9 + S(T * 1.1) * .03 * live, 0, ez * .9 + S(T * .8 + 1) * .03 * live); for (let i = 0; i < 5; i++) J['tail' + i].rotation.set(i ? (i > 2 ? .24 : -.06) + S(T * 1.3 - i * .5) * .05 * live : -.75, (q.tail * .5 + S(T * .9 - i * .7) * .1 * live) * (.5 + i * .15), 0);
      // the face: lids and brows from the feeling, the eyes on whoever it looks at; what an act does with its eyes (sleeping, yawning) goes over it
      const F = v.feel || (v.feel = new Feel(resources.appearance.expressions)); F.set(face(mood(v, D, cr))); v.eye.x = (v.gy - q.ny * .3) * 1.1; v.eye.y = -v.gx * 1.3; const n = dt > 0 && live ? F.update(dt, v.eye) : F.v, lid = Math.max(n.shut || 0, n.bare, q.lid > .5 ? q.lid : .1 + .75 * Math.max(0, n.lid)); b.face(n, lid); (v.mark || (v.mark = new Mark(b.J.head, 7 * U, 8.5 * U, 5 * U, 6.5 * U))).draw(n); // the mouth stays shut unless it is surprised, roars or eats
      const say = MOUTH.has(NAMES[D.act]) ? 1 : 0; v.jawK = (v.jawK ?? say) + (say - (v.jawK ?? say)) * Math.min(1, dt * 12); J.jaw.rotation.x = mix(.04 + (n.open || 0) * .8, J.jaw.rotation.x, v.jawK);
      b.root.updateMatrixWorld(true);
    }
    return {
      all: view, quake,
      /** the middle of its left fist, in the world */
      hand: v => at(v, 'armL3', 0, -3.2, 1),
      /** where a friend sits: on its shoulders, behind the head */
      seat: v => at(v, 'trunk', 0, 16.2, 1.2),
      /** the glowing place that shows now, or null */
      spot: v => { const s = v.b.spots[c.troll.get(v.e)?.spot || 0]; return s && s.visible ? s.getWorldPosition(new THREE.Vector3()) : null; },
      update(dt0) {
        rocks(dt0); pieces(dt0);
        const eye = terrainRenderer.frozen || cam; fr.setFromProjectionMatrix(FM.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse)); let any = false; const me = c.transform.get(player).pos;
        for (const [e, D, r] of ecs.query('troll', 'rpos')) {
          const cr = c.critter.get(e); if (!cr) continue; let v = view.get(e); if (!v) { view.set(e, v = { e, b: buildTroll(D.look, renderer.scene), T: R(0, 20), t: D.act === ACT.stone ? 9 : 0, n: D.n, yaw: cr.yaw, yaw0: cr.yaw, sp: 0, ph: 0, x: r.x, y: r.y, z: r.z, q: {}, lag: {}, gy: 0, gx: 0, eye: { x: 0, y: 0 }, angry: 0, earT: 2, ear: 0, step: 0, fall: 0, stonePose: (D.look >>> 9) % 3, chat: R(6, 16), flash: 0, say: bubble(renderer.scene, TSAY, 2.3), held: 0, rise: 0, turn: 0, tdir: 0, tph: 0, quick: 0, want: 0, act: D.act }); v.b.stone.value = D.act === ACT.stone ? 1 : 0; }
          const V = crit.of(e), dt = V && V.freeze > 0 ? 0 : dt0, stone = D.act === ACT.stone; if (D.n !== v.n) { if ([ACT.sit, ACT.sleep].includes(v.act) && ![ACT.sit, ACT.sleep, ACT.topple].includes(D.act)) v.rise = 1.1; v.act = D.act; v.n = D.n; v.t = 0; v.swatLow = v.rider && v.rider.y < 2.3; } const t0 = v.t; v.t += dt; if (!stone) v.T += dt;
          const vx = (r.x - v.x), vz = (r.z - v.z), far = Math.hypot(vx, vz) > 6; v.x = r.x; v.z = r.z; v.y = far ? r.y : v.y + (r.y - v.y) * Math.min(1, dt0 * 9); const sp = dt > 0 && !far ? Math.min(6, Math.hypot(vx, vz) / dt) : v.sp; v.sp += (sp - v.sp) * Math.min(1, dt * 5); v.ph += Math.min(sp, 6) * dt * 2.15 / v.b.size; { const y0 = v.yaw; v.yaw0 = v.yaw += wrap(cr.yaw - v.yaw) * Math.min(1, dt * 8); const rate = dt > 0 ? wrap(v.yaw - y0) / dt : 0, tn = v.sp < .5 ? Math.min(1, Math.abs(rate) / 1.1) : 0; v.turn += (tn - v.turn) * Math.min(1, dt * 5); if (Math.abs(rate) > .1) v.tdir += (Math.sign(rate) - v.tdir) * Math.min(1, dt * 5); v.tph += Math.abs(rate) * dt * 4.2; v.rise = Math.max(0, v.rise - dt); ahead(v, sp, dt); }
          v.angry += ((D.mood === MOOD.angry ? 1 : 0) - v.angry) * Math.min(1, dt * 3); if (cr.state === 8) v.fall += dt; if ((v.earT -= dt) < 0) { v.earT = R(3, 11); v.ear = .5; } v.ear -= dt;
          // it looks at whoever is near, over its shoulder at whoever sits on it
          { const dx = me.x - v.x, dz = me.z - v.z, d = Math.hypot(dx, dz), a = wrap(Math.atan2(dx, dz) - v.yaw), see = d < 12 && Math.abs(a) < 2 && !v.rider; const ty = v.rider ? Math.max(-.9, Math.min(.9, -v.rider.x * 1.4)) : see ? Math.max(-.95, Math.min(.95, a)) : S(v.T * .23) * .5, tx = v.rider ? -.35 : see ? Math.max(-.5, Math.min(.5, Math.atan2(v.y + 3.6 - me.y - 1.4, d) - .1)) : 0; v.gy += (ty - v.gy) * Math.min(1, dt * 2.6); v.gx += (tx - v.gx) * Math.min(1, dt * 2.6); }
          sph.center.set(v.x, v.y + 2.4, v.z); sph.radius = 4.5; const d = near(v), seen = d < 130; v.b.root.visible = seen && fr.intersectsSphere(sph); pose(v, D, cr, dt); if (!seen) continue; any = any || !stone || v.b.stone.value < 1; if (dt > 0) cues(v, D.act, t0, v.t, v);
          v.held = D.held; v.b.rock.visible = D.act === ACT.throw && v.t > .45 && v.t < HIT[ACT.throw]; if (v.b.rock.visible) v.b.rock.scale.setScalar(Math.min(1, (v.t - .45) * 6));
          { const p = at(v, 'head', 0, 8, 3); v.say.update(d < 46 && cr.state !== 8 && !stone ? D.say : 0, p.x, p.y + .15, p.z, dt0, v.T); }
          // the glowing place: brighter when the sword is out, quick when the blade would hit it
          { const sword = c.avatar?.get(player)?.held === 'sword' || v.aim || crit.of(e)?.bar > 0 || v.rider, k = v.b.spots; for (let i = 1; i < k.length; i++) k[i].visible = D.spot === i && !stone && cr.state !== 8 && D.mood !== MOOD.friend && !!sword; const g = k[D.spot]; if (g && g.visible) { const u = .5 + .5 * S(v.T * (v.aim ? 16 : 4)); g.scale.setScalar((v.aim ? 1.15 : .95) + .16 * u); v.b.glow.color.setHex(v.aim ? 0xfbff86 : u > .5 ? 0xffd34d : 0xf79617); if (Math.random() < dt * (v.aim ? 24 : 7)) { g.getWorldPosition(W); P.add({ x: W.x + R(-.25, .25), y: W.y + R(-.1, .3), z: W.z + R(-.25, .25), vy: R(.5, 1.2), color: 0xfbff86, size: .13, size2: .02, life: .7, kind: 1 }); } if (d < 24) { g.getWorldPosition(W); light.addSource(W.x, W.y, W.z, [11, 8, 3]); } } }
          if (D.temper === TEMPER.hungry && !stone && cr.state !== 8 && d < 30 && Math.random() < dt * 2.5) drool(v);
          const foot = Math.floor(v.ph / Math.PI + .5); if (foot !== v.step) { v.step = foot; if (v.sp > .4) { const l = foot & 1 ? 'legR2' : 'legL2', p = at(v, l, 0, -4.7, 1.5), k = v.sp > 2 ? .5 : .3; effects.show('tread', p, { k }); } }
          if ((v.chat -= dt) < 0) { v.chat = R(9, 22); if (!D.act && cr.state !== 8) voice(v, 'trollhum', { p: R(.85, 1.25), vol: .6 }); }
          const to = stone ? 1 : D.act === ACT.wake ? 1 - up(v.t, .4, 1.6) : 0; v.b.stone.value += (to - v.b.stone.value) * Math.min(1, dt0 * (stone ? 1.6 : 9));
          if (cr.state === 8) {
            const t = v.fall, was = v.fell || 0, on = x => was < x && t >= x; v.fell = t; const feet = { x: v.x, y: v.y + .1, z: v.z };
            if (on(.02)) voice(v, 'trollroar', { p: 1.15 }); if (on(.6) || on(.95)) { effects.show('stagger', feet); } if (on(1.45)) { effects.show('collapse', feet); } if (on(1.9)) voice(v, 'trollhum', { p: .8 });
            const rise = up(t, 2.2, 3.35); v.b.line.value = rise > 0 ? v.y - .1 + rise * 6.6 : -1e4; if (rise > 0 && rise < 1) { if (Math.floor(t * 6) !== Math.floor(was * 6)) sound.play('stonecrack', { ...feet, far: 50, gap: 0, pitch: .9 + rise * .4, vol: .6 }); for (let i = 0; i < 3; i++) { const a = R(0, 6.28), r2 = R(.5, 1.5); P.add({ x: v.x + S(a) * r2, y: v.b.line.value, z: v.z + C(a) * r2, vx: S(a) * .6, vy: R(.2, 1.4), vz: C(a) * .6, color: i ? 0xfbff86 : 0xf9c22b, size: .11, size2: .02, life: .6, kind: 1 }); } light.addSource(v.x, v.b.line.value, v.z, [13, 10, 4]); }
            if (rise >= 1) v.b.stone.value = 1; if (t > 3.5 && t < 4.05) { if (on(3.55) || on(3.75) || on(3.9)) { effects.show('stone.tremble', feet); } v.b.root.position.x += S(t * 70) * .02; }
            if (t >= 4.05 && !v.broke) {   // it breaks: the pieces fall where they were, roll and lie, and what lived in it rises as light
              v.broke = true; effects.show('crumble', feet); const at2 = ['trunk', 'trunk', 'trunk', 'head', 'head', 'armR', 'armR2', 'armL', 'armL2', 'armL3', 'legR', 'legL', 'hips', 'trunk'];
              for (const n of at2) { const p = at(v, n, R(-3, 3), R(-3, 6), R(-2, 3)), g = boulder(Math.random() * 99 | 0), k = R(.28, .62); g.scale.setScalar(k); renderer.scene.add(g); chunks.push({ g, ...p, r: k * .42, vx: (p.x - v.x) * 1.5 + R(-1.4, 1.4), vy: R(.5, 3.5), vz: (p.z - v.z) * 1.5 + R(-1.4, 1.4), w: R(-5, 5), t: 0, life: R(2.4, 3.4) }); }
              for (let i = 0; i < 60; i++) { const p = at(v, ['trunk', 'head', 'hips'][i % 3], R(-5, 5), R(-4, 9), R(-4, 4)); P.add({ ...p, vx: R(-3.4, 3.4), vy: R(0, 4.5), vz: R(-3.4, 3.4), color: [0x8d94a1, 0x666c7a, 0xaab0ba, v.b.top[0]][i & 3], size: R(.12, .3), size2: .1, life: R(.8, 1.5), g: 13, floor: true, bounce: .3, spin: R(-6, 6), lit: true }); if (i < 34) P.add({ ...p, vx: R(-.5, .5), vy: R(.7, 2.4), vz: R(-.5, .5), color: [0x91db69, 0xfbff86, 0x8ff8e2, 0xffffff][i & 3], size: R(.1, .2), size2: .03, life: R(1.6, 3.4), sway: .5, kind: 1 }); }
            }
            v.b.root.visible = !v.broke && seen;
          }
          v.lay = (v.lay || 0) + ((v.driven > 0 ? 1 : 0) - (v.lay || 0)) * Math.min(1, dt * 5); v.driven = (v.driven || 0) - dt; if (v.lay > .001) v.b.J.grow.rotation.x -= 1.25 * v.lay;   // what grows on its back leans away to make room for the one who sits there
          lighting.lightColor(v.x, v.y + 2.6, v.z, L); if (V && V.flash > 0) { const f = Math.min(1, V.flash * 1.3) * .28; L.r += (2.2 - L.r) * f; L.g += (2 - L.g) * f; L.b += (2 - L.b) * f; } const wet = (c.wet.get(e)?.v || 0) / 100; if (wet > .1) { L.r *= 1 - .3 * wet; L.g *= 1 - .24 * wet; L.b *= 1 - .16 * wet; } v.b.tint(L);
          if (v.b.kind !== 'forest' && !stone && d < 24) { const p = at(v, 'grow', 0, 3, 0); light.addSource(p.x, p.y, p.z, v.b.kind === 'rock' ? [5, 3, 8] : [3, 6, 8]); } void arcs; void DUR;
        }
        if (any) renderer.bump();
      },
    };
  },
};
export default { systems: [trollView, ride] };
