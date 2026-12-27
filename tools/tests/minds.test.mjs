// What all creatures with a mind of their own share (vanilla/critters/minds.js): who may decide for them, how they find somebody, how they get about.
import { check, arena } from './kit.mjs';
const { ok, end } = check('minds'), { get, c: components, s: session, p: playerPosition, X, Y, Z, ticks, floor, put, ents: entities, status } = await arena(), minds = get('system:minds'), crit = get('system:critters'), fire = get('system:fire'), time =
  get('system:time');
floor();
Object.assign(playerPosition, { x: X + 10, y: Y, z: Z + 10 });
const ST = (await import('../../vanilla/critters/states.js')).ST,
  { GOBLIN } = await import('../../vanilla/critters/path.js');
const body = (x, z, name = 'sheep') => {
    const e = crit.add(name, X + x + .5, Y, Z + z + .5),
      m = crit.all.get(e);
    m.own = m.sure = true;
    return { e, m, side: 1 };
  },
  at = g => components.pos.get(g.e),
  clear = () => {
    for (const e of [...crit.all.keys()]) entities.remove(e);
  };

// ---- who decides
{
  const g = body(0, 0),
    log = [],
    tick = (more = {}) => {
      log.length = 0;
      minds.run(new Map([
        [g.e, g]
      ]), .05, {
        before: () => {
          log.push('before');
        },
        led: () => log.push('led'),
        stunned: () => log.push('stunned'),
        burning: () => {
          log.push('burning');
        },
        think: () => log.push('think'),
        ...more
      });
      return log.join(' ');
    };
  ok(tick() === 'before think', 'a free one thinks');
  status.apply(g.e, 'charmed');
  ok(tick() === 'before led', 'who is led does not');
  status.clear(g.e, 'charmed');
  status.apply(g.e, 'stunned');
  ok(tick() === 'before stunned', 'who is stunned does not');
  ok(tick({ stunned: false }) === 'before think', 'unless it is too big for that');
  status.clear(g.e, 'stunned');
  fire.igniteBody(g.e);
  if (fire.burns(g.e)) {
    ok(tick() === 'before burning' && g.m.sp === g.m.k.run, 'who burns runs about');
    ok(tick({ burning: () => false }) === 'before think', 'or keeps its head');
  }
  fire.putOut(g.e);
  ok(tick({ before: () => true }) === '', 'busy with something: nothing more today');
  g.m.dead = 1;
  ok(tick() === '', 'the dead do nothing');
  clear();
}

// ---- senses
ok(minds.nearest(at({ e: session.e }), 5)?.s === session && minds.nearest({ x: X - 10, y: Y, z: Z - 10 }, 5) === null && minds.nearest(playerPosition, 5, () => false) === null, 'the nearest player within reach, if he will do');
{
  const t = time.cycle;
  get('commands').run(session, 'cycle 1200');
  get('commands').run(session, 'time 00:00');
  ok(time.night() && time.night(.45), 'midnight is night for everybody');
  get('commands').run(session, 'time 19:20');
  ok(time.night(.29) && !time.night(.32), 'at dusk only for some');
  get('commands').run(session, 'time 12:00');
  ok(!time.night(), 'noon is not');
  get('commands').run(session, 'cycle ' + t);
}

// ---- legs
{
  const legs = minds.legs(GOBLIN),
    walk = (g, t, secs) => {
      let r = 'on',
        n = 0;
      for (; n < secs * 20 && r === 'on'; n++) {
        minds.update();
        r = legs.go(g, at(g), t, 3, .05);
        if (r === 'on') components.critter.get(g.e).state = ST.move;
        ticks(1);
      }
      return [r, n / 20];
    };
  let g = body(-5, 0);
  ok(walk(g, { x: X + 5, y: Y, z: Z }, 9)[0] === 'there', 'straight on');
  clear();
  for (let z = -5; z <= 5; z++)
    for (let y = 0; y < 3; y++) put(0, y, z, 'stone');
  g = body(-4, 0);
  {
    const [r, t] = walk(g, { x: X + 4, y: Y, z: Z + .5 }, 14);
    ok(r === 'there' && t > 4, `round a wall (${t} s)`);
  }
  clear();
  for (let i = -2; i <= 2; i++)
    for (let j = -2; j <= 2; j++)
      if (Math.max(Math.abs(i), Math.abs(j)) === 2)
        for (let y = 0; y < 4; y++) put(8 + i, y, j, 'stone');
  g = body(4, 0);
  {
    const [r, t] = walk(g, { x: X + 8.5, y: Y, z: Z + .5 }, 12);
    ok(r === 'no' && t < 10, `no way into a closed room: it says so (${t} s)`);
  }
  clear();
}
ok([...crit.all.values()].length === 0 && [...get('ecs').c.critter.keys()].length === 0, 'nobody left behind');
end();
