// Terrain drawn with raw WebGL2, outside three.js's object loop (the main-thread cost of three.js is per object: matrices,
// program/uniform checks, state). One GL buffer per chunk mesh, one record per quad (rust/src/quads.rs),
// expanded to a 4-vertex triangle strip in the vertex shader from gl_VertexID; one instanced draw per visible range.
//
// Lighting (Minecraft's, with RGB block light):
//   - full-detail chunks carry per-corner sky light, block light (r,g,b) and AO (lit records, 24 bytes per quad); far LOD
//     records are flat (12 bytes) with marks in their free bits: corner shade, plants, shade under trees (rust/src/far.rs)
//   - fragment: brightness curve f/(4-3f) per channel (Minecraft's lightmap), sky * sun + block, the "brightness"
//     (gamma) setting, Minecraft's 4% ambient floor; times face shade and AO (0.4 + 0.2 * ao)
//   - dynamic light (held torches): a box of BFS'd light levels around the camera (render/lighting/DynamicLight.js),
//     stored as a 2D texture of 32 stacked slices (a 3D texture lost the GL context on a phone GPU), sampled half a
//     block in front of the face: bilinear in the slice + a mix of two slices -> smooth and blocked by walls
//   - optional directional sun: sky light shaded by the angle to the sun instead of the fixed face shades, and shadowed
//     with a horizon map (render/workers/shadow.worker.js): lit when the point is above S(column), one texel fetch
// Distance texture smoothing is Project 1's. Far terrain melts into the sky behind it (sky/skyShader.js skyAt), water
// mirrors the sky at flat angles, and drifting clouds darken the ground (cloud map texture, sky/Clouds.js).
// Tile flags (tag bits 12..14, blocks.json "tileFlags"): rotate = each block's face shows the tile turned by a random
// multiple of 90 degrees and maybe mirrored, mirror = random left/right flip; the choice is a hash of the block's world
// cell, worked out per pixel from the face coordinates, so a merged greedy rectangle still gets a different turn in each
// block (no extra quads). textureGrad keeps the mip level of the unrotated coordinates (no seams at block edges).
// glow (bit 15) = the tile's bright pixels shine in the dark. cutout = texels with alpha < .5 are discarded (leaves, plants). Axis 3 = a diagonal plant plane (quads.rs).
// Debug views (⚙ menu, `debugView`: bit 1 = LOD, bit 2 = greedy): LOD tints each chunk by its scale (1x green, 2x cyan,
// 4x blue, 8x violet, 16x magenta, 32x orange, 64x red); greedy paints every quad of several blocks its own colour and
// single-block faces grey, with dark quad edges, so merging is visible. Both: LOD colours, singles darker, edges on.
// Frame order (systems/render.js): clear -> drawOpaque -> three.js scene (characters, apples, effects) -> drawTransparent.
import { N as FN, MOST } from './FlowMap.js';
import { N as ON, REACH } from './FoamMap.js';
import { THREE } from '../../lib/three.js';
import { SKY_GLSL, SKY_UNIFORMS, setSkyGL } from '../sky/skyShader.js';
import { CLOUD } from '../../../shared/atmosphere/atmosphere.js';

const VS = (lit) => `#version 300 es
precision highp float; precision highp int;
layout(location=0) in ivec4 qa;   // x*8, y*8, z*8, tag
layout(location=1) in ivec2 qb;   // w*8, h*8
${lit ? 'layout(location=2) in uvec4 qc;   // corner block light r|g<<5|b<<10\nlayout(location=3) in uvec2 qd;   // corner sky light, AO, flip' : ''}
uniform mat4 viewProj; uniform mat4 view; uniform vec3 origin;   // origin = chunk origin - camera position
uniform int qbase; uniform float lodSc;   // debug views: index of the first quad of this draw, chunk scale
uniform float waveT, breeze; uniform vec2 bdir; uniform vec3 feet; uniform vec4 bodies[8];   // plants: time, wind strength, the player's feet, and who else walks about (camera-relative; w = how wide)
uniform ivec2 wo;   // chunk origin in world blocks (texture variation hash)
uniform float waterTile; flat out vec3 flw;   // water: which way it runs and how fast (z: the bare number)
flat out int fl, axo; flat out ivec3 hc;   // tile flags, axis, world cell of the quad's plane (x/z in-plane parts added per pixel)
out vec2 v; flat out float l; out mediump float s; out float d; out vec3 wp; flat out vec3 nrm;
out vec2 dbK; flat out vec3 dbQ; flat out int dbId;
out mediump vec4 lv; out mediump float ao;${lit ? '' : ' flat out int mk;'}
void main(){
  int tag = qa.w, ax = (tag >> 9) & 3; bool pos = (tag & 2048) != 0;
  int c = gl_VertexID;
  ${lit ? 'bool flip = (qd.y & 8192u) != 0u;' : 'bool flip = false;'}
  vec2 k = flip ? vec2(float(c >> 1), float(1 - (c & 1))) : vec2(float(c & 1), float(c >> 1));
  if (!pos) k = k.yx;
  vec3 U = ax == 0 ? vec3(0., 1., 0.) : ax == 1 ? vec3(0., 0., 1.) : vec3(1., 0., 0.);
  vec3 V = ax == 0 ? vec3(0., 0., 1.) : ax == 1 ? vec3(1., 0., 0.) : vec3(0., 1., 0.);
  ${lit ? 'vec3 O = vec3(qa.xyz) * .125, P; vec2 wh = vec2(qb) * .125;' : 'vec3 O = vec3(qa.xyz >> 3), P; vec2 wh = vec2(qb >> 3); mk = (qb.x & 3) | (qb.y & 3) << 2 | (qa.x & 7) << 4;   /* far land: whole blocks, and marks in the bits below (rust/src/far.rs, Marks) */'}
  fl = (tag >> 12) & 15; axo = ax; vec2 grow = vec2(0.);
  if (ax == 3) {   // plant plane: from the origin along (sign(w), 0, 1) * |w|, up by h
    float wq = float(qb.x) * .125;
    float lens = clamp(length(feet) - 1.6, 0., 2.8), duck = lens > .3 ? smoothstep(lens * .55, lens, length(O + vec3(sign(wq) * .5, .4, .5) + origin)) : 1.;   // third person: plants right in front of the camera duck away, and those between it and the player
    if (lens > .3) { vec3 c = O + vec3(sign(wq) * .5, .5, .5) + origin, f = feet + vec3(0., .6, 0.); float u = dot(c, f) / dot(f, f); if (u > 0. && u < .97) duck = min(duck, smoothstep(.55, 1.15, length(c - f * u) + max(0., (u - .8) * 3.))); }
    P = O + vec3(sign(wq), 0., 1.) * abs(wq) * k.x + vec3(0., float(qb.y) * .125 * k.y * duck, 0.);
    if (k.y > .5) {   // the top sways in the wind and leans away from someone walking through
      vec2 q = O.xz + vec2(wo); float g = breeze * (.5 + .5 * sin(q.x * .13 + q.y * .09 - waveT * 1.1)); P.xz += vec2(sin(waveT * 1.9 + q.x * .8 + q.y * .5), cos(waveT * 1.5 + q.x * .4 - q.y * .9)) * (.022 + .06 * g) + bdir * (.02 + .16 * g) * (.7 + .3 * sin(waveT * 3.1 + q.x * .9 + q.y * .6));
      for (int i = 0; i < 8; i++) { vec4 B = bodies[i]; if (B.w <= 0.) break; vec3 away = O + vec3(.5, 0., .5) + origin - B.xyz; float fd = length(away.xz), rr = B.w + .45; if (abs(away.y) < 1.3 && fd < rr) { float k = (rr - fd) / rr; P.xz += away.xz / max(fd, .05) * k * min(rr * .62, .85); P.y -= k * k * .42 * float(qb.y) * .125; } }   // pushed aside, and pressed down underneath
    }
    // gusts run over a meadow as long bright waves; the tips catch the light
    vec2 g2 = O.xz + vec2(wo); vec2 wd = normalize(bdir + vec2(.001)); float along = dot(g2, wd), side = dot(g2, vec2(-wd.y, wd.x)), wv = sin(along * .16 - waveT * 1.5 + sin(side * .07 + waveT * .2) * 1.6) * .6 + sin(along * .37 - waveT * 2.3 + side * .11) * .4;
    v = k; s = (.97 + .05 * k.y) * (1. + smoothstep(.15, .95, wv) * (.1 + .3 * min(breeze, 1.)) * (.35 + .65 * k.y)); nrm = vec3(0., 1., 0.);
    hc = ivec3(floor(O.x), floor(O.y), floor(O.z)) + ivec3(wo.x, 0, wo.y);
  } else {
    P = O + U * (wh.x * k.x) + V * (wh.y * k.y);
    /* every face reaches a hair (under a pixel) past its edges: where a long one lies against several short ones their edges round differently, and the sky would shine through */
    if (abs(float(tag & 511) - waterTile) > .5) { grow = (k * 2. - 1.) * min(length(P + origin) * .0007, 4.); P += U * grow.x + V * grow.y; }
    ${lit ? `if ((qd.y & 16384u) != 0u) { P = O + U * k.x + V * k.y; int q = int(k.x) + 2 * int(k.y); P.y = O.y + float((q < 2 ? qb.x >> (8 * q) : qb.y >> (8 * (q - 2))) & 255) / 120. - .5; }   /* water that is not level: heights of the corners (lib/quads.rs) */` : ''}
    v = ax == 0 ? P.zy : ax == 1 ? P.zx : P.xy;
    ${lit ? `if ((fl & 4) != 0 && breeze > 0.) {   // leaves: the crown heaves with the gusts (the same shift for the same place, so blocks stay together)
      vec3 W = P + vec3(float(wo.x), 0., float(wo.y)); float g = breeze * (.4 + .6 * sin(W.x * .11 + W.z * .08 - waveT * 1.2) * sin(W.x * .05 - W.z * .07 + waveT * .5)), am = .014 + .05 * max(g, 0.);
      P += vec3(sin(waveT * 1.7 + W.x * .9 + W.y * .8 + W.z * .4), .6 * sin(waveT * 1.3 + W.x * .5 + W.z * .9), cos(waveT * 1.5 + W.z * .9 + W.y * .7 - W.x * .3)) * am + vec3(bdir.x, 0., bdir.y) * am * 1.2;
    }` : ''}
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
  ao = float((qd.y >> uint(5 + 2 * ci)) & 3u); flw = vec3(0.);
  /* water has one light for a whole piece: what little shade a bank throws would show the pieces, so it only darkens where it is really dark */
  if (abs(l - waterTile) < .5) { uint q = (qd.y >> 5u) & 255u; float an = float(q & 31u) * .19635, sp = float(q >> 5u); flw = vec3(cos(an), sin(an), sp) * vec3(sp, sp, 1.); ao = 3.; lv.a = min(15., lv.a * 1.5); }` : 'flw = vec3(0.); lv = vec4(0., 0., 0., 15. - float(qa.y & 7)); ao = 3.;'}
  dbK = k * wh + grow; dbQ = vec3(wh, lodSc); dbId = qbase + gl_InstanceID;   // debug views
  vec3 w = P + origin; wp = w;
  d = length((view * vec4(w, 0.)).xyz);
  gl_Position = viewProj * vec4(w, 1.);
}`;
const FS = (lit) => `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;   // int: without this phones compute in 16 bits, and the hash that turns every block's tile comes out the same for all
uniform sampler2DArray t; uniform mediump float k; uniform mediump float alpha;
${SKY_GLSL}
uniform sampler2D cloudTex; uniform vec4 cloudP; uniform float waveT, waterTile, under, wetK; uniform vec4 fog, cave;   // fog: colour, density per block (sandstorm, blizzard, water)
float caus(vec2 p) { p = floor(p * 8.) / 8.; vec2 a = p * .55, b = mat2(.8, .6, -.6, .8) * p * .47; float u = sin(a.x + sin(a.y * 1.3 + waveT * .9) * 1.4 + waveT * .5), w = sin(b.y + sin(b.x * 1.2 - waveT * .8) * 1.5 - waveT * .6); float k = pow(1. - min(abs(u + w) * .5, 1.), 6.); return k > .62 ? 1. : k > .3 ? .5 : 0.; }
// cloudP: offset x/z (map units, camera-relative), 1 / map size, strength
uniform mediump float sun, gamma, aoStr, dirMode; uniform mediump vec3 skyAmb, sunCol, sunDir;
uniform sampler2D dynTex; uniform vec3 dynOrigin; uniform float dynSize, dynOn;
uniform highp sampler2D sh0, sh1; uniform vec2 sh0o, sh1o; uniform float sh0n, sh1n, sh1c, shOn, camY;
uniform sampler2D fd0, fd1; uniform vec2 fd0o, fd1o; uniform float fd0s, fd1s, fdOn;   /* debug: map of a generator number (FieldView.js) */
uniform sampler2D tg0, tg1, tintK; uniform vec2 tg0o, tg1o; uniform float tg0s, tg1s, tgOn;   /* grass and leaf colours of the biomes (TintView.js): a map 2N wide, grass left, leaves right */
vec3 tintAt(vec3 q, float side) { vec2 u = (q.xz - tg0o) / tg0s; float h = .5 / 256.; if (u.x > .01 && u.y > .01 && u.x < .99 && u.y < .99) return texture(tg0, vec2(clamp(u.x, h, 1. - h) * .5 + side * .5, u.y)).rgb; u = clamp((q.xz - tg1o) / tg1s, vec2(h), vec2(1. - h)); return texture(tg1, vec2(u.x * .5 + side * .5, u.y)).rgb; }
vec3 fieldAt(vec3 q) { vec2 u = (q.xz - fd0o) / fd0s; if (u.x > 0. && u.y > 0. && u.x < 1. && u.y < 1.) return texture(fd0, u).rgb; u = (q.xz - fd1o) / fd1s; return texture(fd1, u).rgb; }
in vec2 v; flat in float l; in mediump float s; in float d; in vec3 wp; flat in vec3 nrm;
in mediump vec4 lv; in mediump float ao; out vec4 o;${lit ? '' : ' flat in int mk;'}
flat in int fl, axo; flat in ivec3 hc; flat in vec3 flw; uniform float rotOn, fade, lodF;   // fade: how much of a mesh is there while levels of detail change (below 0: on its way out); lodF: where the next level begins
float bayer(vec2 p) { ivec2 q = ivec2(p) & 3; int i = q.x + q.y * 4; return (float(int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5)[i]) + .5) / 16.; }
// The pattern on water: a net of bright crests that wanders by itself, drawn in the 16 pixels of a block. It is a function of the place in the world alone and repeats every 64
// blocks (G: all waves are whole multiples of it), so it goes on over every border between quads, chunks and levels of detail, and the numbers stay small far from the origin.
// A current (flowTex, FlowMap.js: smooth from block to block) carries it along: two copies half a period apart, each only ever a little way from where it began, are mixed BEFORE
// the colour is chosen, so the picture stays sharp. Never turn the pattern itself: far from the point it turns around, a hair's breadth of another angle is another picture.
const float G = .09817477, EDGE = .001;
uniform sampler2D flowTex; uniform vec3 flowO;   // flowO: camera position in the flow map (0..1), blocks per second of its strongest value
float net(vec2 p, float t) { p += vec2(sin(p.y * 9. * G + t * .8), cos(p.x * 8. * G - t * .7)) * .55; float a = sin(p.x * 17. * G + sin(p.y * 13. * G + t * .5)), b = sin(p.y * 19. * G - p.x * 7. * G - t * .45); return 1. - abs(a + b) * .5; }
float ripple(vec2 p, vec2 vel, float t) {
  float run = smoothstep(.04, .7, length(vel)), still = run < 1. ? net(p, t) : 0.; if (run <= 0.) return still; float T = 2.4, h = t / T + .3 * sin(p.x * 3. * G + sin(p.y * 2. * G)) + .3 * sin(p.y * 4. * G), u = fract(h), w = fract(h + .5);
  return mix(still, mix(net(p - vel * (u - .5) * T, t * .6), net(p + vec2(23., 37.) - vel * (w - .5) * T, t * .6), abs(u - .5) * 2.), run);   /* from still to running water without a border */
}
uniform sampler2D foamTex; uniform vec3 foamO;   // FoamMap.js: where water comes down; camera position in it (blocks), 1 = there is any
float rnd(float x) { return fract(sin(mod(x, 512.) * 12.9898) * 437.585); }
/* Foam of falling water: 0 = none, 1 = pale, 2 = white. p: the pixel's place in the pattern, off: from here to its middle (x, z), y: height in the world, vel: the current */
float foamAt(vec2 p, vec2 off, float y, vec2 vel, float t) {
  vec2 q = wp.xz + foamO.xy; if (axo == 1) q += off; else q -= nrm.xz * .5;
  vec4 F = texelFetch(foamTex, ivec2(floor(q)) & ${ON - 1}, 0) * 255.; if (F.r > 254.5) return 0.;
  float dy = mod(y - F.g - F.b / 255. + 64., 256.) - 64., D;
  if (axo == 1) {   /* on the pool: lace that is thick where the water comes down, opens up further out and runs away in rings; a current draws it along */
    float up = dy - F.a * .25; if (abs(up) < .9 && dy > 1.2) { D = texture(foamTex, (q + vel * .25) / ${ON}.).r * ${REACH}.; float e = ripple(p * 2., vel.yx * 2., t * 1.6), n = .5 + D * .55; return D > 1.6 ? 0. : e > n + .1 ? 2. : e > n - .08 ? 1. : 0.; }   /* where it tips over the edge */
    if (abs(dy) > 1.1) return 0.;
    D = min(texture(foamTex, q / ${ON}.).r, texture(foamTex, (q - vel * .9) / ${ON}.).r + .05) * ${REACH}.; if (D > 5.) return 0.;
    float lace = net(p * 2., t * 1.6), wob = sin(p.x * 21. * G + t * .9) * sin(p.y * 18. * G - t * .7), r = fract((D + wob * .35) * .62 - t * .55);
    float need = .12 + D * .3 - (r < .34 ? .3 : 0.) + smoothstep(3., 5., D);
    return lace > need + .12 ? 2. : lace > need - .06 ? 1. : 0.;
  }
  float X = floor(p.x * 16.), top = F.a * .25 - dy, a = rnd(X), b = rnd(floor(X * .5) + 91.);   /* on the fall: threads that shoot down, froth climbing at the foot, a white edge at the top */
  float high = min(1., F.a * .08), lump = .2 * sin(X * .47 + t * 3.1) + .17 * sin(X * .83 - t * 4.3) + .1 * sin(X * 1.9 + t * 7.) + .12 * a, foot = (.5 + lump) * high;
  if (dy > -.6 && dy < foot) return 2.;
  if (dy > -.6 && dy < foot + (.3 + .2 * sin(X * .61 - t * 5.) + .2 * b) * high) return 1.;
  if (top < -.2) return 0.;   /* the side of the lake above it */
  if (top < .16 + .1 * sin(X * .5 + t * 2.) + .1 * a) return 2.;
  if (top < .42 + .16 * sin(X * .37 - t * 1.7) + .2 * b) return 1.;
  float run = fract(y * .19 + t * (1.15 + .5 * b) + b * 7.), len = b > .5 ? .12 + .42 * a : 0., more = .22 * smoothstep(2.2, 0., dy);
  return run < len * .62 + more * a ? 2. : run < len + more ? 1. : 0.;
}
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
  if (fade < 1.) { float b = bayer(gl_FragCoord.xy); if (fade >= 0. ? b >= fade : b < -fade) discard; }   // two levels of detail share the pixels while one takes over from the other
  // The texture repeats, so at the very end of a face (and with antialiasing up to half a pixel past it) one would see the first row of the next block's: dashed lines
  // along cut-out edges. inV: v kept inside its face. A plant is one picture: from afar, where texels are mixed, it stays half a mixed texel away from its rim
  vec2 gx = dFdx(v), gy = dFdy(v), K = clamp(dbK, vec2(EDGE), dbQ.xy - EDGE) - dbK, inV = v + (axo == 0 ? K.yx : K);
  if (axo == 3) { vec2 e = clamp(max(abs(gx), abs(gy)) * .5, vec2(EDGE), vec2(.5)); inV = clamp(v, e, 1. - e); }
  mediump float m = smoothstep(150., 600., d) * k; vec3 tc = vec3(inV, l); mediump vec4 c4; mediump vec3 c;
  if ((fl & 3) != 0 && rotOn > .5) {   // per-block random turn / mirror
    vec2 cf = axo == 3 ? vec2(0.) : floor(inV), f = clamp(inV - cf - .5, EDGE - .5, .5 - EDGE);
    uint h = hsh(ivec3(cf.x, cf.y, 0) + hc + ivec3(0, 0, axo * 7919));
    if ((h & 4u) != 0u) { f.x = -f.x; gx.x = -gx.x; gy.x = -gy.x; }
    if ((fl & 1) != 0) { uint r = h & 3u;
      if (r == 1u) { f = vec2(-f.y, f.x); gx = vec2(-gx.y, gx.x); gy = vec2(-gy.y, gy.x); }
      else if (r == 2u) { f = -f; gx = -gx; gy = -gy; }
      else if (r == 3u) { f = vec2(f.y, -f.x); gx = vec2(gx.y, -gx.x); gy = vec2(gy.y, -gy.x); } }
    tc = vec3(f + .5, l); c4 = textureGrad(t, tc, gx, gy);
  } else c4 = textureGrad(t, tc, gx, gy);
  if ((fl & 4) != 0 ${lit ? '&& c4.a < (axo == 3 ? .5 : .5 - .5 * smoothstep(.45, .8, d / lodF))' : '&& axo == 3 && c4.a < .5'}) discard;   // see-through leaves close up; their holes fill with shade towards the first far level, whose crowns are solid
  if (m <= 0.) c = c4.rgb; else if (m >= 1.) c = textureLod(t, tc, 4.).rgb; else c = mix(c4.rgb, textureLod(t, tc, 4.).rgb, m);
  if (tgOn > .5) {   /* one grass and one set of green leaves, coloured by the biome: the texel keeps its brightness, the biome gives the colour */
    vec2 tk = texelFetch(tintK, ivec2(int(l) & 511, 0), 0).rg; int kind = int(tk.r * 255. + .5);
    if (kind > 0 && (kind != 2 || (c.g > c.r * 1.04 && c.g > c.b))) { float lu = dot(c, vec3(.299, .587, .114)); c = tintAt(wp, kind == 3 ? 1. : 0.) * (lu / max(tk.g, .05)); }
  }
  ${lit ? '' : `if ((mk >> 4) > 0 && axo == 1) {   /* plants, which far land has none of: the blocks that would have one are painted in the colour of plants, more of them the flatter one looks; too small to tell apart, their share of the colour */
    int q = mk >> 4; float up = abs(normalize(wp).y), p = q == 1 ? .07 : q == 2 ? .18 : q == 3 ? .34 : .55, cov = 1. - exp(-p * .5 * (1. + .7 * sqrt(1. - up * up) / max(up, .12))), px = max(length(gx), length(gy)); vec2 cf = floor(inV);
    float one = float(hsh(ivec3(cf, 77) + hc) & 1023u) / 1023. < cov ? 1. : 0.; c = mix(c, tgOn > .5 ? tintAt(wp, 0.) * .62 : c * .62, mix(one, cov, smoothstep(.35, 1.1, px)) * .85); }`}
  bool isW = abs(l - waterTile) < .5, water = isW && (alpha < 1. || nrm.y > .5);   // far water is opaque but looks the same
  if (isW && axo != 1 && under <= 0. && dot(nrm, wp) > 0.) discard;   // the far side of a waterfall, from inside: it would show as a dark strip through the water
  float foam = 0.;
  if (isW) {   // four blues from light to dark; far away only their average
    vec2 p = v + vec2(hc.xy & 255), p0 = p; p = (floor(p * 16.) + .5) / 16.; float far = smoothstep(26., 80., d), n, wy = (floor((wp.y + camY) * 16. + .01) + .5) / 16.; vec2 run = vec2(0.);   // up on the surface p is (z, x)
    if (axo == 1) { vec2 vel = (texture(flowTex, wp.xz / 256. + flowO.xy).rg * 255. - 128.) / 127. * flowO.z; run = vel; n = ripple(p, vel.yx, waveT) + min(length(vel), 2.5) * .012; }   // (never by the direction of one block's own slope: that is a seam at every block)
    else n = flw.z > .5 ? net(vec2(p.x * 3., wy * .5 + waveT * 1.9), waveT * .4) + .07 : net(p, waveT);
    vec3 w = n > .965 ? vec3(.70, .92, 1.) : n > .84 ? vec3(.36, .74, .97) : n > .45 ? vec3(.27, .62, .92) : vec3(.235, .56, .875); c = mix(w, vec3(.28, .635, .925), far);
    if (foamO.z > .5 && d < 60. && under <= 0. && (axo == 1 ? nrm.y > .5 : flw.z > .5)) { foam = foamAt(p, (p - p0).yx, axo == 1 ? wp.y + camY : wy, run, waveT); c = foam > 1.5 ? vec3(.95, .985, 1.) : foam > .5 ? vec3(.66, .88, .99) : c; foam *= .5 * (1. - smoothstep(40., 60., d)); }
  }
  if (alpha >= 1. && axo != 3) c *= mix(.35, 1., c4.a);   // leaf holes with fancy leaves off (or far LOD): a darker leaf colour
  mediump vec3 bl = lv.rgb; float sky = lv.a, aoN = ao;
  ${lit ? '' : `/* far land has the corner shade of real chunks too: along every edge that meets something higher (or the ground), within the last block */
  { vec4 e = clamp(vec4(dbK, dbQ.xy - dbK), 0., 1.); if ((mk & 1) != 0) aoN = min(aoN, 1. + 2. * e.x); if ((mk & 2) != 0) aoN = min(aoN, 1. + 2. * e.z); if ((mk & 4) != 0) aoN = min(aoN, 1. + 2. * e.y); if ((mk & 8) != 0) aoN = min(aoN, 1. + 2. * e.w); }`}
  ${lit ? `if (dynOn > 0.) {
    vec3 q = wp + nrm * .5 - dynOrigin;
    if (all(greaterThan(q, vec3(0.))) && all(lessThan(q, vec3(dynSize)))) bl = max(bl, dynAt(q) * 15.9375);   // 255/16
  }` : ''}
  mediump float face = mix(s, .85, smoothstep(300., 1500., d) * k);
  mediump vec3 S3 = skyAmb * face;
  if (dirMode > .5) {   // coloured ambient (softly shaded by the face) + coloured sun or moon light, shadowed by terrain and clouds
    mediump float nl = max(dot(nrm, sunDir), 0.); if (shOn > .5 && nl > 0.) nl *= sunLit(wp + nrm * .5);
    if (cloudP.w > 0. && nl > 0.) { float up = (${(CLOUD.base).toFixed(1)} - wp.y - camY) / max(sunDir.y, .12); if (up > 0.) nl *= 1. - cloudP.w * smoothstep(.12, .8, texture(cloudTex, (wp.xz + sunDir.xz * up) * cloudP.z + cloudP.xy).r); }
    S3 = skyAmb * mix(1., face, .45) + sunCol * nl;
  }
  mediump vec3 L = br(sky) * sun * S3 + vec3(br(bl.r), br(bl.g), br(bl.b)) * face;
  if (cave.a > 0.) L += cave.rgb * cave.a * (1. - br(lv.a)) * (.45 + .55 * face);   // the faint light of a cave (biomes.json glow)
  L = min(L, vec3(1.));
  L = mix(L, 1. - (1. - L) * (1. - L) * (1. - L) * (1. - L), gamma);
  L = mix(L, vec3(.75), .04); if (under > 0.) L = max(L, (vec3(.34, .5, .56) + .3 * L) * under * min(1., dot(skyAmb, vec3(.5)) + .15));   // water scatters light: the depths stay readable
  if ((fl & 8) != 0) { float lu = max(c.r, max(c.g, c.b)), e = smoothstep(.22, .72, lu) * (.9 + .1 * sin(waveT * 1.4 + float(hc.x + hc.y + hc.z) * .9)); L = max(L, vec3(.3 + e * .95)); }   // blocks that shine by themselves: their bright pixels ignore the dark
  if (dbg != 0) {   // debug views: replace the texture colour, keep the lighting so shapes still read
    if (dbg == 8) { o = vec4(floor(meshId / 256.) / 255., mod(meshId, 256.) / 255., 1., 1.); return; }   /* which mesh */
    if (dbg == 4) { float q = min(d * 16., 65535.); o = vec4(floor(q / 256.) / 255., mod(floor(q), 256.) / 255., clamp(log2(dbQ.z) + 1., 1., 8.) / 8., 1.); return; }   /* tools/dev/lod.mjs: how far away, and at which scale */
    bool single = dbQ.x <= dbQ.z + .01 && dbQ.y <= dbQ.z + .01;   // one block face (one LOD cell at this scale)
    vec3 g = single ? vec3(.55) : hue(fract(sin(float(dbId) * 12.9898 + meshId * 78.233) * 43758.5453));
    c = (dbg & 1) != 0 ? lodCol(dbQ.z) * ((dbg & 2) != 0 && single ? .55 : 1.) : g;
    if ((dbg & 2) != 0) { vec2 e = min(dbK, dbQ.xy - dbK), fw = fwidth(dbK) * 1.5; if (e.x < fw.x || e.y < fw.y) c *= .25; }
  }
  if (fdOn > .5) c = fieldAt(wp);   /* debug: colour the land by a generator number */
  c *= L * mix(1., .4 + .2 * aoN, aoStr);
  float al = alpha < 1. && !water ? mix(.14, .86, c4.a) : alpha; vec3 vdir = normalize(wp);   // glass and slime: the tile's own see-through parts
  if (under > 0. && alpha >= 1.) c *= 1. + caus(wp.xz + cloudP.xy / cloudP.z + wp.y * .3) * br(lv.a) * under * 1.5 * max(nrm.y, .25) * exp(-d * .025);   // light dancing on the sea floor
  if (wetK > 0. && alpha >= 1. && nrm.y > .5) { float o2 = step(14., lv.a) * wetK; c *= 1. - .22 * o2; c = mix(c, skyAt(vec3(vdir.x, abs(vdir.y) + .05, vdir.z)), o2 * .42 * pow(1. - abs(vdir.y), 4.)); }   // rain-wet ground: darker, glossy at flat angles
  if (water && nrm.y > .5 && vdir.y < 0. && dbg == 0) {   // water: mirrors the sky, more at flat angles, with soft pixel waves and sun glints
    float near = exp(-d * .012), snap = 1. - smoothstep(40., 90., d); vec2 wv = v + vec2(hc.xy & 255), wq = floor(wv * 8.) / 8., off = (wv - wq - .0625) * snap; vdir = normalize(wp - vec3(off.y, 0., off.x));   // the mirror is made of the water's own pixels
    float w1 = sin(wq.x * 17. * G + waveT * 1.3) * cos(wq.y * 13. * G - waveT), w2 = sin((wq.x + wq.y) * 30. * G - waveT * 1.9);
    vec3 rd = normalize(vec3(vdir.x + (w1 + w2 * .5) * .07 * near, abs(vdir.y) + .015, vdir.z + (w2 - w1 * .5) * .07 * near));
    float fr = pow(1. - abs(vdir.y), 3.), open = br(lv.a); vec3 R = skyAt(rd); fr *= 1. - .85 * foam;
    float gl = pow(max(dot(rd, skSun), 0.), 260.); gl = mix(gl, gl > .55 ? 1. : gl > .18 ? .45 : 0., snap); gl *= 1. * step(0., skSun.y) * (shOn > .5 ? sunLit(wp + nrm * .5) : 1.);
    float op = alpha >= 1. ? 1. : smoothstep(12., 66., d); c = mix(c, vec3(.13, .30, .46) * L, .3 * op);   // clear near you, opaque where the far mesh (always opaque) takes over
    c = mix(c, R, open * (.08 + .74 * fr)) + skGlow * gl * open * .9; if (alpha < 1.) al = max(op, mix(.7, .96, max(fr * open, gl)));
  }
  if (foam > 0.) al = max(al, .6 + .36 * foam);   // foam is thick
  float hz = max((1. - exp(-max(d - 140., 0.) / 2300.)) * .82, smoothstep(2900., 5100., d));
  if (hz > 0.) { c = mix(c, skyAt(vdir), hz); al = mix(al, 1., hz); }
  if (fog.a > 0.) { float f = 1. - exp(-pow(d * fog.a, 1.35)); c = mix(c, fog.rgb, f); al = mix(al, 1., f); }
  o = vec4(c + dith(gl_FragCoord.xy), al);
}`;
const UNIFORMS = ['tg0', 'tg1', 'tintK', 'tg0o', 'tg1o', 'tg0s', 'tg1s', 'tgOn', 'fd0', 'fd1', 'fd0o', 'fd1o', 'fd0s', 'fd1s', 'fdOn', 'fade', 'lodF', 'wo', 'rotOn', 'qbase', 'lodSc', 'dbg', 'meshId', 'viewProj', 'view', 'origin', 't', 'k', 'alpha', 'sun', 'gamma', 'aoStr', 'dirMode', 'skyAmb', 'sunCol', 'cloudTex', 'cloudP', 'waveT', 'waterTile', 'under', 'wetK', 'fog', 'cave', 'breeze', 'bdir', 'feet', 'bodies', 'flowTex', 'flowO', 'foamTex', 'foamO', ...SKY_UNIFORMS, 'sunDir', 'dynTex', 'dynOrigin', 'dynSize', 'dynOn', 'sh0', 'sh1', 'sh0o', 'sh1o', 'sh0n', 'sh1n', 'sh1c', 'shOn', 'camY'];

export class TerrainPass {
  constructor(R, atlasTex) {
    this.R = R; this.gl = R.getContext(); this.tex = atlasTex;
    this.progs = [this._program(false), this._program(true)];
    const gl = this.gl;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao); for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null);
    this.vaoFlat = gl.createVertexArray();
    gl.bindVertexArray(this.vaoFlat); for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null);
    this.vp = new THREE.Matrix4(); this.rot = new THREE.Matrix4(); this.sky = null;   // render/sky/Sky.js, set by Lighting
    this.smooth = 1; this.backface = true; this.calls = 0; this.quads = 0; this.debugView = 0; this.rotate = 1;
    // lighting state (render/lighting/Lighting.js sets these)
    this.light = { sun: 1, gamma: .5, ao: 1, dir: 0, skyAmb: [1, 1, 1], sunCol: [0, 0, 0], sunDir: [.4, .8, .45] };
    // dynamic light volume
    this.dynTex = gl.createTexture(); this.dynSize = 0; this.dynOrigin = [0, 0, 0]; this.dynOn = 0;
    gl.bindTexture(gl.TEXTURE_2D, this.dynTex);
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.bindTexture(gl.TEXTURE_2D, null); this.dynPending = null;
    // cloud cover for cloud shadows (one byte per map cell, repeating, smooth)
    this.cloudTex = gl.createTexture(); this.cloudVer = -1; this.cloudShadow = 0; this.waterTile = 6;
    gl.bindTexture(gl.TEXTURE_2D, this.cloudTex); for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(4)); gl.bindTexture(gl.TEXTURE_2D, null);
    // the current in the water around (FlowMap.js, set by vanilla/currents)
    this.flow = null; this.flowVer = -1; this.flowTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.flowTex); for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
    this.foam = null; this.foamVer = -1; this.foamTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.foamTex); for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, 1, 1, 0, gl.RG, gl.UNSIGNED_BYTE, new Uint8Array([128, 128])); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.bindTexture(gl.TEXTURE_2D, null);
    // sun shadow horizon maps (R32F, read with texelFetch: no filtering needed)
    this.shTex = [0, 1].map(() => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST]]) gl.texParameteri(gl.TEXTURE_2D, p, v); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, 1, 1, 0, gl.RED, gl.FLOAT, new Float32Array([-1e9])); return t; });
    gl.bindTexture(gl.TEXTURE_2D, null); this.shLv = [{ x0: 0, z0: 0, N: 0, cell: 1 }, { x0: 0, z0: 0, N: 0, cell: 4 }]; this.shPending = [null, null]; this.shadowOn = 0; this.lodFar = 1e9;
    // debug field maps (RGBA8, linear): units 6 and 7
    this.fdTex = [0, 1].map(() => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255])); return t; });
    gl.bindTexture(gl.TEXTURE_2D, null); this.fdLv = [{ x0: 0, z0: 0, s: 1 }, { x0: 0, z0: 0, s: 1 }]; this.fdPending = [null, null]; this.fieldOn = 0;
    const tex = (filter) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([121, 192, 90, 255])); return t; };
    this.tgTex = [tex(gl.LINEAR), tex(gl.LINEAR)]; this.tkTex = tex(gl.NEAREST); gl.bindTexture(gl.TEXTURE_2D, null);
    this.tintLv = [null, null]; this.tgPending = [null, null]; this.tintOn = 0; this.tkPending = null;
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
  _uploadFoam() { const gl = this.gl, F = this.foam; this.foamVer = F.version; gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, this.foamTex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, ON, ON, 0, gl.RGBA, gl.UNSIGNED_BYTE, F.data); gl.activeTexture(gl.TEXTURE0); }
  _uploadFlow() { const gl = this.gl, F = this.flow; this.flowVer = F.version; gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, this.flowTex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, FN, FN, 0, gl.RG, gl.UNSIGNED_BYTE, F.data); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.activeTexture(gl.TEXTURE0); }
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
  /** a debug field map from FieldView: {x0, z0, N, cell, data: RGBA8} (uploaded at the next draw) */
  setField(level, lv) { this.fdPending[level] = lv; }
  /** grass and leaf colours (TintView): a map of one level; kinds: which tiles take them (tintKinds, 2 bytes a tile) */
  setTint(level, lv) { this.tgPending[level] = lv; }
  setTintKinds(kinds) { this.tkPending = kinds; }
  _uploadTint() {
    const gl = this.gl; gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    for (let l = 0; l < 2; l++) {
      const lv = this.tgPending[l]; if (!lv) continue; this.tgPending[l] = null;
      gl.activeTexture(gl.TEXTURE9 + l); gl.bindTexture(gl.TEXTURE_2D, this.tgTex[l]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, lv.N * 2, lv.N, 0, gl.RGBA, gl.UNSIGNED_BYTE, lv.data); this.tintLv[l] = { x0: lv.x0, z0: lv.z0, s: lv.N * lv.cell };
    }
    if (this.tkPending) { gl.activeTexture(gl.TEXTURE11); gl.bindTexture(gl.TEXTURE_2D, this.tkTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, 512, 1, 0, gl.RG, gl.UNSIGNED_BYTE, this.tkPending); this.tkPending = null; }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.activeTexture(gl.TEXTURE0);
  }
  _uploadField() {
    const gl = this.gl;
    for (let l = 0; l < 2; l++) {
      const lv = this.fdPending[l]; if (!lv) continue; this.fdPending[l] = null;
      gl.activeTexture(gl.TEXTURE7 + l); gl.bindTexture(gl.TEXTURE_2D, this.fdTex[l]); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, lv.N, lv.N, 0, gl.RGBA, gl.UNSIGNED_BYTE, lv.data); this.fdLv[l] = { x0: lv.x0, z0: lv.z0, s: lv.N * lv.cell };
    }
    gl.activeTexture(gl.TEXTURE0);
  }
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
  _uploadClouds() {
    const gl = this.gl, c = this.sky.clouds; this.cloudVer = c.shadowVersion; gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.cloudTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, CLOUD.N, CLOUD.N, 0, gl.RED, gl.UNSIGNED_BYTE, c.shadow); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.activeTexture(gl.TEXTURE0);
  }
  createBuffer(data) { const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, null); return b; }
  deleteBuffer(b) { this.gl.deleteBuffer(b); }
  _use(P, cam, transparent) {
    const gl = this.gl, u = P.u, L = this.light, cp = cam.position;
    gl.useProgram(P.p);
    gl.uniformMatrix4fv(u.viewProj, false, this.vp.elements); gl.uniformMatrix4fv(u.view, false, this.rot.elements);
    gl.uniform1i(u.t, 0); gl.uniform1i(u.dbg, this.debugView); gl.uniform1f(u.rotOn, this.rotate); gl.uniform1f(u.k, this.smooth); gl.uniform1f(u.alpha, transparent ? .65 : 1);
    gl.uniform1f(u.sun, L.sun); gl.uniform1f(u.gamma, L.gamma); gl.uniform1f(u.aoStr, L.ao); gl.uniform1f(u.dirMode, L.dir);
    gl.uniform3fv(u.skyAmb, L.skyAmb); gl.uniform3fv(u.sunCol, L.sunCol); setSkyGL(gl, u, this.sky); gl.uniform1f(u.waveT, this.sky.time % 1000); gl.uniform1f(u.waterTile, this.waterTile); gl.uniform1f(u.lodF, this.lodFar); const A = this.sky.air; gl.uniform1f(u.under, A.under); gl.uniform1f(u.wetK, A.wet); gl.uniform1f(u.breeze, A.breeze || 0); gl.uniform2f(u.bdir, A.bx || 0, A.bz || 0); const F = A.feet; if (F) gl.uniform3f(u.feet, F.x - cp.x, F.y - cp.y, F.z - cp.z); else gl.uniform3f(u.feet, 0, 1e6, 0); { const Q = this._bod || (this._bod = new Float32Array(32)), L = A.bodies; for (let i = 0; i < 8; i++) { const b = L && L[i]; Q[i * 4] = b ? b.x - cp.x : 0; Q[i * 4 + 1] = b ? b.y - cp.y : 0; Q[i * 4 + 2] = b ? b.z - cp.z : 0; Q[i * 4 + 3] = b ? b.r : 0; } gl.uniform4fv(u.bodies, Q); } gl.uniform4f(u.fog, A.fog[0], A.fog[1], A.fog[2], A.fog[3]); gl.uniform4f(u.cave, A.cave[0], A.cave[1], A.cave[2], A.cave[3]);
    const W = this.sky.weather, CP = CLOUD.N * CLOUD.cell, md = v => ((v % CP) + CP) % CP / CP; gl.uniform1i(u.cloudTex, 4); gl.uniform4f(u.cloudP, md(cp.x - W.ox), md(cp.z - W.oz), 1 / CP, this.cloudShadow); gl.uniform3fv(u.sunDir, L.sunDir);
    { const f = v => ((v % 256) + 256) % 256 / 256; gl.uniform1i(u.flowTex, 5); gl.uniform3f(u.flowO, f(cp.x), f(cp.z), this.flow ? MOST : 0); const g = v => ((v % ON) + ON) % ON; gl.uniform1i(u.foamTex, 6); gl.uniform3f(u.foamO, g(cp.x), g(cp.z), this.foam?.any ? 1 : 0); }
    gl.uniform1i(u.dynTex, 1); gl.uniform1f(u.dynOn, this.dynOn); gl.uniform1f(u.dynSize, this.dynSize || 1);
    gl.uniform3f(u.dynOrigin, this.dynOrigin[0] - cp.x, this.dynOrigin[1] - cp.y, this.dynOrigin[2] - cp.z);
    const s0 = this.shLv[0], s1 = this.shLv[1];
    { const t0 = this.tintLv[0] || this.tintLv[1] || { x0: 0, z0: 0, s: 1 }, t1 = this.tintLv[1] || t0; gl.uniform1i(u.tg0, 9); gl.uniform1i(u.tg1, 10); gl.uniform1i(u.tintK, 11); gl.uniform1f(u.tgOn, this.tintOn && this.tintLv[1] ? 1 : 0); gl.uniform2f(u.tg0o, t0.x0 - cp.x, t0.z0 - cp.z); gl.uniform1f(u.tg0s, t0.s); gl.uniform2f(u.tg1o, t1.x0 - cp.x, t1.z0 - cp.z); gl.uniform1f(u.tg1s, t1.s); }
    { const f0 = this.fdLv[0], f1 = this.fdLv[1]; gl.uniform1i(u.fd0, 7); gl.uniform1i(u.fd1, 8); gl.uniform1f(u.fdOn, this.fieldOn); gl.uniform2f(u.fd0o, f0.x0 - cp.x, f0.z0 - cp.z); gl.uniform1f(u.fd0s, f0.s); gl.uniform2f(u.fd1o, f1.x0 - cp.x, f1.z0 - cp.z); gl.uniform1f(u.fd1s, f1.s); }
    gl.uniform1i(u.sh0, 2); gl.uniform1i(u.sh1, 3); gl.uniform1f(u.shOn, this.shadowOn); gl.uniform1f(u.camY, cp.y);
    gl.uniform2f(u.sh0o, s0.x0 - cp.x, s0.z0 - cp.z); gl.uniform1f(u.sh0n, s0.N); gl.uniform2f(u.sh1o, s1.x0 - cp.x, s1.z0 - cp.z); gl.uniform1f(u.sh1n, s1.N); gl.uniform1f(u.sh1c, s1.cell);
    P.cur = null;
  }
  _begin(cam, transparent) {
    const gl = this.gl, R = this.R;
    R.initTexture(this.tex);   // uploads the atlas when it changed (see Atlas.js)
    const glTex = R.properties.get(this.tex).__webglTexture;
    // camera-relative rendering: positions stay small, so far terrain keeps full float precision
    this.rot.copy(cam.matrixWorldInverse).setPosition(0, 0, 0);
    this.vp.multiplyMatrices(cam.projectionMatrix, this.rot);
    const db = R.getDrawingBufferSize(new THREE.Vector2());
    gl.viewport(0, 0, db.x, db.y);
    if (this.dynPending) this._uploadDynamic();
    if (this.shPending[0] || this.shPending[1]) this._uploadShadows();
    if (this.fdPending[0] || this.fdPending[1]) this._uploadField();
    if (this.tgPending[0] || this.tgPending[1] || this.tkPending) this._uploadTint();
    if (this.cloudVer !== this.sky.clouds.shadowVersion) this._uploadClouds();
    if (this.flow && this.flowVer !== this.flow.version) this._uploadFlow();
    if (this.foam && this.foamVer !== this.foam.version) this._uploadFoam();
    for (const P of this.progs) this._use(P, cam, transparent);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, glTex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.dynTex);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.shTex[0]); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.shTex[1]); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.cloudTex); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, this.flowTex); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, this.foamTex); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, this.fdTex[0]); gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, this.fdTex[1]); gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, this.tgTex[0]); gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_2D, this.tgTex[1]); gl.activeTexture(gl.TEXTURE11); gl.bindTexture(gl.TEXTURE_2D, this.tkTex); gl.activeTexture(gl.TEXTURE0);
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
      gl.uniform3f(P.u.origin, it.ox - cp.x, -cp.y, it.oz - cp.z); gl.uniform2i(P.u.wo, it.ox, it.oz); gl.uniform1f(P.u.fade, it.fade ?? 1);
      if (this.debugView) { gl.uniform1f(P.u.lodSc, it.sc || 1); gl.uniform1f(P.u.meshId, this.debugView === 8 ? it.id2 & 65535 : (it.id2 || 0) % 997); }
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
  _end() { const gl = this.gl; gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.POLYGON_OFFSET_FILL); for (let u = 1; u < 12; u++) { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, null); } gl.activeTexture(gl.TEXTURE0); this.R.resetState(); }
  drawOpaque(items, cam) { this.calls = 0; this.quads = 0; this._begin(cam, false); this._draw(items, cam); this._end(); }
  drawTransparent(items, cam) { if (!items.length) return; this._begin(cam, true); this._draw(items, cam); this._end(); }
}
