// Sky dome: one full-screen triangle at the far plane, drawn after the terrain so hidden sky costs nothing.
// Gradient (skyShader.js) + pixel-art sun with a soft halo, a big cratered moon and its small teal companion,
// turning stars with a faint band across the night, and a thin layer of high streaky clouds. Dithered: no banding.
import { THREE } from '../../lib/three.js';
import { SKY_GLSL, skyUniforms, setSkyUniforms } from './skyShader.js';

export class SkyDome {
  constructor(sky) {
    this.sky = sky;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.mat = new THREE.ShaderMaterial({
      depthWrite: false, depthTest: true, depthFunc: THREE.LessEqualDepth, fog: false, toneMapped: false,
      uniforms: { ...skyUniforms(), invVP: { value: new THREE.Matrix4() }, sunCol: { value: [1, 1, 1] }, lit: { value: [1, 1, 1] }, stars: { value: 0 }, time: { value: 0 }, turn: { value: 0 }, drift: { value: new THREE.Vector2() }, veil: { value: .5 }, aurora: { value: 0 }, fog: { value: [1, 1, 1, 0] } },
      vertexShader: 'uniform mat4 invVP; varying vec3 vd; void main(){ vec4 p = invVP * vec4(position.xy, 1., 1.); vd = p.xyz / p.w; gl_Position = vec4(position.xy, 1., 1.); }',
      fragmentShader: `precision highp float; varying vec3 vd; uniform vec3 sunCol, lit; uniform float stars, time, turn, veil, aurora; uniform vec4 fog; uniform vec2 drift; ${SKY_GLSL}
float h2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float h3(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + 1.), f.x), f.y); }
vec2 disc(vec3 d, vec3 s, float size) { vec3 r = normalize(cross(s, vec3(.02, .1, 1.))), u = cross(r, s); return vec2(dot(d, r), dot(d, u)) / size; }   // -1..1 across the disc
void main(){
  vec3 d = normalize(vd), c = skyAt(d);
  float up = smoothstep(-.03, .02, d.y);
  // stars: cells of a lattice cut by the unit sphere, turning with the sun
  if (stars > .01 && d.y > -.02) {
    float cs = cos(turn), sn = sin(turn); vec3 q = vec3(d.x * cs - d.y * sn, d.x * sn + d.y * cs, d.z);
    vec3 cell = floor(q * 190.); float r = h3(cell), bd = dot(q, normalize(vec3(.3, .5, .8))) * 3.2, band = exp(-bd * bd);   // (never pow() of a negative number: phones answer with garbage, which cut the sky in two along this band)
    vec3 qb = floor(q * 64.) / 64.; float n = n2(qb.xy * 5. + qb.z * 3.) * .6 + n2(qb.yz * 13.) * .4; n = floor(n * 7.) / 7.;
    c += stars * up * band * n * n * mix(vec3(.16, .10, .34), vec3(.08, .24, .34), n2(q.xz * 3.));
    if (r > .9955 - band * .004) { float t = h3(cell + 7.); c += stars * up * (.35 + .65 * t) * (.75 + .25 * sin(time * (1. + 3. * t) + t * 40.)) * mix(vec3(1., .82, .72), vec3(.72, .88, 1.), h3(cell + 3.)); }
  }
  // aurora: three curtains of light over the cold lands, folding slowly; green feet, violet tops
  if (aurora > .01 && d.y > .04) {
    vec2 ae = (floor(vec2(atan(d.z, d.x) * 90., asin(clamp(d.y, -1., 1.)) * 60.)) + .5) / vec2(90., 60.); float el = sin(ae.y), ce = cos(ae.y); vec2 b = vec2(cos(ae.x), sin(ae.x)) * ce / (el + .16);   // tall pixels: a sky of 90 x 60 per radian
    float au = 0.;
    for (int i = 0; i < 3; i++) { float f = float(i), w = n2(b * 1.1 + vec2(time * .02 + f * 7., f * 3.)) * 2.4 + n2(b * 2.7 - vec2(0., time * .035)) * .9, p = b.x * .55 + b.y * (.35 + f * .2) + w + f * 1.7, q = abs(fract(p * .32) - .5) * 2.;
      au = max(au, pow(1. - q, 7.) * (.55 + .45 * n2(vec2(p * 26., time * .5 + f)))); }
    au *= smoothstep(.04, .2, el); float lv = au > .5 ? .8 : au > .28 ? .52 : au > .13 ? .28 : au > .05 ? .11 : 0., t = el + au * .18;
    c += lv * aurora * (t < .3 ? vec3(.12, .74, .45) : t < .46 ? vec3(.19, .88, .73) : t < .62 ? vec3(.30, .61, .90) : t < .78 ? vec3(.66, .52, .95) : vec3(.94, .31, .47));
  }
  // moon: opposite the sun, 18 px wide, with craters; a small teal moon trails it
  vec3 m = -skSun;
  if (dot(d, m) > .9 && m.y > -.2) {
    vec2 p = disc(d, m, .085), px = (floor(p * 9.) + .5) / 9.; float r = length(px);
    if (r < 1.) { float cr = 0.; cr += step(length(px - vec2(-.35, .3)), .3); cr += step(length(px - vec2(.38, -.05)), .24); cr += step(length(px - vec2(-.1, -.5)), .2); cr += step(length(px - vec2(.3, .58)), .13);
      vec3 mc = mix(vec3(.97, .96, 1.), vec3(.74, .78, .95), min(cr, 1.)); mc = mix(mc, vec3(.62, .64, .88), step(.55, dot(px, vec2(.6, -.7)))); c = mix(c, mc, up * clamp(stars * 1.6, 0., 1.)); }
    else c += vec3(.35, .45, .75) * exp(-(length(p) - 1.) * 2.2) * .35 * stars * up;
    vec2 p2 = disc(d, normalize(m + vec3(.05, .16, .24)), .028), q2 = (floor(p2 * 4.) + .5) / 4.;
    if (length(q2) < 1.) c = mix(c, q2.x + q2.y < -.3 ? vec3(.19, .62, .66) : vec3(.56, .97, .89), up * clamp(stars * 1.6, 0., 1.));
  }
  // high thin clouds: stretched pixel streaks on a plane far above
  if (d.y > .02) {
    vec2 p = d.xz / (d.y + .06) * 9. + drift; p = floor(p * 5.) / 5.;
    float n = n2(p * vec2(.28, .75)) * .55 + n2(p * vec2(.6, 1.7) + 9.) * .3 + n2(p * 2.6) * .15;
    float a = smoothstep(1. - veil * .62, 1.05 - veil * .3, n) * smoothstep(.02, .22, d.y) * .5;
    c = mix(c, mix(lit, vec3(1.), .1), a * (1. - .8 * stars));
  }
  // sun: 14 px disc, lighter core, halo
  float sd = dot(d, skSun);
  if (sd > .8) {
    vec2 p = disc(d, skSun, .062), px = (floor(p * 7.) + .5) / 7.; float r = length(p);
    c += sunCol * exp(-r * .55) * .42 * up;
    if (length(px) < 1.02) c = mix(c, mix(sunCol, vec3(1.), length(px) < .72 ? .85 : .45), up);
  }
  c = mix(c, fog.rgb, fog.a * mix(1., fog.a, clamp(d.y * 2., 0., 1.)));
  gl_FragColor = vec4(c + dith(gl_FragCoord.xy), 1.);
}`,
    });
    const m = this.mesh = new THREE.Mesh(geo, this.mat); m.frustumCulled = false; m.renderOrder = 50; m.userData.noTint = true;
    m.onBeforeRender = (R, sc, cam) => { const u = this.mat.uniforms.invVP.value; u.copy(cam.matrixWorldInverse).setPosition(0, 0, 0); u.premultiply(cam.projectionMatrix).invert(); };
    sky.r.scene.add(m);
    // rainbow: a ring 42 degrees around the point opposite the sun, a fainter one outside it with its colours turned round.
    // It stands 140 blocks away: in front of the clouds and the far hills (the rain it is made of is nearer)
    const D = 140, tan = a => Math.tan(a * Math.PI / 180) * D, arc = this.arc = new THREE.Mesh(new THREE.RingGeometry(tan(34), tan(55), 96, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { k: { value: 0 } },
      vertexShader: `varying vec2 q; varying float h; void main(){ q = position.xy / ${D}.; vec4 w = modelMatrix * vec4(position, 1.); h = w.y - cameraPosition.y; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `precision highp float; varying vec2 q; varying float h; uniform float k; vec3 pal(float t) { return t < .143 ? vec3(.91, .23, .23) : t < .286 ? vec3(.98, .42, .11) : t < .429 ? vec3(.98, .76, .17) : t < .571 ? vec3(.57, .86, .41) : t < .714 ? vec3(.12, .74, .45) : t < .857 ? vec3(.30, .61, .90) : vec3(.66, .52, .95); }
void main(){ vec2 qp = (floor(q * 110.) + .5) / 110.; float an = atan(length(qp)) * 57.2958, a = 0.; vec3 c = vec3(0.); for (int i = 0; i < 2; i++) { float t = i == 0 ? (an - 39.2) / 4.2 : (54. - an) / 4.4; if (t > 0. && t < 1.) { c = pal(1. - t); a = i == 0 ? .6 : .2; } }
  if (an < 39.2) { a = an > 37. ? .07 : an > 35. ? .035 : 0.; c = vec3(1.); } gl_FragColor = vec4(c, a * k * (floor(smoothstep(-12., 30., h) * 5.) / 5.)); }` }));
    arc.frustumCulled = false; arc.renderOrder = 58; arc.userData.noTint = true; arc.visible = false; sky.r.scene.add(arc); this.D = D;
  }
  update() {
    const u = this.mat.uniforms, s = this.sky, p = s.palette.now; setSkyUniforms(u, s);
    u.sunCol.value = p.sun; u.lit.value = p.cloudLit; u.stars.value = p.stars; u.time.value = s.time; u.turn.value = -s.angle * Math.PI * 2;
    const A = s.air, arc = this.arc, cam = s.r.cam.position; arc.visible = A.rainbow > .01; if (arc.visible) { arc.material.uniforms.k.value = A.rainbow; arc.position.set(cam.x - s.sun[0] * this.D, cam.y - s.sun[1] * this.D, cam.z - s.sun[2] * this.D); arc.lookAt(cam); }
    u.aurora.value = A.aurora * p.stars * (1 - s.weather.cover * .6); u.fog.value = [A.fog[0], A.fog[1], A.fog[2], Math.min(1, A.fog[3] * 90)];
    u.drift.value.set(-s.weather.ox * .004, -s.weather.oz * .004); u.veil.value = .55 + .25 * s.weather.cover;
  }
}
