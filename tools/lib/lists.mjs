// Lists that have to agree with each other, checked by tools/test.mjs before any test runs. Each problem says what to do about it.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const ROOT = new URL('../../', import.meta.url), read = f => fs.readFileSync(new URL(f, ROOT), 'utf8'), json = n => JSON.parse(read(`shared/resources/${n}.json`)), dirs = d => fs.readdirSync(new URL(d, ROOT), { withFileTypes: true });

export async function check() {
  const bad = [], say = t => bad.push(t);
  // versions
  const v = read('shared/version.js').match(/VERSION = '([^']+)'/)?.[1], m = read('platform/android/AndroidManifest.xml').match(/versionName="([^"]+)"/)?.[1]; if (v !== m) say(`version: shared/version.js says ${v}, AndroidManifest.xml says ${m} (node tools/release.mjs sets both)`);
  // modules
  const { MODULES } = await import('../../vanilla/modules.js'), folders = dirs('vanilla/').filter(d => d.isDirectory()).map(d => d.name);
  for (const f of folders) { if (!fs.existsSync(new URL(`vanilla/${f}/module.js`, ROOT))) say(`vanilla/${f} has no module.js`); else if (!MODULES.includes(f)) say(`vanilla/${f} is not in vanilla/modules.js: it does nothing`); }
  for (const n of MODULES) if (!folders.includes(n)) say(`vanilla/modules.js names ${n}, but there is no vanilla/${n}`);
  // messages: nobody listens to or sends what is not declared
  const { loadModules } = await import('../../vanilla/modules.js'), { manifests } = await loadModules(null), { CORE_MESSAGES } = await import('../../shared/net/Schema.js').then(q => q, () => ({})), known = new Set([...Object.keys(CORE_MESSAGES || {}), 'hello', 'welcome', 'kick', ...manifests.flatMap(q => Object.keys(q.messages || {}))]);
  for (const n of folders) for (const side of ['server', 'client']) { const f = `vanilla/${n}/${side}.js`; if (!fs.existsSync(new URL(f, ROOT))) continue; read(f).split('\n').forEach((l, i) => { for (const q of l.matchAll(/\b(?:net\.(?:on|send)|sessions\.(?:on|broadcast))\('(\w+)'/g)) if (!known.has(q[1]) && !/^(join|leave)$/.test(q[1])) say(`${f}:${i + 1} uses the message ${q[1]}, which no module.js declares`); }); }
  // blocks: names, ids, shapes, tiles, what they point at
  const B = json('blocks'), { SHAPES } = await import('../../shared/world/shapes/index.js'), { materials } = json('materials'), tiles = new Set(B.tiles), names = new Set(), ids = new Set();
  for (const b of B.blocks) {
    if (names.has(b.name)) say(`blocks.json: two blocks called ${b.name}`); names.add(b.name); if (ids.has(b.id)) say(`blocks.json: two blocks with id ${b.id}`); ids.add(b.id);
    if (b.shape && !SHAPES[b.shape]) say(`blocks.json: ${b.name} has the shape ${b.shape}; there is no shared/world/shapes/${b.shape}.js in shapes/index.js`);
    if (b.material && materials && !materials[b.material]) say(`blocks.json: ${b.name} is made of ${b.material}, which materials.json does not know`);
    for (const t of Object.values(b.textures || {})) if (!tiles.has(t)) say(`blocks.json: ${b.name} uses the tile ${t}, which is not in "tiles"`);
  }
  for (const b of B.blocks) if (b.fullBlock && !names.has(b.fullBlock)) say(`blocks.json: ${b.name} becomes ${b.fullBlock}, which does not exist`);
  for (const f of dirs('shared/world/shapes/').map(d => d.name)) if (!/^(index|common)\.js$/.test(f) && !SHAPES[f.replace('.js', '')]) say(`shared/world/shapes/${f} is not in shapes/index.js`);
  // creatures, things: twice the same name
  for (const [f, l] of [['critters', json('critters').kinds], ['items', json('items').items || []]]) { const s = new Set(); for (const q of l) { if (s.has(q.name)) say(`${f}.json: two called ${q.name}`); s.add(q.name); } }
  // docs that name files which are gone (a short name like client/model.js inside a chapter about a module is fine; vanilla/wet and vanilla/mud are examples)
  const every = d => dirs(d).flatMap(e => e.isDirectory() ? every(d + e.name + '/') : [d + e.name]), all = ['shared/', 'server/', 'client/', 'vanilla/', 'tools/'].flatMap(every);
  for (const d of ['CLAUDE.md', 'ARCHITECTURE.md', 'docs/ENGINE.md', 'README.md', 'docs/MODULES.md', 'docs/CHEMISTRY.md']) for (const q of new Set(read(d).match(/\b(?:shared|server|client|vanilla|tools)\/[\w/.-]+\.(?:js|mjs|json|sh|py)\b/g) || [])) if (!/^vanilla\/(wet|mud)\//.test(q) && !all.some(f => f === q || f.endsWith('/' + q))) say(`${d} names ${q}, which does not exist`);
  // one rule for everybody (docs/RULES.md): nobody decides for himself what the shared systems decide. what, where it belongs, what to use instead
  const BYPASS = [
    [/dodgeT/, /^vanilla\/(harm|combat)\//, 'who dodges: harm.attack or harm.evades'], [/\.hp -= /, /^vanilla\/(critters|survival|mimes)\/server/, 'harm.hurt'], [/'correct', \{ set: false/, /^vanilla\/player\//, 'push.push'],
    [/time\.t \/ time\.cycle; return u/, /^vanilla\/time\//, 'time.night(from)'], [/=> a \+ Math\.random\(\) \* \(b - a\)/, /client|deaths|critters\/minds|avatar|clips/, 'rnd from vanilla/critters/minds.js'], [/\w+_fx'/, /^$/, 'effects.play or effects.at (effects.json)'],
    [/\.(stun|charmed|proof|lulled|grace)\b *([-+|]?=[^=]|>|<)/, /client|deaths|shared\/physics/, 'status.apply (vanilla/status)'], [/goblinFoe|\.trust\b(?!\s*\?\?)|\.person\b/, /^vanilla\/relations\/|\/client/, 'like, turn, of (vanilla/relations)'], [/terrain\.landmark\(/, /^shared|^vanilla\/(spawner|debug|ambience)\//, 'homes in spawn.json (vanilla/spawner)'], [/makeWalker\(\{/, /critters\/(minds|path)/, 'minds.legs'], [/\[\[1, 0, 0\], \[-1, 0, 0\], \[0, 1, 0\], \[0, -1, 0\], \[0, 0, 1\], \[0, 0, -1\]\]/, /^shared\/world\/coords/, 'DIRS from shared/world/coords.js'],
  ];
  for (const f of ['vanilla/', 'shared/'].flatMap(every).filter(f => f.endsWith('.js'))) read(f).split('\n').forEach((l, i) => { const t = l.replace(/^\s*(\/\/|\*).*/, ''); for (const [what, home, instead] of BYPASS) if (what.test(t) && !home.test(f)) say(`${f}:${i + 1} goes round a shared system. Use ${instead}`); });
  return bad;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { const l = await check(); console.log(l.join('\n') || 'all lists agree'); process.exit(l.length ? 1 : 0); }
