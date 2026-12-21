// Terrain drawn with raw WebGL2, outside three.js's object loop (the main-thread cost of three.js is per object: matrices,
// program/uniform checks, state). One GL buffer per chunk mesh, one record per quad (render/workers/lib/buffers.js),
// expanded to a 4-vertex triangle strip in the vertex shader from gl_VertexID; one instanced draw per visible range.
//
// Lighting (Minecraft's, with RGB block light):
//   - full-detail chunks carry per-corner sky light, block light (r,g,b) and AO (lit records, 24 bytes per quad); far LOD
//     records are flat (12 bytes) and get open sky light
//   - fragment: brightness curve f/(4-3f) per channel (Minecraft's lightmap), sky * sun + block, the "brightness"
//     (gamma) setting, Minecraft's 4% ambient floor; times face shade and AO (0.4 + 0.2 * ao)
//   - dynamic light (held torches): a box of BFS'd light levels around the camera (render/lighting/DynamicLight.js),
//     stored as a 2D texture of 32 stacked slices (a 3D texture lost the GL context on a phone GPU), sampled half a
//     block in front of the face: bilinear in the slice + a mix of two slices -> smooth and blocked by walls
//   - optional directional sun: sky light shaded by the angle to the sun instead of the fixed face shades, and shadowed
//     with a horizon map (render/workers/shadow.worker.js): lit when the point is above S(column), one texel fetch
// Distance texture smoothing and fog are Project 1's (fog colour = sky).
// Tile flags (tag bits 12..14, blocks.json "tileFlags"): rotate = each block's face shows the tile turned by a random
// multiple of 90 degrees and maybe mirrored, mirror = random left/right flip; the choice is a hash of the block's world
// cell, worked out per pixel from the face coordinates, so a merged greedy rectangle still gets a different turn in each
// block (no extra quads). textureGrad keeps the mip level of the unrotated coordinates (no seams at block edges).
// cutout = texels with alpha < .5 are discarded (leaves, plants). Axis 3 = a diagonal plant plane (buffers.js).
// Debug views (⚙ menu, `debugView`: bit 1 = LOD, bit 2 = greedy): LOD tints each chunk by its scale (1x green, 2x cyan,
// 4x blue, 8x violet, 16x magenta, 32x orange, 64x red); greedy paints every quad of several blocks its own colour and
// single-block faces grey, with dark quad edges, so merging is visible. Both: LOD colours, singles darker, edges on.
// Frame order (systems/render.js): clear -> drawOpaque -> three.js scene (characters, apples, effects) -> drawTransparent.
import { THREE } from '../../lib/three.js';
import { SKY } from './TerrainMaterial.js';

const VS = (lit) => `#version 300 es
precision highp float; precision highp int;
layout(location=0) in ivec4 qa;   // x*8, y*8, z*8, tag
layout(location=1) in ivec2 qb;   // w*8, h*8
${lit ? 'layout(location=2) in uvec4 qc;   // corner block light r|g<<5|b<<10\nlayout(location=3) in uvec2 qd;   // corner sky light, AO, flip' : ''}
uniform mat4 viewProj; uniform mat4 view; uniform vec3 origin;   // origin = chunk origin - camera position
uniform int qbase; uniform float lodSc;   // debug views: index of the first quad of this draw, chunk scale
uniform ivec2 wo;   // chunk origin in world blocks (texture variation hash)
flat out int fl, axo; flat out ivec3 hc;   // tile flags, axis, world cell of the quad's plane (x/z in-plane parts added per pixel)
out vec2 v; flat out float l; out mediump float s; out float d; out vec3 wp; flat out vec3 nrm;
out vec2 dbK; flat out vec3 dbQ; flat out int dbId;
out mediump vec4 lv; out mediump float ao;
void main(){
  int tag = qa.w, ax = (tag >> 9) & 3; bool pos = (tag & 2048) != 0;
  int c = gl_VertexID;
  ${lit ? 'bool flip = (qd.y & 8192u) != 0u;' : 'bool flip = false;'}
  vec2 k = flip ? vec2(float(c >> 1), float(1 - (c & 1))) : vec2(float(c & 1), float(c >> 1));
  if (!pos) k = k.yx;
  vec3 U = ax == 0 ? vec3(0., 1., 0.) : ax == 1 ? vec3(0., 0., 1.) : vec3(1., 0., 0.);
  vec3 V = ax == 0 ? vec3(0., 0., 1.) : ax == 1 ? vec3(1., 0., 0.) : vec3(0., 1., 0.);
  vec3 O = vec3(qa.xyz) * .125, P;
  fl = (tag >> 12) & 7; axo = ax;
  if (ax == 3) {   // plant plane: from the origin along (sign(w), 0, 1) * |w|, up by h
    float wq = float(qb.x) * .125;
    P = O + vec3(sign(wq), 0., 1.) * abs(wq) * k.x + vec3(0., float(qb.y) * .125 * k.y, 0.);
    v = k; s = .9; nrm = vec3(0., 1., 0.);
    hc = ivec3(floor(O.x), floor(O.y), floor(O.z)) + ivec3(wo.x, 0, wo.y);
  } else {
    P = O + U * (float(qb.x) * .125 * k.x) + V * (float(qb.y) * .125 * k.y);
    v = ax == 0 ? P.zy : ax == 1 ? P.zx : P.xy;
    s = ax == 1 ? (pos ? 1. : .5) : ax == 0 ? (pos ? .8 : .7) : (pos ? .9 : .65);
    nrm = (ax == 0 ? vec3(1., 0., 0.) : ax == 1 ? vec3(0., 1., 0.) : vec3(0., 0., 1.)) * (pos ? 1. : -1.);
    float pl = (ax == 0 ? O.x : ax == 1 ? O.y : O.z) - (pos ? .01 : -.01);   // the block behind the face
    int dc = int(floor(pl)) + (ax == 0 ? wo.x : ax == 2 ? wo.y : 0);
    // in-plane chunk offset (v's axes: x faces z,y; y faces z,x; z faces x,y) and the depth cell
    hc = ax == 0 ? ivec3(wo.y, 0, dc) : ax == 1 ? ivec3(wo.y, wo.x, dc) : ivec3(wo.x, 0, dc);
  }
  l = float(tag & 511);
  ${lit ? `int ci = int(k.x) + 2 * int(k.y);
  uint rgb = qc[ci], sk = ci < 3 ? (qd.x >> uint(5 * ci)) & 31u : qd.y & 31u;
  lv = vec4(float(rgb & 31u), float((rgb >> 5) & 31u), float((rgb >> 10) & 31u), float(sk)) * .5;
  ao = float((qd.y >> uint(5 + 2 * ci)) & 3u);` : 'lv = vec4(0., 0., 0., 15.); ao = 3.;'}
  dbK = k * vec2(qb) * .125; dbQ = vec3(vec2(qb) * .125, lodSc); dbId = qbase + gl_InstanceID;   // debug views
  vec3 w = P + origin; wp = w;
  d = length((view * vec4(w, 0.)).xyz);
  gl_Position = viewProj * vec4(w, 1.);
}`;
const FS = (lit) => `#version 300 es
precision highp float; precision highp sampler2DArray;
uniform sampler2DArray t; uniform mediump float k; uniform mediump float alpha; uniform vec3 fogCol;
uniform mediump float sun, gamma, aoStr, dirMode; uniform mediump vec3 skyCol, sunDir;
uniform sampler2D dynTex; uniform vec3 dynOrigin; uniform float dynSize, dynOn;
uniform highp sampler2D sh0, sh1; uniform vec2 sh0o, sh1o; uniform float sh0n, sh1n, sh1c, shOn, camY;
in vec2 v; flat in float l; in mediump float s; in float d; in vec3 wp; flat in vec3 nrm;
in mediump vec4 lv; in mediump float ao; out vec4 o;
flat in int fl, axo; flat in ivec3 hc; uniform float rotOn;
uint hsh(ivec3 c) { uvec3 u = uvec3(c); uint h = u.x * 73856093u ^ u.y * 19349663u ^ u.z * 83492791u; h ^= h >> 13u; h *= 1274126177u; return h ^ (h >> 16u); }
in vec2 dbK; flat in vec3 dbQ; flat in int dbId; uniform int dbg; uniform float meshId;
vec3 lodCol(float sc) { return sc < 1.5 ? vec3(.2, .85, .3) : sc < 3. ? vec3(.2, .85, .9) : sc < 6. ? vec3(.25, .4, 1.) : sc < 12. ? vec3(.6, .3, 1.) : sc < 24. ? vec3(1., .3, .85) : sc < 48. ? vec3(1., .6, .15) : vec3(1., .2, .2); }
vec3 hue(float h) { return clamp(abs(fract(h + vec3(0., 2. / 3., 1. / 3.)) * 6. - 3.) - 1., 0., 1.) * .75 + .25; }
vec3 dynAt(vec3 q) {   // q in cells inside the box; slices along z stacked in rows
  float S = dynSize; vec3 c = clamp(q - .5, vec3(0.), vec3(S - 1.));
  float z0 = floor(c.z), z1 = min(z0 + 1., S - 1.), u = (c.x + .5) / S, v = c.y + .5, H = S * S;
  return mix(texture(dynTex, vec2(u, (v + z0 * S) / H)).rgb, texture(dynTex, vec2(u, (v + z1 * S) / H)).rgb, c.z - z0);
}
// 1 = sunlit: the point (half a block in front of the face) is above the horizon map's height for its column
float sunLit(vec3 q) {
  ivec2 c = ivec2(floor(q.xz - sh0o)); float S;
  if (c.x >= 0 && c.y >= 0 && c.x < int(sh0n) && c.y < int(sh0n)) S = texelFetch(sh0, c, 0).r;
  else { c = ivec2(floor((q.xz - sh1o) / sh1c)); if (c.x < 0 || c.y < 0 || c.x >= int(sh1n) || c.y >= int(sh1n)) return 1.; S = texelFetch(sh1, c, 0).r; }
  return clamp(q.y + camY - S + .5, 0., 1.);
}
mediump float br(mediump float x) { mediump float f = clamp(x / 15., 0., 1.); return f / (4. - 3. * f); }   // Minecraft's curve
void main(){
  mediump float m = smoothstep(150., 600., d) * k; vec3 tc = vec3(v, l); mediump vec4 c4; mediump vec3 c;
  if ((fl & 3) != 0 && rotOn > .5) {   // per-block random turn / mirror
    vec2 gx = dFdx(v), gy = dFdy(v), cf = axo == 3 ? vec2(0.) : floor(v), f = v - cf - .5;
    uint h = hsh(ivec3(cf.x, cf.y, 0) + hc + ivec3(0, 0, axo * 7919));
    if ((h & 4u) != 0u) { f.x = -f.x; gx.x = -gx.x; gy.x = -gy.x; }
    if ((fl & 1) != 0) { uint r = h & 3u;
      if (r == 1u) { f = vec2(-f.y, f.x); gx = vec2(-gx.y, gx.x); gy = vec2(-gy.y, gy.x); }
      else if (r == 2u) { f = -f; gx = -gx; gy = -gy; }
      else if (r == 3u) { f = vec2(f.y, -f.x); gx = vec2(gx.y, -gx.x); gy = vec2(gy.y, -gy.x); } }
    tc = vec3(f + .5, l); c4 = textureGrad(t, tc, gx, gy);
  } else c4 = texture(t, tc);
  ${lit ? `if ((fl & 4) != 0 && c4.a < .5) discard;` : ''}
  if (m <= 0.) c = c4.rgb; else if (m >= 1.) c = textureLod(t, tc, 4.).rgb; else c = mix(c4.rgb, textureLod(t, tc, 4.).rgb, m);
  c *= mix(.3, 1., c4.a);   // leaf holes with fancy leaves off (or far LOD): a darker leaf colour
  mediump vec3 bl = lv.rgb;
  ${lit ? `if (dynOn > 0.) {
    vec3 q = wp + nrm * .5 - dynOrigin;
    if (all(greaterThan(q, vec3(0.))) && all(lessThan(q, vec3(dynSize)))) bl = max(bl, dynAt(q) * 15.9375);   // 255/16
  }` : ''}
  mediump float face = mix(s, .85, smoothstep(300., 1500., d) * k);
  mediump float sh = face;
  if (dirMode > .5) { mediump float nl = max(dot(nrm, sunDir), 0.); if (shOn > .5 && nl > 0.) nl *= sunLit(wp + nrm * .5); sh = .45 + .55 * nl; }
  mediump vec3 L = br(lv.a) * sun * skyCol * sh + vec3(br(bl.r), br(bl.g), br(bl.b)) * face;
  L = min(L, vec3(1.));
  L = mix(L, 1. - (1. - L) * (1. - L) * (1. - L) * (1. - L), gamma);
  L = mix(L, vec3(.75), .04);
  if (dbg != 0) {   // debug views: replace the texture colour, keep the lighting so shapes still read
    bool single = dbQ.x <= dbQ.z + .01 && dbQ.y <= dbQ.z + .01;   // one block face (one LOD cell at this scale)
    vec3 g = single ? vec3(.55) : hue(fract(sin(float(dbId) * 12.9898 + meshId * 78.233) * 43758.5453));
    c = (dbg & 1) != 0 ? lodCol(dbQ.z) * ((dbg & 2) != 0 && single ? .55 : 1.) : g;
    if ((dbg & 2) != 0) { vec2 e = min(dbK, dbQ.xy - dbK), fw = fwidth(dbK) * 1.5; if (e.x < fw.x || e.y < fw.y) c *= .25; }
  }
  c *= L * mix(1., .4 + .2 * ao, aoStr);
  o = vec4(mix(c, fogCol, smoothstep(3000., 5200., d)), alpha);
}`;
const UNIFORMS = ['wo', 'rotOn', 'qbase', 'lodSc', 'dbg', 'meshId', 'viewProj', 'view', 'origin', 't', 'k', 'alpha', 'fogCol', 'sun', 'gamma', 'aoStr', 'dirMode', 'skyCol', 'sunDir', 'dynTex', 'dynOrigin', 'dynSize', 'dynOn', 'sh0', 'sh1', 'sh0o', 'sh1o', 'sh0n', 'sh1n', 'sh1c', 'shOn', 'camY'];

export class TerrainPass {
  constructor(R, atlasTex) {
    this.R = R; this.gl = R.getContext(); this.tex = atlasTex;
    this.progs = [this._program(false), this._program(true)];
    const gl = this.gl;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao); for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null);
    this.vaoFlat = gl.createVertexArray();
    gl.bindVertexArray(this.vaoFlat); for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null);
    this.vp = new THREE.Matrix4(); this.rot = new THREE.Matrix4(); this.sky = new THREE.Color(SKY);
    this.smooth = 1; this.backface = true; this.calls = 0; this.quads = 0; this.debugView = 0; this.rotate = 1;
    // lighting state (render/lighting/Lighting.js sets these)
    this.light = { sun: 1, gamma: .5, ao: 1, dir: 0, skyCol: [1, 1, 1], sunDir: [.4, .8, .45] };
    // dynamic light volume
    this.dynTex = gl.createTexture(); this.dynSize = 0; this.dynOrigin = [0, 0, 0]; this.dynOn = 0;
    gl.bindTexture(gl.TEXTURE_2D, this.dynTex);
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.bindTexture(gl.TEXTURE_2D, null); this.dynPending = null;
    // sun shadow horizon maps (R32F, read with texelFetch: no filtering needed)
    this.shTex = [0, 1].map(() => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST]]) gl.texParameteri(gl.TEXTURE_2D, p, v); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, 1, 1, 0, gl.RED, gl.FLOAT, new Float32Array([-1e9])); return t; });
    gl.bindTexture(gl.TEXTURE_2D, null); this.shLv = [{ x0: 0, z0: 0, N: 0, cell: 1 }, { x0: 0, z0: 0, N: 0, cell: 4 }]; this.shPending = [null, null]; this.shadowOn = 0;
  }
  _program(lit) {
    const gl = this.gl, sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('terrain shader: ' + gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS(lit))); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS(lit))); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('terrain program: ' + gl.getProgramInfoLog(p));
    const u = {}; for (const n of UNIFORMS) u[n] = gl.getUniformLocation(p, n);
    return { p, u, lit };
  }
  /** dynamic light box: S^3 RGBA levels*16, box min corner in world blocks (null = off) */
  setDynamic(rgb, S, x0, y0, z0) {
    // uploaded at the start of the next terrain draw, never from a worker callback
    if (!rgb) { this.dynOn = 0; this.dynPending = null; return; }
    this.dynPending = { rgb, S, o: [x0, y0, z0] };
  }
  _uploadDynamic() {
    const gl = this.gl, { rgb, S, o } = this.dynPending; this.dynPending = null;
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.dynTex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    // three.js leaves FLIP_Y / premultiply on after image uploads; both are invalid for 3D texture uploads from arrays
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    for (const k of [gl.UNPACK_ROW_LENGTH, gl.UNPACK_IMAGE_HEIGHT, gl.UNPACK_SKIP_ROWS, gl.UNPACK_SKIP_PIXELS, gl.UNPACK_SKIP_IMAGES]) gl.pixelStorei(k, 0);
    if (this.dynSize !== S) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, S, S * S, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgb); this.dynSize = S; }
    else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, S, S * S, gl.RGBA, gl.UNSIGNED_BYTE, rgb);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    this.dynOrigin = o; this.dynOn = 1;
  }
  /** a sun shadow level from the shadow worker: {x0, z0, N, cell, S} (uploaded at the next draw) */
  setShadow(level, lv) { this.shPending[level] = lv; }
  _uploadShadows() {
    const gl = this.gl;
    for (let l = 0; l < 2; l++) {
      const lv = this.shPending[l]; if (!lv) continue; this.shPending[l] = null;
      gl.activeTexture(gl.TEXTURE2 + l); gl.bindTexture(gl.TEXTURE_2D, this.shTex[l]); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      if (this.shLv[l].N !== lv.N) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, lv.N, lv.N, 0, gl.RED, gl.FLOAT, lv.S);
      else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, lv.N, lv.N, gl.RED, gl.FLOAT, lv.S);
      this.shLv[l] = { x0: lv.x0, z0: lv.z0, N: lv.N, cell: lv.cell };
    }
    gl.activeTexture(gl.TEXTURE0);
  }
  createBuffer(data) { const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, null); return b; }
  deleteBuffer(b) { this.gl.deleteBuffer(b); }
  _use(P, cam, transparent) {
    const gl = this.gl, u = P.u, L = this.light, cp = cam.position;
    gl.useProgram(P.p);
    gl.uniformMatrix4fv(u.viewProj, false, this.vp.elements); gl.uniformMatrix4fv(u.view, false, this.rot.elements);
    gl.uniform1i(u.t, 0); gl.uniform1i(u.dbg, this.debugView); gl.uniform1f(u.rotOn, this.rotate); gl.uniform1f(u.k, this.smooth); gl.uniform1f(u.alpha, transparent ? .65 : 1); gl.uniform3f(u.fogCol, this.sky.r, this.sky.g, this.sky.b);
    gl.uniform1f(u.sun, L.sun); gl.uniform1f(u.gamma, L.gamma); gl.uniform1f(u.aoStr, L.ao); gl.uniform1f(u.dirMode, L.dir);
    gl.uniform3fv(u.skyCol, L.skyCol); gl.uniform3fv(u.sunDir, L.sunDir);
    gl.uniform1i(u.dynTex, 1); gl.uniform1f(u.dynOn, this.dynOn); gl.uniform1f(u.dynSize, this.dynSize || 1);
    gl.uniform3f(u.dynOrigin, this.dynOrigin[0] - cp.x, this.dynOrigin[1] - cp.y, this.dynOrigin[2] - cp.z);
    const s0 = this.shLv[0], s1 = this.shLv[1];
    gl.uniform1i(u.sh0, 2); gl.uniform1i(u.sh1, 3); gl.uniform1f(u.shOn, this.shadowOn); gl.uniform1f(u.camY, cp.y);
    gl.uniform2f(u.sh0o, s0.x0 - cp.x, s0.z0 - cp.z); gl.uniform1f(u.sh0n, s0.N); gl.uniform2f(u.sh1o, s1.x0 - cp.x, s1.z0 - cp.z); gl.uniform1f(u.sh1n, s1.N); gl.uniform1f(u.sh1c, s1.cell);
    P.cur = null;
  }
  _begin(cam, transparent) {
    const gl = this.gl, R = this.R;
    R.initTexture(this.tex);   // uploads the atlas when it changed (placeholder art arriving)
    const glTex = R.properties.get(this.tex).__webglTexture;
    // camera-relative rendering: positions stay small, so far terrain keeps full float precision
    this.rot.copy(cam.matrixWorldInverse).setPosition(0, 0, 0);
    this.vp.multiplyMatrices(cam.projectionMatrix, this.rot);
    const db = R.getDrawingBufferSize(new THREE.Vector2());
    gl.viewport(0, 0, db.x, db.y);
    if (this.dynPending) this._uploadDynamic();
    if (this.shPending[0] || this.shPending[1]) this._uploadShadows();
    for (const P of this.progs) this._use(P, cam, transparent);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, glTex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.dynTex);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.shTex[0]); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.shTex[1]); gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    if (transparent) {
      gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.CULL_FACE); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 2);   // a block face in the same plane as a liquid face wins
    } else {
      gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.POLYGON_OFFSET_FILL);
      if (this.backface) { gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW); } else gl.disable(gl.CULL_FACE);
    }
    this.curLit = -1;
  }
  /** items: [{buf, ox, oz, lit, ranges: [firstQuad, count, ...]}] */
  _draw(items, cam) {
    const gl = this.gl, cp = cam.position;
    for (const it of items) {
      const lit = it.lit ? 1 : 0, P = this.progs[lit];
      if (lit !== this.curLit) { gl.useProgram(P.p); gl.bindVertexArray(lit ? this.vao : this.vaoFlat); this.curLit = lit; }
      gl.uniform3f(P.u.origin, it.ox - cp.x, -cp.y, it.oz - cp.z); gl.uniform2i(P.u.wo, it.ox, it.oz);
      if (this.debugView) { gl.uniform1f(P.u.lodSc, it.sc || 1); gl.uniform1f(P.u.meshId, (it.id2 || 0) % 997); }
      gl.bindBuffer(gl.ARRAY_BUFFER, it.buf);
      const r = it.ranges, stride = lit ? 24 : 12;
      for (let i = 0; i < r.length; i += 2) {
        const off = r[i] * stride;
        gl.vertexAttribIPointer(0, 4, gl.SHORT, stride, off); gl.vertexAttribIPointer(1, 2, gl.SHORT, stride, off + 8);
        if (lit) { gl.vertexAttribIPointer(2, 4, gl.UNSIGNED_SHORT, stride, off + 12); gl.vertexAttribIPointer(3, 2, gl.UNSIGNED_SHORT, stride, off + 20); }
        if (this.debugView) gl.uniform1i(P.u.qbase, r[i]);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, r[i + 1]);
        this.calls++; this.quads += r[i + 1];
      }
    }
  }
  _end() { const gl = this.gl; gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.POLYGON_OFFSET_FILL); for (let u = 1; u < 4; u++) { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, null); } gl.activeTexture(gl.TEXTURE0); this.R.resetState(); }
  drawOpaque(items, cam) { this.calls = 0; this.quads = 0; this._begin(cam, false); this._draw(items, cam); this._end(); }
  drawTransparent(items, cam) { if (!items.length) return; this._begin(cam, true); this._draw(items, cam); this._end(); }
}
