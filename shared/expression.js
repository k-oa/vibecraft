// Sums as they are typed in commands (server/services/Commands.js): `me+20`, `river.y*2`, `(me+river)/2`, `sheep+goblin-sheep.nearest`, `me+0,20,0`. This only reads them; what a name stands for is up to
// whoever asks: parse(text, look) with look(name) giving a thing or undefined. It returns a tree, or null if the text is no sum (or knows a name that nobody knows)
//   {k: 'num', v}  {k: '~'}  {k: 'name', t: thing}  {k: '.', a, p: 'x'}  {k: '.', a, p: 'nearest', n: 3} (sheep.3)  {k: 'made', t: thing, n} (sheep:3, new ones)  {k: 'vec', v: [a, b, c]}  {k: 'op', o: '+', a, b}
const PROPS = ['x', 'y', 'z', 'position', 'nearest', 'count'], TOKEN = /\d*\.?\d+|[a-z_][a-z0-9_]*|[-+*/().,~:]/iy;
/** takes the spaces out of a line that belong into a sum: around a sign with one on both sides or behind it, after commas, inside brackets */
export function tidy(line) { let out = '', depth = 0; for (const ch of line.replace(/\s*,\s*/g, ',').replace(/(\S)\s+([-+*/])\s+/g, '$1$2').replace(/(\S[-+*/])\s+/g, '$1')) { if (ch === '(') depth++; else if (ch === ')') depth = Math.max(0, depth - 1); if (depth && ch === ' ') continue; out += ch; } return out; }
/** what comes out: 'num', 'pos' (a place in the world) or 'who' (mobs, players) */
export function typeOf(t) {
  if (t.k === 'num' || t.k === '~') return 'num'; if (t.k === 'vec') return 'pos'; if (t.k === 'made') return 'who'; if (t.k === 'name') return t.t.kind === 'place' ? 'pos' : 'who';
  if (t.k === '.') return t.p === 'position' ? 'pos' : t.p === 'nearest' ? 'who' : 'num'; const a = typeOf(t.a), b = typeOf(t.b); return a === b && (a !== 'who' || t.o === '+' || t.o === '-') ? a : 'pos';
}
export function parse(text, look) {
  const T = []; TOKEN.lastIndex = 0; while (TOKEN.lastIndex < text.length) { const m = TOKEN.exec(text); if (!m || T.length > 60) return null; T.push(m[0]); } let i = 0; const no = () => { throw no; }, isNum = t => t !== undefined && /^[\d.]*\d$/.test(t);
  const op = (o, a, b) => ({ k: 'op', o, a, b });
  function atom() {
    const t = T[i++]; let a; if (t === undefined) no(); if (t === '(') { a = list(); if (T[i++] !== ')') no(); } else if (t === '-') return op('-', { k: 'num', v: 0 }, atom()); else if (t === '~') { a = { k: '~' }; if (isNum(T[i])) return op('+', a, { k: 'num', v: +T[i++] }); } else if (isNum(t)) return { k: 'num', v: +t }; else if (/^[a-z_]/i.test(t)) { const q = look(t); if (!q) no(); if (T[i] === ':' && isNum(T[i + 1])) { if (q.kind !== 'mob' || q.many) no(); i += 2; return { k: 'made', t: q, n: +T[i - 1] }; } a = { k: 'name', t: q }; } else no();
    while (T[i] === '.' || /^\.\d+$/.test(T[i])) {   // .3: the three nearest
      if (T[i] !== '.') { if (typeOf(a) !== 'who') no(); a = { k: '.', a, p: 'nearest', n: +T[i++].slice(1) }; continue; } const p = T[i + 1]; if (!PROPS.includes(p) || typeOf(a) === 'num' && a.k !== '~') no(); a = { k: '.', a, p }; i += 2; } return a;
  }
  const times = () => { let a = atom(); while (T[i] === '*' || T[i] === '/') { const o = T[i++]; a = op(o, a, atom()); } return a; }, sum = () => { let a = times(); while (T[i] === '+' || T[i] === '-') { const o = T[i++]; a = op(o, a, times()); } return a; };
  /** a, b, c: a vector. The first and the last of them may stand in a sum: me+0,20,0 */
  function list() { const v = [sum()]; while (T[i] === ',') { i++; v.push(sum()); } if (v.length === 1) return v[0]; if (v.length !== 3) no(); const f = v[0]; if (f.k === 'op' && typeOf(f.a) !== 'num' && typeOf(f.b) === 'num') return op(f.o, f.a, { k: 'vec', v: [f.b, v[1], v[2]] }); if (v.some(t => typeOf(t) !== 'num')) no(); return { k: 'vec', v }; }
  try { const t = list(); return i === T.length ? t : null; } catch (e) { if (e === no) return null; throw e; }
}
