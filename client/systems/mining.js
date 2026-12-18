// Hold-to-break (Project 2, Minecraft style). Component mining{sx,sy,key,t} on the player is set by input while a
// long-press is active. When the block's hardness time is reached the client asks the server to break it (BREAK).
// The bottom layer (rules.bedrockY) cannot be broken.
import { THREE } from '../lib/three.js';
import { C2S } from '../../shared/protocol/messages.js';

export default {
  name: 'mining', order: 25, deps: ['ecs', 'player', 'renderer', 'registry', 'rules', 'net', 'events', 'system:outline', 'world'],
  create({ ecs, player, renderer, registry, rules, net, events, 'system:outline': sel, world }) {
    const c = ecs.c;
    const crack = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0, depthWrite: false }));
    crack.visible = false; renderer.scene.add(crack);
    return {
      update(dt) {
        const m = c.mining.get(player);
        if (!m) { if (crack.visible) { crack.visible = false; renderer.bump(); } return; }
        const h = sel.pick(m.sx, m.sy), key = h && h.c.join();
        if (!h || key !== m.key) { m.key = key; m.t = 0; crack.visible = false; return; }
        const need = h.y <= rules.bedrockY ? Infinity : registry.hardness[world.id(h.x, h.y, h.z)] || .8;
        m.t += dt; m.s = (m.s || 0) + dt; if (m.s > .4) { m.s = 0; events.emit('use'); }
        crack.visible = true; sel.fit(crack, h, .02); crack.material.opacity = Math.min(.6, m.t / need * .6); renderer.bump();
        if (m.t >= need) { net.send(C2S.BREAK, { x: h.x, y: h.y, z: h.z }); m.key = null; m.t = 0; }
      },
    };
  },
};
