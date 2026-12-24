// Belts (client): where they carry (the same field as on the server) and, while a belt is being put up, a strap from the first shaft to the hand.
import { THREE } from '../../client/lib/three.js';
import { cellId, cellState } from '../../shared/world/coords.js';
import { beltField } from './shared.js';

const beltView = {
  name: 'beltView', order: 62.6, deps: ['world', 'physics', 'registry', 'rules', 'cellStates', 'carry', 'net', 'replica', 'renderer', 'atlas', 'particles', 'sound', 'hotbar', 'ecs', 'player', 'system:grids'],
  create({ world, physics, registry, rules, cellStates, carry, net, replica, renderer, atlas, particles: P, sound, hotbar, ecs, player, 'system:grids': grids }) {
    const field = beltField({ world, physics, registry, spin: cellStates.layer('spin'), carry, rules }), on = (x, y, z, v) => { const id = cellId(v); if (id === field.ID || field.all.size) field.set(x, y, z, id, cellState(v)); };
    world.onEdit(on); for (const [k, v] of world.edits) { const c = world.unkey(k); on(c[0], c[1], c[2], v); }
    const box = new THREE.BoxGeometry(1, 1, 1), U = box.attributes.uv, tile = atlas.names.indexOf('belt'); for (let i = 0; i < U.count; i++) U.setX(i, (tile + .01 + U.getX(i) * .98) / atlas.NT);
    const strap = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ map: atlas.canvasTex }), 40); strap.count = 0; strap.frustumCulled = false; renderer.scene.add(strap);
    let mine = null; const A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(), at = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
    /** middle of the picked shaft -> A */
    function first() { A.set(mine.x + .5, mine.y + .5, mine.z + .5); if (!mine.e) return true; const g = grids.all.get(replica.local(mine.e)); if (!g) return false; const s = g.shift || 0; A.x += s & 255; A.y += s >> 8 & 255; A.z += s >> 16 & 255; A.applyMatrix4(g.m); return true; }
    net.on('belt_pick', m => { mine = m.on ? { ...m } : null; if (mine && first()) { P.burst(8, { x: A.x, y: A.y, z: A.z, color: atlas.palette(field.ID), size: .09, size2: .04, life: .4, g: 9 }, { p: .3, v: 1.6, vy: 1 }); sound.play('place', { x: A.x, y: A.y, z: A.z, mat: 'cloth', pitch: 1.2 }); } });
    return {
      field, get picked() { return mine; },
      update() {
        const p = ecs.c.transform.get(player)?.pos; if (!mine || !p || hotbar.current()?.action !== 'belt' || !first()) { strap.count = 0; return; }
        B.set(p.x, p.y + .95, p.z); D.subVectors(B, A); const l = D.length(); if (l < .3 || l > rules.belts.max + 8) { strap.count = 0; return; } const n = Math.min(40, Math.ceil(l * 3)); D.divideScalar(l); let k = 0;
        for (let i = 0; i < n; i++) { const u = (i + .5) / n; at.lerpVectors(A, B, u); at.y -= Math.sin(u * Math.PI) * Math.min(.6, l * .06); if (at.distanceTo(renderer.cam.position) < 1) continue; Q.setFromUnitVectors(Z, D); M.compose(at, Q, S.set(.2, .05, l / n * 1.02)); strap.setMatrixAt(k++, M); }
        strap.count = k; strap.instanceMatrix.needsUpdate = true; renderer.bump();
      },
    };
  },
};
export default { systems: [beltView] };
