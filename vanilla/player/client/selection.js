// Picking and the block outline (Project 2). pick(ndcX, ndcY) casts from the camera through that screen point against the
// real block shapes (liquids are ignored, like air: water cannot be mined) and returns the hit (x,y,z, face, py, prev = cell in front of the face, t, c=[x,y,z]) when it is
// within reach of the player, else null. `ray` keeps the last camera ray (items aim along it).
// Outline (Bedrock touch style): while a finger is on the screen, the block under it gets a thin dark outline that fits
// the block's shape. Hidden while aiming or with the emote menu open.
import { THREE } from '../../../client/lib/three.js';
import { SHAPE } from '../../../shared/registry/BlockRegistry.js';
import { cellKey } from '../../../shared/world/coords.js';
import { pieceAt, pieceBox } from '../../../shared/world/pieces.js';

const PICK_RANGE = 14;
export default {
  name: 'outline', order: 88, deps: ['ecs', 'player', 'hotbar', 'world', 'renderer', 'physics', 'registry', 'rules', 'system:emote'],
  create({ ecs, player, hotbar, world, renderer, physics, registry, rules, 'system:emote': emotes }) {
    const c = ecs.c, cam = renderer.cam, ray = new THREE.Raycaster(), REACH = rules.player.reach;
    // other things that can be picked (vanilla/physics: blocks of moving grids): picker(origin, dir, maxT) -> hit with
    // t, px/py/pz (world point) and onBreak / onPlace(item) / onUse(item) / fit(obj, grow) of its own
    // wide pickers do the same for an item with "wide" (items.json: the slimeball) with everything that is drawn of a thing, not only what is solid (the paddles of a wheel)
    const pickers = [], wides = [], RING = Array.from({ length: 12 }, (_, i) => [Math.cos(i * Math.PI / 3) * (i < 6 ? .5 : 1), Math.sin(i * Math.PI / 3) * (i < 6 ? .5 : 1)]);
    /** what is under the finger; with a wide item also a machine or something that turns right beside it, when there is only landscape under it */
    function pick(sx = 0, sy = 0) {
      const wide = hotbar.current()?.wide; if (!wide) return cast(sx, sy);
      const ours = h => h && (h.fit || registry.def(h.id)?.rotor), h = cast(sx, sy, true); if (ours(h) || h && world.edits.has(cellKey(h.x, h.y, h.z))) return h;
      for (const [x, y] of RING) { const g = cast(sx + x * wide * 2 / innerWidth, sy + y * wide * 2 / innerHeight, true); if (ours(g)) { cam.updateMatrixWorld(); ray.setFromCamera({ x: sx, y: sy }, cam); return g; } }
      return h;
    }
    function cast(sx, sy, wide = false) {
      cam.updateMatrixWorld(); ray.setFromCamera({ x: sx, y: sy }, cam);
      const o = ray.ray.origin, d = ray.ray.direction, pp = c.transform.get(player).pos;
      let h = physics.raycast(o.x, o.y, o.z, d.x, d.y, d.z, PICK_RANGE);
      if (h) { h.sub = pieceAt(h.px - h.x, h.py - h.y, h.pz - h.z, h.face); h.small = registry.shape[h.id] === SHAPE.CHUNKS; h.c = h.small ? [h.x, h.y, h.z, h.sub] : [h.x, h.y, h.z]; }   // of small blocks one piece is picked
      for (const p of pickers) { const g = p(o, d, h ? h.t : PICK_RANGE); if (g && (!h || g.t < h.t)) h = g; }
      const turns = h && registry.def(h.id)?.rotor; if (wide) for (const p of wides) { const g = p(o, d, PICK_RANGE); if (g && (!h || g.t < h.t - (turns ? 1.2 : 0))) h = g; }
      if (!h) return null;
      if (h.fit) return Math.hypot(h.px - pp.x, h.py - pp.y - 1, h.pz - pp.z) <= REACH + (wide ? 2.5 : .5) ? h : null;
      return Math.hypot(h.x + .5 - pp.x, h.y + .5 - pp.y - 1, h.z + .5 - pp.z) <= REACH ? h : null;
    }
    // outline = edges of the shape's bounding box
    const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: .65 }));
    outline.visible = false; renderer.scene.add(outline);
    function fit(obj, h, grow) {
      if (h.fit) return h.fit(obj, grow);
      obj.quaternion.set(0, 0, 0, 1);
      const info = physics.infoAt(h.x, h.y, h.z), b = [1, 1, 1, 0, 0, 0];
      for (const x of h.small ? [pieceBox(h.sub)] : info ? info.boxes : [[0, 0, 0, 1, 1, 1]]) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], x[k]); b[k + 3] = Math.max(b[k + 3], x[k + 3]); }
      obj.scale.set(b[3] - b[0] + grow, b[4] - b[1] + grow, b[5] - b[2] + grow);
      obj.position.set(h.x + (b[0] + b[3]) / 2, h.y + (b[1] + b[4]) / 2, h.z + (b[2] + b[5]) / 2);
    }
    /** first liquid along the same kind of ray, within reach (bucket) */
    function pickLiquid(sx = 0, sy = 0) {
      cam.updateMatrixWorld(); ray.setFromCamera({ x: sx, y: sy }, cam);
      const o = ray.ray.origin, d = ray.ray.direction, pp = c.transform.get(player).pos;
      const h = physics.raycastLiquid(o.x, o.y, o.z, d.x, d.y, d.z, PICK_RANGE);
      return h && Math.hypot(h.x + .5 - pp.x, h.y + .5 - pp.y - 1, h.z + .5 - pp.z) <= REACH ? h : null;
    }
    return {
      pick, pickLiquid, ray, fit, addPicker: f => pickers.push(f), addWide: f => wides.push(f),
      update() {
        const f = c.focus.get(player), h = f && !c.drawing.has(player) && !emotes.isOpen() ? pick(f.sx, f.sy) : null;
        const was = outline.visible; outline.visible = !!h; if (h) fit(outline, h, .004);
        if (h || was) renderer.bump();
      },
    };
  },
};
