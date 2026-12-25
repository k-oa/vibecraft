// Client systems of the avatar module:
//   avatars    (re)builds the model of every entity that has an appearance: painted skin + parts (paint.js, parts.js)
//   faces      feelings, blinking and where the eyes look (client/render/models/face.js)
//   secondary  physics of hair, tails, ears, skirts, sleeves and breasts (springs pushed by the body's motion)
// Feelings: component expression {id, t} (the creator's preview, goblins); a player's is sent with the movement ('player_state'.face) and replicated in
// other players' avatar component. id = row of appearance.json expressions + SHUT, WINK. Others may set on the model: m.asleep = seconds with closed
// eyes, m.lookAt = {yaw, pitch} (from the body's front) for the eyes, m.glance = {x, y, t} (a quick look: -1..1, seconds).
import { chest, hair } from './soft.js';
import { buildCharacter, disposeCharacter, PX } from '../../../client/render/models/character.js';
import { paintSkin, WHITED, CHALK } from './paint.js';
import { Face, Feel, Mark } from '../../../client/render/models/face.js';
import { buildParts } from './parts.js';

/** build a full character model for an appearance (also used by the creator's preview) */
export function makeModel(app, opts, scene) {
  const canvas = paintSkin(document.createElement('canvas'), app, opts);
  const m = buildCharacter(scene, { size: opts.sizes[app.size], armW: opts.genders[app.gender].armWidth, skin: canvas });
  const white = WHITED.has(opts.cheeks[app.cheeks].id); buildParts(m, app, opts); m.app = { ...app };
  m.face = new Face(m.attach.head, { eye: opts.eyes[app.eyes], rows: opts.expressions, iris: app.eyeColor, skin: white ? CHALK : app.skin, hair: white ? 0x4a3a50 : app.hairColor, y: app.eyeY, close: !!app.eyeGap, blush: opts.cheeks[app.cheeks].id === 'blush', fringe: opts.hair[app.hair].id !== 'bald' });
  m.feel = new Feel(opts.expressions); m.feel.v.gx = m.feel.v.gy = 0; m.face.draw(m.feel.v); m.mark = new Mark(m.attach.head, 6 * PX, 10 * PX, 0, 6 * PX);
  return m;
}

const avatars = {
  name: 'avatars', order: 69, deps: ['ecs', 'events', 'resources', 'player', 'system:character'],
  create({ ecs, events, resources, player, 'system:character': character }) {
    const c = ecs.c, opts = resources.appearance, dirty = new Set();
    ecs.onAdd('model', e => dirty.add(e));
    events.on('replica:appearance', e => dirty.add(e));
    function rebuild(e) {
      const app = c.appearance.get(e), old = c.model.get(e); if (!app || !old) return;
      if (old.app && JSON.stringify(old.app) === JSON.stringify(app)) return;
      const m = makeModel(app, opts, old.root.parent);
      m.root.position.copy(old.root.position); m.root.rotation.copy(old.root.rotation); m.root.visible = old.root.visible;
      for (const k of ['phase', 'lastYaw', 'time', 'crouch']) m[k] = old[k];
      disposeCharacter(old); c.model.set(e, m);
      const r = c.remote.get(e); if (r) r.held = null;                    // remotePlayers re-attaches the held item
      if (e === player) character.equip();
      events.emit('avatar:changed', e, m);
    }
    return {
      rebuild, makeModel: (app, scene) => makeModel(app, opts, scene),
      update() { if (!dirty.size) return; for (const e of [...dirty]) { dirty.delete(e); rebuild(e); } },
    };
  },
};

const faces = {
  name: 'faces', order: 71, deps: ['ecs', 'player', 'renderer'],
  create({ ecs, player, renderer }) {
    const c = ecs.c, cam = renderer.cam, look = { x: 0, y: 0 }, lim = v => Math.max(-1, Math.min(1, v));
    return {
      update(dt) {
        for (const [e, ex] of c.expression) if (ex.t > 0 && (ex.t -= dt) <= 0) c.expression.delete(e);   // they wear off
        for (const [e, m] of c.model) {
          if (!m.feel || !m.root.visible) continue; const f = m.feel, own = c.expression.get(e), av = c.avatar.get(e), id = own ? own.id : e !== player && av ? av.face : 0, p = m.root.position, far = c.studio.has(e) ? 0 : Math.hypot(p.x - cam.position.x, p.y - cam.position.y, p.z - cam.position.z);
          const asleep = m.asleep > 0; if (asleep) m.asleep -= dt; if (m.glance && (m.glance.t -= dt) <= 0) m.glance = null;
          if (far > 45 && id === f.id) continue; f.set(id); if (m.land > .4 && !(m.landWas > .4)) f.blink(); m.landWas = m.land;
          // the eyes: a quick look, somebody to look at, the way one turns; otherwise they wander
          let to = null; if (m.glance) to = m.glance; else if (m.lookAt) { const h = m.P.head.rotation, u = m.upper.rotation; look.x = lim((m.lookAt.yaw - h.y - u.y - m.hips.rotation.y) / .55); look.y = lim((h.x + u.x + m.hips.rotation.x - m.lookAt.pitch) / .55); to = look; } else if (Math.abs(m.turnRate || 0) > 1.2) { look.x = lim(m.turnRate * .16); look.y = 0; to = look; }
          const v = f.update(dt, to, asleep); m.face.draw(v); m.mark.draw(v);
        }
      },
    };
  },
};

// Secondary motion. Per model: the velocity of the root in the model's own frame (forward / sideways) and the
// vertical acceleration of the torso (steps, jumps, landings) push damped springs.
const secondary = {
  name: 'secondary', order: 72, deps: ['ecs', 'renderer', 'wind'],
  create({ ecs, renderer, wind }) {
    const c = ecs.c, air = { x: 0, y: 0, z: 0 };
    function step(o, target, k, damp, dt) { for (let a = 0; a < 3; a++) { const f = (target[a] - o.r[a]) * k - o.v[a] * damp; o.v[a] += f * dt; o.r[a] += o.v[a] * dt; } }
    return {
      update(dt) {
        if (dt <= 0) return;
        let any = false; const h = Math.min(dt, .05);
        for (const [e, m] of c.model) {
          if (!m.secondary.length) continue; any = true;
          const p = m.root.position, y = p.y + m.hips.position.y, s = m.motion || (m.motion = { x: p.x, y, z: p.z, vy: 0, ay: 0, t: Math.random() * 9 });
          const vx = (p.x - s.x) / h, vz = (p.z - s.z) / h, vy = (y - s.y) / h, ay = Math.max(-80, Math.min(80, (vy - s.vy) / h));
          s.x = p.x; s.z = p.z; s.y = y; s.ay += (ay - s.ay) * Math.min(1, h * 20); s.vy = vy; s.t += h;
          if (Math.hypot(vx, vz) > 30) continue;                               // teleported: no whiplash
          // cloth and hair feel the air: the character's own speed against the wind (none in the studio)
          if (c.studio.has(e)) { air.x = air.z = 0; const b = c.body.get(e); if (b) { air.x = -b.vx * .7; air.z = -b.vz * .7; } } else { wind.at(p.x, p.y + 1, p.z, air); air.x *= .5; air.z *= .5; }
          const yaw = m.root.rotation.y, rx = vx - air.x, rz = vz - air.z, fwd = rx * Math.sin(yaw) + rz * Math.cos(yaw), side = rx * Math.cos(yaw) - rz * Math.sin(yaw), gust = Math.min(1, Math.hypot(rx, rz) / 5);
          const tress = m.soft ? hair(m, Math.min(dt, .13)) : null;
          for (const o of m.secondary) {
            if (o.kind === 'bust') {
              if (!o.on) { o.obj.rotation.x = o.baseX; continue; } if (m.soft) { chest(m, o, Math.min(dt, .13)); continue; }
              const k = 320 - 250 * o.floppy, damp = 18 - 13 * o.floppy, push = -s.ay * (.002 + .006 * o.bounce) * (.5 + o.size);
              o.v += ((-o.r) * k - o.v * damp + push * k) * h; o.r += o.v * h; o.r = Math.max(-.16, Math.min(.2, o.r));
              o.obj.rotation.x = o.baseX + o.r; o.obj.rotation.y = -side * .006 * o.bounce;   // it only turns around its hinge: always attached
              continue;
            }
            // swing: trail behind the motion (positive x turns the free end backwards), bounce with the steps, wag; cloth flaps in the wind
            const lag = Math.max(-1, Math.min(1, fwd / 6)) * o.drag, sideLag = Math.max(-1, Math.min(1, side / 6)) * o.drag;
            const flap = o.cloth ? Math.sin(s.t * (4 + 5 * gust) - (o.phase || 0) * 2) * o.cloth * (.03 + .13 * gust) : 0;
            const target = o.skirt ? [lag * .22, 0, -sideLag * .15] : [Math.max(o.cloth ? -.05 : -.3, lag * .6) + flap + s.ay * .004 * o.drag, o.wag ? Math.sin(s.t * 3 + (o.phase || 0)) * o.wag : 0, -sideLag * .5];
            if (tress && o.obj.parent === m.attach.head) { target[0] += tress[0]; target[2] += tress[1]; }
            step(o, target, o.k, o.c, h);
            o.obj.rotation.set(o.base[0] + o.r[0], o.base[1] + o.r[1], o.base[2] + o.r[2]);
          }
        }
        if (any) renderer.bump();
      },
    };
  },
};

export default [avatars, faces, secondary];
