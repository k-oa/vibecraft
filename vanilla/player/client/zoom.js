// Pinch zoom (Project 2, first person). Input writes zoom {target,cx,cy} (pixels = midpoint between fingers). z eases to the
// target (quick in, slow cinematic out) and is applied with setViewOffset so the point between the fingers stays fixed.
export default {
  name: 'zoom', order: 86, deps: ['ecs', 'player', 'renderer'],
  create({ ecs, player, renderer }) {
    const zs = { z: 1, on: false }, cam = renderer.cam;
    return {
      update(dt) {
        const c = ecs.c.zoom.get(player); if (!c) return;
        zs.z += (c.target - zs.z) * Math.min(1, dt * (c.target > zs.z ? 10 : 4));
        if (c.target === 1 && zs.z < 1.01) { zs.z = 1; if (zs.on) { cam.clearViewOffset(); zs.on = false; } return; }
        const z = zs.z; zs.on = true;
        cam.setViewOffset(innerWidth, innerHeight, c.cx * (1 - 1 / z), c.cy * (1 - 1 / z), innerWidth / z, innerHeight / z);
      },
    };
  },
};
