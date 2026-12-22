// The feel of building: a placed block pops into place (a shell of it settles from slightly too big), dust squeezes out from
// under it, a broken one bursts into chips of its own colours; mining throws crumbs; every material has its sound.
import { THREE } from '../../../client/lib/three.js';
import { cellId, cellState } from '../../../shared/world/coords.js';
import { SHAPE, RENDER } from '../../../shared/registry/BlockRegistry.js';
import { tintObject } from '../../../client/render/lighting/Lighting.js';
import { soundOf } from '../../../client/audio/Sound.js';

export default {
  name: 'building', order: 84, deps: ['world', 'registry', 'atlas', 'particles', 'sound', 'renderer', 'lighting', 'events', 'ecs', 'player'],
  create({ world, registry, atlas, particles: P, sound, renderer, lighting, events, ecs, player }) {
    const pops = [], col = new THREE.Color(), cam = renderer.cam, mat = id => registry.def(id)?.material, leafy = id => mat(id) === 'foliage'; 
    const chips = (x, y, z, id, n, k = 1) => P.burst(n, { x, y, z, color: atlas.palette(id), size: .13 * k, size2: .08 * k, life: leafy(id) ? 1.6 : 1.1, vy: leafy(id) ? .6 : 2.6, g: leafy(id) ? 3 : 15, drag: leafy(id) ? 2 : 0, wind: leafy(id) ? .3 : 0, kind: leafy(id) ? 3 : 0, spin: 5, floor: true, bounce: .3, lit: true }, { p: .36, v: leafy(id) ? 1.2 : 2.2, vy: 1.8, rot: true });
    world.onChange((x, y, z, v, old, batch) => {
      const id = cellId(v), was = cellId(old); if (id === was || Math.hypot(x - cam.position.x, y - cam.position.y, z - cam.position.z) > 40) return; if (batch > 10 && Math.random() > 14 / batch) return;
      const X = x + .5, Y = y + .5, Z = z + .5, solid = i => i && registry.shape[i] !== SHAPE.NONE && registry.shape[i] !== SHAPE.FLUID;
      if (solid(was) && !(solid(id) && registry.def(id).shapeId === registry.def(was).shapeId)) { const crop = registry.shape[was] === SHAPE.CROSS; chips(X, crop ? y + .3 : Y, Z, was, crop ? 7 : batch > 10 ? 8 : 18); if (!crop) P.burst(4, { x: X, y: Y, z: Z, color: atlas.palette(was), size: .35, size2: .8, life: .5, kind: 2, a: .22, lit: true }, { p: .2, v: .8 }); sound.play('break', { x: X, y: Y, z: Z, mat: soundOf(mat(was)), vol: crop ? .4 : 1, gap: 40 }); }
      else if (solid(id)) {
        sound.play('place', { x: X, y: Y, z: Z, mat: soundOf(mat(id)), gap: 40 }); const c = atlas.palette(id);
        for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + Math.random() * .4, s = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), ox = Math.cos(a) / s * .52, oz = Math.sin(a) / s * .52; P.add({ x: X + ox, y: y + .06, z: Z + oz, vx: ox * 2.4, vy: .5 + Math.random() * .5, vz: oz * 2.4, color: c[i % c.length], size: .1, size2: .04, life: .4 + Math.random() * .2, drag: 4, g: 1.5, lit: true }); }
        if (batch < 5 && pops.length < 8 && registry.render[id] !== RENDER.MODEL) { const m = atlas.blockModel(id, 1, cellState(v)); m.position.set(X, Y, Z); m.renderOrder = 5; renderer.scene.add(m); pops.push({ m, t: 0 }); }
      }
    });
    events.on('dig', (h, k) => { const id = h.id && h.onBreak ? h.id : h.x !== undefined ? world.id(h.x, h.y, h.z) : 0; if (!id) return; const f = h.prev, X = f ? (h.x + f[0]) / 2 + .5 : h.x + .5, Y = f ? (h.y + f[1]) / 2 + .5 : h.y + .5, Z = f ? (h.z + f[2]) / 2 + .5 : h.z + .5; chips(X, Y, Z, id, 4 + Math.round(k * 4), .8); sound.play('dig', { x: X, y: Y, z: Z, mat: soundOf(mat(id)), pitch: .9 + k * .35, gap: 0 }); });
    void ecs; void player;
    return {
      chips,
      update(dt) {
        for (let i = pops.length; i--;) { const p = pops[i]; p.t += dt; const k = p.t / .2; if (k >= 1) { renderer.scene.remove(p.m); p.m.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); }); pops.splice(i, 1); renderer.bump(); continue; } p.m.scale.setScalar(1.004 + .17 * (1 - k) ** 2 * Math.cos(k * 7)); tintObject(p.m, lighting.lightColor(p.m.position.x, p.m.position.y + .8, p.m.position.z, col)); renderer.bump(); }
      },
    };
  },
};
