// Nobody should have to ask "how do I ...": the world and the screen say it at the moment it is useful, and only as long as it is news.
//   signs    one rule for everything a tap can use, a lever as well as an apple, today and in a year: a dot on each thing in reach, and the verb (blocks.json tap.verb: Pull, Press, Turn;
//            Take) on the one in front, that is near and near the middle of the view. So ten things are nine dots and one word. Not through walls, not while running past or fighting, and never on top of somebody: what would cover the player, another one or a creature is left out.
//            ui 'prompt' = {x, y (0..1 of the screen), text} or null; ui 'spots' = [[x, y], ...]
//   hints    a ghost of the thumb shows a movement of the hand where it has to be made: only when the player could use it now, has not done it by himself for a while, and never again
//            once he has (event 'did', sent by input.js, tools.js, mining.js; kept in localStorage 'vibecraft.learned'). ui 'hint' = {id, x, y} or null (client/ui/widgets.js draws them)
// A new hint: a line in HINTS and its picture in widgets.js. Off with ?dev unless ?hints is given, so that pictures stay the same.
import { THREE } from '../../../client/lib/three.js';

const REACH = 4.6, FRONT = .3, DOTS = 6, SHOW = 7, REST = 22, MOST = 3;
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
  name: 'coach', order: 96, deps: ['ecs', 'player', 'world', 'registry', 'prefabs', 'resources', 'renderer', 'ui', 'events', 'hotbar', 'system:outline'],
  create({ ecs, player, world, registry, prefabs, resources, renderer, ui, events, hotbar, 'system:outline': sel }) {
    const c = ecs.c, P = new THREE.Vector3(), q = new URLSearchParams(globalThis.location?.search || ''), on = !q.has('dev') || q.has('hints');
    let known = {}; try { known = JSON.parse(localStorage['vibecraft.learned'] || '{}'); } catch (e) { /* private mode: they show again next time */ }
    const keep = () => { try { localStorage['vibecraft.learned'] = JSON.stringify(known); } catch (e) { /* as above */ } };
    const seen = {}, open = {}; let now = null, left = 0, rest = 2, scan = 0, near = [], some = [], front = null;
    const drop = () => { now = null; ui.set('hint', null); };
    events.on('did', what => { if (now?.id === what) { drop(); rest = 2.5; } if (!known[what]) { known[what] = 1; keep(); } });
    /** where a place in the world is on the screen (0..1), or null behind the camera or at the very edge */
    const project = (x, y, z) => { P.set(x, y, z).project(renderer.cam); return P.z > 1 || Math.abs(P.x) > .92 || Math.abs(P.y) > .86 ? null : [(P.x + 1) / 2, (1 - P.y) / 2]; };
    /** everything in reach that answers to a tap: blocks with a verb, things to pick up; the nearest first */
    function reach(p) {
      const X = Math.floor(p.x), Y = Math.floor(p.y), Z = Math.floor(p.z), kind = hotbar.current()?.kind, out = [], add = (key, x, y, z, up, text) => { const d = Math.hypot(x - p.x, y - p.y - 1, z - p.z); if (d < REACH) out.push({ key, x, y: y + up, z, d, text }); };
      for (let y = Y - 1; y <= Y + 3; y++) for (let x = X - 4; x <= X + 4; x++) for (let z = Z - 4; z <= Z + 4; z++) { const id = world.id(x, y, z), T = id && registry.def(id)?.tap; if (T?.verb && !T.but?.includes(kind)) add(x + ',' + y + ',' + z, x + .5, y + .5, z + .5, .05, T.verb); }
      for (const [e, pf, r] of ecs.query('prefab', 'rpos')) if (prefabs.has(pf.name) && prefabs.get(pf.name).components.pickup) add('e' + e, r.x, r.y, r.z, .15, 'Take');
      return out.sort((a, b) => a.d - b.d).slice(0, DOTS + 1).filter(clear);
    }
    /** nothing stands between the eye and it (a little is forgiven: a lever hides behind its own block's edge) */
    function clear(s) { P.set(s.x, s.y, s.z).project(renderer.cam); if (P.z > 1) return true; const h = sel.pick(P.x, P.y), e = renderer.cam.position; return !h || Math.hypot(h.px - e.x, h.py - e.y, h.pz - e.z) > Math.hypot(s.x - e.x, s.y - e.y, s.z - e.z) - 1; }
    /** everybody whose picture a sign could cover: [where, half width, height] */
    function bodies(v) {
      const out = v.first ? [] : [[c.transform.get(player).pos, .45, 1.9]], cam = renderer.cam.position, add = (r, w, h) => { if (Math.hypot(r.x - cam.x, r.y - cam.y, r.z - cam.z) < 24) out.push([r, w, h]); };
      for (const [e, , r] of ecs.query('avatar', 'rpos')) if (e !== player) add(r, .45, 1.9); for (const [, cr, r] of ecs.query('critter', 'rpos')) { const k = resources.critters.kinds[cr.kind]; if (k) add(r, k.w, k.h); } return out;
    }
    /** their places on the screen in px: [left, top, right, bottom] */
    function outlines() {
      const f = innerHeight / 2 / Math.tan(renderer.cam.fov * Math.PI / 360), e = renderer.cam.position, out = [];
      for (const [r, w, h] of some) { P.set(r.x, r.y + h / 2, r.z); const k = f / Math.max(.5, P.distanceTo(e)); P.project(renderer.cam); if (P.z > 1) continue; const x = (P.x + 1) / 2 * innerWidth, y = (1 - P.y) / 2 * innerHeight; out.push([x - w * k, y - h / 2 * k, x + w * k, y + h / 2 * k]); } return out;
    }
    const over = (l, x0, y0, x1, y1) => l.some(q => x0 < q[2] && x1 > q[0] && y0 < q[3] && y1 > q[1]);
    return {
      /** forget what was learned (settings: show the hints again) */
      again() { known = {}; keep(); for (const k in seen) { delete seen[k]; delete open[k]; } rest = 1; },
      show(id, at) { if (!id) return drop(); now = { id, held: true }; ui.set('hint', { id, ...(at ? { x: at[0], y: at[1] } : {}) }); },   // for pictures
      update(dt) {
        const p = c.transform.get(player).pos, i = c.intent.get(player), b = c.body.get(player), v = c.view.get(player), busy = document.body.classList.contains('busy') || c.drawing.has(player) || c.mining.has(player) || v.outside > 0 || !!ui.get('radial') || !!ui.get('quick');
        if ((scan -= dt) <= 0) { scan = .2; near = busy || b.sprinting || hotbar.current()?.kind === 'sword' ? [] : reach(p); some = near.length ? bodies(v) : []; }
        // the one in front: near the middle and near the player; it keeps the word until another is clearly better, so the word does not jump about
        const seenAt = [], who = near.length ? outlines() : [], W = innerWidth, H = innerHeight; let best = null, bs = FRONT + .25; if (!busy && !now) for (const s of near) { const q = project(s.x, s.y, s.z); if (!q) continue; const X = q[0] * W, Y = q[1] * H, m = s.hid ? 5 : 0, wide = s.text.length * 4.8 + 10 + m; if ((s.hid = over(who, X - 5 - m, Y - 5 - m, X + 5 + m, Y + 5 + m))) continue; const word = !over(who, X - wide, Y - 40 - m, X + wide, Y - 4), off = Math.hypot((q[0] - .5) * 1.2, q[1] - .48), w = off + s.d * .05 - (front === s.key ? .04 : 0); seenAt.push([s, q]); if (word && off < FRONT && w < bs) { bs = w; best = s; } } front = best?.key ?? null;
        const at = seenAt.find(e => e[0] === best)?.[1], was = ui.get('prompt'), others = seenAt.filter(e => e[0] !== best).map(e => e[1]);
        if (at) { if (!was || Math.abs(was.x - at[0]) + Math.abs(was.y - at[1]) > .001 || was.text !== best.text) ui.set('prompt', { x: at[0], y: at[1], text: best.text }); } else if (was) ui.set('prompt', null);
        if (others.length || ui.get('spots')?.length) ui.set('spots', others);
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
