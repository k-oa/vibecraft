// Things on the ground: a small copy that turns slowly, lit like everything else. Tapping one takes it along (vanilla/bag/server.js).
import { THREE } from '../../../client/lib/three.js';
import { tintObject } from '../../../client/render/lighting/Lighting.js';
import { buildPixels } from '../../../client/render/models/items.js';
import { itemPixels } from '../../../client/ui/icons.js';

const FAR = 48;

export default {
  name: 'dropView',
  order: 63.5,
  deps: ['ecs', 'renderer', 'lighting', 'items', 'atlas', 'registry', 'player', 'events', 'system:entityPicker'],
  create({ ecs, renderer, lighting, items, atlas, registry, player, events, 'system:entityPicker': picker }) {
    const c = ecs.c, views = new Map(), light = new THREE.Color();
    let time = 0;

    function build(name) {
      const it = items.byName.get(name), pivot = new THREE.Group();
      if (!it) return pivot;
      let model;
      if (it.kind === 'block') {
        model = atlas.blockModel(it.block, .28, registry.shownState(it.block));
      } else {
        const rows = itemPixels(it.image);
        if (!rows) return pivot;
        model = buildPixels(rows, { u: .024, cx: 8, cy: 8 });
      }
      pivot.add(model);
      return pivot;
    }

    function forget(e) {
      const v = views.get(e);
      if (!v) return;
      renderer.scene.remove(v.pivot);
      v.pivot.traverse(o => o.geometry?.dispose());
      views.delete(e);
    }

    function show(e, name) {
      forget(e);
      const pivot = build(name);
      renderer.scene.add(pivot);
      views.set(e, { pivot, name });
    }

    ecs.onRemove('drop', forget);
    events.on('atlas', () => { for (const [e, v] of [...views]) show(e, v.name); });
    picker.addTarget((e, name) => name === 'drop' ? { r: .3, y: .1 } : null);

    return {
      update(dt) {
        time += dt;
        if (!c.drop.size) return;
        const at = c.transform.get(player).pos;
        for (const [e, d] of c.drop) {
          if (views.get(e)?.name !== d.name) show(e, d.name);
          const r = c.rpos.get(e), { pivot } = views.get(e);
          pivot.visible = !!r && Math.hypot(r.x - at.x, r.z - at.z) < FAR;
          if (!pivot.visible) continue;
          pivot.position.set(r.x, r.y + .06 + .04 * Math.sin(time * 2.2 + e), r.z);
          pivot.rotation.y = time * 1.1 + e;
          tintObject(pivot, lighting.lightColor(r.x, r.y + .2, r.z, light));
        }
        renderer.bump();
      },
    };
  },
};
