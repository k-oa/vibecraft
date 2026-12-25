// Nobody should have to ask "how do I ...": the world and the screen say it at the moment it is useful, and only as long as it is news.
//   prompts  what one can use nearby carries a small sign with its verb (blocks.json tap.verb: Pull, Press, Turn); things to pick up only until one has done it three times.
//            ui 'prompt' = {x, y (0..1 of the screen), text} or null
//   hints    a ghost of the thumb shows a movement of the hand where it has to be made: only when the player could use it now, has not done it by himself for a while, and never again
//            once he has (event 'did', sent by input.js, tools.js, mining.js; kept in localStorage 'vibecraft.learned'). ui 'hint' = {id, x, y} or null (client/ui/widgets.js draws them)
// A new hint: a line in HINTS and its picture in widgets.js. Off with ?dev unless ?hints is given, so that pictures stay the same.
import { THREE } from '../../../client/lib/three.js';

const TAKEN = 3, REACH = 4.6, SHOW = 7, REST = 22, MOST = 3;
/** wait: seconds in which he might find it by himself; when(s) -> true or a place [x, y] on the screen: it would be of use right now */
const HINTS = [
  { id: 'walk', wait: 3, when: () => true },
  { id: 'look', wait: 4, after: 'walk', when: () => true },
  { id: 'glide', wait: 0, when: s => s.does === 'glide' && s.falling },
  { id: 'dig', wait: 8, after: 'look', when: s => s.block && !s.moving && s.at },
  { id: 'build', wait: 6, after: 'dig', when: s => s.block && !s.moving && s.kind === 'block' && s.at },
  { id: 'aim', wait: 3, when: s => s.kind === 'charge' },
  { id: 'zoom', wait: 45, after: 'look', when: s => !s.moving },
];

export default {
  name: 'coach', order: 96, deps: ['ecs', 'player', 'world', 'registry', 'prefabs', 'renderer', 'ui', 'events', 'hotbar', 'system:outline'],
  create({ ecs, player, world, registry, prefabs, renderer, ui, events, hotbar, 'system:outline': sel }) {
    const c = ecs.c, P = new THREE.Vector3(), q = new URLSearchParams(globalThis.location?.search || ''), on = !q.has('dev') || q.has('hints');
    let known = {}; try { known = JSON.parse(localStorage['vibecraft.learned'] || '{}'); } catch (e) { /* private mode: they show again next time */ }
    const keep = () => { try { localStorage['vibecraft.learned'] = JSON.stringify(known); } catch (e) { /* as above */ } };
    const seen = {}, open = {}; let now = null, left = 0, rest = 2, scan = 0, spot = null;
    const drop = () => { now = null; ui.set('hint', null); };
    events.on('did', what => { if (what === 'take') { known.take = Math.min(TAKEN, (known.take || 0) + 1); return keep(); } if (now?.id === what) { drop(); rest = 2.5; } if (!known[what]) { known[what] = 1; keep(); } });
    /** where a place in the world is on the screen (0..1), or null behind the camera or at the very edge */
    const project = (x, y, z) => { P.set(x, y, z).project(renderer.cam); return P.z > 1 || Math.abs(P.x) > .92 || Math.abs(P.y) > .86 ? null : [(P.x + 1) / 2, (1 - P.y) / 2]; };
    /** the nearest thing one can use: a block that answers to a tap, or something to pick up */
    function nearest(p) {
      const X = Math.floor(p.x), Y = Math.floor(p.y), Z = Math.floor(p.z), kind = hotbar.current()?.kind; let best = null, bd = REACH;
      for (let y = Y - 1; y <= Y + 3; y++) for (let x = X - 4; x <= X + 4; x++) for (let z = Z - 4; z <= Z + 4; z++) {
        const id = world.id(x, y, z), T = id && registry.def(id)?.tap; if (!T?.verb || T.but?.includes(kind)) continue;
        const d = Math.hypot(x + .5 - p.x, y + .5 - p.y - 1, z + .5 - p.z); if (d < bd) { bd = d; best = { x: x + .5, y: y + .5, z: z + .5, up: .45, text: T.verb }; }
      }
      if (!best && (known.take || 0) < TAKEN) for (const [e, pf, r] of ecs.query('prefab', 'rpos')) {
        if (!prefabs.has(pf.name) || !prefabs.get(pf.name).components.pickup) continue; const d = Math.hypot(r.x - p.x, r.y - p.y - 1, r.z - p.z); if (d < bd) { bd = d; best = { e, x: r.x, y: r.y, z: r.z, up: .3, text: 'Take' }; }
      }
      return best;
    }
    return {
      /** forget what was learned (settings: show the hints again) */
      again() { known = {}; keep(); for (const k in seen) { delete seen[k]; delete open[k]; } rest = 1; },
      show(id, at) { if (!id) return drop(); now = { id, held: true }; ui.set('hint', { id, ...(at ? { x: at[0], y: at[1] } : {}) }); },   // for pictures
      update(dt) {
        const p = c.transform.get(player).pos, i = c.intent.get(player), b = c.body.get(player), v = c.view.get(player), busy = document.body.classList.contains('busy') || c.drawing.has(player) || c.mining.has(player) || v.calm > .1 || v.outside > 0;
        if ((scan -= dt) <= 0) { scan = .2; spot = busy ? null : nearest(p); }
        const at = spot && !busy && !now && project(spot.x, spot.y + spot.up, spot.z), was = ui.get('prompt'); if (at) { if (!was || Math.abs(was.x - at[0]) + Math.abs(was.y - at[1]) > .001 || was.text !== spot.text) ui.set('prompt', { x: at[0], y: at[1], text: spot.text }); } else if (was) ui.set('prompt', null);
        if (!on || now?.held) return; if (busy) { if (now) drop(); return; }
        const s = { does: ui.get('jumpDoes'), falling: b.vy < -5, moving: Math.hypot(i.mx, i.mz) > .2, kind: hotbar.current()?.kind, block: null, at: null };
        const of = h => { if (h.id === 'dig' || h.id === 'build') { const k = sel.pick(.3, -.25) || sel.pick(-.2, -.4); s.block = k; s.at = k && project(k.px, k.py, k.pz); } const w = h.when(s); return w; };
        if (now) { const w = of(now); if ((left -= dt) <= 0 || !w) { drop(); rest = REST; } else if (Array.isArray(w)) ui.set('hint', { id: now.id, x: w[0], y: w[1] }); return; }
        if ((rest -= dt) > 0 && !(s.does === 'glide' && s.falling)) return;
        for (const h of HINTS) {
          if (known[h.id] || (seen[h.id] || 0) >= MOST || h.after && !known[h.after]) continue; const w = of(h); if (!w) continue;
          open[h.id] = (open[h.id] || 0) + dt; if (open[h.id] < h.wait) continue;
          now = h; left = SHOW; seen[h.id] = (seen[h.id] || 0) + 1; ui.set('hint', { id: h.id, ...(Array.isArray(w) ? { x: w[0], y: w[1] } : {}) }); break;
        }
      },
    };
  },
};
