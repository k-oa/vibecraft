// The local player entity (Project 2's components):
//   transform {pos: Vector3 (feet), yaw = model facing}   body {vx,vy,vz,ground,wet,jumps,baseY,jumpPrev}
//   intent {mx,mz,jump} (written by input)                view {yaw,pitch,dist,cur,first} (camera orbit, written by input)
//   inventory {raw,baked} (mirror of the server's)        model (render/models/character.js)
import { THREE } from '../lib/three.js';
import { buildSteve } from '../render/models/character.js';
import { S2C } from '../../shared/protocol/messages.js';

export function createPlayer({ ecs, renderer, welcome, net, events }) {
  const e = ecs.spawn(), c = ecs.c, [x, y, z] = welcome.spawn;
  c.transform.set(e, { pos: new THREE.Vector3(x, y, z), yaw: 0 });
  c.body.set(e, { vx: 0, vz: 0, vy: 0, ground: false, wet: false, jumps: 0, baseY: y, jumpPrev: false });
  c.intent.set(e, { mx: 0, mz: 0, jump: false });
  c.view.set(e, { yaw: 0, pitch: -.25, dist: 4.5, cur: 4.5, first: false });
  c.inventory.set(e, { ...welcome.inventory });
  c.model.set(e, buildSteve(renderer.scene));
  c.spawnPoint.set(e, [x, y, z]);
  net.on(S2C.INVENTORY, m => { Object.assign(c.inventory.get(e), { raw: m.raw, baked: m.baked, bucket: m.bucket || 0 }); events.emit('inventory'); });
  net.on(S2C.SAY, m => events.emit('say', m.text));
  return e;
}
