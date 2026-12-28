// The figures of the zoo (stand.js) on their places (layout.js), the signs over them, and the panel (panel.js). Bodies exist only while one is near.
import { THREE } from '../../client/lib/three.js';
import { tintObject } from '../../client/render/lighting/Lighting.js';
import { wrapAngle as wrap } from '../../shared/util/math.js';
import { plan, STEPS } from './layout.js';
import { Stand } from './client/stand.js';
import { ZooPanel } from './client/panel.js';
const NEAR = 34, FAR = 46;
/** a sign that always faces the camera; text can change */
function sign(h, color) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const tex = new THREE.CanvasTexture(cv), s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })); s.scale.set(h * 4, h, 1); s.userData.noTint = true; let was = '';
  s.say = (a, b = '') => { if (was === a + b) return; was = a + b; const x = cv.getContext('2d'); x.clearRect(0, 0, 512, 128); x.textAlign = 'center'; const line = (t, y, px, col) => { x.font = `bold ${px}px ui-rounded, system-ui, sans-serif`; x.lineWidth = px / 5; x.lineJoin = 'round'; x.strokeStyle = '#1b1b2bcc'; x.strokeText(t, 256, y, 500); x.fillStyle = col; x.fillText(t, 256, y, 500); }; line(a, b ? 54 : 80, b ? 46 : 64, color); if (b) line(b, 104, 36, '#ffffff'); tex.needsUpdate = true; };
  s.dispose = () => { s.removeFromParent(); tex.dispose(); s.material.dispose(); }; return s;
}
const zoo = {
  name: 'zoo', order: 73.5, deps: ['ecs', 'player', 'net', 'events', 'renderer', 'resources', 'items', 'itemViews', 'lighting', 'console', 'debugPanel', 'system:avatars', 'system:viewmodel'],
  create({ ecs, player, net, events, renderer, resources, items, itemViews, lighting, console: con, debugPanel, 'system:viewmodel': view }) {
    const c = ecs.c, env = { scene: renderer.scene, opts: resources.appearance, items, itemViews, mine: () => c.appearance.get(player) }, C = new THREE.Vector3(); let at = null, stands = [], signs = [], n = 0;
    const panel = new ZooPanel({ eye(s) { view.watch = s ? { m: c.model.get(player), list: () => s.b ? s.b.anim.list : [], get bare() { return !s.gear?.key; }, get speed() { return s.paused ? 0 : s.speed; }, get width() { return innerWidth > innerHeight ? panel.el.offsetLeft / innerWidth : 1; } } : null; }, onclose() { for (const s of stands) s.solo = false; } });
    const put = (x, y, z, h, color, a, b) => { const s = sign(h, color); s.position.set(at.x + x, at.y + y, at.z + z); s.say(a, b); renderer.scene.add(s); signs.push(s); return s; };
    function open(p) {
      for (const s of stands) s.drop(); signs.forEach(s => s.dispose()); signs = []; at = p; const P = plan();
      stands = P.stands.map((d, i) => { const s = new Stand({ ...d, x: at.x + d.x, y: at.y, z: at.z + d.z, seed: i }, env); s.sign = put(d.x, d.who === 'troll' ? 5.4 : 2.8, d.z, .8, d.color, d.title); return s; });
      for (const b of P.bands) put(0, 5.2, b.z + 1, 1.5, b.color, b.label); for (const [x, z, w, d, h, t] of STEPS) put(x + w / 2, h + .6, z + d / 2, .5, '#ffe28a', t); put(6, 1.2, 6, .5, '#9fd8ff', 'to swim');
    }
    /** the view turns once to the figure, beside the panel. A finger on the screen stops it */
    let aim = null; renderer.R.domElement.addEventListener('pointerdown', () => { aim = null; });
    function face(s) { const p = c.transform.get(player).pos, wide = innerWidth > innerHeight, half = Math.atan(Math.tan(renderer.cam.fov * Math.PI / 360) * renderer.cam.aspect); aim = { t: .5, yaw: Math.atan2(p.x - s.x, p.z - s.z) - (wide ? half * .42 : 0), pitch: s.who === 'troll' ? .1 : wide ? -.12 : -.4 }; }
    net.on('zoo_place', open); events.on('avatar:changed', e => { if (e === player) for (const s of stands) if (s.who === 'player') s.drop(); });
    // a finger on a figure opens the panel (vanilla/player/client/tools.js asks before it uses what one holds)
    events.on('tap', q => { if (!at || q.used) return; let best = null, bd = Math.min(q.t + .6, 30); for (const s of stands) { if (!s.built) continue; const h = s.b.height, r = h * .3; C.set(s.x, s.y + h / 2, s.z); const o = q.ray.origin, d = q.ray.direction, t = C.clone().sub(o).dot(d); if (t < 0 || t > bd) continue; const p = o.clone().addScaledVector(d, t); if (Math.hypot(p.x - s.x, p.z - s.z) < r + .15 && p.y > s.y - .1 && p.y < s.y + h + .4) { bd = t; best = s; } } if (best) { q.used = true; best.solo = true; panel.open(best); face(best); } });
    debugPanel.buttons('Show', [['Animation zoo', () => con.run('/zoo')]]);
    return {
      panel, face, get stands() { return stands; },
      update(dt) {
        if (!at) return; const p = c.transform.get(player).pos, busy = Math.abs(p.x - at.x) < 80 && Math.abs(p.z - at.z - 50) < 130; if (!busy && !stands.some(s => s.built)) return; let made = false; n++;
        for (const s of stands) {
          const d = Math.hypot(p.x - s.x, p.z - s.z); if (s.built && d > FAR && s !== panel.s) { s.drop(); continue; } if (!s.built) { if (d > NEAR || made) continue; made = true; s.build(); }
          s.update(dt); const now = s.clip.name + (s.mix.length ? ' + ' + s.mix.join(' + ') : ''); s.sign.say(s.def.title, now);
          if (!s.tint || (n + s.def.seed) % 20 === 0) lighting.lightColor(s.x, s.y + 1.2, s.z, s.tint ||= new THREE.Color()); tintObject(s.b.root, s.tint);
        }
        if (aim) { const v = c.view.get(player), k = Math.min(1, dt * 9); v.yaw += wrap(aim.yaw - v.yaw) * k; v.pitch += (aim.pitch - v.pitch) * k; if ((aim.t -= dt) < 0) aim = null; }
        if (panel.isOpen) { if (Math.hypot(p.x - panel.s.x, p.z - panel.s.z) > 24) panel.close(); else panel.refresh(); } renderer.bump();
      },
    };
  },
};
export default { systems: [zoo] };
