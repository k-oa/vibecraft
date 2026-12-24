#!/usr/bin/env node
// Finishing a version.
//   node tools/release.mjs 0.49.0        sets the version (also in the manifest, and the next versionCode), runs every check and the network test, builds the APK and
//                                        packs it with the source into --out (default: /mnt/user-data/outputs when it is there, else dist/)
//        --no-tests                      only version, build and pack        --quick   only the tests the changes concern
//   node tools/release.mjs merge 'Title' [text.md]    pushes this branch, opens a pull request into main and merges it. Everything has to be committed, main has to
//                                        be in this branch already, and the version has to be new. Only when the owner of the game asked for it.
// Nothing is committed here: say yourself what changed.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)); process.chdir(ROOT);
const argv = process.argv.slice(2), flag = n => argv.includes('--' + n), opt = (n, d) => { const i = argv.indexOf('--' + n); return i < 0 ? d : argv[i + 1]; }, out = opt('out', fs.existsSync('/mnt/user-data/outputs') ? '/mnt/user-data/outputs' : 'dist');
const git = (...a) => execFileSync('git', a, { maxBuffer: 1 << 26 }).toString().trim(), stop = t => { console.error('stopped: ' + t); process.exit(1); }, step = t => console.log('\n== ' + t), run = (c, a) => { if (spawnSync(c, a, { stdio: 'inherit' }).status) stop(`${c} ${a.join(' ')}`); };
const VJ = 'shared/version.js', MF = 'platform/android/AndroidManifest.xml', version = () => fs.readFileSync(VJ, 'utf8').match(/VERSION = '([^']+)'/)[1], num = v => v.split('.').reduce((a, b) => a * 1000 + +b, 0);
/** local art and signing keys: never in the source that is handed out */
const PRIVATE = /placeholder_ans|debug\.jks|\.keystore$|\.env/;

if (argv[0] === 'merge') {
  const [, title, body] = argv, branch = git('branch', '--show-current'); if (!title) stop("say what it is: merge 'Title' [text.md]"); if (branch === 'main') stop('this is main; make a branch first');
  if (git('status', '--porcelain')) stop('not everything is committed'); git('fetch', '-q', 'origin'); const behind = +git('rev-list', '--count', 'HEAD..origin/main'); if (behind) stop(`main has ${behind} commits that are not in ${branch}: git merge origin/main, test again`);
  const theirs = git('show', 'origin/main:' + VJ).match(/VERSION = '([^']+)'/)[1]; if (num(version()) <= num(theirs)) stop(`main is already at ${theirs}, this is ${version()}`);
  const repo = git('remote', 'get-url', 'origin').replace(/\.git$/, '').split(/[/:]/).slice(-2).join('/'), gh = (...a) => execFileSync('gh', ['api', ...a]).toString().trim(), text = body ? fs.existsSync(body) ? fs.readFileSync(body, 'utf8') : body : git('log', '--format=%s%n%n%b', 'origin/main..HEAD');
  step(`push ${branch}`); run('git', ['push', '-q', '-u', 'origin', branch]); const n = gh(`repos/${repo}/pulls`, '-f', `title=${title}`, '-f', `head=${branch}`, '-f', 'base=main', '-f', `body=${text}`, '--jq', '.number'); console.log(`pull request #${n}`);
  for (let i = 0; i < 20 && gh(`repos/${repo}/pulls/${n}`, '--jq', '.mergeable') !== 'true'; i++) await new Promise(f => setTimeout(f, 1500));
  console.log(gh('-X', 'PUT', `repos/${repo}/pulls/${n}/merge`, '-f', 'merge_method=merge', '--jq', '.message')); git('fetch', '-q', 'origin'); console.log('main: ' + git('log', '-1', '--oneline', 'origin/main')); process.exit(0);
}

const to = argv.find(a => /^\d+\.\d+\.\d+$/.test(a)); if (!to) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 8).map(l => l.slice(3)).join('\n')); process.exit(to ? 0 : 2); }
{ // versionCode: one more than main's or the one here, whichever is higher; the same number twice cannot be installed over each other
  const code = s => +s.match(/versionCode="(\d+)"/)[1], mf = fs.readFileSync(MF, 'utf8'); let main = 0, theirs = '0.0.0'; try { main = code(git('show', 'origin/main:' + MF)); theirs = git('show', 'origin/main:' + VJ).match(/VERSION = '([^']+)'/)[1]; } catch { /* no remote */ }
  if (num(to) < num(version())) stop(`${to} is older than ${version()}`); if (num(to) <= num(theirs)) stop(`main is already at ${theirs}`); const c = to === version() && code(mf) > main ? code(mf) : Math.max(main, code(mf)) + 1;
  fs.writeFileSync(VJ, fs.readFileSync(VJ, 'utf8').replace(/VERSION = '[^']+'/, `VERSION = '${to}'`)); fs.writeFileSync(MF, mf.replace(/versionCode="\d+"/, `versionCode="${c}"`).replace(/versionName="[^"]+"/, `versionName="${to}"`)); step(`version ${to} (versionCode ${c})`);
}
if (!flag('no-tests')) {
  step('checks'); if (flag('quick')) run('node', ['tools/test.mjs']); else run('sh', ['tools/check.sh']);
  step('two players on one Wi-Fi'); const web = spawn('python3', ['-m', 'http.server', '8123'], { stdio: 'ignore' }); await new Promise(f => setTimeout(f, 1200));
  let ok = false; for (let i = 0; i < 2 && !ok; i++) { const r = spawnSync('node', ['tools/tests/browser/lan.mjs'], { encoding: 'utf8', timeout: 240000 }); ok = r.status === 0; const bad = (r.stdout || '').split('\n').filter(l => /^FAIL/.test(l)); console.log(ok ? `all passed${i ? ' the second time' : ''}` : bad.join('\n') || (r.stderr || 'no answer').slice(0, 600)); } web.kill(); if (!ok) stop('the network test');
}
step('build'); run('sh', ['build.sh']);
step('pack'); fs.mkdirSync(out, { recursive: true }); fs.copyFileSync('VibeCraft.apk', path.join(out, 'VibeCraft.apk'));
{ const files = [...new Set([...git('ls-files').split('\n'), ...git('ls-files', '-o', '--exclude-standard').split('\n')])].filter(f => f && !PRIVATE.test(f) && fs.existsSync(f)).sort(), zip = path.resolve(out, 'vibecraft-source.zip'); fs.rmSync(zip, { force: true }); const r = spawnSync('zip', ['-q', zip, '-@'], { input: files.join('\n') }); if (r.status) stop('zip: ' + r.stderr); }
for (const f of ['VibeCraft.apk', 'vibecraft-source.zip']) console.log(`${path.join(out, f)}  ${(fs.statSync(path.join(out, f)).size / 1048576).toFixed(1)} MB`);
