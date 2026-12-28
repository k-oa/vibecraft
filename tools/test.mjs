#!/usr/bin/env node
 // Every check in one place, two or more tests at a time, all failures at the end (node tools/test.mjs --help).
import { readable } from '../client/ui/themes.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT, CACHE, remember, concerned } from './lib/touched.mjs';
import { swallowed } from './lib/comments.mjs';

const HELP = `node tools/test.mjs [names...] [options]      (names: belts, or a part of it: gob)
  no name        every test that a change since its last good run can concern (it knows which functions each test ran)
  --all          every test
  --quick        smaller worlds and no measuring of time, for while one is still trying things out
  --seeds 5      each test with 5 different dice: does it only pass by luck?
  --seed 3       with these dice (the usual ones are 1)
  --list         only say what would run and why
  --jobs 2       how many at a time (default: one for each processor)
  -v             print everything the tests say`;
const argv = process.argv.slice(2),
  O = { jobs: os.cpus().length, seeds: 1, seed: 1 },
  names = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '-v') O.v = true;
  else if (a === '-h' || a === '--help') {
    console.log(HELP);
    process.exit(0);
  } else if (/^--(jobs|seeds|seed)$/.test(a)) O[a.slice(2)] = Number(argv[++i]);
  else if (a.startsWith('--')) O[a.slice(2)] = true;
  else names.push(a.replace(/^.*\//, '').replace(/\.test\.mjs$/, ''));
}
process.chdir(ROOT);
fs.mkdirSync(CACHE, { recursive: true });
const t0 = Date.now(),
  secs = t => ((Date.now() - t) / 1000).toFixed(1),
  bad = [],
  ALONE = new Set(['physics', 'stress']); // ALONE: measures time, so nothing else may run beside it

// ---- 1. what needs no running: syntax, swallowed code, lists that have to agree
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(d + '/' + e.name) : /\.m?js$/.test(e.name) ? [d + '/' + e.name] : []);
const sources = ['client', 'server', 'shared', 'vanilla', 'games', 'tools'].flatMap(walk).filter(f => !
  /three\.min\.js|lib\/rapier/.test(f));
const run = (args, env = {}) => new Promise(done => {
  const p = spawn(process.execPath, args, {
    env: {
      ...process.env,
      ...env
    }
  });
  let out = '';
  p.stdout.on('data', d => out += d);
  p.stderr.on('data', d => out += d);
  p.on('close', code => done({ code, out }));
});
{
  const r = await run(['--experimental-vm-modules', '--no-warnings', 'tools/lib/syntax.mjs', ...sources]);
  if (r.code) bad.push(['syntax', r.out.trim()]);
  const glued = sources.flatMap(f => swallowed(fs.readFileSync(f, 'utf8')).map(([l, t]) =>
    `${f}:${l}  ${t.slice(0, 140)}`));
  if (glued.length) bad.push(['code behind a // comment never runs (a real note: write /* */)', glued.join('\n')]);
  if (fs.existsSync('tools/lib/lists.mjs')) {
    const l = await (await import('./lib/lists.mjs')).check();
    if (l.length) bad.push(['lists that do not agree', l.join('\n')]);
  }
  // a style sheet with a brace too few loses every rule after it
  {
    let depth = 0, at = 0;
    fs.readFileSync('client/style.css', 'utf8').split('\n').forEach((l, i) => {
      for (const c of l) {
        if (c === '{' && !depth++) at = i + 1;
        if (c === '}') depth--;
      }
    });
    if (depth) bad.push(['a brace is missing: every style after it is ignored', `client/style.css: the rule in line ${at} never ends`]);
  }
  // words on the windows have to be readable in every theme
  const light = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255)
    .map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)
    .reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0);
  for (const [theme, a, b, x, y] of readable()) {
    const p = light(x), q = light(y), contrast = (Math.max(p, q) + .05) / (Math.min(p, q) + .05);
    if (contrast < 4.5) bad.push(['a theme one cannot read well (contrast under 4.5)', `client/ui/themes.js ${theme}: ${a} on ${b} ${contrast.toFixed(1)}`]);
  }
  console.log(
    `${bad.length ? 'FAIL' : 'ok  '} ${sources.length} files: syntax, swallowed code, lists (${secs(t0)} s)`);
}

// ---- 2. which tests
const tests = fs.readdirSync('tools/tests').filter(f => f.endsWith('.test.mjs')).map(f => f.slice(0, -9)),
  noteOf = t => path.join(CACHE, t + '.json'),
  notes = new Map(tests.map(t => {
    try {
      return [t, JSON.parse(fs.readFileSync(noteOf(t), 'utf8'))];
    } catch {
      return [t, null];
    }
  }));
for (const n of names)
  if (!tests.some(t => t.includes(n))) {
    console.log(`no test called ${n}. There are: ${tests.join(' ')}`);
    process.exit(1);
  }
const why = t => names.length ? names.some(n => tests.includes(n) ? t === n : t.includes(n)) && 'asked for' : O
  .all || O.seeds > 1 ? 'all' : !notes.get(t)?.files ? 'never passed here' : concerned(notes.get(t).files);
const todo = tests.map(t => [t, why(t)]).filter(([t, w]) => w && !(O.quick && !names.length && t === 'stress')),
  cost = t => notes.get(t)?.secs ?? 20,
  skipped = tests.length - todo.length;
if (O.list) {
  for (const [t, w] of todo) console.log(`${t.padEnd(14)} ${w}`);
  console.log(`${todo.length} of ${tests.length} would run`);
  process.exit(0);
}

// ---- 3. run them, the longest first
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'vctest-'));
let n = 0;
async function once(t, seed, note) {
  const id = n++,
    reads = path.join(TMP, 'r' + id),
    t1 = Date.now(),
    r = await run(['--import', './tools/tests/seed.mjs', `tools/tests/${t}.test.mjs`], {
      VC_SEED: String(seed),
      VC_QUICK: O.quick ? '1' : '',
      ...(note ? { VC_READS: reads } : {})
    });
  r.secs = Number(secs(t1));
  r.fails = r.out.split('\n').filter(l => /^FAIL/.test(l));
  r.checks = r.out.split('\n').filter(l => /^ok /.test(l)).length;
  if (note && !r.code) {
    r.files = remember(reads);
    fs.writeFileSync(noteOf(t), JSON.stringify({ secs: r.secs, files: r.files }));
  }
  fs.rmSync(reads, { force: true });
  return r;
}
const luck = [],
  tail = r => r.fails.length ? r.fails.join('\n') : r.out.trim().split('\n').slice(-12).join('\n');
async function one(t) {
  const list = O.seeds > 1 ? Array.from({ length: O.seeds }, (_, i) => i + 1) : [O.seed],
    got = [];
  for (const s of list) got.push([s, await once(t, s, O.seeds === 1 && O.seed === 1 && !O.quick)]);
  const wrong = got.filter(([, r]) => r.code);
  let text =
  `${t.padEnd(14)} ${got[0][1].checks} checks, ${got.reduce((a, [, r]) => a + r.secs, 0).toFixed(1)} s`;
  if (O.v)
    for (const [, r] of got) console.log(r.out.trimEnd());
  if (!wrong.length) {
    console.log('ok   ' + text);
    return;
  }
  if (O.seeds > 1) {
    console.log(`FAIL ${text}: with ${wrong.length} of ${O.seeds} dice`);
    (wrong.length > 1 ? bad : luck).push([`${t}, dice ${wrong.map(w => w[0]).join(' ')}`, tail(wrong[0][1])]);
    return;
  }
  console.log(`FAIL ${text}`);
  again.push([t, wrong[0][1]]);
}
const again = [],
  crowd = todo.map(q => q[0]).filter(t => !ALONE.has(t)).sort((a, b) => cost(b) - cost(a)),
  alone = todo.map(q => q[0]).filter(t => ALONE.has(t));
await Promise.all(Array.from({
  length: Math.max(1, O.jobs)
}, async () => {
  while (crowd.length) await one(crowd.shift());
}));
for (const t of alone) await one(t);
// a failure gets a second look, alone on the machine and with other dice: always wrong, or only sometimes?
for (const [t, r] of again) {
  const s = [];
  for (const seed of [O.seed, 2, 3]) s.push(!(await once(t, seed, false)).code);
  const good = s.filter(Boolean).length;
  (good >= 2 ? luck : bad).push([
    `${t}${good ? ` (${s[0] ? 'passes when run alone again' : 'fails with these dice, passes with others'})` : ''}`,
    tail(r)
  ]);
}
fs.rmSync(TMP, { recursive: true, force: true });

// ---- 4. all failures together
for (const [t, x] of luck) console.log(`\nSOMETIMES ${t}\n${x}`);
for (const [t, x] of bad) console.log(`\nFAILED ${t}\n${x}`);
console.log(
  `\n${bad.length ? `${bad.length} FAILED` : 'all passed'}${luck.length ? `, ${luck.length} only sometimes` : ''}: ${todo.length} tests${skipped ? ` (${skipped} not concerned by any change)` : ''}, ${secs(t0)} s`
  );
process.exit(bad.length ? 1 : 0);
