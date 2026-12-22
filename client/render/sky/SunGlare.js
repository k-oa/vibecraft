// Sun glare (after Rust): looking at the sun washes the screen out, so whatever stands in front of it is hard to see.
// How much of the sun is visible is asked of the GPU: 12 points spread over the disc are drawn at the far plane against the
// world's depth, one occlusion query each, read a frame or two later. Terrain, leaves, characters and clouds all
// count, and a half-hidden sun is half as strong. measure() runs after the opaque world; draw() is the last overlay.
// The glare is part of the game (an obstacle), so it has no off switch; the lens ghosts and rays do (option sunFlare).
import { THREE } from '../../lib/three.js';

const PTS = 12, SPREAD = .045;
export class SunGlare {
  constructor(sky) {
    this.sky = sky; this.vis = 0; this.target = 0; this.ndc = new THREE.Vector3(9, 9, 9); this.front = false; this.sets = []; this.free = [];
    const gl = this.gl = sky.r.R.getContext(), sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    const p = this.prog = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nuniform vec4 q; void main(){ vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.; gl_Position = vec4(q.xy + c * q.zw, 1., 1.); }'));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision lowp float; out vec4 o; void main(){ o = vec4(0.); }')); gl.linkProgram(p); this.uq = gl.getUniformLocation(p, 'q'); this.vao = gl.createVertexArray();
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.mat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { s: { value: new THREE.Vector2() }, asp: { value: 1 }, k: { value: 0 }, col: { value: [1, 1, 1] }, flare: { value: 1 }, mist: { value: new THREE.Vector4() }, zoom: { value: 1 } },
      vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `precision highp float; varying vec2 p; uniform vec2 s; uniform float asp, k, flare, zoom; uniform vec3 col; uniform vec4 mist;
float hexd(vec2 q) { q = abs(q); return max(q.x * .866 + q.y * .5, q.y); }
void main(){
  vec2 A = vec2(asp, 1.), d = (p - s) * A / zoom; float r = length(d), centre = exp(-dot(s * A, s * A) * .9);
  float a = k * clamp(1.35 * exp(-r * r * 2.6) + (.18 + .62 * centre) * exp(-r * .75), 0., .985);
  vec3 c = mix(col, vec3(1.), clamp(exp(-r * 3.2) * 1.1, 0., 1.)) * a;
  if (flare > .5) {
    float an = atan(d.y, d.x), w = clamp(r * 3., .4, 2.5), rays = pow(abs(cos(an * 3. + .35)), 160. * w) + .6 * pow(abs(cos(an * 4. - .8)), 260. * w);
    c += col * k * rays * exp(-r * 2.2) * .5;
    vec2 ax = -s * A;                                                    // ghosts on the line through the middle of the screen
    for (int i = 0; i < 5; i++) { float f = float(i); vec2 g = p * A - ax * (.35 + .33 * f - step(3., f) * .9); float R = .05 + .035 * mod(f * 2., 5.), h = hexd(g);
      vec3 t = i == 0 ? vec3(.98, .47, .29) : i == 1 ? vec3(.12, .74, .45) : i == 2 ? vec3(.30, .61, .90) : i == 3 ? vec3(.66, .52, .95) : vec3(.98, .76, .17);
      c += t * k * (.07 * (1. - smoothstep(R - .012, R, h)) + .06 * (1. - smoothstep(0., .012, abs(h - R)))) * (.35 + .65 * centre); }
  }
  c = c * (1. - mist.a) + mist.rgb * mist.a; a = 1. - (1. - a) * (1. - mist.a);
  gl_FragColor = vec4(c, a);
}` });
    this.scene = new THREE.Scene(); const m = new THREE.Mesh(geo, this.mat); m.frustumCulled = false; this.scene.add(m); this.cam = new THREE.Camera();
  }
  measure(cam) {
    const gl = this.gl, S = this.sky.sun, v = this.ndc, up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(S[0], S[1], S[2]);
    while (this.sets.length && this.sets[0].every(q => gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE))) { const set = this.sets.shift(); this.target = set.reduce((n, q) => n + (gl.getQueryParameter(q, gl.QUERY_RESULT) ? 1 : 0), 0) / PTS; this.free.push(...set); }
    const project = w => { v.copy(w).add(cam.position).applyMatrix4(cam.matrixWorldInverse); const f = v.z < 0; v.applyMatrix4(cam.projectionMatrix); return f; };
    const right = new THREE.Vector3().crossVectors(dir, up).normalize(), u2 = new THREE.Vector3().crossVectors(right, dir);
    const onScreen = project(dir.clone()) && S[1] > -.06 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.25; this.front = onScreen; const sx = v.x, sy = v.y;
    if (!onScreen) { this.target = 0; v.set(sx, sy, 0); return; }
    if (this.sets.length > 2) { v.set(sx, sy, 0); return; }   // the GPU is behind: keep the last answer
    gl.useProgram(this.prog); gl.bindVertexArray(this.vao); gl.colorMask(false, false, false, false); gl.depthMask(false); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    const set = [], px = 1.5 / gl.drawingBufferWidth, py = 1.5 / gl.drawingBufferHeight;
    for (let i = 0; i < PTS; i++) {
      const a = i * 2.39996, r = SPREAD * Math.sqrt((i + .5) / PTS); project(dir.clone().addScaledVector(right, Math.cos(a) * r).addScaledVector(u2, Math.sin(a) * r));
      const q = this.free.pop() || gl.createQuery(); set.push(q); gl.uniform4f(this.uq, v.x, v.y, px, py);
      gl.beginQuery(gl.ANY_SAMPLES_PASSED, q); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.endQuery(gl.ANY_SAMPLES_PASSED);
    }
    this.sets.push(set); gl.colorMask(true, true, true, true); gl.depthMask(true); gl.bindVertexArray(null); this.sky.r.R.resetState(); v.set(sx, sy, 0);
  }
  update(dt) { const d = this.target - this.vis; if (Math.abs(d) > .002) { this.vis += d * Math.min(1, dt * (d > 0 ? 14 : 9)); this.sky.r.bump(); } }
  draw(R) {
    const sky = this.sky, p = sky.palette.now, low = Math.max(0, Math.min(1, (sky.sun[1] + .05) / .16)), k = this.vis * (.55 + .45 * low) * (1 - .9 * sky.weather.gloom), mist = sky.clouds.inside;
    if (k < .01 && mist < .01) return;
    const u = this.mat.uniforms, cam = sky.r.cam; u.s.value.set(this.ndc.x, this.ndc.y); u.asp.value = cam.aspect; u.k.value = k; u.col.value = p.sun; u.flare.value = sky.O.sunFlare ? 1 : 0; u.zoom.value = Math.min(2.2, Math.tan(.61) / Math.tan(cam.fov * Math.PI / 360));
    const L = p.cloudLit, D = p.cloudShade; u.mist.value.set((L[0] + D[0]) / 2, (L[1] + D[1]) / 2, (L[2] + D[2]) / 2, mist * .82);
    const ac = R.autoClear; R.autoClear = false; R.render(this.scene, this.cam); R.autoClear = ac;
  }
}
