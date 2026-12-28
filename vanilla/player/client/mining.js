// Hold-to-break (Project 2, Minecraft style). Component mining{sx,sy,key,t} on the player is set by input while a
// long-press is active. When the block's hardness time is reached the client asks the server to break it (BREAK).
// The bottom layer (rules.bedrockY) cannot be broken. A hit that brings its own onBreak (a block of a moving grid,
// vanilla/physics) is broken through it.
import { THREE } from '../../../client/lib/three.js';

/** crack pictures: branching pixel lines from the middle, longer at every stage */
function cracks(n = 7) {
  let s = 9137; const r = () => (s = Math.imul(s ^ s >>> 15, 0x2c1b3c6d) + 0x9e37 | 0, (s >>> 0) / 4294967296), paths = [];
  for (let k = 0; k < 7; k++) { let a = k / 7 * 6.283 + r() * .6, x = 7.5, y = 7.5; const p = []; for (let i = 0; i < 11; i++) { a += (r() - .5) * 1.5; x += Math.cos(a); y += Math.sin(a); p.push([Math.round(x), Math.round(y)]); } paths.push(p); }
  return Array.from({ length: n }, (_, i) => {
    const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d'), len = 2 + i * 1.6; paths.forEach((p, k) => { if (k > 2 + i) return; p.slice(0, len).forEach(([x, y]) => { g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(x + 1, y + 1, 1, 1); }); });
    paths.forEach((p, k) => { if (k > 2 + i) return; p.slice(0, len).forEach(([x, y]) => { g.clearRect(x, y, 1, 1); g.fillStyle = 'rgba(30,18,34,.78)'; g.fillRect(x, y, 1, 1); }); });
    const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; return t;
  });
}

export default {
  name: 'mining', order: 25, deps: ['ecs', 'player', 'renderer', 'registry', 'rules', 'net', 'events', 'system:outline', 'world', 'ui'],
  create({ ecs, player, renderer, registry, rules, net, events, 'system:outline': sel, world, ui }) {
    const c = ecs.c;
    const stages = cracks(), crack = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ map: stages[0], transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
    crack.visible = false; renderer.scene.add(crack); let ringed = false;   // ui 'dig': a ring around the finger fills up, since the finger hides the cracks
    return {
      update(dt) {
        const m = c.mining.get(player);
        if (!m) { if (ringed) { ringed = false; ui.set('dig', null); } if (crack.visible) { crack.visible = false; renderer.bump(); } return; }
        const h = sel.pick(m.sx, m.sy), key = h && h.c.join();
        if (!h || key !== m.key) { m.key = key; m.t = 0; crack.visible = false; if (ringed) { ringed = false; ui.set('dig', null); } return; }
        const need = h.onBreak ? registry.hardness[h.id] || .8 : h.y <= rules.bedrockY ? Infinity : registry.hardness[world.id(h.x, h.y, h.z)] || .8;
        m.t += dt; m.s = (m.s || 0) + dt; if (m.s > .4) { m.s = 0; events.emit('use'); events.emit('dig', h, m.t / need); }
        crack.visible = true; sel.fit(crack, h, .012 + .02 * Math.max(0, Math.sin(m.t * 26)) * (m.t / need)); crack.material.map = stages[Math.min(stages.length - 1, Math.floor(m.t / need * stages.length))]; renderer.bump();
        ringed = true; ui.set('dig', { x: (m.sx + 1) / 2, y: (1 - m.sy) / 2, k: Math.min(1, m.t / need), never: need === Infinity });
        if (m.t >= need) { events.emit('did', 'dig'); if (h.onBreak) h.onBreak(); else net.send('break', { x: h.x, y: h.y, z: h.z, sub: h.sub || 0 }); m.key = null; m.t = 0; }
      },
    };
  },
};
