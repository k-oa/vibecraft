// Appearance record (shared by the server, which validates it, and the client, which builds the model and the
// character creator). Every field is a number: a choice is an index into its list in appearance.json, colors are
// 0xRRGGBB, sliders are 0..100. One flat record = one replicated component (cheap to diff and send).
export const FIELDS = {
  gender: 'u8', size: 'u8', skin: 'u32',
  eyes: 'u8', eyeColor: 'u32', eyeY: 'i8', eyeGap: 'u8', cheeks: 'u8',
  hair: 'u8', hairColor: 'u32', hairAccent: 'u8', accentColor: 'u32',
  ears: 'u8', tail: 'u8', headwear: 'u8',
  outfit: 'u8', outfitColor: 'u32', outfitAccent: 'u32',
  bust: 'u8', bustSep: 'u8', bustHeight: 'u8', bustLift: 'u8', bustPhysics: 'bool', bustBounce: 'u8', bustFloppy: 'u8',
};
/** which list (appearance.json) bounds each choice field */
const LISTS = { gender: 'genders', size: 'sizes', eyes: 'eyes', cheeks: 'cheeks', hair: 'hair', hairAccent: 'hairAccents', ears: 'ears', tail: 'tails', headwear: 'headwear', outfit: 'outfits' };
const SLIDERS = ['bust', 'bustSep', 'bustHeight', 'bustLift', 'bustBounce', 'bustFloppy'];
const COLORS = ['skin', 'eyeColor', 'hairColor', 'accentColor', 'outfitColor', 'outfitAccent'];

export function defaults(opts, gender = opts.defaults.gender) {
  const a = { ...opts.defaults, gender };
  if (gender === 1) Object.assign(a, opts.femaleDefaults || {});
  return a;
}
/** a valid record from anything: unknown or out-of-range values fall back to the defaults */
export function sanitize(src, opts) {
  const d = opts.defaults, a = {};
  const int = v => (typeof v === 'number' && Number.isFinite(v)) ? Math.round(v) : NaN;
  for (const k of Object.keys(FIELDS)) {
    let v = src ? src[k] : undefined;
    if (k in LISTS) { v = int(v); if (!(v >= 0 && v < opts[LISTS[k]].length)) v = d[k]; }
    else if (SLIDERS.includes(k)) { v = int(v); v = v >= 0 ? Math.min(100, v) : d[k]; }
    else if (COLORS.includes(k)) { v = int(v); v = v >= 0 && v <= 0xffffff ? v : d[k]; }
    else if (k === 'eyeY') { v = int(v); v = v >= -1 && v <= 1 ? v : d[k]; }
    else if (k === 'eyeGap') { v = int(v); v = v === 1 ? 1 : 0; }
    else if (k === 'bustPhysics') v = v === undefined ? d[k] : !!v;
    a[k] = v;
  }
  if (opts.outfits[a.outfit].tall) a.size = opts.sizes.length - 1;   // some outfits are cut for the tallest body only
  return a;
}
/** a random but pleasant record (palettes only) */
export function randomAppearance(opts, rnd = Math.random) {
  const pick = l => l[Math.floor(rnd() * l.length)], idx = l => Math.floor(rnd() * l.length), P = opts.palettes;
  const gender = idx(opts.genders), outfit = opts.outfits.indexOf(pick(opts.outfits.filter(o => !o.mob)));
  return sanitize({
    ...defaults(opts, gender), size: idx(opts.sizes), skin: pick(P.skin), eyes: idx(opts.eyes.filter(e => !e.mob)), eyeColor: pick(P.eyes), eyeY: idx([-1, 0, 1]) - 1,
    cheeks: rnd() < .5 ? 1 : idx(opts.cheeks), hair: idx(opts.hair) % (opts.hair.length - 1), hairColor: pick(P.hair),
    hairAccent: rnd() < .6 ? 0 : idx(opts.hairAccents), accentColor: pick(P.hair), ears: rnd() < .5 ? 0 : idx(opts.ears), tail: rnd() < .6 ? 0 : idx(opts.tails),
    headwear: rnd() < .5 ? 0 : idx(opts.headwear), outfit, outfitColor: opts.outfits[outfit].colors[0], outfitAccent: opts.outfits[outfit].colors[1],
    bust: gender === 1 ? 15 + idx(new Array(60)) : 0,
  }, opts);
}
