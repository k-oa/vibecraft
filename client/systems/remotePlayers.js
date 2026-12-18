// Other players (multiplayer-ready; no one else joins a local single-player server). Each remote player is an entity with
// transform/body/model, so the character system animates it exactly like the local player. Positions are smoothed.
import { THREE } from '../lib/three.js';
import { S2C } from '../../shared/protocol/messages.js';
import { buildSteve } from '../render/models/character.js';

export default {
  name: 'remotePlayers', order: 68, deps: ['ecs', 'net', 'renderer', 'system:emote'],
  create({ ecs, net, renderer, 'system:emote': emotes }) {
    const c = ecs.c, byId = new Map();
    function ensure(id, s) {
      let e = byId.get(id); if (e) return e;
      e = ecs.spawn(); byId.set(id, e);
      c.transform.set(e, { pos: new THREE.Vector3(s.x, s.y, s.z), yaw: s.yaw || 0 });
      c.body.set(e, { vx: 0, vy: 0, vz: 0, ground: true, wet: false });
      c.model.set(e, buildSteve(renderer.scene)); c.remote.set(e, { target: new THREE.Vector3(s.x, s.y, s.z) });
      return e;
    }
    net.on(S2C.PLAYERS, m => { for (const s of m.list) { const e = ensure(s.id, s); c.remote.get(e).target.set(s.x, s.y, s.z); Object.assign(c.body.get(e), { vx: s.vx, vy: s.vy, vz: s.vz, ground: s.ground }); } });
    net.on(S2C.PLAYER_LEFT, m => { const e = byId.get(m.id); if (e === undefined) return; renderer.scene.remove(c.model.get(e).root); ecs.destroy(e); byId.delete(m.id); });
    net.on(S2C.EMOTE, m => { const e = byId.get(m.player); if (e !== undefined) emotes.play(m.id, e); });
    return {
      update(dt) { for (const [e, r] of c.remote) c.transform.get(e).pos.lerp(r.target, Math.min(1, dt * 12)); },
    };
  },
};
