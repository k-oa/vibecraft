// Feet: prints in snow (and on sand, mud and planks while the feet are wet), dust and sound of every step, the puff of a landing,
// skid marks of spray on ice, squash of bouncy blocks, breath in the cold, sparks around a shocked body.
import { cellId, cellState } from '../../../shared/world/coords.js';
import { soundOf } from '../../../client/audio/Sound.js';

export default {
  name: 'feet', order: 85, deps: ['ecs', 'player', 'world', 'registry', 'physics', 'particles', 'decals', 'sound', 'atlas', 'events', 'system:air'],
  create({ ecs, player, world, registry, physics, particles: P, decals, sound, atlas, events, 'system:air': air }) {
    const c = ecs.c, S = new Map(), snow = new Set(['snow', 'snow_layer'].map(n => registry.idOr(n, -1))); ecs.onRemove('model', e => S.delete(e));
    const material = id => registry.def(id)?.material, soft = m => m === 'sand' || m === 'snow' || m === 'earth';
    /** what is under a point: {id, y (top of its shape)} */
    function ground(x, y, z) { for (const Y of [Math.floor(y + .3), Math.floor(y + .3) - 1]) { const v = world.cell(Math.floor(x), Y, Math.floor(z)), id = cellId(v); if (!id) continue; const bs = physics.collisionBoxes(Math.floor(x), Y, Math.floor(z)); let top = 0; for (const b of bs) top = Math.max(top, b[4]); if (snow.has(id) && registry.def(id).name === 'snow_layer') top = Math.max(top, (cellState(v) || 1) / 8); if (top > 0 && Y + top <= y + .35) return { id, y: Y + top }; } return null; }
    function step(e, x, y, z, yaw, side, wet, local, run, size = 1) {
      const px = x + Math.cos(yaw) * .13 * side * size, pz = z - Math.sin(yaw) * .13 * side * size, g = ground(px, y, pz); if (!g || y - g.y > .3) return; const m = material(g.id), snowy = snow.has(g.id) || m === 'snow';
      if (snowy) { decals.add({ x: px, y: g.y + .012, z: pz, yaw, size: .42 * size, life: 70, a: .75, color: 0x7f9fd0, kind: 0 }); P.burst(2, { x: px, y: g.y + .05, z: pz, color: 0xffffff, size: .06, life: .5, vy: .9, g: 7, lit: true }, { p: .1, v: .5 }); }
      else if (wet > 15) decals.add({ x: px, y: g.y + .012, z: pz, yaw, size: .42 * size, life: m === 'sand' ? 40 : 10, a: (m === 'sand' ? .5 : .3) * Math.min(1, wet / 60), color: m === 'sand' ? 0x7a4a34 : 0x1f2a44, kind: 0 });
      if (run && soft(m) && !snowy) P.burst(2, { x: px, y: g.y + .06, z: pz, color: atlas.palette(g.id), size: .07, life: .45, vy: .8, g: 6, lit: true, a: .9 }, { p: .1, v: .5 });
      sound.play('step', { x, y, z, mat: soundOf(m), vol: (local ? .55 : .8) * (run ? 1.15 : .85) * size, gap: local ? 0 : 60 });
    }
    events.on('jolt', e => { const s = S.get(e); if (s) s.spark = 1; sound.play('jolt', { vol: .8 }); });
    events.on('sting', k => { const p = c.transform.get(player).pos; events.emit('kick', .5); if (k === 'hot') { P.burst(10, { x: p.x, y: p.y, z: p.z, color: 0xf2f0ff, size: .15, size2: .4, life: .9, vy: 1.2, kind: 2, a: .4 }, { p: .3, v: .4 }); sound.play('slide', {}); } else sound.play('pop', { pitch: .7 }); });
    return {
      step,
      update(dt) {
        for (const [e, t, b] of ecs.query('transform', 'body')) {
          const m = c.model.get(e); if (!m || c.studio?.has(e)) continue; let s = S.get(e); if (!s) S.set(e, s = { half: 0, ground: true, vy: 0, breath: 2, spark: 0, skid: 0 }); const p = t.pos, local = e === player, sp = Math.hypot(b.vx, b.vz);
          if (!b.wet && b.ground && !c.climb.has(e)) {
            const half = Math.floor((m.phase || 0) / Math.PI); if (half !== s.half) { s.half = half; if (sp > .6) step(e, p.x, p.y, p.z, t.yaw, half & 1 ? 1 : -1, c.wet.get(e)?.v || 0, local, sp > 3); }
            if (!s.ground && s.vy < -5) {   // landing
              const g = ground(p.x, p.y, p.z); if (g) { const k = Math.min(1, -s.vy / 16), mt = material(g.id); P.burst(Math.round(6 + 14 * k), { x: p.x, y: g.y + .06, z: p.z, color: atlas.palette(g.id), size: .1, size2: .05, life: .55, vy: 1 + k, g: 6, lit: true }, { p: .25, v: 1.6 + 1.5 * k, vy: .5 }); sound.play('place', { x: p.x, y: p.y, z: p.z, mat: soundOf(mt), vol: .35 + .4 * k, pitch: .8 }); if (local && k > .55) events.emit('shake', k * .35); }
            }
            if (b.on && registry.slip[b.on] > .5 && sp > 3 && (s.skid -= dt) < 0) { s.skid = .07; P.add({ x: p.x, y: p.y + .04, z: p.z, vx: -b.vx * .12, vy: .7, vz: -b.vz * .12, color: 0xe8f7ff, size: .05, life: .4, g: 5 }); if (Math.random() < .2) sound.play('slide', { x: p.x, y: p.y, z: p.z, gap: 200 }); }
          }
          if (b.bounced) { const k = b.bounced; b.bounced = 0; sound.play('bounce', { x: p.x, y: p.y, z: p.z, pitch: 1.4 - k * .04 }); m.squash = 1; const g = ground(p.x, p.y, p.z); if (g) P.burst(10, { x: p.x, y: g.y + .08, z: p.z, color: atlas.palette(g.id), size: .12, size2: .04, life: .5, vy: 2, g: 8, lit: true }, { p: .3, v: 2 }); }
          s.ground = !!b.ground; s.vy = b.vy;
          if (air.state.snowy > .5 && !b.wet && (s.breath -= dt) < 0) { s.breath = 2.6 + Math.random(); const h = (m.dims ? m.dims.eye : 1.6) - .14, v = local ? c.view.get(e) : null, yaw = v && v.cur < .8 ? v.yaw + Math.PI : t.yaw; P.burst(5, { x: p.x + Math.sin(yaw) * .42, y: p.y + h, z: p.z + Math.cos(yaw) * .42, vx: Math.sin(yaw) * .7 + b.vx * .6, vz: Math.cos(yaw) * .7 + b.vz * .6, vy: .15, color: 0xf4fbff, size: .06, size2: .26, life: 1, drag: 1.5, kind: 2, a: .22 }, { p: .03, v: .1 }); }
          if (s.spark > 0) { s.spark -= dt; P.burst(3, { x: p.x, y: p.y + .9, z: p.z, color: [0xffffff, 0xaee3ff, 0xfff1a0], size: .12, size2: .02, life: .25, kind: 1 }, { p: .5, v: 3 }); }
        }
      },
    };
  },
};
