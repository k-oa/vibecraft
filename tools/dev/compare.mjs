// node tools/dev/vc.mjs compare: the scenes of tools/dev/scenes.mjs as they were (a branch or commit, default origin/main) and as they are now.
// Both trees play them with this tree's TestKit, the same dice and a server that goes tick by tick. What still moves by itself is told apart from what changed
// by looking at squares of 8 pixels: the mean colour of a square has to differ clearly.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { SCENES, USUAL } from './scenes.mjs';

export async function prepare(O, rest, here) {
  O.list = rest.length ? rest : USUAL; const sha = execFileSync('git', ['rev-parse', '--short', O.ref], { cwd: here }).toString().trim(), tree = path.join(O.out, 'tree-' + sha);
  if (!fs.existsSync(path.join(tree, 'client'))) { fs.mkdirSync(tree, { recursive: true }); const tar = path.join(O.out, sha + '.tar'); execFileSync('git', ['archive', '-o', tar, sha], { cwd: here }); execFileSync('tar', ['-xf', tar, '-C', tree]); fs.rmSync(tar); }
  O.before = path.join(O.out, 'before'); O.after = path.join(O.out, 'after'); console.log(`before = ${O.ref} (${sha}), after = this folder: ${O.list.join(' ')}`);
  const one = (root, out) => new Promise(done => { fs.rmSync(out, { recursive: true, force: true }); const p = spawn(process.execPath, [path.join(here, 'tools/dev/vc.mjs'), 'scene', ...O.list, '--root', root, '--out', out, '--json', '--seed', O.seed], { stdio: ['ignore', 'pipe', 'inherit'] }); let t = ''; p.stdout.on('data', d => t += d); p.on('close', c => { if (c) console.log(`[${path.basename(out)}]\n${t}`); done(c); }); });
  await Promise.all([one(tree, O.before), one(here, O.after)]);
}
export async function join(O, { page, save, print }) {
  const all = [], read = (d, n) => { const f = path.join(d, `scene_${n.replace(/^.*\//, '').replace(/\W.*$/, '')}.json`); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : []; };
  for (const n of O.list) { const a = read(O.before, n), b = read(O.after, n); for (let i = 0; i < Math.max(a.length, b.length); i++) all.push({ name: `${n}: ${(b[i] || a[i])[0]}`, a: a[i]?.[1], b: b[i]?.[1] }); }
  const r = await page(async all => {
    const img = async u => { if (!u) return null; const m = new Image(); m.src = u; await m.decode(); return m; }, out = [], rows = [];
    for (const q of all) {
      const A = await img(q.a), B = await img(q.b), w = (B || A).width, h = (B || A).height, get = m => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); if (m) x.drawImage(m, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; };
      let bad = 0, n = 0; const mark = []; if (A && B) { const p = get(A), s = get(B); for (let y = 0; y + 8 <= h; y += 8) for (let x = 0; x + 8 <= w; x += 8) { const d = [0, 0, 0]; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const k = ((y + j) * w + x + i) * 4; for (let c = 0; c < 3; c++) d[c] += p[k + c] - s[k + c]; } n++; if (Math.max(...d.map(Math.abs)) / 64 > 14) { bad++; mark.push([x, y]); } } } else bad = n = 1;
      out.push([q.name, bad / n]); rows.push({ q, A, B, w, h, mark, bad: bad / n });
    }
    const S = 380, c = document.createElement('canvas'), x = c.getContext('2d'), hs = rows.map(r => Math.round(r.h * S / r.w)); c.width = S * 3; c.height = hs.reduce((a, b) => a + b, 0); x.font = 'bold 12px sans-serif'; let y = 0;
    rows.forEach((r, i) => { const f = S / r.w; if (r.A) x.drawImage(r.A, 0, y, S, hs[i]); if (r.B) { x.drawImage(r.B, S, y, S, hs[i]); x.globalAlpha = .35; x.drawImage(r.B, S * 2, y, S, hs[i]); x.globalAlpha = 1; } x.fillStyle = 'rgba(255,40,90,.75)'; for (const [a, b] of r.mark) x.fillRect(S * 2 + a * f, y + b * f, 8 * f, 8 * f); [`${r.q.name}   before`, 'after', `${(r.bad * 100).toFixed(1)} % differs`].forEach((t, k) => { x.fillStyle = 'rgba(0,0,0,.65)'; x.fillRect(S * k, y, x.measureText(t).width + 10, 17); x.fillStyle = '#fff'; x.fillText(t, S * k + 5, y + 13); }); y += hs[i]; });
    return { url: c.toDataURL('image/png'), out };
  }, all);
  for (const [n, d] of r.out.sort((a, b) => b[1] - a[1])) print(`${d > .05 ? 'CHANGED ' : d > .01 ? 'a little' : 'same    '} ${(d * 100).toFixed(1).padStart(5)} %  ${n}`); save('compare', r.url);
}
