// Who does what with the body of every character: the local player, the others, goblins and mimes (every entity with a `model` component). Nothing here turns a joint. Each frame this system
// notes how a body moves (speed, steps, in the air, landed), says so to its Animator (client/anim), lets the other systems have their say, and has the result put on the model:
//   character.direct((e, m, t, b, dt, a) => { a.add('swim.crawl', seconds, { k }) })     a = the Animator of this body
// Held things: character.hold(m, view, info) takes something out: the clip `draw` plays, and the thing in the hand changes while the hand is behind the back.
import { THREE } from '../../../client/lib/three.js';
import { updateJoint } from '../../../client/render/models/character.js';
import { Animator, humanoid } from '../../../client/anim/index.js';
import { SWAP, REST } from '../../../client/anim/clips/hands.js';
import { EMOTES, SIT } from './emote.js';
import { lerp, smooth, wrapAngle as wrap } from '../../../shared/util/math.js';
const TAU = Math.PI * 2, UP = new THREE.Vector3(), Q = new THREE.Quaternion(), SCL = new THREE.Vector3(), LIMBS = ['armL', 'armR', 'legL', 'legR'], AT = { x: 0, y: 0, z: 0, yaw: 0, scale: 1 };

/** the Animator of a model */
export const animOf = m => m.anim || (m.anim = new Animator(humanoid(m)));

/** the thing in the hand: against the forearm (the sword), or it leaves the hand: thrown up while it turns over, or spun round the finger */
function thing(m, p) {
  const it = m.item; if (!it) return; const u = it.userData; if (u.sword) { it.rotation.x = (p.itemK > 0 ? p.item : REST) - p.twirl; return; }
  const on = p.toss > 0 || p.twirl; if (!on && !u.away) return; if (!u.away) { u.p0 = it.position.clone(); u.r0 = it.rotation.clone(); } it.position.copy(u.p0); it.rotation.copy(u.r0); u.away = on; if (!on) return;
  if (p.toss > 0) { m.hand.getWorldQuaternion(Q).invert(); UP.set(0, p.toss, 0).applyQuaternion(Q); m.hand.getWorldScale(SCL); it.position.add(UP.divide(SCL)); it.rotation.x += (p.tossT - .35) * 7.4; it.rotation.z += (p.tossT - .35) * 3.7; } else it.rotation.x += p.twirl;
}

export default {
  name: 'character', order: 70, deps: ['ecs', 'events', 'player', 'hotbar', 'itemViews', 'system:emote', 'system:climb', 'renderer', 'carry'],
  create({ ecs, events, player, hotbar, itemViews, 'system:climb': climb, renderer, carry }) {
    const band = { x: 0, y: 0, z: 0, top: 0 }, c = ecs.c, say = [];   // band: a belt under the feet: legs move by the speed over the ground they stand on
    /** takes something out. next: () => { view, kind, pose }; quiet: no clip (nothing to see, or the same thing drawn anew) */
    function hold(m, next, quiet = false) {
      const put = () => { const { view, kind, pose } = next(); if (m.item) m.hand.remove(m.item); m.item = view || null; if (view) m.hand.add(view); m.heldKind = kind; m.pose = pose; m.next = null; };
      if (quiet || m.dead) return put(); m.next = put; m.nextT = SWAP; m.nextKind = next.kind;
      animOf(m).play(next.kind === 'sword' ? 'draw.sword' : next.kind === 'bow' ? 'draw.bow' : 'draw', { id: 'draw' });
    }
    const mine = () => { const it = hotbar.current(), gone = c.robbed?.get(player)?.item === it.name, n = () => { const view = gone ? null : itemViews.held(it); if (view && view.userData.setLevel) view.userData.setLevel((c.inventory.get(player).bucket || 0) / 30); return { view, kind: it.kind === 'block' ? 'block' : it.name, pose: it.pose ?? (view ? -.55 : 0) }; }; n.kind = gone ? '' : it.name; return n; };   // (a bucket holds 240 units = 8 eighths)
    const equip = quiet => { const m = c.model.get(player); if (m) hold(m, mine(), quiet === true); };
    events.on('use', () => { const m = c.model.get(player); if (m) { animOf(m).play('use'); m.swing = 1; } });
    events.on('tool', () => equip()); events.on('atlas', () => equip(true)); events.on('replica:inventory', e => { if (e === player) equip(true); });
    return {
      equip: () => equip(true), hold, animOf,
      /** fn(e, m, t, b, dt, a) is asked every frame what the body of e does */
      direct(fn) { say.push(fn); },
      update(dt) {
        for (const [e, m] of c.model) {
          const t = c.transform.get(e), b = c.body.get(e), v = c.view.get(e), a = animOf(m), on = b.ground && !b.wet && carry.under(t.pos.x, t.pos.y, t.pos.z, band), wx = m.wx = b.vx - (on ? band.x : 0), wz = m.wz = b.vz - (on ? band.z : 0), sp = Math.hypot(wx, wz), em = c.emote.get(e), cl = c.climb.get(e);
          const turn = (to, r) => { t.yaw += wrap(to - t.yaw) * Math.min(1, dt * r); }, soft = (n, to, r) => { m[n] = (m[n] || 0) + (to - (m[n] || 0)) * Math.min(1, dt * r); return m[n]; };
          // ---- where it faces. Whoever does something on the spot keeps facing that way
          if (cl) turn(cl.yaw, 12); else if (b.face != null && !em) turn(b.face, 26); else if (!em && v && v.first && v.cur < .8) turn(v.yaw + Math.PI, 18); else if (!em && sp > .1) turn(Math.atan2(wx, wz), lerp(14, 8, smooth(2, 5, sp)));
          const rate = wrap(t.yaw - m.lastYaw) / Math.max(dt, 1e-3); m.lastYaw = t.yaw; m.yawNow = t.yaw; m.turnRate = rate; m.time += dt; soft('sp', sp, 10);
          // ---- off the ground, down again (lt: seconds since, ll: how hard; 1 = a jump on the spot), taking off (tk), coming to a stop (st)
          const grounded = b.ground || b.wet || !!cl; if (grounded && !m.wasGround && m.fallV < -2.5) { m.land = Math.min(1, (-m.fallV - 4) / 8 + .35); if (!b.wet && !cl) { m.lt = 0; m.ll = Math.min(1.35, .25 + Math.max(0, -m.fallV - 2.5) * .13); } }
          if (!grounded && m.wasGround && b.vy > 2) { m.tk = 0; m.tkK = b.fly ? 0 : 1; } m.tk = (m.tk ?? 9) + dt; m.lt = (m.lt ?? 9) + dt; if (!grounded) m.lt = 9; m.spPk = Math.max(m.sp, (m.spPk || 0) - dt * 5); if (sp < .35 && m.sp0 >= .35) { m.st = 0; m.stK = smooth(.8, 4.4, m.spPk); } m.st = (m.st ?? 9) + dt; if (sp > .5) m.st = 9; m.sp0 = sp;
          m.wasGround = grounded; m.fallV = b.vy; soft('air', grounded ? 0 : 1, grounded ? 16 : 6); m.land = Math.max(0, m.land - dt * 3.2); m.swing = Math.max(0, m.swing - dt / .52); soft('bank', Math.max(-.24, Math.min(.24, -rate * .05 * smooth(1, 5, m.sp))), 6); soft('crouch', b.crouch && grounded && !b.wet && !cl && !em ? 1 : 0, 14);
          // ---- walking: steps follow the ground covered. Sideways or backwards while the body faces elsewhere the hips turn towards the way, and the legs may run in reverse
          const move = smooth(.1, .9, m.sp), run = smooth(2.6, 4.4, m.sp), fast = soft('fast', b.sprinting ? 1 : 0, 7), stride = (lerp(.68, 1.12, run) + .36 * fast) * (m.strideK || 1), rel = Math.hypot(b.vx, b.vz) > .4 ? wrap(Math.atan2(b.vx, b.vz) - t.yaw) : 0, back = Math.abs(rel) > 1.95, side = Math.max(-1.05, Math.min(1.05, back ? wrap(rel - Math.PI) : rel));
          m.phase += (back ? -1 : 1) * m.sp * dt / stride * Math.PI; soft('strafe', side * move, 9); m.busy = move;   // busy: how much the legs are needed for getting about (others may raise it)
          a.add('move', m.phase / TAU, { a: { move, run, fast, sp: m.sp, air: m.air, gait: m.gait, strafe: m.strafe, stride: m.legSwing ?? 1, T: m.time } }); if (Math.abs(m.bank) > .004) a.add('turn.lean', 0, { a: { bank: m.bank } });
          const lean = Math.max(-.16, Math.min(.22, (sp - m.sp) * .055)) * (b.ground ? 1 : 0); if (Math.abs(lean) > .005) a.add('gaze', 0, { id: 'push', a: { x: -lean * .5 } });
          if (m.crouch > .01) a.add('crouch', m.time, { k: m.crouch }); if (m.item && !cl) { a.add(m.item.userData.sword ? 'carry.sword' : 'carry', m.time, { a: { x: m.pose } }); }
          if (m.tk < .56 && m.tkK) a.add('jump.off', m.tk); if (m.lt < .8 && m.ll > 0) a.add('land', m.lt, { a: { k: m.ll, move } }); if (m.st < .85 && m.stK > .02 && b.ground) a.add('halt', m.st, { a: { k: m.stK } });
          if (!em && !cl && v) { const r = wrap(v.yaw + Math.PI - t.yaw), k = 1 - smooth(1.2, 1.9, Math.abs(r)); a.add('gaze', 0, { k: 1, a: { y: Math.max(-1, Math.min(1, r)) * .8 * k, x: -v.pitch * .5 * k } }); }   // the head follows the camera, but not all the way round
          m.hand.visible = !cl && !(em && em.id !== SIT); if (cl) { a.add('mantle', cl.t, { a: climb.holds(cl, m) }); m.busy = 1; } else if (em && em.id !== SIT) a.add(EMOTES[em.id].clip, em.t); if (m.shiver) a.add('shiver', m.time);
          for (const f of say) f(e, m, t, b, dt, a);
          if (m.next && (m.nextT -= dt) <= 0) m.next();
          AT.x = t.pos.x; AT.y = t.pos.y + (t.stepOffset || 0); AT.z = t.pos.z; AT.yaw = t.yaw; AT.scale = m.size || 1; a.update(dt, AT, Math.max(m.busy, m.air)); for (const k of LIMBS) updateJoint(m.P[k]); thing(m, a.pose);
          m.root.visible = v ? v.cur > .8 : true;
        }
        renderer.bump();
      },
    };
  },
};
