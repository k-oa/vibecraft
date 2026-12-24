// Finds code that an edit glued behind a `//`: `foo();   // a note bar(x);` never runs bar. Used by tools/test.mjs, which fails when there is any.
// A comment counts when its end can be read as a statement. Examples in docs start two or more spaces after the `//` and are left alone;
// for a real false alarm write the note as /* ... */.
import vm from 'node:vm';

const START = /(?:^|[\s;{}])((?:const|let|return|if|for|while|throw|await|export|import|function)\b|[A-Za-z_$][\w$]*(?:\.[\w$]+|\[[^\]]*\]|\([^()]*\))*(?:\s*(?:=|\+=|-=)|\()|[}\]]\s*[;)])/g;
const reads = src => { for (let s = src.trim(), i = 0; i < 6; i++) { try { new vm.Script(`async function* f() { for (;;) { ${s} } }`); return true; } catch { if (!/}\s*;?\s*$/.test(s)) return false; s = s.replace(/}\s*;?\s*$/, ''); } } return false; };

/** the // comments of a source: [line, text, inside a template (a shader)]. Strings, templates and regular expressions are skipped */
export function lineComments(src) {
  const out = [], stack = []; let line = 1, last = '';
  const inTpl = () => stack.length && stack[stack.length - 1] === '`';
  for (let i = 0; i < src.length; i++) {
    const ch = src[i], nx = src[i + 1]; if (ch === '\n') { line++; continue; }
    if (inTpl()) {
      if (ch === '\\') i++; else if (ch === '`') { stack.pop(); last = '`'; } else if (ch === '$' && nx === '{') { stack.push('{'); i++; }
      else if (ch === '/' && nx === '/' && src[i - 1] !== ':') { let e = src.indexOf('\n', i); if (e < 0) e = src.length; const q = src.slice(i, e).search(/`|\$\{/); if (q >= 0) e = i + q; out.push([line, src.slice(i + 2, e), true]); i = e - 1; }
      continue;
    }
    if (ch === '/' && nx === '/') { let e = src.indexOf('\n', i); if (e < 0) e = src.length; out.push([line, src.slice(i + 2, e), false]); i = e - 1; continue; }
    if (ch === '/' && nx === '*') { const e = src.indexOf('*/', i + 2); for (let j = i; j < e; j++) if (src[j] === '\n') line++; i = e + 1; continue; }
    if (ch === '/' && !/[\w$)\]`'"}]/.test(last)) { let cls = false; for (i++; i < src.length; i++) { const c = src[i]; if (c === '\\') i++; else if (c === '[') cls = true; else if (c === ']') cls = false; else if (c === '/' && !cls) break; else if (c === '\n') { line++; break; } } last = ')'; continue; }
    if (ch === '\'' || ch === '"') { for (i++; i < src.length && src[i] !== ch; i++) if (src[i] === '\\') i++; last = ch; continue; }
    if (ch === '`') stack.push('`'); else if (ch === '{') stack.push('{'); else if (ch === '}') stack.pop();
    if (/\S/.test(ch)) last = ch;
  }
  return out;
}

export function swallowed(src) {
  const bad = [];
  for (const [line, text, shader] of lineComments(src)) {
    const s = text.trimEnd(); if (/^\s{2,}\S/.test(s) && !shader) continue;
    if (shader) { if (/;\s*}*$/.test(s) && /[=()]/.test(s)) bad.push([line, s.trim()]); continue; }
    if (!/[;}]$/.test(s)) continue;
    START.lastIndex = 0; for (let m; (m = START.exec(s));) { const tail = s.slice(m.index + m[0].length - m[1].length); if (/[=;]/.test(tail) && /[=(]/.test(tail) && reads(tail.replace(/^[}\]]\s*[;)]/, ''))) { bad.push([line, tail]); break; } START.lastIndex = m.index + 1; }
  }
  return bad;
}
