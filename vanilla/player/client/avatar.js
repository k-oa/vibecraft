// The local player entity (Project 2's components):
//   transform {pos: Vector3 (feet), yaw = model facing}   body {vx,vy,vz,ground,wet,jumps,baseY,jumpPrev}
//   intent {mx,mz,jump,down} (written by input)           view {yaw,pitch,dist,cur,first} (camera orbit, written by input)
//   model (render/models/character.js)                    spawnPoint [x,y,z]
// It is bound to the player's server entity (Replica.bind), so the components only its owner receives arrive here:
//   inventory {items: [{name, count}], bucket}  (vanilla/player/inventory.js)     abilities {fly, noclip}
import { THREE } from '../../../client/lib/three.js';
import { buildSteve } from '../../../client/render/models/character.js';

export function createPlayer({ ecs, renderer, welcome, replica }) {
  const e = ecs.spawn(), c = ecs.c, { x, y, z } = welcome.spawn;
  c.transform.set(e, { pos: new THREE.Vector3(x, y, z), yaw: 0 });
  c.body.set(e, { vx: 0, vz: 0, vy: 0, ground: false, wet: false, jumps: 0, baseY: y, jumpPrev: false });
  c.intent.set(e, { mx: 0, mz: 0, jump: false, down: false });
  c.view.set(e, { yaw: 0, pitch: -.25, dist: 4.5, cur: 4.5, first: false });
  c.inventory.set(e, { items: [], bucket: 0 });
  c.abilities.set(e, { fly: false, noclip: false });
  c.model.set(e, buildSteve(renderer.scene));
  c.spawnPoint.set(e, [x, y, z]);
  replica.bind(welcome.entity, e);
  return e;
}
