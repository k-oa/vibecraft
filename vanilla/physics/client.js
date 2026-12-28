import { moveWithFrame, supportVelocity } from '../../shared/physics/frames.js';
// Physics (client): draws what the server simulates and lets the player touch it. Nothing is simulated here.
//   grids      (order 18) smooths each grid's replicated transform (a little ahead along its velocity), lets the
//              player collide with its blocks (physics.extraBoxes: world-space boxes around each block), carries a
//              player standing on a moving grid, and picks grid blocks for the selection (mine / build / use).
//   gridView   (order 61) one mesh per grid built from its cells with the block atlas (culled faces, simple shading),
//              round wheels turning by their replicated angle, flames on burning cells and lit burners, and a puff of
//              leaves when a fallen tree sheds them.
import { beltWay, carries } from '../../shared/world/belts.js';
import { fromSpin } from '../rotation/shared.js';
import { THREE } from '../../client/lib/three.js';
import { tintObject } from '../../client/render/lighting/Lighting.js';
import { SHAPE } from '../../shared/registry/BlockRegistry.js';
import { maskOf, pieceAt, pieceBox, pieceMid, piecesOf } from '../../shared/world/pieces.js';
import { cellKey, cellId, cellState } from '../../shared/world/coords.js';
import { createGridLight } from './gridLight.js';
import { torchPose } from '../../client/render/models/torch.js';
import { Lighting } from '../../client/render/lighting/Lighting.js';
import { key, kx, ky, kz, N6, unpack, stateCells, stateLayer } from './cells.js';

const MID = { x: .5, y: .5, z: .5 }, HALF = [.5, .5, .5];
const SHADE = [.8, .7, 1, .5, .9, .65];   // per face (+x -x +y -y +z -z), like the terrain's fixed face shades

const grids = {
  name: 'grids', order: 18, deps: ['ecs', 'physics', 'player', 'registry', 'shapes', 'net', 'system:outline', 'rules', 'wind'],
  create({ ecs, physics, player, registry, shapes, net, 'system:outline': selection, rules, wind }) {
    const c = ecs.c, all = new Map();   // entity -> {p, q, m (Matrix4), inv, cells, rev, r, center}
    const v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), q0 = new THREE.Quaternion(), foot = new THREE.Vector3();
    function state(e) {
      let g = all.get(e); if (g) return g;
      const p = c.pos.get(e), r = c.rot.get(e) || { x: 0, y: 0, z: 0, w: 1 };
      g = { e, p: new THREE.Vector3(p.x, p.y, p.z), q: new THREE.Quaternion(r.x, r.y, r.z, r.w), m: new THREE.Matrix4(), inv: new THREE.Matrix4(), slides: [], slideRev: 0, shift: 0, prev: new THREE.Matrix4(), rev: -1, cells: new Map() };
      all.set(e, g); return g;
    }
    ecs.onRemove('grid', e => { all.delete(e); wind.hot.delete(e); });
    function refreshCells(g) {
      const gc = c.grid.get(g.e); if (!gc || gc.rev === g.rev) return false;
      g.rev = gc.rev; g.cells = unpack(gc.cells);
      if (g.placed && gc.shift !== g.shift) { const d = gc.shift - g.shift; g.p.sub(v3.set(d & 255, d >> 8 & 255, d >> 16 & 255).applyQuaternion(g.q)); g.m.compose(g.p, g.q, v4.set(1, 1, 1)); g.inv.copy(g.m).invert(); } g.shift = gc.shift;   // its cells were renumbered: the blocks stay where they are
      let cx = 0, cy = 0, cz = 0, r2 = 0;
      for (const k of g.cells.keys()) { cx += kx(k) + .5; cy += ky(k) + .5; cz += kz(k) + .5; }
      const n = Math.max(1, g.cells.size); g.center = new THREE.Vector3(cx / n, cy / n, cz / n);
      for (const k of g.cells.keys()) r2 = Math.max(r2, (kx(k) + .5 - g.center.x) ** 2 + (ky(k) + .5 - g.center.y) ** 2 + (kz(k) + .5 - g.center.z) ** 2);
      g.r = Math.sqrt(r2) + .9;
      return true;
    }
    /** blocks on their way (gridMoves): {id, dir, keys, ghost, u: 0..1, out, fling}; u runs by itself and waits for the server when something is in the way */
    function slide(g, dt) {
      const l = c.gridMoves.get(g.e)?.list || [], was = g.slides; if (!l.length && !was.length) return;
      g.slides = l.map(m => { const o = was.find(q => q.id === m.id), s = o || { id: m.id, dir: m.dir, u: 0, out: m.out, fling: m.fling }; if (s.raw !== m.keys && (!s.raw || s.raw.length !== m.keys.length || m.keys.some((k, i) => k !== s.raw[i]))) { s.keys = new Set(m.keys); s.ghost = unpack(m.ghost); s.raw = m.keys; g.slideRev++; } s.u = Math.max(s.u, Math.min(1, s.u + dt / m.t, m.p + .45)); return s; });
      if (was.some(s => !g.slides.includes(s))) g.slideRev++;
    }
    const worldCenter = g => v4.copy(g.center).applyMatrix4(g.m);

    // ---- the player bumps into grid blocks: an axis-aligned box around each (rotated) block, a little smaller
    const boxes = [], HALF = .5;
    physics.extraBoxes = (lo, hi) => {
      boxes.length = 0;
      for (const g of all.values()) {
        if (!g.center) continue;
        const ctr = worldCenter(g), pad = g.r + 1;
        if (ctr.x + pad < lo[0] || ctr.x - pad > hi[0] || ctr.y + pad < lo[1] || ctr.y - pad > hi[1] || ctr.z + pad < lo[2] || ctr.z - pad > hi[2]) continue;
        const e = g.m.elements, ex = HALF * (Math.abs(e[0]) + Math.abs(e[4]) + Math.abs(e[8])) * .85, ey = HALF * (Math.abs(e[1]) + Math.abs(e[5]) + Math.abs(e[9])) * .85, ez = HALF * (Math.abs(e[2]) + Math.abs(e[6]) + Math.abs(e[10])) * .85;
        for (const [k, b] of g.cells) {
          if (!registry.collision[b.id] || registry.props(b.id).brittle || registry.def(b.id).ghost) continue;   // leaves: soft (like on the server)
          const tiny = registry.shape[b.id] === SHAPE.CHUNKS, h = tiny ? .5 : 1, ax = ex * h, ay = ey * h, az = ez * h;
          const s = g.slides.length ? g.slides.find(o => o.keys.has(k)) : null, u = s ? s.u - 1 : 0, D = s ? N6[s.dir] : N6[0];
          for (const at of tiny ? piecesOf(maskOf(b.state)).map(pieceMid) : [MID]) {
            v3.set(kx(k) + at.x + D[0] * u, ky(k) + at.y + D[1] * u, kz(k) + at.z + D[2] * u).applyMatrix4(g.m);
            if (v3.x + ax < lo[0] || v3.x - ax > hi[0] || v3.y + ay < lo[1] || v3.y - ay > hi[1] || v3.z + az < lo[2] || v3.z - az > hi[2]) continue;
            boxes.push([v3.x - ax, v3.y - ay, v3.z - az, v3.x + ax, v3.y + ay, v3.z + az, g, s, k]);
          }
        }
      }
      return boxes;
    };
    /** the grid block the player stands on (its top within a little of the feet: a rising deck may already have
     *  pushed into them), or null */
    function support() {
      const p = c.transform.get(player).pos, b = c.body.get(player); if (!b || b.vy > 2 || c.climb.has(player)) return null;
      const lo = [p.x - .25, p.y - .15, p.z - .25], hi = [p.x + .25, p.y + .35, p.z + .25];
      let best = null; for (const bx of physics.extraBoxes(lo, hi)) if (bx[6] && bx[4] - p.y > -.15 && bx[4] - p.y < .35 && (!best || bx[4] > best[4])) best = bx;
      return best;
    }

    // ---- picking grid blocks (selection.js asks every picker; the nearest hit wins)
    const ro = new THREE.Vector3(), rd = new THREE.Vector3();
    function raycast(o, d, maxT) {
      let best = null;
      for (const g of all.values()) {
        if (!g.center) continue;
        const ctr = worldCenter(g), t0 = v3.copy(ctr).sub(o).dot(d); if (t0 + g.r < 0 || t0 - g.r > maxT) continue;
        if (v3.copy(ctr).sub(o).lengthSq() - t0 * t0 > g.r * g.r) continue;
        ro.copy(o).applyMatrix4(g.inv); rd.copy(d).transformDirection(g.inv);
        const h = walk(g, ro, rd, best ? best.t : maxT);
        if (h) best = h;
      }
      return best;
    }
    function walk(g, o, d, maxT) {
      let x = Math.floor(o.x), y = Math.floor(o.y), z = Math.floor(o.z);
      const sx = Math.sign(d.x), sy = Math.sign(d.y), sz = Math.sign(d.z);
      const tdx = sx ? Math.abs(1 / d.x) : Infinity, tdy = sy ? Math.abs(1 / d.y) : Infinity, tdz = sz ? Math.abs(1 / d.z) : Infinity;
      let tx = sx ? (sx > 0 ? x + 1 - o.x : o.x - x) * tdx : Infinity, ty = sy ? (sy > 0 ? y + 1 - o.y : o.y - y) * tdy : Infinity, tz = sz ? (sz > 0 ? z + 1 - o.z : o.z - z) * tdz : Infinity;
      for (let n = 0; n < 256; n++) {
        if (x >= 0 && y >= 0 && z >= 0 && x < 256 && y < 256 && z < 256) {
          const k = key(x, y, z), b = g.cells.get(k);
          if (b && !registry.def(b.id).ghost) {   // (the hub of a windmill: one touches the block it is in)
            const info = shapes.info(b.id, b.state), hit = physics._rayBoxes(info.boxes.length ? info.boxes : [[0, 0, 0, 1, 1, 1]], o.x - x, o.y - y, o.z - z, d.x, d.y, d.z);
            if (hit && hit.t <= maxT) return makeHit(g, x, y, z, b, hit.face, hit.t, o, d);
          }
        }
        const tmin = Math.min(tx, ty, tz); if (tmin > maxT) return null;
        if (tx === tmin) { x += sx; tx += tdx; } else if (ty === tmin) { y += sy; ty += tdy; } else { z += sz; tz += tdz; }
      }
      return null;
    }
    function makeHit(g, x, y, z, b, face, t, o, d) {
      const wp = new THREE.Vector3(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t).applyMatrix4(g.m), id = c.net.get(g.e)?.id;
      const small = registry.shape[b.id] === SHAPE.CHUNKS, sub = pieceAt(o.x + d.x * t - x, o.y + d.y * t - y, o.z + d.z * t - z, face);
      const send = (type, extra = {}) => net.send(type, { e: id, x, y, z, sub, ...extra });
      return {
        grid: g.e, x, y, z, face, t, id: b.id, state: b.state, px: wp.x, py: wp.y, pz: wp.z, c: ['g', g.e, x, y, z, small ? sub : 0],
        onBreak: () => send('grid_break'),
        onPlace: item => send('grid_place', { item: item.id, face, at: [o.x + d.x * t - x - .5, o.y + d.y * t - y - .5, o.z + d.z * t - z - .5] }),
        onUse: item => send('grid_use', { item: item.id, face, at: [o.x + d.x * t - x - .5, o.y + d.y * t - y - .5, o.z + d.z * t - z - .5] }),
        // fit an outline / crack box to this block: its shape's bounds, placed and turned with the grid
        fit(obj, grow) {
          const bs = small ? [pieceBox(sub)] : shapes.info(b.id, b.state).boxes, bb = [1, 1, 1, 0, 0, 0];
          for (const q of bs.length ? bs : [[0, 0, 0, 1, 1, 1]]) for (let k = 0; k < 3; k++) { bb[k] = Math.min(bb[k], q[k]); bb[k + 3] = Math.max(bb[k + 3], q[k + 3]); }
          obj.scale.set(bb[3] - bb[0] + grow, bb[4] - bb[1] + grow, bb[5] - bb[2] + grow);
          obj.position.set(x + (bb[0] + bb[3]) / 2, y + (bb[1] + bb[4]) / 2, z + (bb[2] + bb[5]) / 2).applyMatrix4(g.m);
          obj.quaternion.copy(g.q);
        },
      };
    }
    selection.addPicker(raycast);

    /** where the point p [x, y, z] (0..1) of cell k is in the world now, blocks on their way (pistons) included */
    function place(g, k, p, out) {
      const s = g.slides.length ? g.slides.find(o => o.keys.has(k)) : null, u = s ? s.u - 1 : 0, D = s ? N6[s.dir] : N6[0];
      return out.set(kx(k) + p[0] + D[0] * u, ky(k) + p[1] + D[1] * u, kz(k) + p[2] + D[2] * u).applyMatrix4(g.m);
    }
    return {
      all, state, refreshCells, raycast, hitAt: makeHit, place,
      update(dt) {
        const body = c.body.get(player);
        if (body) body.supportVelocity = null;
        const sup = support(), on = sup && sup[6], deck = sup && sup[8];
        const k = Math.min(1, dt * 14);
        for (const [e] of c.grid) {
          const g = state(e), p = c.pos.get(e), r = c.rot.get(e), v = c.vel.get(e), age = Math.min(.12, c.netAge.get(e)?.t || 0);
          if (!p || !r) continue;
          refreshCells(g); slide(g, dt);
          g.prev.copy(g.m);
          // a little ahead along the velocity (the server sends 20 updates a second), then smoothed
          v3.set(p.x + (v ? v.x * age : 0), p.y + (v ? v.y * age : 0), p.z + (v ? v.z * age : 0));
          if (!g.placed) { g.p.copy(v3); g.q.set(r.x, r.y, r.z, r.w); g.placed = true; }
          g.p.lerp(v3, k); g.q.slerp(q0.set(r.x, r.y, r.z, r.w), k);
          g.m.compose(g.p, g.q, v4.set(1, 1, 1)); g.inv.copy(g.m).invert();
          // heat aboard (lit burners, burning blocks): the same list as on the server, so predicted gliders feel it too
          let n = 0; v4.set(0, 0, 0); const gf = stateCells(c.gridState.get(e), 'fire');
          const add = k => { v4.x += kx(k) + .5; v4.y += ky(k) + .5; v4.z += kz(k) + .5; n++; };
          if (g.burnRev !== g.rev) { g.burnRev = g.rev; g.lit = [...g.cells].filter(([, b]) => registry.def(b.id).machine?.burner && b.state & 16).map(([k]) => k); }
          for (const k of g.lit) add(k); if (!n && gf) for (const k of gf) add(k);
          if (n) { v4.multiplyScalar(1 / n).applyMatrix4(g.m); wind.hot.set(e, { x: v4.x, y: v4.y, z: v4.z, n }); } else wind.hot.delete(e);
        }
        // standing on a moving grid: move with it (the foot point follows the grid's motion this frame)
        if (on && all.has(on.e)) {
          const t = c.transform.get(player), fp = v3.set(t.pos.x, t.pos.y, t.pos.z);
          const moved = moveWithFrame(fp, on.prev.elements, on.m.elements, foot);
          const under = on.cells.get(deck); if (under && registry.def(under.id).rotor === 'belt' && carries(under.state)) { const S = stateLayer(c.gridState.get(on.e), 'spin'), i = S ? S.cells.indexOf(deck) : -1; if (i >= 0) { const d = beltWay(under.state), w = fromSpin(S.parts[i]) * rules.belts.radius * dt; v4.set(d.x * w, 0, d.z * w).applyQuaternion(on.q); moved.add(v4); } }   // it stands on a belt of the machine
          if (moved.distanceTo(fp) < 2) {
            t.pos.copy(moved);
            const linear = c.vel.get(on.e), motion = c.deckMotion.get(on.e);
            if (linear && motion) body.supportVelocity = supportVelocity(t.pos, linear, motion);
          }
          // never left inside the deck: stand on its top (the extra boxes are rebuilt from the new transform)
          const top = support(); if (top && top[4] > t.pos.y) { t.pos.y = top[4]; const b = c.body.get(player); if (b.vy < 0) b.vy = 0; b.ground = true; }
        }
      },
    };
  },
};

// ---- meshes -----------------------------------------------------------------------------------------------------------
// light: {corner()} of the machine's own glowing blocks (gridLight.js), or null. Attribute `glow`: that light at the corner (r, g, b) and how open the corner is (the
// shading in nooks, the same rule as the terrain's: rust/src/mesh.rs face_light)
function buildMesh(cells, registry, shapes, atlas, light = null) {
  const pos = [], uv = [], col = [], idx = [], glow = [], q = [0, 0, 0], C = [0, 0, 0], br = [0, 0, 0, 0], NT = atlas.NT;
  const solid = k => { const b = cells.get(k); return b && registry.isOpaqueCube(b.id) && !registry.def(b.id).machine?.wheel; };
  const full = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < 256 && y < 256 && z < 256 && solid(key(x, y, z)) ? 1 : 0;
  /** 1 = open .. .4 = a corner between two walls */
  const nook = (p, ax, s) => {
    const u = (ax + 1) % 3, v = (ax + 2) % 3, at = (i, j) => { C[ax] = Math.floor(p[ax] + s * .01); C[u] = Math.floor(p[u] + i * .01); C[v] = Math.floor(p[v] + j * .01); return full(C[0], C[1], C[2]); };
    const a = at(-1, -1), b = at(1, -1), c = at(-1, 1), d = at(1, 1); if (b && c || a && d) return .4; return 1 - .2 * (a + b + c + d);
  };
  for (const [k, b] of cells) {
    const def = registry.def(b.id); if (def.machine?.wheel || (def.rotor || def.model) && def.render === 'model' || registry.shape[b.id] === SHAPE.TORCH) continue;   // drawn by their own views
    const x = kx(k), y = ky(k), z = kz(k), cube = registry.isOpaqueCube(b.id);
    if (registry.shape[b.id] === SHAPE.CROSS) {   // plants: two diagonal planes, seen from both sides
      const t = registry.tile(b.id, 0); if (light) light.corner([x + .5, y + .5, z + .5], 1, 1, q); else q[0] = q[1] = q[2] = 0;
      for (const [x0, z0, x1, z1] of [[.0625, .0625, .9375, .9375], [.0625, .9375, .9375, .0625]]) {
        const o = pos.length / 3; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { pos.push(x + (u ? x1 : x0), y + v * .9, z + (u ? z1 : z0)); uv.push((t + (u ? .995 : .005)) / NT, v); col.push(1, 1, 1); glow.push(q[0], q[1], q[2], 1); }
        idx.push(o, o + 1, o + 2, o, o + 2, o + 3, o, o + 2, o + 1, o, o + 3, o + 2);
      }
      continue;
    }
    const bs = cube ? [[0, 0, 0, 1, 1, 1]] : shapes.info(b.id, b.state).boxes;
    for (const bx of bs) for (let f = 0; f < 6; f++) {
      if (cube) { const [dx, dy, dz] = N6[f], nx = x + dx, ny = y + dy, nz = z + dz; if (nx >= 0 && ny >= 0 && nz >= 0 && nx < 256 && ny < 256 && nz < 256 && solid(key(nx, ny, nz))) continue; }
      quad(pos, uv, col, idx, x, y, z, bx, f, registry.boxTile(b.id, bx, f), NT, SHADE[f]);
      for (let i = 0; i < 4; i++) {
        const j = pos.length - 12 + i * 3, p = [pos[j], pos[j + 1], pos[j + 2]], s = f & 1 ? -1 : 1, open = nook(p, f >> 1, s); if (light) light.corner(p, f >> 1, s, q);
        glow.push(q[0], q[1], q[2], open); br[i] = open * (.3 + Math.max(q[0], q[1], q[2]));
      }
      if (br[1] + br[3] > br[0] + br[2] + 1e-4) { const n = idx.length - 6, o = pos.length / 3 - 4, w = idx[n + 1] === o + 1; idx.splice(n, 6, ...(w ? [o + 1, o + 2, o + 3, o + 1, o + 3, o] : [o + 1, o + 3, o + 2, o + 1, o, o + 3])); }   // the two triangles meet along the brighter diagonal
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('glow', new THREE.Float32BufferAttribute(glow, 4)); g.setIndex(idx); g.computeBoundingSphere();
  return g;
}
// one face of box b (cell-local 0..1) of the cell at x,y,z; texture coordinates like Atlas.blockModel
function quad(pos, uv, col, idx, x, y, z, b, f, tile, NT, shade) {
  const ax = f >> 1, pos1 = f & 1 ? 0 : 1, u = ax === 0 ? 2 : 0, v = ax === 1 ? 2 : 1, plane = pos1 ? b[ax + 3] : b[ax];
  const base = pos.length / 3, corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
  for (const [cu, cv] of corners) {
    const p = [0, 0, 0]; p[ax] = plane; p[u] = cu ? b[u + 3] : b[u]; p[v] = cv ? b[v + 3] : b[v];
    pos.push(x + p[0], y + p[1], z + p[2]);
    uv.push((tile + Math.min(.995, Math.max(.005, p[u]))) / NT, p[v]); col.push(shade, shade, shade);   // inset: no bleeding from the next tile
  }
  // winding: corners go +u then +v, whose normal is -x, -y, +z; flip the others so every face points outwards
  const flip = ax === 2 ? !pos1 : !!pos1;
  if (flip) idx.push(base, base + 2, base + 1, base, base + 3, base + 2); else idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** the machines' material: the light of the place it is in (u: one value for all of it) and the baked light of its own torches, added up like the terrain's (Lighting.mix) */
function gridMaterial(map, u) {
  const m = new THREE.MeshBasicMaterial({ map, vertexColors: true, alphaTest: .5 });   /* leaves: cutout */
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = 'attribute vec4 glow; varying vec4 vGlow;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGlow = glow;');
    s.fragmentShader = 'uniform vec3 gSky, gBlock, gSea; uniform float gGamma, gAo; varying vec4 vGlow;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec3 gl = clamp(max(vGlow.rgb, gBlock), 0., 1.); gl = min(vec3(1.), gSky + gl / (4. - 3. * gl)); vec3 gi = 1. - gl;
      gl += (1. - gi * gi * gi * gi - gl) * gGamma; diffuseColor.rgb *= max(gl * .96 + .03, gSea) * mix(1., vGlow.a, gAo);`);
  };
  m.customProgramCacheKey = () => 'machine'; return m;
}
/** a wheel's geometry (axle along y): groups tread / face / face, used by placed wheels and by wheels of machines */
function wheelGeometry(atlas, tile, WR) {
  const g = new THREE.CylinderGeometry(WR, WR, .5, 16), uvs = g.attributes.uv, done = new Set();
  for (const gr of g.groups.slice(1)) for (let i = gr.start; i < gr.start + gr.count; i++) { const vi = g.index.getX(i); if (!done.has(vi)) { done.add(vi); uvs.setX(vi, (tile + uvs.getX(vi)) / atlas.NT); } }   // caps show the wheel tile
  return g;
}
// Wheels placed in the world (blocks.json render "model") already look like wheels: round, standing on their axle, before
// the wrench ever touches them. One instanced mesh; the list follows the world's edits.
const wheelBlocks = {
  name: 'wheelBlocks', order: 61, deps: ['world', 'registry', 'renderer', 'atlas', 'lighting', 'rules'],
  create({ world, registry, renderer, atlas, lighting, rules }) {
    const list = new Map(), MAX = 512, tile = registry.tiles.indexOf('wheel_face'), face = new THREE.MeshLambertMaterial({ map: atlas.canvasTex }), isWheel = id => !!registry.def(id)?.machine?.wheel;
    const mesh = new THREE.InstancedMesh(wheelGeometry(atlas, tile, rules.physics.wheelRadius), [new THREE.MeshLambertMaterial({ color: 0x5a6480 }), face, face], MAX);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3).fill(1), 3); mesh.count = 0; mesh.frustumCulled = false; mesh.userData.noTint = true; renderer.scene.add(mesh);
    let dirty = true, t = 0; const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), col = new THREE.Color();
    const onCell = (x, y, z, v) => { const k = cellKey(x, y, z); if (isWheel(cellId(v))) { list.set(k, { x, y, z, ax: cellState(v) % 3 }); dirty = true; } else if (list.delete(k)) dirty = true; };
    world.onEdit(onCell); for (const [k, v] of world.edits) { const c = world.unkey(k); onCell(c[0], c[1], c[2], v); }
    return { update(dt) {
      if (!dirty && (!list.size || (t += dt) < .5)) return; t = 0; dirty = false; let n = 0;
      for (const w of list.values()) { if (n >= MAX) break; e.set(w.ax === 2 ? Math.PI / 2 : 0, 0, w.ax === 1 ? Math.PI / 2 : 0); mesh.setMatrixAt(n, M.compose(p.set(w.x + .5, w.y + .5, w.z + .5), q.setFromEuler(e), one)); mesh.setColorAt(n++, lighting.lightColor(w.x + .5, w.y + .5, w.z + .5, col)); }
      mesh.count = n; mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true; renderer.bump();
    } };
  },
};

const gridView = {
  name: 'gridView', order: 61, deps: ['ecs', 'renderer', 'atlas', 'registry', 'shapes', 'lighting', 'arcs', 'system:lighting', 'system:grids', 'system:fireView', 'rules', 'liquids'],
  create({ ecs, renderer, atlas, registry, shapes, lighting, arcs, liquids, 'system:lighting': light, 'system:grids': grids, 'system:fireView': fire, rules }) {
    const c = ecs.c, MAX_FLAMES = 48, views = new Map(), LC = new THREE.Color(), LC2 = new THREE.Color(), PA = Lighting.newParts(), PB = Lighting.newParts(), OT = [0, 0, 0], REACH = 26, gl = createGridLight({ registry, liquids, shapes }), P3 = new THREE.Vector3(), WR = rules.physics.wheelRadius;
    const tread = new THREE.MeshBasicMaterial({ color: 0x5d6066 }), face = new THREE.MeshBasicMaterial({ map: atlas.canvasTex }), wheelTile = registry.tile(registry.id('wheel'), 0);
    const leafMat = new THREE.MeshBasicMaterial({ color: 0x52c46b }), leafGeo = new THREE.BoxGeometry(.18, .18, .18);
    const puffs = [];
    const dispose = v => { for (const f of v.burn) f.removeFromParent(); v.root.removeFromParent(); v.mesh.geometry.dispose(); for (const o of v.moving) o.mesh.geometry.dispose(); };
    const gone = v => { v.mat.dispose(); };
    ecs.onRemove('grid', e => { const v = views.get(e); if (v) { dispose(v); gone(v); views.delete(e); renderer.bump(); } });
    function wheelMesh(axis) {
      const g = wheelGeometry(atlas, wheelTile, WR);
      const m = new THREE.Mesh(g, [tread, face, face]);
      const holder = new THREE.Group(), turn = new THREE.Group(); holder.add(turn); turn.add(m);
      if (axis === 2) m.rotation.x = Math.PI / 2; else m.rotation.z = Math.PI / 2;   // the axle along x (state 0 / 1) or z
      return { holder, spin: turn, axis };
    }
    function rebuild(v, g) {
      const old = v.shift === g.shift ? v.cells : null, still = g.slides.length ? new Map([...g.cells].filter(([k]) => !g.slides.some(s => s.keys.has(k)))) : g.cells; v.shift = g.shift; v.slideRev = g.slideRev;
      const baked = gl.bake(g.cells), light = baked && { corner: (p, ax, s, out) => gl.corner(baked, p, ax, s, out) };
      v.src = baked ? gl.sources(g.cells) : [];
      v.mesh.geometry.dispose(); v.mesh.geometry = buildMesh(still, registry, shapes, atlas, light);
      for (const o of v.moving) { o.mesh.geometry.dispose(); o.mesh.removeFromParent(); } v.moving = [];
      for (const s of g.slides) for (const [cells, from] of [[new Map([...s.keys].filter(k => g.cells.has(k)).map(k => [k, g.cells.get(k)])), -1], [s.ghost, 0]]) if (cells.size) { const o = { s, from, mesh: new THREE.Mesh(buildMesh(cells, registry, shapes, atlas, light), v.mat) }; v.root.add(o.mesh); v.moving.push(o); }
      for (const w of v.wheels) w.holder.removeFromParent();
      v.wheels = []; v.flames = [];
      for (const f of v.fireMeshes) f.removeFromParent(); v.fireMeshes = [];
      for (const [k, b] of g.cells) {
        const def = registry.def(b.id);
        if (def.machine?.wheel) { const w = wheelMesh(b.state % 3 === 2 ? 2 : 1); w.at = [kx(k) + .5, ky(k) + .5, kz(k) + .5]; { const l = baked ? Math.max(0, baked.level(kx(k), ky(k), kz(k))) : 0; w.own = l ? [(l >> 8) / 15, (l >> 4 & 15) / 15, (l & 15) / 15] : null; } w.slide = g.slides.find(s => s.keys.has(k)); w.holder.position.set(...w.at); v.root.add(w.holder); v.wheels.push(w); }
        if (def.lit && b.state & 16) { const f = fire.flames(1, 4); f.scale.setScalar(.62); f.position.set(kx(k) + .5, ky(k) + .38, kz(k) + .5); v.root.add(f); v.fireMeshes.push(f); }
      }
      // leaves that came off: a short puff of leaf bits where they were
      if (old) {
        let n = 0;
        for (const [k, b] of old) if (!g.cells.has(k) && registry.props(b.id).brittle && n++ < 40) {
          const p = new THREE.Vector3(kx(k) + .5, ky(k) + .5, kz(k) + .5).applyMatrix4(g.m), m = new THREE.Mesh(leafGeo, leafMat);
          m.position.copy(p); renderer.scene.add(m); puffs.push({ m, v: new THREE.Vector3((Math.random() - .5) * 3, Math.random() * 3, (Math.random() - .5) * 3), t: 0 });
        }
      }
      v.cells = g.cells; v.rev = g.rev;
    }
    return {
      update(dt) {
        for (const [e, g] of grids.all) {
          if (!g.center) continue;
          let v = views.get(e);
          if (!v) { const u = { gSky: { value: new THREE.Vector3(1, 1, 1) }, gBlock: { value: new THREE.Vector3() }, gSea: { value: new THREE.Vector3() }, gGamma: { value: 0 }, gAo: { value: 1 } }, mat = gridMaterial(atlas.canvasTex, u); v = { root: new THREE.Group(), mat, u, src: [], mesh: new THREE.Mesh(new THREE.BufferGeometry(), mat), wheels: [], moving: [], fireMeshes: [], burn: [], rev: -1, cells: null }; v.root.add(v.mesh); v.root.matrixAutoUpdate = false; renderer.scene.add(v.root); views.set(e, v); }
          if (v.rev !== g.rev || v.slideRev !== g.slideRev) rebuild(v, g);
          for (const o of v.moving) { const D = N6[o.s.dir], u = o.from + o.s.u; o.mesh.position.set(D[0] * u, D[1] * u, D[2] * u); }
          for (const w of v.wheels) if (w.slide) { const D = N6[w.slide.dir], u = w.slide.u - 1; w.holder.position.set(w.at[0] + D[0] * u, w.at[1] + D[1] * u, w.at[2] + D[2] * u); }
          v.root.matrix.copy(g.m); v.root.matrixWorldNeedsUpdate = true;
          const wa = c.wheels.get(e);
          v.wheels.forEach((w, i) => { const a = wa && wa.a[i] || 0; if (w.axis === 2) w.spin.rotation.set(0, 0, a); else w.spin.rotation.set(a, 0, 0); });
          // burning cells: the same flames as in the world. They stand upright however the block lies; of a big fire as many as fit
          const gf = stateCells(c.gridState.get(e), 'fire'), want = gf ? Math.min(MAX_FLAMES, gf.length) : 0, skip = want ? gf.length / want : 1;
          while (v.burn.length < want) { const f = fire.flames(.5, 4 | 1 | 2 | 16 | 32); renderer.scene.add(f); v.burn.push(f); }
          while (v.burn.length > want) v.burn.pop().removeFromParent();
          for (let i = 0; i < want; i++) { const k = gf[Math.floor(i * skip)], f = v.burn[i]; f.position.set(kx(k) + .5, ky(k) + .5, kz(k) + .5).applyMatrix4(g.m); }   // from the block's middle
          if (want) { const k = gf[Math.random() * gf.length | 0], w = P3.set(kx(k) + .5, ky(k) + 1, kz(k) + .5).applyMatrix4(g.m); light.addSource(w.x, w.y, w.z, [13, 8, 3]); }
          // live metal: arcs crawl over its blocks
          const S = stateLayer(c.gridState.get(e), 'charge'), L = S || stateLayer(c.gridState.get(e), 'weak'), red = !S, live = L && L.cells;   // red: only the weak current of a lever
          if (live) for (let i = Math.min(18, 4 + live.length * .5) * dt * 9; i > 0; i--) {
            if (Math.random() > i) break; const j = Math.random() * live.length | 0, k = live[j], f = Math.random() * 6 | 0, blk = g.cells.get(k), some = blk && registry.shape[blk.id] === SHAPE.CHUNKS ? piecesOf(L.parts[j] || maskOf(blk.state)) : null, B = some ? pieceBox(some[Math.random() * some.length | 0]) : [0, 0, 0, 1, 1, 1], on = () => { const p = [0, 1, 2].map(i => B[i] + Math.random() * (B[i + 3] - B[i])); p[f >> 1] = f & 1 ? B[f >> 1] - .03 : B[(f >> 1) + 3] + .03; const q = P3.set(kx(k) + p[0], ky(k) + p[1], kz(k) + p[2]).applyMatrix4(g.m); return [q.x, q.y, q.z]; }, a = on(), b = on();
            arcs.add({ a, b, w: red ? .034 : .03, hot: red ? .12 : .92, life: .07 + Math.random() * .09, jag: .2, color: red ? Math.random() < .3 ? 0xff5a3c : 0xff2a1e : Math.random() < .3 ? 0xfbff86 : 0x8ff8e2, fork: !red && Math.random() < .25 ? 1 : 0 }); light.addSource(a[0], a[1], a[2], red ? [5, 1, 1] : [5, 9, 11]);
          }
          // light: the brighter of the centre and above the top (the centre of a solid machine is inside blocks: dark)
          // its own torches are baked into its blocks: of the dynamic light only what others give counts here
          const w = g.center.clone().applyMatrix4(g.m), own = v.src.length > 0, at = (y, P) => lighting.parts(w.x, y, w.z, P, own ? light.others(e, w.x, y, w.z, OT) : null);
          let P = at(w.y, PA); lighting.mix(P, LC); lighting.mix(at(w.y + g.r, PB), LC2); if (LC2.r + LC2.g + LC2.b > LC.r + LC.g + LC.b) { LC.copy(LC2); P = PB; }
          v.u.gSky.value.fromArray(P.sky); v.u.gBlock.value.fromArray(P.block); v.u.gSea.value.fromArray(P.sea); v.u.gGamma.value = lighting.O.brightness; v.u.gAo.value = lighting.O.ao;
          for (const wh of v.wheels) tintObject(wh.holder, wh.own ? lighting.mix(P, LC2, wh.own) : LC);
          // what glows on it lights the world around, like a torch in a hand; it goes along with whatever the machine does
          for (const s of v.src) {
            grids.place(g, s.k, registry.shape[s.c.id] === SHAPE.TORCH ? torchPose(s.c.state).tip : HALF, P3); const q = renderer.cam.position;
            if (Math.abs(P3.x - q.x) < REACH && Math.abs(P3.y - q.y) < REACH && Math.abs(P3.z - q.z) < REACH) light.addSource(P3.x, P3.y, P3.z, s.emit, e);
          }
        }
        for (let i = puffs.length - 1; i >= 0; i--) {
          const p = puffs[i]; p.t += dt; p.v.y -= 6 * dt; p.m.position.addScaledVector(p.v, dt); p.m.rotation.x += dt * 4; p.m.scale.setScalar(Math.max(.01, 1 - p.t / 1.2));
          if (p.t > 1.2) { p.m.removeFromParent(); puffs.splice(i, 1); }
        }
        if (views.size || puffs.length) renderer.bump();
      },
    };
  },
};

export default { systems: [grids, gridView, wheelBlocks] };
