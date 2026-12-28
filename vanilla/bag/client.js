// Client side of the bag: the things on the ground and the window (client/BagWindow.js), which the HUD opens instead of the creative bag.
import { BagWindow } from './client/BagWindow.js';
import { createHero } from './client/hero.js';
import dropView from './client/dropView.js';
import { readRecipes } from './recipes.js';

const bagWindow = {
  name: 'bagWindow',
  // after everything that moves the player and his hands, before the picture is drawn
  order: 88.5,
  deps: ['ecs', 'player', 'items', 'itemViews', 'hotbar', 'net', 'ui', 'events', 'renderer', 'resources', 'debug', 'system:avatars', 'system:viewmodel'],
  create({ ecs, player, items, itemViews, hotbar, net, ui, events, renderer, resources, debug, 'system:avatars': avatars, 'system:viewmodel': viewmodel }) {
    const c = ecs.c, hero = createHero({ ecs, renderer, avatars, player });
    const view = new BagWindow({ ecs, player, items, itemViews, hotbar, net, ui, hero, recipes: readRecipes(resources.recipes, items) });
    let dirty = false, ground = '';
    const redraw = () => { dirty = true; };
    events.on('replica:inventory', redraw);
    events.on('atlas', redraw);
    for (const key of ['vitals', 'wet']) ui.on(key, redraw);
    events.on('replica:abilities', () => hotbar.creative && view.close());

    return {
      open: tab => view.open(tab),
      close: () => view.close(),
      get isOpen() {
        return view.isOpen;
      },
      window: view,
      update() {
        viewmodel.root.visible = !view.isOpen;
        if (!view.isOpen) return;
        // he stands in the window already: his other self does not walk through the picture
        const m = c.model.get(player);
        if (m?.root) m.root.visible = false;
        view.hits = !!debug.hitbox;
        const now = view.ground().map(q => q.key + q.name + q.count).join();
        if (now !== ground) {
          ground = now;
          dirty = true;
        }
        if (dirty && !view.drag && !view.pressed) {
          dirty = false;
          view.draw();
        }
        renderer.bump();
      },
    };
  },
};

export default { systems: [dropView, bagWindow] };
