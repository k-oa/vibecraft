/** Resurrect 64 by Kerrie Lake (lospec.com/palette-list/resurrect-64), dark to light within each ramp. The whole interface takes its colours from here (the owner's rule); tools/test.mjs checks it */
export const R64 = `2e222f 3e3546 625565 966c6c ab947a 694f62 7f708a 9babb2 c7dcd0 ffffff 6e2727 b33831 ea4f36 f57d4a ae2334 e83b3b fb6b1d f79617 f9c22b 7a3045 9e4539 cd683d e6904e fbb954 4c3e24 676633 a2a947 d5e04b fbff86
165a4c 239063 1ebc73 91db69 cddf6c 313638 374e4a 547e64 92a984 b2ba90 0b5e65 0b8a8f 0eaf9b 30e1b9 8ff8e2 323353 484a77 4d65b4 4d9be6 8fd3ff 45293f 6b3e75 905ea9 a884f3 eaaded 753c54 a24b6f cf657f ed8099 831c5d c32454 f04f78 f68181 fca790 fdcbb0`.split(/\s+/);
const own = new Set(R64), all = h => { h = h.toLowerCase(); return (h.length < 5 ? [...h].map(c => c + c).join('') : h).slice(0, 6); };
/** colours in a source text that are not in the palette (see-through ones count by their colour; masks are not colours) */
export const strangers = text => text.split('\n').flatMap((l, i) => [...l.replace(/mask:[^;}]*/g, '').matchAll(/#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/gi)].filter(m => !own.has(all(m[1]))).map(m => `line ${i + 1}: ${m[0]}`));
