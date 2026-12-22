// The frame buffer the world is drawn into. Every pass (raw WebGL terrain, three.js scene, queries, overlays) keeps drawing
// to "the screen" (framebuffer null); while a frame is open that name points here instead, so:
//   - antialiasing (MSAA, 4 samples) is a normal setting that changes at once: the canvas itself never has it
//   - post effects can read the finished picture (under water: waves, tint, vignette; heat, flashes...)
// With antialiasing off and no effect active the world is drawn straight to the canvas: no extra cost.
export class Frame {
  constructor(R, options) {
    this.R = R; this.O = options.values; const gl = this.gl = R.getContext(); this.fbo = null; this.tex = null; this.w = this.h = this.samples = 0; this.open = false;
    // `under` 0..1 (water filter), `wave` time, `tint` colour, `flash` rgb + amount, `wet` rain on the lens 0..1
    this.fx = { under: 0, time: 0, tint: [.2, .6, .9], flash: [1, 1, 1, 0], wet: 0, heat: 0, dust: [1, .8, .5, 0], gray: 0 };
    const bind = gl.bindFramebuffer.bind(gl), draw = gl.drawBuffers.bind(gl); this._bind = bind; this._draw = draw;
    gl.bindFramebuffer = (t, f) => bind(t, f === null && this.open ? this.fbo : f);
    gl.drawBuffers = l => draw(this.open && l[0] === gl.BACK ? [gl.COLOR_ATTACHMENT0] : l);
  }
  needsPost() { const f = this.fx; return f.under > .01 || f.flash[3] > .005 || f.wet > .02 || f.heat > .03 || f.dust[3] > .01; }
  begin() {
    const gl = this.gl, samples = this.O.antialias ? Math.min(4, gl.getParameter(gl.MAX_SAMPLES)) : 0; this.post = this.needsPost();
    if (!samples && !this.post) return;
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    if (!this.fbo || this.w !== w || this.h !== h || this.samples !== samples) this._alloc(w, h, samples);
    this.open = true; this._bind(gl.FRAMEBUFFER, this.fbo); this._draw([gl.COLOR_ATTACHMENT0]);
  }
  end() {
    if (!this.open) return; const gl = this.gl, { w, h } = this; this.open = false;
    const toTex = this.post;
    this._bind(gl.READ_FRAMEBUFFER, this.fbo); this._bind(gl.DRAW_FRAMEBUFFER, toTex ? this.resolve : null);
    gl.disable(gl.SCISSOR_TEST); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    this._bind(gl.READ_FRAMEBUFFER, this.fbo); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    this._bind(gl.FRAMEBUFFER, null); if (toTex) this._post(); this.R.resetState();
  }
  _alloc(w, h, samples) {
    const gl = this.gl; for (const f of [this.fbo, this.resolve]) if (f) gl.deleteFramebuffer(f); for (const b of [this.cb, this.db]) if (b) gl.deleteRenderbuffer(b); if (this.tex) gl.deleteTexture(this.tex);
    Object.assign(this, { w, h, samples }); this.fbo = gl.createFramebuffer(); this.resolve = gl.createFramebuffer(); this.cb = gl.createRenderbuffer(); this.db = gl.createRenderbuffer(); this.tex = gl.createTexture();
    const rb = (b, fmt) => { gl.bindRenderbuffer(gl.RENDERBUFFER, b); if (samples) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, w, h); else gl.renderbufferStorage(gl.RENDERBUFFER, fmt, w, h); };
    rb(this.cb, gl.RGBA8); rb(this.db, gl.DEPTH_COMPONENT24); gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    this._bind(gl.FRAMEBUFFER, this.fbo); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.cb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.db);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
    this._bind(gl.FRAMEBUFFER, this.resolve); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0); gl.bindTexture(gl.TEXTURE_2D, null); this.R.resetState();
  }
  _post() {
    const gl = this.gl, f = this.fx; if (!this.prog) this._program();
    gl.useProgram(this.prog); gl.bindVertexArray(this.vao); gl.viewport(0, 0, this.w, this.h); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.depthMask(false);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); const u = this.u;
    gl.uniform1i(u.t, 0); gl.uniform1f(u.under, f.under); gl.uniform1f(u.time, f.time % 1000); gl.uniform3fv(u.tint, f.tint); gl.uniform4fv(u.flash, f.flash); gl.uniform1f(u.wet, f.wet); gl.uniform1f(u.heat, f.heat); gl.uniform4fv(u.dust, f.dust); gl.uniform1f(u.asp, this.w / this.h);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null); gl.depthMask(true); gl.bindTexture(gl.TEXTURE_2D, null);
  }
  _program() {
    const gl = this.gl, sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error('post shader: ' + gl.getShaderInfoLog(o)); return o; }, p = this.prog = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nout vec2 v; void main(){ vec2 c = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); v = c; gl_Position = vec4(c * 2. - 1., 0., 1.); }'));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D t; uniform float under, time, wet, asp, heat; uniform vec3 tint; uniform vec4 flash, dust;
float h2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main(){
  vec2 q = v, c = v - .5, P = vec2(150. * asp, 150.), pv = (floor(v * P) + .5) / P;   // pv: this pixel of a 150-line picture
  if (under > 0.) q += under * vec2(sin(pv.y * 17. + time * 1.7) + .6 * sin(pv.y * 31. - time * 2.3), cos(pv.x * 15. + time * 1.5) + .6 * cos(pv.x * 27. + time * 2.1)) * .0024;
  if (heat > 0.) q.x += heat * sin(pv.y * 46. - time * 5.) * (1. - pv.y) * .0016;   // hot air shimmers near the ground
  float lens = 0.;
  if (wet > 0.) {   // drops on the lens: a few round ones that swell and slide down, bending the picture
    vec2 g = vec2(pv.x * asp, pv.y) * 7.; float col = floor(g.x); g.y += time * (.12 + .25 * h2(vec2(col, 3.))); vec2 id = floor(g), f = fract(g) - .5; float r = h2(id), on = step(1. - wet * .26, r);
    vec2 ctr = (vec2(h2(id + 7.), h2(id + 13.)) - .5) * .55; vec2 d = f - ctr; d.y *= .8; float R = .06 + .13 * fract(r * 57.), m = on * step(length(d), R); q -= d * m * .09; lens = m * floor(dot(d / R, vec2(-.45, .8)) * 2.5 + .5) / 2.5;
  }
  vec3 k = texture(t, clamp(q, .001, .999)).rgb;
  k += lens * .13;
  if (under > 0.) { float l = dot(k, vec3(.3, .55, .15)); k = mix(k, mix(vec3(l), k, 1.12) * mix(vec3(1.), tint * 1.7, .5), under); k *= 1. - under * smoothstep(.3, .9, length(c)) * .38; }
  if (dust.a > 0.) k = mix(k, dust.rgb, min(1., floor(dust.a * smoothstep(.2, .95, length((pv - .5) * vec2(1.15, 1.)) * 1.25) * 7. + .5 * mod(floor(v.x * P.x) + floor(v.y * P.y), 2.) + .25) / 7.));   // in steps, dithered like pixel art
  k = mix(k, flash.rgb, flash.a);
  o = vec4(k, 1.);
}`)); gl.linkProgram(p); this.u = Object.fromEntries(['t', 'under', 'heat', 'time', 'tint', 'flash', 'wet', 'dust', 'asp'].map(n => [n, gl.getUniformLocation(p, n)])); this.vao = gl.createVertexArray();
  }
}
