// Which code did a test run, and does a change concern it? V8 says exactly which functions ran (tools/tests/seed.mjs); a test has to run again
// when something it ran is different now. Remembered in .cache/tests: { file: { hash, ran: [[from, to], ...] } }, ran = null for a file that was only read.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url)), CACHE = path.join(ROOT, '.cache/tests');
const now = new Map(), text = f => { if (!now.has(f)) { let s = null; try { s = fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch { /* gone */ } now.set(f, { s, h: s === null ? '' : crypto.createHash('sha1').update(s).digest('hex') }); } return now.get(f); };

/** the parts of a file that ran, from V8's nested ranges (an inner one overrules the outer one) */
function parts(functions, len) {
  const all = functions.flatMap(f => f.ranges).sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset), map = new Uint8Array(len), out = [];
  for (const r of all) map.fill(r.count ? 1 : 0, r.startOffset, r.endOffset);
  for (let i = 0; i < len; i++) if (map[i]) { let j = i; while (j < len && map[j]) j++; out.push([i, j]); i = j; } return out;
}
export function remember(note) {
  const files = {}; if (!fs.existsSync(note)) return null; const { read, ran } = JSON.parse(fs.readFileSync(note, 'utf8'));
  for (const e of ran) {
    const f = path.relative(ROOT, fileURLToPath(e.url.replace(/[?#].*$/, ''))); if (f.startsWith('..') || f.includes('node_modules')) continue;
    const t = text(f); if (t.s === null) continue; const l = parts(e.functions, t.s.length); files[f] = { hash: t.h, ran: files[f] ? [...files[f].ran, ...l] : l }; keep(t);
  }
  for (const f of read) if (!files[f] && text(f).s !== null) files[f] = { hash: text(f).h, ran: null };
  return files;
}
const keep = t => { const p = path.join(CACHE, 'src', t.h); if (!fs.existsSync(p)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t.s); } };

/** what is different, as ranges in the old text */
export function changes(a, b) {
  const A = a.split('\n'), B = b.split('\n'), at = [0]; for (const l of A) at.push(at[at.length - 1] + l.length + 1);
  let s = 0, e = 0; while (s < A.length && s < B.length && A[s] === B[s]) s++; while (e < A.length - s && e < B.length - s && A[A.length - 1 - e] === B[B.length - 1 - e]) e++;
  const n = A.length - s - e, m = B.length - s - e, out = [];
  const hunk = (i0, i1, j0, j1) => { const p = A.slice(s + i0, s + i1).join('\n'), q = B.slice(s + j0, s + j1).join('\n'), o = at[s + i0]; let x = 0, y = 0; while (x < p.length && x < q.length && p[x] === q[x]) x++; while (y < p.length - x && y < q.length - x && p[p.length - 1 - y] === q[q.length - 1 - y]) y++; out.push([o + x, o + p.length - y]); };
  if (!n && !m) return out; if (n * m > 9e6) { hunk(0, n, 0, m); return out; }
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1)); for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[s + i] === B[s + j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  for (let i = 0, j = 0; i < n || j < m;) { if (i < n && j < m && A[s + i] === B[s + j]) { i++; j++; continue; } const i0 = i, j0 = j; while ((i < n || j < m) && !(i < n && j < m && A[s + i] === B[s + j])) { if (j >= m || i < n && L[i + 1][j] >= L[i][j + 1]) i++; else j++; } hunk(i0, i, j0, j); }
  return out;
}
const diffs = new Map();
/** why a test has to run again: the first changed file it depends on, or null */
export function concerned(files) {
  for (const [f, o] of Object.entries(files)) {
    const t = text(f); if (t.h === o.hash) continue; if (t.s === null || !o.ran) return f;
    const k = o.hash + f; let d = diffs.get(k); if (!d) { let old = null; try { old = fs.readFileSync(path.join(CACHE, 'src', o.hash), 'utf8'); } catch { return f; } diffs.set(k, d = changes(old, t.s)); }
    for (const [a, b] of d) for (const [x, y] of o.ran) if (a === b ? a > x && a < y : a < y && b > x) return f;
  }
  return null;
}
