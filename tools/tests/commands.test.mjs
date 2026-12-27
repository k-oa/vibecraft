// Commands: things (places, mobs, players) as arguments, sums, pipes (node tools/tests/commands.test.mjs).
import { testServer, fakeClient, check, pace } from './kit.mjs';
const { ok, end } = check('command'), SLOW = 9000 * pace();
const { server } = await testServer({ biomes: true }), k = server.container, get = n => k.get(n), cl = fakeClient(server), c = get('ecs').c, T = get('terrain'),
  reg = get('registry'), C = get('commands'), crit = get('system:critters'), ticks = n => {
    for (let i = 0; i < n; i++) server.tick();
  };
ticks(40);
const s = [...get('sessions')][0],
  p = c.pos.get(s.e),
  home = { x: p.x, y: p.y, z: p.z },
  run = l => C.run(s, l),
  back = () => Object.assign(p, home);
s.op = true;
get('system:survival').on = false;
const at = t => {
    const m = / at (-?\d+) (-?\d+) (-?\d+), (\d+) blocks/.exec(t);
    return m && m.slice(1).map(Number);
  },
  here = () => [p.x, p.y, p.z].map(Math.floor),
  same = (a, b) => a && b && a.every((v, i) => Math.abs(v - b[i]) <= 1);
const free = () => !get('physics').overlaps(p.x - .3, p.y + .01, p.z - .3, p.x + .3, p.y + 1.8, p.z + .3);

// ---- places
{
  const r = run('/river'),
    q = at(r.text);
  ok(r.ok && q && T.height(q[0], q[2]) >= T.SEA && same(here(), here()) && Math.abs(p.x - home.x) < 1,
    `a place says where it is and moves nobody (${r.text})`);
  for (const l of ['/tp river', '/go river', '/tp river.position', '/go (river)']) {
    back();
    const g = run(l);
    ok(g.ok && same(here(), q), l);
  }
}
for (const n of ['desert', 'goblin_camp', 'entrance', 'dark forest', 'dark_forest', 'cave', 'volcano',
    'snowy_peaks']) {
  back();
  const t = performance.now(),
    r = run('/go ' + n),
    ms = performance.now() - t;
  ok(r.ok && free() && ms < SLOW, `/go ${n}: ${r.text}, ${ms.toFixed(0)} ms`);
}

{
  let slow = 0,
    late = 0,
    what = '',
    none = [];
  const names = C.names('place').filter((_, i) => i % 9 === 4); /* some of them; all biomes: worldgen.test.mjs */
  for (const n of names) {
    back();
    const t = performance.now(),
      r = run('/' + n);
    {
      const ms = performance.now() - t;
      if (ms > slow) {
        slow = ms;
        what = n;
      }
      if (ms > 3000) late++;
    }
    if (!at(r.text)) none.push(n + ': ' + r.text);
  }
  console.log(
    `     ${names.length} places, the slowest took ${slow.toFixed(0)} ms (${what}), ${late} over 3 s, not found: ${none.join('; ') || 'none'}`
    );
  ok(none.length < names.length * .15, 'nearly all places are found');
}

{
  back();
  ok(run('/go dese').ok && !run('/dese').ok, 'part of a name will do after /go, not alone');
  ok(!run('/go nowhere').ok && /nowhere/.test(run('/go nowhere').text), 'an unknown one is named');
  back();
  ok(/plains/.test(run('/go').text) && /goblin_camp/.test(run('/tp').text), 'alone: the list');
}
// ---- numbers
{
  back();
  ok(run('/tp ~ ~10 ~').ok && Math.abs(p.y - home.y - 10) < .01, 'relative');
  back();
  ok(run('/tp 5 120 -7.5').ok && p.x === 5 && p.y === 120 && p.z === -7.5, 'x y z');
  ok(!run('/tp 1 2').ok && !run('/tp nan nan nan').ok && !run('/tp 1 9999 1').ok && !run('/tp 1 100 1 7').ok && !
    run('/tp').text.includes('undefined'), 'wrong ones are refused');
  back();
}
// ---- mobs
run('/clear');
const n = name => [...crit.all.values()].filter(m => m.k.name === name && !m.dead).length;
{
  ok(!run('/tp troll').ok && /troll/i.test(run('/tp troll').text), 'no mob, no way there: ' + run('/tp troll')
  .text);
  ok(run('/goblin').ok && n('goblin') === 1, '/goblin makes one');
  run('/goblin 3');
  ok(n('goblin') === 4, '/goblin 3');
  run('/sheep');
  run('/spawn sheep 2');
  run('/sheep 1+2');
  ok(n('sheep') === 6, 'spawn in all its ways');
  ok(!run('/goblin.kill').ok && !run('/kill(goblin)x').ok && n('goblin') === 4, 'the verb always comes first');
  ok(!run('/sheep angry').ok && n('sheep') === 6, 'a word it does not know: nothing appears');
  const l = run('/list goblin').text;
  ok(l.startsWith('4 Goblin') && l.split('\n').length === 5 && !run('/sheeps').ok && !run('/kill goblins').ok,
    'list; there is no plural');
  ok(/6 Sheep/.test(run('/mobs').text), 'all of them');
  ok(at(run('/goblin.position').text) && same(at(run('/goblins').text), at(run('/goblin_camp').text)),
    'where the nearest is; /goblins: their camp');
  Object.assign(p, { x: home.x + 30, z: home.z });
  const q = crit.all.keys().next().value;
  ok(run('/go goblin').ok && [...crit.all].some(([e, m]) => m.k.name === 'goblin' && Math.hypot(c.pos.get(e).x - p.x, c.pos.get(e).z - p.z) < 3) && free(), 'to the nearest one, beside it');
  void q;
  back();
}

{
  const far = crit.add('goblin', home.x + 40, home.y, home.z),
    r = run('/kill goblin 25');
  ok(r.ok && n('goblin') === 1 && !crit.all.get(far).dead && n('sheep') === 6, 'kill within a radius: ' + r.text);
  run('/goblin 2');
  run('/kill goblin.nearest');
  ok(n('goblin') === 2, 'only the nearest');
  run('/kill goblin');
  ok(n('goblin') === 0, 'all of a kind');
  run('/clear sheep');
  ok(n('sheep') === 0, 'clear one kind');
}

{
  ok(run('/troll frost stone').ok && n('troll') === 1, 'trolls keep their words');
  ok(run('/kill troll').ok && n('troll') === 0, 'a stone one goes too');
  ok(run('/mime two tug').ok && n('mime') === 2 && run('/kill mobs').ok && n('mime') === 0, 'mimes too');
  ok(!run('/kill').ok && !run('/kill river').ok, 'kill wants mobs');
}
// ---- other commands read positions the same way
{
  back();
  const [x, y, z] = here();
  ok(run(`/fill ~ ~5 ~ ~1 ~6 ~1 stone`).text === '8 blocks changed' && get('world').id(x, y + 5, z) === reg.id(
    'stone'), 'fill, relative');
  ok(run('/fill me me air').ok && run(`/fill ${x} ${y + 5} ${z} ${x + 1} ${y + 6} ${z + 1} air`).text ===
    '8 blocks changed', 'fill, me');
  ok(run(`/water ${x} ${y + 9} ${z} 4`).ok && run(`/water ${x} ${y + 9} ${z} ${x} ${y + 10} ${z} 8`).text ===
    '2 cells of water', 'water');
}
// ---- sums
{
  back();
  const val = l => +run(l).text,
    near = (a, b) => Math.abs(a - b) < .01;
  ok(near(val('/me.y'), p.y) && near(val('/2+3*4'), 14) && near(val('/(2 + 3) * 4 / 2'), 10) && near(val(
    '/me.y - 5'), p.y - 5) && val('/sheep.count') === 0, 'numbers, alone');
  for (const [l, d] of [
      ['me+20', [20, 20, 20]],
      ['~+20', [20, 20, 20]],
      ['me + 20', [20, 20, 20]],
      ['me+0,20,0', [0, 20, 0]],
      ['me + (3, 20, -4)', [3, 20, -4]],
      ['~3 ~+20 ~-4', [3, 20, -4]],
      ['~ ~20 ~', [0, 20, 0]],
      ['me.x+5 me.y+10*2 me.z', [5, 20, 0]],
      ['me-0,-20,0', [0, 20, 0]]
    ]) {
    back();
    const g = run('/tp ' + l);
    ok(g.ok && ['x', 'y', 'z'].every((a, i) => near(p[a], home[a] + d[i])), '/tp ' + l + (g.ok ? '' : ': ' + g.text));
  }
  back();
  const q = at(run('/river').text);
  ok(run('/tp (me+river)/2').ok && Math.abs(p.x - (home.x + q[0]) / 2) < 1, 'half way to the river');
  back();
  ok(run('/tp river+0,30,0').ok && Math.abs(p.y - q[1] - 30) < 1, 'above the river');
  back();
  ok(run('/go dark forest + 0,40,0').ok && p.x > 1000, 'names of several words');
  back();
  const [x, y, z] = here();
  run('/tp ~ ~40 ~');
  ok(run('/fill me me+3 stone').text === '64 blocks changed' && run('/fill ~ ~+3 air').text ===
    '64 blocks changed' && run('/fill me me + 1 stone').text === '8 blocks changed' && run('/fill me me+1 air')
    .ok, '/fill me me+3 and /fill ~ ~+3');
  back();
  void x;
  void y;
  void z;
  for (const l of ['/tp me+', '/tp me+goblinx', '/tp me/0', '/tp river*', '/me.q', '/kill river', '/kill goblin*2',
      '/kill goblin river', '/tp 5', '/((((', '/tp ' + '('.repeat(500), '/1/0', '/spawn sheep me', '/~'
    ]) ok(!run(l).ok && !/undefined|Maximum|Cannot/.test(run(l).text), l.slice(0, 20) + ': ' + run(l).text.slice(0,
    90));
}
// ---- lists and pipes
{
  back();
  run('/clear');
  run('/sheep 4');
  run('/goblin 3');
  run('/rabbit 2');
  ok(/^4 Sheep, 3 Goblin|^3 Goblin, 4 Sheep/.test(run('/list sheep+goblin').text) && /You/.test(run(
    '/list sheep + me').text) && !/Goblin/.test(run('/mobs - goblin').text), 'added and taken away');
  ok(run('/kill sheep+rabbit-sheep.nearest').ok && n('sheep') === 1 && n('rabbit') === 0 && n('goblin') === 3,
    'all sheep and rabbits but the nearest sheep');
  ok(run('/kill goblin me.y').ok && n('goblin') === 0, '/kill goblin me.y: the radius is a sum too');
  run('/clear');
  const pos = name => [...crit.all].filter(([, m]) => m.k.name === name && !m.dead).map(([e]) => c.pos.get(e)),
    dist = q => Math.hypot(q.x - p.x, q.z - p.z);
  run('/sheep 6');
  const g = run('/list sheep + me /go river'),
    q = at(run('/river').text);
  ok(g.ok && pos('sheep').length === 6 && Math.hypot(p.x - q[0], p.z - q[2]) < 6 && pos('sheep').every(o => dist(
    o) < 14), '/list sheep + me /go river: ' + g.text);
  const all = [p, ...pos('sheep')];
  ok(all.every((a, i) => all.every((b, j) => i === j || Math.hypot(a.x - b.x, a.z - b.z) > .5)) && pos('sheep')
    .every(o => !get('physics').overlaps(o.x - .4, o.y + .02, o.z - .4, o.x + .4, o.y + .9, o.z + .4)),
    'everyone has a place of his own');
  ticks(100);
  ok(pos('sheep').length === 6 && pos('sheep').every(o => dist(o) < 40), 'and they stay');
  back();
  run('/clear');
  run('/sheep 3');
  run('/troll');
  run('/goblin 4');
  run('/mime');
  run('/chicken 2');
  const f = run('/mobs + me /go desert');
  ok(f.ok && Math.hypot(p.x - home.x, p.z - home.z) > 200, 'everybody to the desert: ' + f.text);
  const was = c.pos.get(s.e),
    far = {
      ...was
    };
  Object.assign(p, home);
  ticks(3);
  Object.assign(p, far);
  ticks(200);
  ok(n('sheep') === 3 && n('troll') === 1 && n('goblin') >= 4 && n('mime') >= 1 && n('chicken') === 2,
    'nobody is lost on a journey of 3000 blocks, also if the player arrives late');
  back();
  run('/clear');
  ticks(40);
  run('/goblin 2');
  ok(!run('/list goblin /go desert').ok && n('goblin') === 2, 'without anybody there: ' + run(
    '/list goblin /go desert').text);
  Object.assign(p, { x: home.x + 25 });
  ok(run('/list goblin /go me').ok && pos('goblin').every(o => dist(o) < 14), '/list goblin /go me: they come');
  const m = run('/goblin 3 /go me+0,0,6');
  ok(m.ok && n('goblin') === 5, 'what a command made goes on: ' + m.text);
  ok(run('/list goblin /kill').ok && n('goblin') === 0, '/list goblin /kill');
  back();
  run('/clear');
  run('/sheep 5');
  const make = (l, sheep, moved, t) => {
    back();
    const r = run(l);
    ok(r.ok && n('sheep') === sheep && pos('sheep').filter(o => dist(o) < 12).length === moved,
      `${l}: ${t} (${r.text.split('\n')[0]})`);
  };
  make('/sheep + me /go river', 6, 1, 'a new one and I');
  make('/sheep 3 + me /go desert', 9, 3, 'three new ones and I');
  run('/clear');
  back();
  run('/sheep 5');
  make('/sheep.3 + me /go river', 5, 3, 'the three nearest and I');
  run('/clear');
  back();
  run('/sheep 5');
  make('/sheep.1 + me /go river', 5, 1, 'the nearest and I');
  run('/clear');
  back();
  run('/sheep 5');
  make('/sheep.nearest + me /go river', 5, 1, 'the same');
  run('/clear');
  back();
  run('/sheep 5');
  make('/list sheep + me /go river', 5, 5, 'all and I');
  run('/clear');
  back();
  make('/me + sheep 2 /go river', 2, 2, 'also at the end');
  make('/sheep /go me', 3, 1, 'only a new one');
  run('/clear');
  back();
  run('/rabbit 2');
  ok(/^1 Sheep, You|^You, 1 Sheep/.test(run('/sheep + me').text) && n('sheep') === 1,
    '/sheep + me: made and listed');
  ok(!/Sheep/.test(run('/mobs - sheep').text) && n('sheep') === 1, 'behind a minus none is made');
  ok(/^2 Rabbit/.test(run('/list rabbit').text) && +run('/sheep.count').text === 1 && at(run('/sheep.1.position')
    .text), 'sheep.count');
  run('/sheep 4');
  ok(run('/kill sheep.2').ok && n('sheep') === 3 && run('/list sheep.2').text.startsWith('2 Sheep'),
    '/kill sheep.2');
  for (const l of ['/sheep + me /river', '/sheep + me /foo', '/kill sheep:3', '/sheep.0.y']) ok(!run(l).ok && n(
    'sheep') === 3, l + ': ' + run(l).text);
  for (const l of ['/sheep.nearest /go river', '/river /go me', '/sheep /time 12:00', '/me /river', '/me /go /go'])
    console.log('     ' + l + ' -> ' + run(l).text.slice(0, 100));
  back();
}

{
  const b = fakeClient(server);
  ticks(2);
  const o = [...get('sessions')][1];
  if (o) {
    Object.assign(c.pos.get(o.e), { x: home.x + 9, y: home.y + 20, z: home.z });
    ok(run('/tp ' + o.name).ok && Math.abs(p.x - home.x - 9) < .1, 'to a player: ' + o.name);
    o.op = false;
    ok(!C.run(o, '/river').ok && !C.run(o, '/goblin').ok && C.run(o, '/help').ok, 'operators only');
  }
  void b;
}
ok(/goblin/.test(run('/help').text) && !run('/').ok && !run('...').ok && !run('((,').ok, 'help, nonsense');
end();
