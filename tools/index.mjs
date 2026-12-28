#!/usr/bin/env node
// Who sends it, who listens, what is in it? Read from the code every time, so it is never out of date and there is no file to keep in step.
//   node tools/index.mjs blow              everything called blow (or with blow in its name): events, messages, components, layers, commands, systems, services, clips, blocks, items
//   node tools/index.mjs events            all of a kind: events messages components layers commands systems services modules shapes clips
//   node tools/index.mjs find 'text'       where it stands in the code, with a little of the line around it (lines here are long). A regular expression; --in vanilla/mimes
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), DIRS = ['vanilla', 'server', 'client', 'shared'];
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : /\.m?js$/.test(e.name) && !/three\.min|rapier/.test(d + e.name) ? [path.join(d, e.name)] : []);
/** the text inside the bracket that opens at i (which may be long: cut) */
function inside(s, i, max = 170) { let n = 0, q = null, j = i; for (; j < s.length && j - i < 4000; j++) { const ch = s[j]; if (q) { if (ch === '\\') j++; else if (ch === q) q = null; continue; } if ('\'"`'.includes(ch)) q = ch; else if ('([{'.includes(ch)) n++; else if (')]}'.includes(ch) && !--n) break; } const t = s.slice(i + 1, j).replace(/\s+/g, ' ').trim(); return t.length > max ? t.slice(0, max) + '…' : t; }

export async function build() {
  const X = { events: new Map(), messages: new Map(), components: new Map(), layers: new Map(), commands: new Map(), systems: new Map(), services: new Map(), modules: new Map(), shapes: new Map(), clips: new Map() };
  const at = (kind, name) => { const m = X[kind]; if (!m.has(name)) m.set(name, { about: '', from: [], to: [] }); return m.get(name); }, put = (l, v) => { if (!l.includes(v)) l.push(v); };
  const { loadModules } = await import('../vanilla/modules.js'), { manifests } = await loadModules(null), fields = f => JSON.stringify(f ?? {}).replace(/"/g, '').slice(0, 240);
  for (const m of manifests) {
    at('modules', m.name).about = [`on ${(m.sides || []).join(' + ')}`, m.requires?.length ? 'needs ' + m.requires.join(' ') : ''].filter(Boolean).join(', ');
    for (const [n, d] of Object.entries(m.messages || {})) at('messages', n).about = `${d.dir === 'c2s' ? 'player to server' : 'server to players'}, ${m.name}: ${fields(d.fields)}`;
    for (const [n, d] of Object.entries(m.components || {})) at('components', n).about = `${m.name}, sent to ${d.sync || 'nobody'}${d.persist ? ', saved' : ''}: ${fields(d.fields)}`;
    for (const [n, d] of Object.entries(m.cellStates || {})) at('layers', n).about = `${m.name}: ${fields(d)}`;
  }
  { const { createRequire } = await import('node:module'); const w = console.warn; console.warn = () => {}; globalThis.THREE ??= createRequire(import.meta.url)('../client/lib/three.min.js'); console.warn = w; const { CLIPS, FPS } = await import('../client/anim/index.js');   // animations: how long, what they are told
    for (const [n, c] of CLIPS) at('clips', n).about = [c.group, `${c.dur} s`, c.loop ? 'goes round' : '', FPS.has(n) ? 'also before the eyes' : '', c.feel ? 'feels ' + (typeof c.feel === 'string' ? c.feel : 'changing') : '', (t => t.length ? 'is told ' + t.join(' ') : '')([...new Set([...String(c.pose).matchAll(/\ba(?:rg)?\.(\w+)/g)].map(m => m[1]))]), c.note || ''].filter(Boolean).join(', '); }
  for (const f of DIRS.flatMap(d => walk(path.join(ROOT, d)))) {
    const s = fs.readFileSync(f, 'utf8'), rel = path.relative(ROOT, f), lines = [0]; for (let i = 0; i < s.length; i++) if (s[i] === '\n') lines.push(i + 1);
    const line = i => { let a = 0, b = lines.length - 1; while (a < b) { const m = a + b + 1 >> 1; if (lines[m] <= i) a = m; else b = m - 1; } return `${rel}:${a + 1}`; }, each = (re, fn) => { for (const m of s.matchAll(re)) { const start = s.lastIndexOf('\n', m.index) + 1; if (/^\s*(\/\/|\*|\/\*)/.test(s.slice(start, m.index + 1))) continue; fn(m, line(m.index)); } };
    each(/\b(events|ev|E)\??\.(on|emit)\((['"`])([\w:$]+)(?:\$\{)?/g, (m, w) => { const e = at('events', m[4]), open = m.index + m[0].indexOf('('), arg = inside(s, open).replace(/^['"`][^'"`]*['"`],?\s*/, ''); if (m[2] === 'emit') put(e.from, `${w}  (${arg})`); else put(e.to, `${w}  ${arg.match(/^(\([^)]*\)|\w+)/)?.[0] ?? ''}`); });
    each(/\.(send|on)\(\s*(['"])(\w+)\2/g, (m, w) => { if (!X.messages.has(m[3])) return; const e = at('messages', m[3]), before = s.slice(Math.max(0, m.index - 12), m.index); if (/(events|ev|ui|socket)$/.test(before)) return; const arg = inside(s, m.index + m[0].indexOf('(')).replace(/^['"][^'"]*['"],?\s*/, ''); if (m[1] === 'send') put(e.from, `${w}  ${arg}`); else put(e.to, w); });
    each(/\b(broadcast\w*|send[A-Z]\w*|near\w*|toNear\w*|tell\w*)\([^;'"\n]{0,90}(['"])(\w+)\2/g, (m, w) => { if (X.messages.has(m[3])) put(at('messages', m[3]).from, `${w}  ${inside(s, m.index + m[1].length)}`); });
    each(/for \(const (\w+) of \[((?:'[\w:]+'(?:, )?)+)\]\)[^;\n]{0,20}?(events|ev|net|sessions)\.on\(\1\b/g, (m, w) => { for (const n of m[2].match(/[\w:]+/g)) put(at(/net|sessions/.test(m[3]) ? 'messages' : 'events', n).to, w); });
    if (!rel.endsWith('module.js')) each(/'(\w+)'/g, (m, w) => { const e = X.messages.get(m[1]); if (e) put(e.any ||= [], w); });
    each(/\bonAdd\(\s*'(\w+)'|\bonRemove\(\s*'(\w+)'/g, (m, w) => { const n = m[1] || m[2]; put(at('components', n).to, `${w}  when it ${m[1] ? 'appears' : 'goes'}`); });
    each(/\bc\.(\w+)\.set\(/g, (m, w) => put(at('components', m[1]).from, `${w}  ${inside(s, m.index + m[0].length - 1, 110)}`));
    each(/(?:cellStates|get\('cellStates'\)|states)\.layer\('(\w+)'\)/g, (m, w) => put(at('layers', m[1]).to, w));
    each(/\bcommands\.register\(\s*'(\w+)',\s*\{/g, (m, w) => { const t = inside(s, m.index + m[0].length - 1, 900), e = at('commands', m[1]); e.about = [t.match(/usage: (['"`])(.*?)\1/)?.[2], t.match(/help: (['"`])(.*?)\1/)?.[2]].filter(Boolean).join('   '); put(e.from, w); });
    if (/commands\.js$/.test(rel) || rel === 'client/main.js') each(/^\s{4,8}(\w+): \{\s*usage: '([^']*)', help: (['"])(.*?)\3/gm, (m, w) => { const e = at('commands', m[1]); e.about = `${m[2]}   ${m[4]} (only on this screen)`; put(e.from, w); });
    each(/\bname: '(\w+)',\s*order: (-?[\d.]+)(?:,\s*deps: \[([^\]]*)\])?/g, (m, w) => { const e = at('systems', m[1]); e.about = `${rel.includes('client') ? 'client' : 'server'}, order ${m[2]}`; put(e.from, w); if (m[3]) e.about += `, uses ${m[3].replace(/'/g, '').slice(0, 220)}`; });
    each(/\.(?:play|add|say)\('([\w.]+)'/g, (m, w) => { if (X.clips.has(m[1])) put(at('clips', m[1]).from, `${w}  ${inside(s, m.index + m[0].indexOf('(')).replace(/^'[^']*',?\s*/, '')}`); });
    each(/'system:(\w+)'/g, (m, w) => put(at('systems', m[1]).to, w));
    each(/\.(?:register|value)\('(\w+)',\s*(?!\{)/g, (m, w) => { if (/commands|actions|scheduler/.test(s.slice(m.index - 10, m.index))) return; put(at('services', m[1]).from, w); });
  }
  for (const e of X.messages.values()) if (!e.from.length) e.from = (e.any || []).filter(w => !e.to.some(t => t.startsWith(w)));   // sent under a name chosen on the spot: every place that says it
  const { SHAPES } = await import('../shared/world/shapes/index.js').catch(() => ({})), blocks = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared/resources/blocks.json'), 'utf8')).blocks;
  for (const n of Object.keys(SHAPES || {})) { const e = at('shapes', n); e.about = blocks.filter(b => (b.shape || 'cube') === n).map(b => b.name).join(' ').slice(0, 300); }
  return X;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), show = (kind, n, e, full) => { console.log(`${kind.replace(/s$/, '')} ${n}${e.about ? '   ' + e.about : ''}`); if (!full) return; const [f, t] = { events: ['sent by', 'heard by'], messages: ['sent by', 'handled by'], components: ['set by', 'watched by'], layers: ['', 'used by'], clips: ['played by', ''], systems: ['is', 'used by'] }[kind] || ['is', '']; for (const x of e.from) console.log(`    ${f.padEnd(10)} ${x}`); for (const x of e.to) console.log(`    ${t.padEnd(10)} ${x}`); };
  if (!a.length || a[0] === '--help') { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 5).map(l => l.slice(3)).join('\n')); process.exit(0); }
  if (a[0] === 'find') {
    const i = a.indexOf('--in'), dir = i > 0 ? a[i + 1] : null, re = new RegExp(a[1], 'g'); let n = 0;
    for (const f of (dir ? [dir] : [...DIRS, 'tools']).flatMap(d => { const p = path.join(ROOT, d); return fs.statSync(p).isDirectory() ? walk(p) : [p]; })) fs.readFileSync(f, 'utf8').split('\n').forEach((l, k) => { let last = -999; for (const m of l.matchAll(re)) { if (m.index - last < 90 || n > 150) continue; last = m.index; n++; const x = Math.max(0, m.index - 60), y = Math.min(l.length, m.index + m[0].length + 90); console.log(`${path.relative(ROOT, f)}:${k + 1}  ${x ? '…' : ''}${l.slice(x, y).trim()}${y < l.length ? '…' : ''}`); } });
    console.log(n > 150 ? 'more than 150 places: say it more exactly, or --in a folder' : `${n} places`); process.exit(0);
  }
  const X = await build(); if (X[a[0]] && a.length === 1) { for (const [n, e] of [...X[a[0]]].sort((p, q) => p[0] < q[0] ? -1 : 1)) { const u = `${e.from.length} > ${e.to.length}`; console.log(`${n.padEnd(20)} ${/events|messages|components/.test(a[0]) ? u.padEnd(9) : ''}${e.about.slice(0, 200)}`); } process.exit(0); }
  const w = a[0].toLowerCase(), all = Object.entries(X).flatMap(([k, m]) => [...m].map(([n, e]) => [k, n, e])), hit = all.filter(q => q[1].toLowerCase() === w), list = hit.length ? hit : all.filter(q => q[1].toLowerCase().includes(w));
  for (const [k, n, e] of list) show(k, n, e, list.length < 12);
  for (const f of ['blocks', 'items', 'critters', 'entities']) { const j = JSON.parse(fs.readFileSync(path.join(ROOT, `shared/resources/${f}.json`), 'utf8')), l = j.blocks || j.items || j.kinds || Object.entries(j.prefabs || {}).map(([name, v]) => ({ name, ...v })); for (const b of l) if (b.name && b.name.toLowerCase() === w) console.log(`${f}.json   ${JSON.stringify(b).slice(0, 600)}`); }
  if (!list.length) console.log(`nothing is called ${a[0]}; try: node tools/index.mjs find ${a[0]}`);
}
