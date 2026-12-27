// Glass you cannot see, until something touches it: a ring of light runs over the pane from there, the frame lights up as it passes, a print of a hand stays for a moment.
// Every blow leaves cracks, and those can be seen all the time; then it bursts into shards. One mesh for each pane, everything on it is drawn by one small shader in pixels of 1/16.
import { THREE } from '../../../client/lib/three.js';
import { WALL, BOX } from '../shared.js';
const HITS = 4, VS = 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', FS = `precision highp float; precision highp int;
varying vec2 vP; uniform vec2 size; uniform vec4 hit[${HITS}]; uniform vec3 crack; uniform float seed;
float h1(float n){ return fract(sin(n * 91.7 + seed * 7.3) * 4375.85); }
void main(){
  vec2 p = (floor(vP * 16.) + .5) / 16., e = size * .5 - abs(p); float frame = step(min(e.x, e.y), .07), a = 0.; vec3 col = vec3(.93, .98, 1.);
  for (int i = 0; i < ${HITS}; i++) { vec4 h = hit[i]; if (h.w <= 0.) continue; vec2 q = p - h.xy; float d = length(q), t = h.z, r = t * 3.4 + .06, f = max(0., 1. - t / 1.15) * h.w;
    a = max(a, step(abs(d - r), .05) * f * .75); a = max(a, step(abs(d - r + .22), .035) * f * .35);
    a = max(a, frame * f * step(d, r + .1) * .8);
    float s = q.x + q.y * .7; a = max(a, (step(abs(s - .1), .06) + step(abs(s + .1), .035)) * step(d, min(r, .62)) * max(0., 1. - t / .5) * h.w * .55);
    vec2 g = floor(q * 16.); float palm = step(abs(g.x + .5), 1.6) * step(-2.5, g.y) * step(g.y, .5), fing = step(.5, g.y) * step(g.y, 3.5 - step(1.6, abs(g.x + .5))) * step(abs(g.x + .5), 2.6) * step(.5, mod(abs(g.x), 2.));
    a = max(a, max(palm, fing) * step(h.w, .99) * max(0., 1. - t / 1.7) * .5); }
  if (crack.z > 0.) { vec2 q = p - crack.xy; float d = length(q), w = atan(q.y, q.x) / 6.2832 * 9., k = floor(w), j = (h1(k + 20.) - .5) * .5 + (h1(k + floor(d * 7.)) - .5) * .5, len = (.35 + h1(k + 3.) * .75) * crack.z;
    float line = step(abs(fract(w) - .5 - j) * d * .7, .034) * step(d, len); line = max(line, step(abs(d - .2 * crack.z - h1(k) * .1), .032) * step(.35, h1(k + 8.)) ); a = max(a, line * .8); }
  if (a < .04) discard; gl_FragColor = vec4(col, floor(a * 6. + .5) / 6.);
}`;
/** views of the glass entities. at(e) = where one stands */
export function glassViews(scene) {
  const view = new Map();
  function pane(w, h, x, y, z, ry, rx = 0) {
    const u = { size: { value: new THREE.Vector2(w, h) }, hit: { value: Array.from({ length: HITS }, () => new THREE.Vector4(0, 0, 0, 0)) }, crack: { value: new THREE.Vector3() }, seed: { value: Math.random() * 10 } };
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide })); m.position.set(x, y, z); m.rotation.set(rx, ry, 0, 'YXZ'); m.visible = false; m.renderOrder = 66; m.userData.noTint = true; m.userData.next = 0; return m;
  }
  const V = new THREE.Vector3();
  return {
    view,
    add(e, g, p) {
      const o = new THREE.Group(); o.position.set(p.x, p.y, p.z); o.userData.noTint = true; if (g.k === 0) o.add(pane(WALL.w * 2, WALL.h, 0, WALL.h / 2, 0, g.q & 1 ? Math.PI / 2 : 0)); else { const R = BOX.r, w = R * 2, h = BOX.h; for (const [x, z, r] of [[0, R, 0], [0, -R, 0], [R, 0, Math.PI / 2], [-R, 0, Math.PI / 2]]) o.add(pane(w, h, x, h / 2, z, r)); o.add(pane(w, w, 0, h, 0, 0, -Math.PI / 2)); }
      scene.add(o); o.updateMatrixWorld(true); const v = { o, panes: [...o.children], hp: g.hp, k: g.k, t: 0 }; view.set(e, v); return v;
    },
    drop(e) { const v = view.get(e); if (!v) return; view.delete(e); scene.remove(v.o); v.o.traverse(m => { if (m.isMesh) { if (m.material.uniforms) m.geometry.dispose(); m.material.dispose(); } }); },
    /** something touches the glass at a point of the world. power: below 1 a hand (leaves its print), 1 or more a bump. Returns false if there is none within reach */
    touch(x, y, z, power = .8, near = .35) {
      let best = null, bd = near; for (const [, v] of view) for (const m of v.panes) { V.set(x, y, z); m.worldToLocal(V); const u = m.material.uniforms.size.value; if (Math.abs(V.x) > u.x / 2 + .15 || Math.abs(V.y) > u.y / 2 + .2 || Math.abs(V.z) >= bd) continue; bd = Math.abs(V.z); best = [m, V.x, V.y, v]; }
      if (!best) return false; const [m, a, b] = best, i = m.userData.next = (m.userData.next + 1) % HITS; m.material.uniforms.hit.value[i].set(Math.floor(a * 16) / 16, Math.floor(b * 16) / 16, 0, Math.min(1, power)); m.visible = true; return best[3];
    },
    /** a crack where it was struck last */
    crack(e, x, y, z, n) { const v = view.get(e); if (!v) return; let best = null, bd = 9; for (const m of v.panes) { V.set(x, y, z); m.worldToLocal(V); if (Math.abs(V.z) < bd) { bd = Math.abs(V.z); best = [m, V.x, V.y]; } } const [m, a, b] = best, u = m.material.uniforms; if (!u.crack.value.z) u.crack.value.set(a, b, 0); u.crack.value.z = n; m.visible = true; },
    /** all of its outline at once (when it appears) */
    show(e, power = .6) { const v = view.get(e); if (!v) return; for (const m of v.panes) { const u = m.material.uniforms, i = m.userData.next = (m.userData.next + 1) % HITS; u.hit.value[i].set(0, -u.size.value.y / 2 + .1, 0, power); m.visible = true; } },
    update(dt) { for (const [, v] of view) { v.t += dt; for (const m of v.panes) { if (!m.visible) continue; const u = m.material.uniforms; let on = u.crack.value.z > 0; for (const h of u.hit.value) if (h.w > 0) { h.z += dt; if (h.z > 1.8) h.w = 0; else on = true; } m.visible = on; } } },
  };
}
