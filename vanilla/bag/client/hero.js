// The player's own character in the bag window: a second copy, always the same size and with light of its own, so that he is seen in a dark tunnel too.
// It is drawn over the world (renderer.overlays) at a place counted in the units of the window.
import { THREE } from '../../../client/lib/three.js';
import { addLights } from '../../../client/render/Renderer.js';
import { disposeCharacter } from '../../../client/render/models/character.js';

const FOV = 22;
/** the part of the window he is drawn in, and how much of its height he fills */
const BOX = { x: 42, y: 40, w: 340, h: 368 }, FILLS = 309 / 368;

export function createHero({ ecs, renderer, avatars, player }) {
  const c = ecs.c, scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(FOV, BOX.w / BOX.h, .1, 40), size = new THREE.Vector2();
  addLights(scene);
  let copy = null, place = null;

  function close() {
    if (copy === null) return;
    const m = c.model.get(copy);
    if (m) disposeCharacter(m);
    ecs.destroy(copy);
    copy = null;
  }

  renderer.overlays.push(R => {
    if (copy === null || !place) return;
    const s = R.getSize(size), { left, bottom, k } = place, f = s.x / innerWidth;
    const w = BOX.w * k * f, h = BOX.h * k * f;
    R.autoClear = false;
    R.clearDepth();
    R.setViewport((left + BOX.x * k) * f, (bottom + (408 - BOX.y - BOX.h) * k) * f, w, h);
    R.render(scene, cam);
    R.setViewport(0, 0, s.x, s.y);
    R.autoClear = true;
  });

  return {
    open() {
      close();
      const look = c.appearance?.get(player);
      if (!look) return;
      copy = ecs.spawn();
      c.transform.set(copy, { pos: new THREE.Vector3(0, 0, 0), yaw: .38 });
      c.body.set(copy, { vx: 0, vy: 0, vz: 0, ground: true, wet: false });
      c.studio.set(copy, {});
      const model = avatars.makeModel(look, scene);
      c.model.set(copy, model);
      const seen = model.dims.height / FILLS, middle = seen * (.5 - 3 / BOX.h);
      cam.position.set(0, middle, seen / 2 / Math.tan(FOV / 2 * Math.PI / 180));
      cam.lookAt(0, middle, 0);
    },
    close,
    /** left, bottom: the window's corner on the screen in css pixels, k: its scale */
    put(p) {
      place = p;
    },
  };
}
