// The sky gradient as GLSL, shared by the dome, the clouds' and the terrain's distance haze (so far things melt into
// exactly the sky behind them) and water reflections. d = unit view direction.
export const SKY_GLSL = `
uniform vec3 skZen, skMid, skHor, skGlow, skSun; uniform float skGlowK;
vec3 skyAt(vec3 d) {
  float h = max(d.y, 0.);
  vec3 c = mix(skHor, skMid, smoothstep(0., .32, h)); c = mix(c, skZen, smoothstep(.16, .85, h));
  float az = dot(normalize(d.xz + 1e-5), normalize(skSun.xz + 1e-5)) * .5 + .5;
  c = mix(c, skGlow, clamp(az * az * az * exp(-h * 4.6) * skGlowK, 0., 1.));
  float s = max(dot(d, skSun), 0.), s2 = s * s, s6 = s2 * s2 * s2, s48 = s6 * s6; s48 *= s48; s48 *= s48;
  return c + skGlow * (s6 * .10 + s48 * .22) * skGlowK;
}
float dith(vec2 p) { return (fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))) - .5) / 255.; }`;
export const SKY_UNIFORMS = ['skZen', 'skMid', 'skHor', 'skGlow', 'skSun', 'skGlowK'];
/** three.js uniform objects that follow a Sky (their values are its live arrays) */
export const skyUniforms = () => Object.fromEntries(SKY_UNIFORMS.map(n => [n, { value: n === 'skGlowK' ? 0 : [0, 0, 0] }]));
export function setSkyUniforms(u, sky) {
  const p = sky.palette.now; u.skZen.value = p.zenith; u.skMid.value = p.mid; u.skHor.value = p.horizon; u.skGlow.value = p.glow; u.skGlowK.value = p.glowK; u.skSun.value = sky.sun;
}
/** the same for a raw WebGL program (TerrainPass): u = uniform locations */
export function setSkyGL(gl, u, sky) {
  const p = sky.palette.now; gl.uniform3fv(u.skZen, p.zenith); gl.uniform3fv(u.skMid, p.mid); gl.uniform3fv(u.skHor, p.horizon); gl.uniform3fv(u.skGlow, p.glow); gl.uniform1f(u.skGlowK, p.glowK); gl.uniform3fv(u.skSun, sky.sun);
}
