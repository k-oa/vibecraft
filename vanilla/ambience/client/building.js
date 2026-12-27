// The feel of building. Your own block leaves the hand at the very moment you tap: it flies over in a small arc, turning and growing, and
// lands (where it will go is predicted with the server's own rules; one that is refused shrinks away). Landing: a shell of the block bulges
// and settles, a bright frame runs outwards along its edges, dust squeezes out from under it, and every next block in a row rings a little
// higher. What flies and lands is a twin of the real block (render/models/blockTwin.js), so that nothing jumps when it goes. Blocks of others pop in the same way. A broken one bursts into chips of its own colours; mining throws crumbs; every material has
// its sound.
import { THREE } from '../../../client/lib/three.js';
import { cellId, cellState, cellKey } from '../../../shared/world/coords.js';
import { SHAPE, RENDER } from '../../../shared/registry/BlockRegistry.js';
import { maskOf, pieceMid, piecesOf } from '../../../shared/world/pieces.js';
import { tintObject } from '../../../client/render/lighting/Lighting.js';
import { blockTwin } from '../../../client/render/models/blockTwin.js';
import { soundOf } from '../../../client/audio/Sound.js';

export default {
  name: 'building', order: 84, deps: ['world', 'registry', 'atlas', 'particles', 'sound', 'renderer', 'lighting', 'events', 'ecs', 'player'],
  create({ world, registry, atlas, particles: P, sound, renderer, lighting, events, ecs, player }) {
    const pops = [], col = new THREE.Color(), cam = renderer.cam, mat = id => registry.def(id)?.material, leafy = id => mat(id) === 'foliage'; 
    const chips = (x, y, z, id, n, k = 1) => P.burst(n, { x, y, z, color: atlas.palette(id), size: .13 * k, size2: .08 * k, life: leafy(id) ? 1.6 : 1.1, vy: leafy(id) ? .6 : 2.6, g: leafy(id) ? 3 : 15, drag: leafy(id) ? 2 : 0, wind: leafy(id) ? .3 : 0, kind: leafy(id) ? 3 : 0, spin: 5, floor: true, bounce: .3, lit: true }, { p: .36, v: leafy(id) ? 1.2 : 2.2, vy: 1.8, rot: true });
    // ---- flying and landing
    const flying = [], STEPS = [0, 2, 4, 7, 9]; let row = 0, rowT = -1e9; const from = new THREE.Vector3(), free = m => { renderer.scene.remove(m); m.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); }); };
    const bars = []; for (const a of [-.5, .5]) for (const b of [-.5, .5]) bars.push([1, .045, .045, 0, a, b], [.045, 1, .045, a, 0, b], [.045, .045, 1, a, b, 0]); const FG = bars.map(([w, h, d]) => new THREE.BoxGeometry(w, h, d));
    const frame = () => { const g = new THREE.Group(), mt = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }); bars.forEach((q, i) => { const m = new THREE.Mesh(FG[i], mt); m.position.set(q[3], q[4], q[5]); g.add(m); }); g.userData.mt = mt; return g; };
    /** the block as it will look at cell x, y, z; what has no twin (plants) takes the light of its own cell */
    // (glass: the twin goes early, two panes behind each other look darker than one)
    const LOOK = { atlas, registry, world, lighting }, make = (id, st, x, y, z) => blockTwin(LOOK, id, st, x, y, z) || (() => { const object = atlas.blockModel(id, 1, st), light = () => tintObject(object, lighting.lightColor(x + .5, y + .5, z + .5, col)); light(); return { object, mid: [x + .5, y + .5, z + .5], light }; })();
    function land(x, y, z, id, st, plant) {
      const T = make(id, st, x, y, z), m = T.object, X = x + .5, Y = y + .5, Z = z + .5; m.position.set(...T.mid); m.renderOrder = 5; const full = registry.shape[id] === SHAPE.CUBE, fr = full ? frame() : null; if (fr) { fr.position.set(X, Y, Z); renderer.scene.add(fr); } renderer.scene.add(m); pops.push({ m, T, fr, t: 0, clear: registry.render[id] === RENDER.TRANSPARENT, plant, tilt: (Math.random() - .5) * .16 });
    }
    events.on('placing', (it, at) => {
      if (!at || flying.length > 6 || registry.shape[at.id] === SHAPE.FLUID) return; const v = ecs.c.view.get(player), m = ecs.c.model.get(player), p = ecs.c.transform.get(player).pos;
      if (at.x + 1 > p.x - .3 && at.x < p.x + .3 && at.z + 1 > p.z - .3 && at.z < p.z + .3 && at.y + 1 > p.y && at.y < p.y + 1.8 && registry.collision[at.id] && !at.add) return;   // no room: we stand there
      if (v.cur < .8) from.set(.3, -.26, -.75).applyMatrix4(cam.matrixWorld); else if (m) (m.item || m.hand).getWorldPosition(from); else return;
      const st = at.add ?? at.state, id = at.add ? it.block : at.id, T = make(id, st, at.x, at.y, at.z), q = new THREE.Group(); q.add(T.object); q.position.copy(from); renderer.scene.add(q); const d = Math.hypot(at.x + .5 - from.x, at.y + .5 - from.y, at.z + .5 - from.z); flying.push({ m: q, T0: T, x: at.x, y: at.y, z: at.z, id, st, from: from.clone(), t: 0, T: .085 + d * .012, up: .12 + d * .05, spin: Math.random() < .5 ? 1 : -1, ok: false, s0: v.cur < .8 ? .16 : .3 });
    });
    world.onChange((x, y, z, v, old, batch) => {
      if (world.quiet.size && world.quiet.has(cellKey(x, y, z))) return;   // moved, not built or broken
      const id = cellId(v), was = cellId(old), bits = (i, w) => registry.shape[i] === SHAPE.CHUNKS ? maskOf(cellState(w)) : 0;
      if ((bits(id, v) || bits(was, old)) && (id === was || registry.def(bits(id, v) ? id : was).fullBlockId === (bits(id, v) ? was : id))) {   // small blocks: only the pieces that came or went
        if (Math.hypot(x - cam.position.x, y - cam.position.y, z - cam.position.z) > 40) return; const now = bits(id, v) || 255, then = bits(was, old) || 255, came = now & ~then, gone = then & ~now, name = bits(id, v) ? id : was, mid = m => { const q = pieceMid(piecesOf(m)[0]); return [x + q.x, y + q.y, z + q.z]; };
        if (came) { const [X, Y, Z] = mid(came); sound.play('place', { x: X, y: Y, z: Z, mat: soundOf(mat(name)), pitch: 1.35, gap: 40 }); for (const q of flying) if (q.x === x && q.y === y && q.z === z && !q.ok) { q.ok = true; q.T = Math.min(q.T, q.t + .05); } }
        if (gone) { const [X, Y, Z] = mid(gone); chips(X, Y, Z, name, 7, .6); sound.play('break', { x: X, y: Y, z: Z, mat: soundOf(mat(name)), vol: .6, pitch: 1.4, gap: 40 }); } return;
      }
      if (id === was || Math.hypot(x - cam.position.x, y - cam.position.y, z - cam.position.z) > 40) return; if (batch > 10 && Math.random() > 14 / batch) return;
      const X = x + .5, Y = y + .5, Z = z + .5, solid = i => i && registry.shape[i] !== SHAPE.NONE && registry.shape[i] !== SHAPE.FLUID;
      if (solid(was) && !(solid(id) && registry.def(id).shapeId === registry.def(was).shapeId)) { const crop = registry.shape[was] === SHAPE.CROSS; chips(X, crop ? y + .3 : Y, Z, was, crop ? 7 : batch > 10 ? 8 : 18); if (!crop) P.burst(4, { x: X, y: Y, z: Z, color: atlas.palette(was), size: .35, size2: .8, life: .5, kind: 2, a: .22, lit: true }, { p: .2, v: .8 }); sound.play('break', { x: X, y: Y, z: Z, mat: soundOf(mat(was)), vol: crop ? .4 : 1, gap: 40 }); }
      else if (solid(id)) {
        const now = performance.now(); row = now - rowT < 900 ? Math.min(row + 1, 12) : 0; rowT = now; const c = atlas.palette(id);
        sound.play('place', { x: X, y: Y, z: Z, mat: soundOf(mat(id)), pitch: batch > 4 ? 1 : .92 + STEPS[row % 5] * .06 + (row / 5 | 0) * .3, gap: 40 });
        for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + Math.random() * .4, s = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), ox = Math.cos(a) / s * .52, oz = Math.sin(a) / s * .52; P.add({ x: X + ox, y: y + .06, z: Z + oz, vx: ox * 2.4, vy: .5 + Math.random() * .5, vz: oz * 2.4, color: c[i % c.length], size: .1, size2: .04, life: .4 + Math.random() * .2, drag: 4, g: 1.5, lit: true }); }
        if (batch < 5 && pops.length < 10) {
          const plant = registry.shape[id] === SHAPE.CROSS; let f = null; for (const q of flying) if (q.x === x && q.y === y && q.z === z && !q.ok) f = q;
          if (f) { f.ok = true; f.T = Math.min(f.T, f.t + .05); }   // ours: it is about to land, hurry
          else if (registry.render[id] !== RENDER.MODEL) land(x, y, z, id, cellState(v), plant);
        }
      }
    });
    events.on('dig', (h, k) => { const id = h.id && h.onBreak ? h.id : h.x !== undefined ? world.id(h.x, h.y, h.z) : 0; if (!id) return; const f = h.prev, X = f ? (h.x + f[0]) / 2 + .5 : h.x + .5, Y = f ? (h.y + f[1]) / 2 + .5 : h.y + .5, Z = f ? (h.z + f[2]) / 2 + .5 : h.z + .5; chips(X, Y, Z, id, 4 + Math.round(k * 4), .8); sound.play('dig', { x: X, y: Y, z: Z, mat: soundOf(mat(id)), pitch: .9 + k * .35, gap: 0 }); });
    void ecs; void player;
    return {
      chips,
      update(dt) {
        for (let i = flying.length; i--;) {
          const f = flying[i], [X, Y, Z] = f.T0.mid; f.t += dt; const k = Math.min(1, f.t / f.T); let sc = f.s0 + (1 - f.s0) * k * k * (3 - 2 * k);
          if (k >= 1 && f.ok) { free(f.m); flying.splice(i, 1); if (registry.render[f.id] !== RENDER.MODEL) land(f.x, f.y, f.z, f.id, f.st, registry.shape[f.id] === SHAPE.CROSS); renderer.bump(); continue; }
          if (f.t > f.T + .35) { const u = (f.t - f.T - .35) / .16; if (u >= 1) { if (!f.ok) P.burst(5, { x: X, y: Y, z: Z, color: atlas.palette(f.id), size: .1, life: .4, g: 6, lit: true }, { p: .15, v: 1 }); free(f.m); flying.splice(i, 1); renderer.bump(); continue; } sc = 1 - u * u; f.m.rotation.y = u * 1.2; }   // the server said no
          else { const e = 1 - (1 - k) ** 1.7; f.m.position.set(f.from.x + (X - f.from.x) * e, f.from.y + (Y - f.from.y) * e + Math.sin(k * Math.PI) * f.up, f.from.z + (Z - f.from.z) * e); const r = (1 - k) ** 1.5; f.m.rotation.set(r * .9, r * 1.5 * f.spin, r * .5); }
          f.m.scale.setScalar(Math.max(.01, sc * 1.003)); f.T0.light(); renderer.bump();
        }
        for (let i = pops.length; i--;) {
          const p = pops[i]; p.t += dt; const k = p.t / .34; if (k >= 1 || p.clear && p.t > .1) { free(p.m); if (p.fr) { renderer.scene.remove(p.fr); p.fr.userData.mt.dispose(); } pops.splice(i, 1); renderer.bump(); continue; }
          // squash and stretch, never smaller than the real block underneath: wide on impact, then tall, then still
          const amp = Math.exp(-k * 4.2) * (1 - k), w = Math.cos(k * 13), y = p.plant ? 1 + .3 * amp * Math.sin(k * 14) : 1.004 + .13 * amp * Math.max(0, -w), xz = 1.004 + .15 * amp * Math.max(0, w) + .02 * amp; p.m.scale.set(xz, y, xz); if (p.plant) p.m.rotation.z = p.tilt * 2 * amp * w;
          if (p.fr) { const u = Math.min(1, k * 1.25); p.fr.scale.setScalar(1.02 + .3 * (1 - (1 - u) ** 2)); p.fr.userData.mt.opacity = .42 * (1 - u) ** 1.6; }
          p.T.light(); renderer.bump();
        }
      },
    };
  },
};
