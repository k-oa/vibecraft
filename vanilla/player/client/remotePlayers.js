// Other players. They are replicated entities (player, pos, vel, avatar components from the server); this system
// gives each one the client-side components the local player has (transform, body, model), so the character system
// animates them exactly like the local player. Positions are smoothed towards the latest server position.
// Any removed `model` leaves the scene (so a player who leaves or walks out of range disappears).
import { THREE } from '../../../client/lib/three.js';
import { buildSteve } from '../../../client/render/models/character.js';

export default {
  name: 'remotePlayers', order: 68, deps: ['ecs', 'events', 'renderer', 'items', 'itemViews', 'player', 'system:character'],
  create({ ecs, events, renderer, items, itemViews, player, 'system:character': character }) {
    const c = ecs.c;
    ecs.onRemove('model', (e, m) => renderer.scene.remove(m.root));
    events.on('replica:spawn', e => {
      if (e === player || !c.player.has(e) || c.model.has(e)) return;
      const p = c.pos.get(e) || { x: 0, y: 0, z: 0 };
      c.transform.set(e, { pos: new THREE.Vector3(p.x, p.y, p.z), yaw: c.avatar.get(e)?.yaw || 0 });
      c.body.set(e, { vx: 0, vy: 0, vz: 0, ground: true, wet: false });
      c.model.set(e, buildSteve(renderer.scene)); c.remote.set(e, { held: '' });
    });
    // held item: shown in the hand (its light is a dynamic light, heldLight.js)
    function hold(e, r, held) {
      if (r.held === held) return; r.held = held; const m = c.model.get(e);
      const it = held ? items.byName.get(held) : null, next = () => { const view = it ? itemViews.held(it) : null; return { view, kind: it ? it.kind === 'block' ? 'block' : it.name : '', pose: it ? it.pose ?? (view ? -.55 : 0) : 0 }; }; next.kind = it?.name; character.hold(m, next, !r.seen); r.seen = true;
    }
    const target = new THREE.Vector3();
    return {
      update(dt) {
        for (const [e, r, t] of ecs.query('remote', 'transform')) {
          const p = c.pos.get(e), v = c.vel.get(e), a = c.avatar.get(e), b = c.body.get(e);
          if (p) t.pos.lerp(target.set(p.x, p.y, p.z), Math.min(1, dt * 12));
          if (v) { b.vx = v.x; b.vy = v.y; b.vz = v.z; }
          if (a) { b.ground = a.ground; b.glide = a.glide; b.crouch = a.crouch; b.fly = a.fly; b.sprinting = a.sprint; b.tired = a.tired; b.cling = a.cling ? 1 : 0; hold(e, r, a.held && c.robbed?.get(e)?.item !== a.held ? a.held : ''); }
        }
      },
    };
  },
};
