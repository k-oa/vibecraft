// Bodies in the ground. Four times a second every body within RANGE of the camera is measured: the points of its parts (the corners of the boxes it is
// made of, a few dozen points of a melted goblin) are put into the world, and for each point inside a block that collides we climb to the top of
// that block's real shape (a slab, a stair step, a snow layer). How far that is, is how deep the point lies.
//   ground: the surface is at most STEP above the feet: what one stands on, or lower (a foot through a slab, a tail through the floor)
//   block:  higher up: a wall or a ceiling (a hand through a wall, a head in the roof)
// Deeper than DEEP (BLOCK for a block) at every look for LONG seconds is a case: once per body until it comes out again, it is written into the
// problem report ("in the ground": who, where, how deep, which part, in what, while doing what), kept in `cases` for tests (vc.buried()), and
// with /buried on it is marked with a red box. Going down (dying in quicksand, falling over) and climbing are left alone: there it is meant.
import { THREE } from '../../client/lib/three.js';
import { depthIn, deepest, DEEP, BLOCK, STEP } from './depth.js';

const RANGE = 64, EVERY = .25, LONG = .75, MOST = 40;

export default {
  systems: [{
    name: 'buried', order: 96, deps: ['ecs', 'physics', 'registry', 'world', 'renderer', 'events', 'debug', 'console', 'system:trollView', 'system:critterView', 'resources', 'player'],
    create({ ecs, physics, registry, world, renderer, events, debug, console: con, 'system:trollView': trolls, 'system:critterView': critters, resources, player }) {
      const c = ecs.c, KIND = resources.critters.kinds, watch = new Map(), cases = [], marks = [];
      let t = 0; debug.buried = false;

      const depth = (x, y, z) => depthIn(physics, x, y, z), measure = (root, feet, skip, names) => deepest(physics, root, feet, skip, names);
      const blockAt = (x, y, z) => { const id = world.cell(Math.floor(x), Math.floor(y), Math.floor(z)) & 4095; return registry.defs[id] ? registry.defs[id].name : String(id); };
      const inside = (o, set) => { o.traverse(x => set.add(x)); return set; };
      const NONE = new Set(), NONAMES = new Map();
      /** everybody to look at: [key, who, root, feet, skip, names, clips] */
      function bodies(cam) {
        const out = [], near = (x, y, z) => Math.hypot(x - cam.x, y - cam.y, z - cam.z) < RANGE;
        for (const [e, m] of c.model) {
          const tr = c.transform.get(e); if (!tr || !m.root || !m.root.visible || m.dead || c.climb.has(e)) continue; const p = tr.pos; if (!near(p.x, p.y, p.z)) continue;
          const a = m.anim, clips = a ? a.names : []; if (clips.some(n => n.startsWith('down.') || n === 'gone')) continue;
          if (!m.names) { m.names = new Map(); for (const [k, j] of Object.entries(m.P || {})) if (j) m.names.set(j, k); }
          const who = m.goblin ? 'goblin' : m.mime ? 'mime' : m.succubus ? 'succubus' : m.mermaid ? 'mermaid' : e === player ? 'you' : 'player';
          out.push([e, who, m.root, p.y + (tr.stepOffset || 0), m.item ? inside(m.item, new Set()) : NONE, m.names, clips]);
        }
        for (const [e, v] of trolls.all) {
          if (!v.b || !v.b.root || !v.b.root.visible || v.broke) continue; const tr = c.transform.get(e); if (!tr) continue; const p = tr.pos; if (!near(p.x, p.y, p.z)) continue;
          if (!v.names) { v.names = new Map(); for (const [k, j] of Object.entries(v.b.J || {})) v.names.set(j, k); }
          out.push([e, 'troll', v.b.root, p.y, NONE, v.names, []]);
        }
        return out;
      }
      /** animals are drawn as instances: the corners of their feet */
      function animals(cam, found) {
        for (const [e, cr, r] of ecs.query('critter', 'rpos')) {
          if (c.model.has(e) || trolls.all.has(e)) continue;   // goblins, mimes and trolls are critters too, but measured by their whole body above
          const k = KIND[cr.kind]; if (!k || k.move === 'fly' || k.move === 'swim' || Math.hypot(r.x - cam.x, r.y - cam.y, r.z - cam.z) > RANGE) continue;
          let best = null; const w = (k.w || .5) * .35;
          for (const [i, j] of [[-w, -w], [w, -w], [-w, w], [w, w]]) { const d = depth(r.x + i, r.y + .02, r.z + j); if (d && d.top <= r.y + STEP && d.d > DEEP && (!best || d.d > best.d)) best = { d: d.d, need: DEEP, x: r.x + i, y: r.y, z: r.z + j, kind: 'ground', part: 'feet' }; }
          found(e, k.name || String(cr.kind), best, r.y, []);
        }
      }
      function mark(list) {
        while (marks.length < list.length) { const m = new THREE.Mesh(new THREE.BoxGeometry(.3, .3, .3), new THREE.MeshBasicMaterial({ color: 0xff2030, wireframe: true, depthTest: false })); m.renderOrder = 20; renderer.scene.add(m); marks.push(m); }
        marks.forEach((m, i) => { const w = list[i]; m.visible = !!w && debug.buried; if (w) m.position.set(w.x, w.y, w.z); });
      }
      const r2 = v => Math.round(v * 100) / 100;
      con.register('buried', {
        usage: '/buried [on|off]', help: 'bodies drawn in the ground or in a block: mark them with red boxes and list them',
        run(a) {
          debug.buried = a[0] === 'on' ? true : a[0] === 'off' ? false : !debug.buried; const now = [...watch.values()].filter(w => w.case);
          return `Bodies in the ground: marks ${debug.buried ? 'ON' : 'OFF'}\n` + (now.length ? now.map(w => `${w.who} ${w.kind === 'ground' ? 'in the ground' : 'in a block'} by ${r2(w.d)} (${w.part}, ${w.block}) at ${Math.round(w.x)} ${Math.round(w.y)} ${Math.round(w.z)}`).join('\n') : 'none right now') + (cases.length ? `\n${cases.length} since the start (vc.buried())` : '');
        },
      });

      return {
        /** every case so far: {who, kind, d, part, block, x, y, z, clips, at (seconds)} */
        cases, now: () => [...watch.values()].filter(w => w.case),
        /** measures once now (for tests): what is too deep at this moment, whether or not it lasted */
        look() { const out = []; const cam = renderer.cam.position; for (const [e, who, root, feet, skip, names, clips] of bodies(cam)) { const b = measure(root, feet, skip, names); if (b) out.push({ e, who, ...b, block: blockAt(b.x, b.y, b.z), clips: clips.join(' ') }); } animals(cam, (e, who, b) => { if (b) out.push({ e, who, ...b, block: blockAt(b.x, b.y, b.z), clips: '' }); }); return out; },
        update(dt) {
          t += dt; if (t < EVERY) { if (debug.buried) mark([...watch.values()].filter(w => w.case)); return; } const step = t; t = 0;
          const cam = renderer.cam.position, seen = new Set(), clock = performance.now() / 1000;
          const found = (e, who, b, feet, clips) => {
            seen.add(e); let w = watch.get(e); if (!b) { if (w) watch.delete(e); return; }
            if (!w) watch.set(e, w = { since: 0, case: false }); w.since += step; Object.assign(w, { who, ...b, clips: clips.join(' ') });
            if (!w.case && w.since >= LONG) {
              w.case = true; w.block = blockAt(b.x, b.y, b.z); const c0 = { who, kind: b.kind, d: r2(b.d), part: b.part, block: w.block, x: r2(b.x), y: r2(b.y), z: r2(b.z), clips: w.clips, at: Math.round(clock) };
              if (cases.length < 500) cases.push(c0);
              if (cases.length <= MOST) events.emit('note', b.kind === 'ground' ? 'in the ground' : 'in a block', `${who} by ${c0.d} (${c0.part} in ${c0.block}) at ${Math.round(b.x)} ${Math.round(b.y)} ${Math.round(b.z)}${c0.clips ? ' while ' + c0.clips : ''}`);
            }
          };
          for (const [e, who, root, feet, skip, names, clips] of bodies(cam)) found(e, who, measure(root, feet, skip, names), feet, clips);
          animals(cam, found);
          for (const e of watch.keys()) if (!seen.has(e)) watch.delete(e);
          mark([...watch.values()].filter(w => w.case));
        },
      };
    },
  }],
};
