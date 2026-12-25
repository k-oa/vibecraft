// One rule for all harm (game/harm): what hurts one hurts everybody the table has a line for, dodging and whirling save from every blow, and armour, blasts and falls are only numbers.
import { check, arena } from './kit.mjs';
const { ok, end } = check('harm'), { get, c, s, p, a, X, Y, Z, ticks, floor, reg, id, world, cl, status } = await arena(), harm = get('system:harm'), crit = get('system:critters'), sv = get('system:survival'), E = get('events'), matter = get('system:matter');
floor(); sv.on = true; const K = harm.kinds, heal = () => { Object.assign(s.v, { hp: 10, out: 0, exp: 0, burnT: 0 }); status.clear(s.e, 'safe'); s.dodgeT = 0; s.whirl = 0; }, stand = (x = 0, z = 0) => { Object.assign(p, { x: X + x + .5, y: Y, z: Z + z + .5 }); heal(); }, lost = f => { heal(); f(); const n = 10 - s.v.hp; heal(); return n; };
const put = (name, x, z) => { const e = crit.add(name, X + x + .5, Y, Z + z + .5), m = crit.all.get(e); m.own = true; return e; }, hp = e => crit.all.get(e)?.hp ?? 0, clear = () => { for (const e of [...crit.all.keys()]) get('entities').remove(e); };
stand();

// ---- the table
for (const [k, d] of Object.entries(K)) ok(d.cause >= 1 && d.cause <= 10 && d.says, `${k}: a cause and words for it`);
{ let said = ''; try { harm.hurt(s.e, 1, { kind: 'tickling' }); } catch (e) { said = e.message; } ok(said.includes('tickling'), 'an unknown kind is an error, not silence'); }
ok(harm.hurt(999999, 5) === 0, 'what belongs to no group cannot be hurt');

// ---- one way in: an animal and a player
{ const e = put('sheep', 3, 0), h = hp(e); ok(harm.hurt(e, 3, { from: p, kb: 4 }) === 3 && hp(e) === h - 3, 'a sheep loses what it is dealt'); ok(lost(() => harm.hurt(s.e, 3)) === 3, 'a player too'); clear(); }

// ---- a strike at a player: dodged, missed, hit
{ const e = put('sheep', 1, 0), perfect = []; E.on('perfectDodge', (_, w) => perfect.push(w)); const strike = who => harm.attack(who, s, { n: 2, push: [3, 2, 0], under: { silk: 2 } });
  ok(lost(() => ok(strike(e) === 'hit' && status.left(s.e, 'silk') === 2, 'nothing helps: hit, and the silk holds')) === 2, 'and it costs what it says'); status.clear(s.e, 'silk');
  ok(lost(() => { s.dodgeT = .2; ok(strike(e) === 'dodged' && perfect.length === 1 && perfect[0] === e, 'dodged: whoever struck is dazed'); ok(strike(null) === 'dodged' && perfect.length === 1, 'an arrow has nobody to daze'); }) === 0, 'a dodge costs nothing');
  ok(lost(() => { s.whirl = 1; ok(strike(e) === 'missed', 'a whirling sword lets nothing through'); }) === 0, 'neither does whirling'); ok(lost(() => { status.apply(s.e, 'safe', { secs: 5 }); ok(strike(e) === 'missed', 'who has just woken up is left alone'); status.clear(s.e, 'safe'); }) === 0, 'and it costs nothing'); clear(); }

// ---- places: the same blast for everybody, by the numbers
{ const boom = () => E.emit('explosion', p.x + 2, Y + .5, p.z, 4), near = put('sheep', 3, 1), far = put('sheep', 9, 0), h = [hp(near), hp(far)];
  ok(lost(boom) === 0, 'an explosion does not hurt a player (harm.json blast.player 0)'); ok(hp(near) < h[0] && hp(far) === h[1], 'but the sheep beside it'); clear();
  K.blast.player.most = 12; const close = lost(boom), away = lost(() => E.emit('explosion', p.x + 6, Y + .5, p.z, 4)), out = lost(() => E.emit('explosion', p.x + 8, Y + .5, p.z, 4)); K.blast.player.most = 0; ok(close > away && away > 0 && out === 0, `with a number there it does: ${close.toFixed(1)} half hearts from 2 blocks, ${away.toFixed(1)} from 6, none from 8`); }

// ---- falls
{ const e = put('sheep', 3, 0), h = hp(e); harm.fell(e, 12); ok(hp(e) === h, 'a short fall costs a sheep nothing'); harm.fell(e, 16); ok(Math.abs(h - 7 - hp(e)) < 1e-9 || hp(e) <= 0, 'a long one does'); clear();
  const drop = (v, block = 'stone') => lost(() => { world.set(X, Y - 1, Z, id(block)); const u = c.vel.get(s.e); a.ground = false; Object.assign(u, { x: 0, y: -v, z: 0 }); sv.update(.05); u.y = 0; a.ground = true; sv.update(.05); world.set(X, Y - 1, Z, id('stone')); });
  stand(); ok(drop(25) === 0, 'a fall does not hurt a player (harm.json fall.player 0)'); K.fall.player.each = .5; ok(drop(12) === 0 && drop(25) === 7, 'with a number there it does'); const soft = [...reg.defs].find(d => d && reg.bounce[d.id] > 0); if (soft) ok(drop(25, soft.name) === 0, `not onto ${soft.name}`); K.fall.player.each = 0; }

// ---- armour is a property of the material: no code
{ const props = matter.props(s.e), was = props.resists; matter.wears(e => e === s.e && s.mail ? [{ resists: { blow: .5, fire: 1 } }] : null);
  s.mail = true; ok(lost(() => harm.hurt(s.e, 4)) === 2, 'mail takes half of a blow'); ok(lost(() => harm.hurt(s.e, 4, { kind: 'fire' })) === 0, 'and all of the fire'); ok(lost(() => harm.hurt(s.e, 4, { kind: 'bolt' })) === 4, 'but nothing of a lightning bolt'); s.mail = false; ok(props.resists === was, 'and leaves no trace'); }

// ---- the last harm decides how one falls
{ stand(); const n = cl.of('faint').length; harm.hurt(s.e, 10, { kind: 'bolt' }); ticks(1); ok(cl.of('faint').length === n + 1 && cl.of('faint').at(-1).kind === K.bolt.cause, 'lightning is its own way to fall'); }
{ clear(); stand(); const G = get('system:goblins'), e = crit.add('goblin', X + 4, Y, Z); ticks(3); const g = G.all.get(e); g.mode = 'fight'; g.target = s; harm.hurt(s.e, 10, { kind: 'arrow' }); ok(g.mode === 'idle' && g.notice === 12, 'and goblins cheer when somebody is knocked out, by whatever blow'); clear(); }
end();
