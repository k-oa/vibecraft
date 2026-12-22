// What the body goes through (client): the thermometer and breath on the HUD, shivering, sweat, breath in the cold, ice
// around a frozen player, sparks before lightning, flames, heat haze and the picture closing in. How one goes down: deaths.js.
import { THREE } from '../../client/lib/three.js';
import deaths from './deaths.js';
const R = (a, b) => a + Math.random() * (b - a);

const survivalView = {
  name: 'survivalView', order: 61, deps: ['ecs', 'net', 'player', 'ui', 'events', 'renderer', 'particles', 'sound', 'atlas', 'registry', 'terrain', 'system:lighting', 'movement', 'world', 'resources', 'system:air'],
  create({ ecs, net, player, ui, events, renderer, particles: P, sound, atlas, registry, terrain, 'system:lighting': light, world, 'system:air': air }) {
    const c = ecs.c, fx = renderer.frame.fx, ice = new Map(), geo = new THREE.BoxGeometry(1.15, 2.05, 1.15), cam = renderer.cam; const tips = new Map(), FIRE = [0xfff2b0, 0xffd34d, 0xff9a2e, 0xf0531f]; let dead = 0, beat = 0, shown = '', haze = 0, puff = 0; const st = { edge: [1, 1, 1, 0] }; air.air.edge = () => st.edge; void atlas; void registry; void world;
    net.on('faint', m => { const b = c.body.get(player); if (b) b.stun = 3.6; dead = 3.6; sound.play(m.kind === 1 ? 'glass' : 'thud', { gap: 0 }); });
    const iceMat = new THREE.MeshLambertMaterial({ color: 0x9fdcff, transparent: true, opacity: .5, depthWrite: false });
    ui.on('bubble', () => { sound.play('burst', { vol: .7, gap: 0, pitch: .9 + Math.random() * .3 }); const t = c.transform.get(player); if (t) P.burst(8, { x: t.pos.x - Math.sin(c.view.get(player).yaw) * .5, y: t.pos.y + 1.7, z: t.pos.z - Math.cos(c.view.get(player).yaw) * .5, vy: 1.5, color: [0xd8f6ff, 0xffffff], size: .06, size2: .12, life: 1, kind: 2, a: .7, sway: .4 }, { p: .2, v: .5 }); });
    return {
      state: st, tips,   // tips: ice blocks that fall over with whoever is inside (deaths.js)
      update(dt) {
        const v = c.vitals.get(player), t = c.transform.get(player), b = c.body.get(player); if (!v || !t || !b) return;
        const zone = terrain.zone ? terrain.zone(t.pos.x, t.pos.y + .5, t.pos.z) : null; b.grav = zone && zone.gravity || 1; b.web = v.web / 10;
        // the cold makes you slow, the heat too: down to 70 % speed
        const e = Math.max(0, Math.abs(v.exp) - 40) / 60; b.weak = e * .3;
        const key = [v.felt, v.exp, v.air, v.spark, v.buff, v.hp].join(); if (key !== shown) { shown = key; ui.set('vitals', { felt: v.felt, exp: v.exp / 100, air: v.air / 100, spark: v.spark / 100, buff: v.buff, hp: v.hp }); if (v.hp < (st.hp ?? 10)) { events.emit('flash', [.9, .15, .2], .3, 2.6); sound.play('hurt', { gap: 0 }); } st.hp = v.hp; }
        // the edge of the picture: ice, embers, dark water
        const E = st.edge, col = v.air < 45 ? [.05, .03, .16] : v.exp < 0 ? [.75, .93, 1] : [1, .42, .16], want = Math.max(v.air < 45 ? 1 - v.air / 45 : 0, Math.max(0, Math.abs(v.exp) - 25) / 75) * .9; for (let i = 0; i < 3; i++) E[i] += (col[i] - E[i]) * Math.min(1, dt * 4); E[3] += (want - E[3]) * Math.min(1, dt * 3); if (E[3] < .01) E[3] = 0;
        haze += (Math.max(0, Math.min(1, (v.felt - 36) / 18)) - haze) * Math.min(1, dt); fx.heat = haze < .02 ? 0 : haze;
        if (dead > 0) { dead -= dt; renderer.bump(); }
        // a heartbeat when it gets serious
        const bad = Math.max(Math.abs(v.exp) / 100, v.air < 50 ? 1 - v.air / 100 : 0); if (bad > .6 && (beat -= dt) < 0) { beat = 1.25 - bad * .6; sound.play('heart', { vol: .5 + bad * .5, gap: 0 }); }
        if ((puff -= dt) < 0) puff = .22;
        // everybody: what you can see on them
        for (const [en, pl] of c.plight) {
          const m = c.model.get(en), q = c.transform.get(en); if (!m || !q || !m.root) continue; const x = q.pos.x, y = q.pos.y, z = q.pos.z, me = en === player, first = me && c.view.get(player)?.first;
          m.shiver = pl.k === 1 ? 1 : 0; let I = ice.get(en);
          const tip = tips.get(en); if (pl.k === 3 && (!tip || tip.on)) { if (!I) { I = new THREE.Mesh(geo, iceMat.clone()); I.userData.noTint = true; renderer.scene.add(I); ice.set(en, I); P.burst(16, { x, y: y + 1, z, color: [0xffffff, 0x9fdcff], size: .12, life: .8, g: 6 }, { p: .7, v: 2 }); } const tx = tip?.x || 0, tz = tip?.z || 0, yw = m.root.rotation.y, f = Math.sin(tx), s = -Math.sin(tz), h = Math.cos(tx) * Math.cos(tz), o = .5 * (Math.abs(f) + Math.abs(s)); I.rotation.set(tx, yw, tz, 'YXZ'); I.position.set(x + Math.sin(yw) * f + Math.cos(yw) * s, y + h + o, z + Math.cos(yw) * f - Math.sin(yw) * s); I.visible = !first; }
          else if (I) { renderer.scene.remove(I); ice.delete(en); }
          // on fire: little flames climb up the body, and it lights the surroundings
          if (pl.k === 6 && !pl.d) { light.addSource(x, y + 1, z, [13, 8, 2]); if (Math.random() < dt * 38) P.add({ x: x + R(-.35, .35), y: y + R(.1, first ? .9 : 1.7), z: z + R(-.35, .35), vx: R(-.3, .3), vy: R(1.2, 2.4), vz: R(-.3, .3), color: FIRE[Math.random() * 4 | 0], size: R(.12, .22), size2: .04, life: R(.3, .55) }); sound.play('fizz', { x, y, z, vol: .22, gap: 350 }); }
          if (puff === .22 && Math.hypot(x - cam.position.x, z - cam.position.z) < 40) {
            const yaw = q.yaw || 0, fxx = Math.sin(yaw), fz = Math.cos(yaw), cold = me ? v.felt < 0 : terrain.zone && (terrain.zone(x, y + .5, z)?.temp ?? 10) < 0;
            if (cold && Math.sin(performance.now() / 700 + en) > .8 && !first) P.add({ x: x + fxx * .35, y: y + 1.5, z: z + fz * .35, vx: fxx * .5, vy: .15, vz: fz * .5, color: 0xffffff, size: .1, size2: .4, life: 1, kind: 2, a: .4, fade: .6 });
            if (pl.k === 2 && !first) P.add({ x: x + R(-.3, .3), y: y + R(1.5, 1.8), z: z + R(-.3, .3), vy: 1, color: 0x8fd3ff, size: .07, life: .6, g: 9 });
            if (pl.k === 4) { for (let i = 0; i < 3; i++) P.add({ x: x + R(-.5, .5), y: y + R(.2, 1.9), z: z + R(-.5, .5), vx: R(-3, 3), vy: R(0, 4), vz: R(-3, 3), color: i ? 0x8ff8e2 : 0xffffff, size: .11, size2: .02, life: .25, kind: 1 }); light.addSource(x, y + 1, z, [7, 11, 13]); sound.play('zap', { x, y, z, vol: .35, gap: 200 }); }
          }
        }
        for (const [en, I] of ice) if (!c.plight.has(en)) { renderer.scene.remove(I); ice.delete(en); }
      },
    };
  },
};
export default { systems: [survivalView, deaths] };
