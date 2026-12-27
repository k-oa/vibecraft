// Status (vanilla/status): what somebody is under for a while, the same for players and creatures; and that anything may charm, not only a succubus.
import { check, arena } from './kit.mjs';
const { ok, end } = check('status'), { get, c: components, s: session, p: playerPosition, X, Y, Z, ticks, floor, ents: entities, res: resources, status } = await arena(), crit = get('system:critters'), harm = get('system:harm'), fire = get('system:fire'), sv = get(
  'system:survival'), goblins = get('system:goblins'), E = get('events');
floor();
sv.on = true;
const T = resources?.status || status.table,
  at = e => components.pos.get(e),
  stay = (x = 0, z = 0) => Object.assign(playerPosition, { x: X + x + .5, y: Y, z: Z + z + .5 }),
  run = (n, x, z) => {
    for (let i = 0; i < n; i++) {
      stay(x, z);
      ticks(1);
    }
  },
  put = (name, x, z) => {
    const e = crit.add(name, X + x + .5, Y, Z + z + .5);
    ticks(1);
    return e;
  },
  clear = () => {
    for (const e of [...crit.all.keys()]) entities.remove(e);
    for (const n of status.names) status.clear(session.e, n);
    session.v.hp = 10;
    session.v.out = 0;
  };

// ---- the table
{
  let wrong = '';
  for (const n of status.names) {
    const D = T[n];
    if (!(D.secs > 0) || !['all', 'self', 'nobody'].includes(D.tell) || (D.not || []).some(o => !T[o]) || (D.stops || []).some(w => !['think', 'anger', 'harm'].includes(w)) || (D.ends || []).some(w => !['burns',
        'shocked', 'fainted'
      ].includes(w))) wrong += n + ' ';
  }
  ok(!wrong && status.names.length <= 16, 'every line of status.json makes sense ' + wrong);
  let said = '';
  try {
    status.apply(session.e, 'tired');
  } catch (x) {
    said = x.message;
  }
  ok(/tired/.test(said), 'a name that is not in it is an error');
}

// ---- time
{
  const e = put('sheep', 3, 0),
    log = [];
  E.on('statusOff', (q, n, why) => {
    if (q === e) log.push(n + ':' + why);
  });
  status.apply(e, 'stunned', { secs: 1 });
  status.apply(e, 'stunned', { secs: .2 });
  ok(status.left(e, 'stunned') === 1, 'the longer one counts');
  ok(status.stops(e, 'think') === 'stunned', 'no will of its own');
  run(21, 9, 9);
  ok(!status.has(e, 'stunned') && log.join() === 'stunned:time', 'and it is over in time');
  status.clear(session.e, 'safe');
  status.apply(session.e, 'silk', { secs: 3 });
  status.apply(session.e, 'silk', { secs: 3 });
  ok(status.left(session.e, 'silk') === 6 && status.slow(session.e) === T.silk.slows, 'more silk holds longer');
  status.apply(session.e, 'silk', { secs: 9 });
  ok(status.left(session.e, 'silk') === T.silk.most, 'but not for ever');
  ok(components.status.get(session.e).on > 0, 'his own client hears of it');
  status.apply(e, 'soothed');
  ok(!components.status.has(e), 'what nobody can see is not sent');
  clear();
  ok(!components.status.has(session.e), 'and nothing stays');
}

// ---- charmed: by anybody. A cupid's arrow would do no more than this
for (const kind of ['goblin', 'mime', 'sheep', 'troll']) {
  const e = put(kind, -6, 0),
    d0 = Math.abs(at(e).x - X);
  run(2, 6, 0);
  status.apply(e, 'charmed', { by: session.e, secs: 3 });
  run(50, 6, 0);
  const d = at(e).x - (X - 5.5);
  ok(d > 2.5 && Math.abs(at(e).z - Z - .5) < 1,
    `a charmed ${kind} walks to the one who did it (${d.toFixed(1)} blocks)`);
  void d0;
  clear();
}

{
  const e = put('goblin', -4, 0);
  goblins.rouse?.(goblins.all.get(e), session);
  status.apply(e, 'charmed', { by: session.e, secs: 20 });
  run(5, 4, 0);
  fire.igniteBody(e);
  run(12, 4, 0);
  ok(!status.has(e, 'charmed'), 'fire wakes it up');
  clear();
}

{
  const e = put('sheep', -4, 0),
    g = put('goblin', 4, 4);
  status.apply(e, 'charmed', { by: g, secs: 20 });
  run(3, 9, 9);
  ok(status.leader(e) === g && status.captive(e), 'a goblin can do it too');
  entities.remove(g);
  run(2, 9, 9);
  ok(!status.has(e, 'charmed'), 'it ends with the one who did it');
  clear();
}

{
  const e = put('sheep', -4, 0);
  status.apply(session.e, 'charmed', { by: e });
  ok(status.has(session.e, 'charmed') && (components.status.get(session.e).by === e + 1),
    'a player is charmed the same way, and his client knows by whom');
  E.emit('fainted', session, 'blow');
  ok(!status.has(session.e, 'charmed'), 'who faints is free');
  clear();
}

// ---- safe
{
  const e = put('goblin', 2, 0);
  status.apply(e, 'safe', { secs: Infinity });
  ok(harm.hurt(e, 5, { kind: 'sword', by: session }) === 0 && !status.apply(e, 'charmed', { by: session.e }), 'who is safe is not hurt and not charmed');
  ticks(100);
  ok(status.has(e, 'safe'), 'for as long as it is said');
  status.clear(e, 'safe');
  ok(harm.hurt(e, 2, { kind: 'sword', by: session }) > 0, 'then he is');
  clear();
  status.apply(session.e, 'safe', { secs: 5 });
  ok(harm.attack(null, session, {
    n: 2,
    under: { silk: 2 }
  }) === 'missed' && !status.has(session.e, 'silk') && harm.hurt(session.e, 2) === 0, 'a player as well');
  clear();
}

// ---- soothed: nobody is an enemy
{
  const e = put('goblin', 3, 0),
    g = goblins.all.get(e);
  goblins.rouse(g, session);
  ok(g.mode === 'fight' || g.mode === 'alert', 'an angry goblin');
  status.apply(e, 'soothed');
  ok(!['fight', 'alert'].includes(g.mode), 'forgets why it was angry');
  clear();
}
// ---- healed
{
  status.apply(session.e, 'silk');
  status.apply(session.e, 'stunned');
  E.emit('healed', session);
  ok(!status.has(session.e, 'silk') && !status.has(session.e, 'stunned'), '/heal takes it all away');
}
end();
