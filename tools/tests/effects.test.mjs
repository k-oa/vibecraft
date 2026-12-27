// The table of moments (shared/resources/effects.json, vanilla/effects): every name that is used exists, everything it asks for exists, and it reaches everybody.
import fs from 'node:fs';
import path from 'node:path';
import { check, arena } from './kit.mjs';
const { ok, end } = check('effects'), { get, cl: client, s: session, p: playerPosition, X, Y, Z, ticks, floor, res: resources } = await arena(), fx = get('system:effects'), T = resources.effects;
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(d + '/' + e.name) : /\.js$/.test(e.name) ? [d + '/' + e.name] : []),
  code = walk('vanilla').filter(f => !f.startsWith('vanilla/effects/')).map(f => [f, fs.readFileSync(f, 'utf8')]);
ok(fx.names.length > 30 && fx.names.length < 256, `${fx.names.length} moments have a name`);

// ---- names in the code
const used = new Map(),
  add = (n, f) => used.set(n, [...(used.get(n) || []), path.dirname(f)]);
for (const [f, t] of code) {
  for (const m of t.matchAll(/(?:effects|moments)\.(?:play|at|show|on|tint|place)\(([^)]*?)[,)]/g))
    for (const q of m[1].matchAll(/'([a-z.]+)'/g)) add(q[1], f);
  if (/fx = \(name, p, id\) => effects/.test(t))
    for (const m of t.matchAll(/(?<![\w.'])fx\('([a-z.]+)'/g)) add(m[1], f);
  for (const m of t.matchAll(/for \(const n of \[([^\]]*)\]\) effects\.place/g))
    for (const q of m[1].matchAll(/'([a-z.]+)'/g)) add(q[1], f);
}
const lost = [...used].filter(([n]) => !fx.names.includes(n));
ok(!lost.length, `every name in the code is in the table ${lost.map(([n, f]) => n + ' (' + f + ')').join(', ')}`);
const idle = fx.names.filter(n => !used.has(n));
ok(!idle.length, `and every entry is used ${idle.join(', ')}`);

// ---- what the entries ask for
const sound = fs.readFileSync('client/audio/Sound.js', 'utf8'),
  KEYS = {
    sound: ['play', 'vol', 'pitch', 'gap', 'far', 'after', 'up', 'ahead', 'mat', 'verb', 'f'],
    burst: 0,
    one: 0,
    ring: 0,
    mark: 0,
    body: 0,
    cry: 0,
    mine: 0,
    seen: 0,
    quake: 0,
    shake: 0,
    flash: 0,
    crack: 0,
    like: 0
  },
  PART = ['n', 'up', 'ahead', 'wide', 'spread', 'r', 'out', 'vx', 'vy', 'vz', 'color', 'size', 'size2', 'life', 'g',
    'drag', 'a', 'wind', 'sway', 'kind', 'spin', 'floor', 'bounce', 'fade', 'lit', 'rot', 'yaw'
  ],
  wrong = [];
for (const n of fx.names) {
  const E = T[n];
  if (E.like && !T[E.like]) wrong.push(`${n}: like ${E.like}`);
  for (const k in E)
    if (!(k in KEYS)) wrong.push(`${n}: ${k}`);
  for (const q of E.sound || []) {
    if (!new RegExp(`name === '${q.play}'|\\b${q.play}:|'${q.play}'`).test(sound)) wrong.push(
      `${n}: no sound ${q.play}`);
    for (const k in q)
      if (!KEYS.sound.includes(k)) wrong.push(`${n}: sound ${k}`);
  }
  for (const l of ['burst', 'one', 'ring', 'mark'])
    for (const o of E[l] || [])
      for (const k in o)
        if (!PART.includes(k)) wrong.push(`${n}: ${l} ${k}`);
  for (const l of ['burst', 'one', 'ring', 'mark'])
    for (const o of E[l] || [])
      for (const col of [o.color ?? []].flat())
        if (col !== 'tint' && !/^[0-9a-f]{6}$/.test(col)) wrong.push(`${n}: color ${col}`);
}
ok(!wrong.length, `all entries are whole ${wrong.join('; ')}`);

// ---- telling
{
  floor();
  fx.play('hearts', session.e);
  fx.at('balloon.pop', { x: X, y: Y, z: Z }, { v: 3 });
  const a = client.fx('hearts').at(-1),
    b = client.fx('balloon.pop').at(-1);
  ok(a.id === session.e && b.x === X && b.v === 3 && b.id === 0, 'a client is told what happens to whom, or where');
  let said = '';
  try {
    fx.play('fanfare', session.e);
  } catch (e) {
    said = e.message;
  }
  ok(said.includes('fanfare'), 'an unknown name is an error, not silence');
}

{
  const crit = get('system:critters'),
    e = crit.add('sheep', X + 2, Y, Z),
    n = client.fx('hurt').length;
  get('system:harm').hurt(e, 1);
  ok(client.fx('hurt').length === n + 1 && client.fx('hurt').at(-1).id === e, 'who is hurt is seen to be');
  void playerPosition;
  ticks(1);
}
end();
