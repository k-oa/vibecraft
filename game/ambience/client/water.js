// Water you can feel (looks and sounds only): splashes when something falls in, rings and a wake behind swimmers, bubbles
// under water, rain drawing circles on lakes and small crowns on the ground, drops running off wet people.
export default {
  name: 'waterFx', order: 85.5, deps: ['ecs', 'player', 'movement', 'particles', 'decals', 'fall', 'renderer', 'system:weather', 'system:air', 'physics', 'sound', 'events', 'wind'],
  create({ ecs, player, movement, particles: P, decals, fall, renderer, 'system:weather': weather, 'system:air': air, physics, sound, events }) {
    const c = ecs.c, was = new Map(), cam = renderer.cam, FOAM = [0xffffff, 0xe3f7ff, 0xbfe9ff]; let bub = 0;
    ecs.onRemove('model', e => was.delete(e)); ecs.onRemove('rpos', e => was.delete(e));
    function splash(x, y, z, v, size = 1) {   // v = speed of the impact
      const k = Math.min(1.6, v / 9) * size; if (k < .12) return;
      P.burst(Math.round(12 + 34 * k), { x, y: y + .05, z, color: FOAM, size: .07 + .07 * k, size2: .03, life: .75, vy: 2 + 4.2 * k, g: 13, a: .9 }, { p: .25 * size, v: 1.2 + 1.6 * k, vy: 1.6 + 1.5 * k });
      for (let i = 0; i < 2 + k; i++) decals.add({ x, y: y + .015, z, size: .3 * size, size2: (1.6 + i * 1.2) * (1 + k) * size, life: 1 + i * .45, a: .75, kind: 1 }); decals.add({ x, y: y + .012, z, size: .5 * size, size2: 1.7 * (1 + k) * size, life: 1.3, a: .7, kind: 4 });
      P.burst(Math.round(8 * k), { x, y: y - .5, z, color: FOAM, size: .07, life: .8, vy: 1.4, kind: 0, a: .6 }, { p: .4, v: .6 }); sound.play('splash', { x, y, z, vol: Math.min(1, .25 + k * .7), pitch: 1.25 - k * .3, gap: 60 });
    }
    return {
      splash,
      update(dt) {
        for (const [e, t, b] of ecs.query('transform', 'body')) {
          if (!c.model.has(e)) continue; const p = t.pos, w = was.get(e) || { wet: !!b.wet, d: 0, vy: 0, drip: 0 }; if (!was.has(e)) was.set(e, w); const wet = movement.isWet(p), sp = Math.hypot(b.vx, b.vz);
          if (wet && !w.wet) splash(p.x, air.surfaceAt(p.x, p.y + .4, p.z), p.z, Math.max(1.5, -w.vy + sp * .4)); if (!wet && w.wet && b.vy > 1) P.burst(10, { x: p.x, y: p.y + .4, z: p.z, color: FOAM, size: .07, life: .6, vy: 1, g: 12 }, { p: .3, v: 1.2 });
          w.wet = wet; w.vy = b.vy;
          if (wet) {
            const s = air.surfaceAt(p.x, p.y + .4, p.z), shallow = s - p.y;
            if (shallow < 1.75) {   // at the surface: wading or swimming
              w.d += sp * dt + dt * .35; if (w.d > .55) { w.d = 0; const yaw = Math.atan2(b.vx, b.vz);
                if (sp > .8) { decals.add({ x: p.x - Math.sin(yaw) * .5, y: s + .014, z: p.z - Math.cos(yaw) * .5, yaw: yaw + Math.PI, size: 1.1, size2: 2.6, life: 1.5, a: .55, kind: 2 }); decals.add({ x: p.x - Math.sin(yaw) * .7, y: s + .01, z: p.z - Math.cos(yaw) * .7, size: .5, size2: 1.3, life: 1.8, a: .4, kind: 4 }); P.burst(3, { x: p.x + Math.sin(yaw) * .35, y: s, z: p.z + Math.cos(yaw) * .35, vx: b.vx * .5, vz: b.vz * .5, vy: 1.3, color: FOAM, size: .06, life: .4, g: 11 }, { p: .2, v: .6 }); sound.play('swim', { x: p.x, y: s, z: p.z, vol: .8, gap: 260 }); }
                else decals.add({ x: p.x, y: s + .012, z: p.z, size: .5, size2: 1.9, life: 1.6, a: .4, kind: 1 }); }
            } else if (Math.random() < dt * (1.2 + sp)) P.burst(2, { x: p.x, y: p.y + 1.5, z: p.z, color: 0xd8f6ff, size: .06, size2: .1, life: 1.6, vy: 1.3, sway: .25, kind: 2, a: .6 }, { p: .15, v: .15 });
          } else { const wt = c.wet.get(e)?.v || 0; if (wt > 20 && (w.drip -= dt) <= 0) { w.drip = .5 - wt * .004; const m = c.model.get(e), top = m.dims ? m.dims.height * .8 : 1.4; P.add({ x: p.x + (Math.random() - .5) * .5, y: p.y + Math.random() * top, z: p.z + (Math.random() - .5) * .4, vx: b.vx * .5, vz: b.vz * .5, color: 0xbfe9ff, size: .05, life: .7, g: 12, floor: true, a: .85 }); } }
        }
        // animals, apples, arrows, lit TNT: a small splash each time they go in
        for (const [e, r] of ecs.query('rpos')) { if (c.grid.has(e)) continue; const w = movement.waterHeight(Math.floor(r.x), Math.floor(r.y), Math.floor(r.z)) > 0, o = was.get(e); if (o === undefined) { was.set(e, w); continue; } if (w && o === false && r.vy < -2) splash(r.x, air.surfaceAt(r.x, r.y, r.z), r.z, -r.vy * .7, .5); if (o !== w) was.set(e, w); }
        // under water: bubbles and small bright specks drifting by
        const q = cam.position, st = weather.state.v;
        if (air.state.under) { if ((bub -= dt) < 0) { bub = .06; const x = q.x + (Math.random() - .5) * 16, y = q.y + (Math.random() - .5) * 8, z = q.z + (Math.random() - .5) * 16; if (y < air.state.surface - .3) { if (Math.random() < .2) P.burst(4, { x, y: y - 2, z, color: 0xd8f6ff, size: .07, size2: .13, life: 2, vy: 1.6, sway: .3, kind: 2, a: .55 }, { p: .2, v: .2 }); else P.add({ x, y, z, color: 0xbfeee6, size: .035, life: 3.5, vx: .1, vy: -.05, sway: .12, a: .5, fade: .5 }); } } }
        // rain meets the world
        if (air.state.fall === 'rain' && !air.state.under) for (let n = st.fall * 95 * dt + Math.random(); n >= 1; n--) {
          const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * 17, x = q.x + Math.cos(a) * r, z = q.z + Math.sin(a) * r, y = fall.top(x, z); if (y < q.y - 24 || y > q.y + 8) continue; const wh = movement.waterHeight(Math.floor(x), Math.floor(y) - 1, Math.floor(z));
          if (wh > 0) decals.add({ x, y: Math.floor(y) - 1 + wh + .012, z, size: .08, size2: .55 + Math.random() * .4, life: .7, a: .6, kind: 1 }); else if (r < 12) P.burst(2, { x, y: y + .03, z, color: 0xcfe9ff, size: .045, life: .25, vy: 1.6, g: 12, a: .7 }, { v: .8, vy: .5 });
        }
      },
    };
  },
};
