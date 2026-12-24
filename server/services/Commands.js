// Server commands (typed in the client console; the client forwards every command it does not know itself).
// Modules register them in their server systems:
//   commands.register('tp', { usage: '/tp position', help: 'teleport', op: true, args: ['position'], run(session, [to]) { ...; return 'text'; } })
// op: only operators may run it (session.op; in single player the local player is an operator, see server.json).
// run() returns the text to print or throws an Error whose message is shown in red. Commands run on the server, so
// they behave the same in single player and multiplayer, and permissions are checked in one place.
//
// THINGS are what commands are about: places (biomes, caves, structures), kinds of mobs, players.
//   commands.thing('river', { kind: 'place', find: session => ({x, y, z, label}) })
//   commands.thing('goblin', { kind: 'mob', list: session => [{e, x, y, z, d, label}] (nearest first), spawn: (session, words) => list })
// A line is always `/verb thing...`. A thing on its own does what one mostly wants of it: a place says where it is, a mob appears, a sum shows its result.
// `args` says what a command takes, and every command reads it the same way ('?' at the end = may be left out):
//   position   x y z (~ = from where one stands), or one word: river  me  goblin (the nearest)  me+20 (20 further on every axis)  me+0,20,0  ~+20 -> {x, y, z, label?, beside?}
//   mobs       all of a kind, or `mobs` (all kinds); goblin.nearest or goblin.1; goblin.3 (the nearest three); a sum of them: sheep+goblin  mobs-goblin.1  sheep+me -> a list
//   number     20  me.y  river.x/2  sheep.count     word -> a word     thing -> a thing     rest -> the words that are left
// So everything can be calculated with (shared/expression.js): + - * / and brackets, .x .y .z .position .nearest .count. Spaces around a sign are fine; `~ -5` with a space only before it are two numbers.
// At the beginning of a line the name of a mob makes a new one: `/sheep + me` one, `/sheep 3 + me` three. Those that are there: `/sheep.1 + me`, `/sheep.3 + me`, all of them: `/list sheep + me`.
// (After a command the name says which kind: /kill sheep, /go sheep. So it does behind a minus.)
// PIPES: `/sheep + me /go river`: a slash with a space before it starts a second command, and that gets the things of the first (or what the first one made: `/goblin 3 /go river`). They go where its
// `mobs` would stand, or, if it says `subject: true`, into the third argument of run(session, args, list). run() returns a text or {text, list}.
// Without `args` a command gets its words as they are.
import { parse, tidy, typeOf } from '../../shared/expression.js';
const LOST = Symbol('not there'), AXES = ['x', 'y', 'z'], bad = t => { throw new Error(t); };

export class Commands {
  constructor() { this.map = new Map(); this.things = new Map(); this.finders = []; this.where = () => ({ x: 0, y: 0, z: 0 }); }   // where(session): `~`
  register(name, cmd) { if (this.map.has(name)) throw new Error('Two commands named ' + name); this.map.set(name, { name, op: false, ...cmd }); }
  /** a thing, or more about one that is known already (the way trolls are made: game/trolls) */
  thing(name, t) { this.things.set(name, Object.assign(this.things.get(name) || { name, label: name.replace(/_/g, ' ') }, t)); }
  /** things that come and go, like players: fn(name, session) -> thing or undefined */
  finder(fn) { this.finders.push(fn); }
  list(session) { return [...this.map.values()].filter(c => !c.op || session.op); }
  names(kind) { return [...this.things.values()].filter(t => t.kind === kind && !t.hidden).map(t => t.name); }

  /** the thing of exactly this name */
  exact(name, s) {
    const t = this.things.get(name); if (t) return t;
    for (const f of this.finders) { const o = f(name, s); if (o) return o; }
  }
  /** reads a sum from words[i...]: {t: its tree, i}. Names of several words may be written with spaces (dark forest), with `part` places also in part */
  read(words, i, s, part = false) {
    const max = Math.min(4, words.length - i), join = n => words.slice(i, i + n).join('_').toLowerCase(), some = w => w.length > 2 && !/\d/.test(w) ? [...this.things.values()].find(t => t.kind === 'place' && t.name.includes(w)) : undefined;
    for (const look of part ? [n => this.exact(n, s), n => this.exact(n, s) || some(n)] : [n => this.exact(n, s)]) for (let n = max; n > 0; n--) { const t = parse(join(n), look); if (t) return { t, i: i + n }; }
    return null;
  }

  // ---- what a sum comes to
  number(t, s, axis = null) {
    if (t.k === 'num') return t.v; if (t.k === '~') return axis ? this.where(s)[axis] : bad('~ needs x, y or z: ~.y');
    if (t.k === '.') { if (AXES.includes(t.p)) return this.position(t.a, s)[t.p]; if (t.p === 'count') return this.mobs(t.a, s).length; }
    if (t.k !== 'op') bad(`${t.t ? t.t.label : 'That'} is not a number. Its height is ${t.t ? t.t.name : 'it'}.y`);
    const a = this.number(t.a, s, axis), b = this.number(t.b, s, axis); if (t.o === '/' && !b) bad('nothing can be divided by 0'); return t.o === '+' ? a + b : t.o === '-' ? a - b : t.o === '*' ? a * b : a / b;
  }
  position(t, s) {
    if (t.k === '~') { const p = this.where(s); return { x: p.x, y: p.y, z: p.z }; } if (t.k === 'vec') return { x: this.number(t.v[0], s, 'x'), y: this.number(t.v[1], s, 'y'), z: this.number(t.v[2], s, 'z') };
    if (t.k === 'name') { if (t.t.kind !== 'mob') return t.t.find(s); return t.t.list(s)[0] || bad(`There is no ${t.t.label} around here.${t.t.spawn ? ` /${t.t.name} makes one` : ''}`); }
    if (t.k === '.') return t.p === 'nearest' ? this.mobs(t, s)[0] || bad('There is none around here') : this.position(t.a, s);
    const one = u => { return typeOf(u) !== 'num' ? this.position(u, s) : { x: this.number(u, s, 'x'), y: this.number(u, s, 'y'), z: this.number(u, s, 'z') }; }, a = one(t.a), b = one(t.b), f = (p, q) => t.o === '+' ? p + q : t.o === '-' ? p - q : t.o === '*' ? p * q : q ? p / q : bad('nothing can be divided by 0');
    return { x: f(a.x, b.x), y: f(a.y, b.y), z: f(a.z, b.z) };
  }
  /** make: a single mob is not one that is there but a new one */
  mobs(t, s, make = false) {
    if (t.k === 'made' || make && t.k === 'name' && t.t.spawn && !t.t.many) { if (!make) bad('New mobs can only be made at the beginning of a line'); return t.t.spawn(s, [String(t.n ?? 1)]).list; }
    if (t.k === 'name') { if (t.t.list) return t.t.list(s); if (t.t.kind === 'player') return [t.t.find(s)]; bad(`${t.t.label} is a place, not somebody`); }
    if (t.k === '.' && t.p === 'nearest') return this.mobs(t.a, s).slice(0, t.n ?? 1); if (t.k !== 'op' || t.o !== '+' && t.o !== '-') bad('mobs can only be added (sheep+goblin) and taken away (mobs-goblin)');
    const a = this.mobs(t.a, s, make), b = this.mobs(t.b, s, make && t.o === '+'), has = (l, q) => l.some(o => o.e === q.e); return t.o === '-' ? a.filter(q => !has(b, q)) : [...a, ...b.filter(q => !has(a, q))].sort((p, q) => p.d - q.d);
  }

  // ---- arguments
  /** one argument of a kind from words[i...]: {v, i}, or LOST */
  arg(kind, words, i, s) {
    const w = words[i]; if (kind === 'rest') return { v: words.slice(i), i: words.length }; if (w === undefined) return LOST; if (kind === 'word') return { v: w, i: i + 1 };
    if (kind === 'number') { const t = parse(w.toLowerCase(), n => this.exact(n, s)); return t && typeOf(t) === 'num' && t.k !== '~' ? { v: this.number(t, s), i: i + 1 } : LOST; }
    if (kind === 'position') {   // three numbers in a row are x y z, else it is one word
      const three = [0, 1, 2].map(k => words[i + k] && parse(words[i + k].toLowerCase(), n => this.exact(n, s))); if (three.every(t => t && typeOf(t) === 'num')) return { v: { x: this.number(three[0], s, 'x'), y: this.number(three[1], s, 'y'), z: this.number(three[2], s, 'z') }, i: i + 3 };
      const r = this.read(words, i, s, true); if (!r) return LOST; if (typeOf(r.t) === 'num' && !w.includes('~')) return LOST; return { v: this.position(r.t, s), i: r.i };
    }
    const r = this.read(words, i, s); if (!r) return LOST; if (kind === 'thing') return r.t.k === 'name' ? { v: r.t.t, i: r.i } : LOST;
    return typeOf(r.t) === 'who' ? { v: this.mobs(r.t, s), i: r.i } : LOST;
  }
  parse(cmd, words, s, list) {
    const out = [], wrong = i => new Error((words[i] && !/^[-~\d]/.test(words[i]) ? `I do not know what to do with "${words[i]}". ` : '') + 'Usage: ' + (cmd.usage || '/' + cmd.name)); let i = 0;
    for (const a of cmd.args) { const may = a.endsWith('?'), kind = may ? a.slice(0, -1) : a; if (list && kind === 'mobs') { out.push(list); list = null; continue; } const r = this.arg(kind, words, i, s); if (r === LOST) { if (!may) throw wrong(i); out.push(undefined); } else { out.push(r.v); i = r.i; } }
    if (i < words.length) throw wrong(i); return out;
  }

  /** one command of a line, with what the one before it left: {text, list} */
  step(line, s, given, last) {
    const one = n => { const t = this.things.get(n.toLowerCase()); return t?.spawn && !t.many; };   // sheep 3+me -> sheep:3+me
    const text = tidy(line.trim().replace(/^\//, '')), words = (this.map.has(text.split(/\s/)[0].toLowerCase()) ? text : text.replace(/([a-z_]+) (\d+)(?=[-+]\D)|([-+])([a-z_]+) (\d+)(?=[-+]|$)/gi, (all, a, n, sign, b, m) => one(a || b) ? sign ? `${sign}${b}:${m}` : `${a}:${n}` : all)).split(/\s+/).filter(Boolean); let cmd = this.map.get((words[0] || '').toLowerCase()), rest = words.slice(1);
    if (!cmd) {
      const r = words.length ? this.read(words, 0, s) : null; if (!r) bad('Unknown command. /help lists them.'); const type = typeOf(r.t), all = r.i === words.length, name = r.t.k === 'name' ? r.t.t : null; if (!s.op) bad('You are not allowed to do that');
      if (given) bad('After a list there must be a command, like /go'); if (all && !last) { if (type !== 'who') bad('Only mobs and players can be sent on to another command'); const list = this.mobs(r.t, s, true); return list.length ? { text: '', list } : bad(`There is no ${name ? name.label : 'such mob'} around here`); }
      if (name && !(name.kind === 'mob' && name.many)) { cmd = this.map.get(name.kind === 'mob' && name.spawn ? 'spawn' : 'position'); rest = [name.name, ...words.slice(r.i)]; }
      else if (type === 'num' && all) return { text: String(+this.number(r.t, s).toFixed(3)) }; else { cmd = this.map.get(type === 'who' ? 'list' : 'position'); rest = words; if (type === 'who') { given = this.mobs(r.t, s, true); rest = words.slice(r.i); } }
    }
    if (cmd.op && !s.op) bad('You are not allowed to use /' + cmd.name);
    const out = cmd.run(s, cmd.args ? this.parse(cmd, rest, s, cmd.subject ? null : given) : rest, given); return out && typeof out === 'object' ? out : { text: out == null ? '' : String(out) };
  }
  run(session, line) {
    try {
      const steps = String(line).trim().split(/\s+(?=\/[a-z_(~])/i), said = []; let given = null; if (steps.length > 8) bad('too many commands in one line');
      for (const l of steps.slice(1)) { const c = this.map.get(l.slice(1).split(/\s/)[0].toLowerCase()); if (!c?.subject && !c?.args?.some(a => a.startsWith('mobs'))) bad(`${l} is not a command that can take a list`); }   // before anything is made
      steps.forEach((l, i) => { if (i && !given?.length) bad(`There is nothing for ${l} to work with`); const r = this.step(l, session, given, i === steps.length - 1); if (r.text) said.push(r.text); given = r.list; }); return { ok: true, text: said.join('\n') };
    } catch (e) { return { ok: false, text: String(e && e.message || e) }; }
  }
}
