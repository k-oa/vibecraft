// Server commands (typed in the client console; the client forwards every command it does not know itself).
// Modules register them in their server systems:
//   commands.register('tp', { usage: '/tp position', help: 'teleport', op: true, args: ['position'], run(session, [to]) { ...; return 'text'; } })
// op: only operators may run it (session.op; in single player the local player is an operator, see server.json).
// run() returns the text to print or throws an Error whose message is shown in red. Commands run on the server, so
// they behave the same in single player and multiplayer, and permissions are checked in one place.
//
// THINGS are what commands are about: places (biomes, caves, structures), kinds of mobs, players.
//   commands.thing('river', { kind: 'place', find: session => ({x, y, z, label}) })
//   commands.thing('goblin', { kind: 'mob', list: session => [{e, x, y, z, d, label}] (nearest first), spawn: (session, words) => text })
// One rule joins the two: `thing.verb rest` is `verb thing rest`, and brackets and commas are only spaces. So these are the same:
//   /kill goblin 20     /goblin.kill 20     /goblin.kill(20)     /kill(goblin, 20)
// A thing on its own does what one mostly wants of it: a place says where it is, a mob appears (its plural: which ones there are).
// `args` says what a command takes, and every command reads it the same way ('?' at the end = may be left out):
//   position   x y z (~ = from where one stands), or a thing: the nearest place, mob or player of that name -> {x, y, z, label?, beside?}
//   mobs       a kind, its plural or `mobs` (all), also `goblin.nearest` -> the list
//   thing      its name -> the thing     number -> a number     word -> a word     rest -> the words that are left
// Without `args` a command gets its words as they are.
const VALUES = ['position', 'list'];   // verbs that only say something: as an argument `goblin.position` is `goblin`
const isNum = t => t !== undefined && /^~?-?\d*\.?\d+$|^~$/.test(t), LOST = Symbol('not there');

export class Commands {
  constructor() { this.map = new Map(); this.things = new Map(); this.finders = []; this.where = () => ({ x: 0, y: 0, z: 0 }); }   // where(session): `~`
  register(name, cmd) { if (this.map.has(name)) throw new Error('Two commands named ' + name); this.map.set(name, { name, op: false, ...cmd }); }
  /** a thing, or more about one that is known already (the way trolls are made: game/trolls) */
  thing(name, t) { this.things.set(name, Object.assign(this.things.get(name) || { name, label: name.replace(/_/g, ' ') }, t)); }
  /** things that come and go, like players: fn(name, session) -> thing or undefined */
  finder(fn) { this.finders.push(fn); }
  list(session) { return [...this.map.values()].filter(c => !c.op || session.op); }
  names(kind) { return [...this.things.values()].filter(t => t.kind === kind && !t.hidden).map(t => t.name); }

  /** the thing of exactly this name; the plural of a mob is the same thing with `many` */
  exact(name, s) {
    const t = this.things.get(name); if (t) return t; const one = name.endsWith('s') && this.things.get(name.slice(0, -1)); if (one && one.kind === 'mob') return { ...one, many: true };
    for (const f of this.finders) { const o = f(name, s); if (o) return o; }
  }
  /** reads a thing from words[i...]: {t, i}. Names of several words may be written with spaces, places also in part */
  read(words, i, s, kind) {
    const fits = t => t && (!kind || t.kind === kind) ? t : null, max = Math.min(4, words.length - i), join = n => words.slice(i, i + n).join('_').toLowerCase();
    for (let n = max; n > 0; n--) { const t = fits(this.exact(join(n), s)); if (t) return { t, i: i + n }; }
    if (kind !== 'mob') for (let n = max; n > 0; n--) { const w = join(n); if (w.length < 3 || !/^[a-z_]+$/.test(w)) continue; for (const t of this.things.values()) if (t.kind === 'place' && t.name.includes(w)) return { t, i: i + n }; }
    return null;
  }
  position(t, s) {
    if (t.kind !== 'mob') return t.find(s); const m = t.list(s)[0]; if (!m) throw new Error(`There is no ${t.label} around here. ${t.spawn ? `/${t.name} makes one` : ''}`); return m;
  }
  /** one argument of a kind from words[i...]: {v, i}, or LOST */
  arg(kind, words, i, s) {
    const w = words[i]; if (kind === 'rest') return { v: words.slice(i), i: words.length }; if (w === undefined) return LOST;
    if (kind === 'word') return { v: w, i: i + 1 }; if (kind === 'number') return isNum(w) && w[0] !== '~' ? { v: +w, i: i + 1 } : LOST;
    while (VALUES.includes(words[i])) i++;   // position(river)
    if (kind === 'position' && isNum(words[i])) { if (!isNum(words[i + 1]) || !isNum(words[i + 2])) return LOST; const p = this.where(s), v = [p.x, p.y, p.z].map((c, k) => { const q = words[i + k]; return q[0] === '~' ? c + (+q.slice(1) || 0) : +q; }); return { v: { x: v[0], y: v[1], z: v[2] }, i: i + 3 }; }
    const near = words[i] === 'nearest'; if (near) i++; const r = this.read(words, i, s, kind === 'mobs' ? 'mob' : undefined); if (!r) return LOST;
    if (kind === 'thing') return { v: r.t, i: r.i }; if (kind === 'position') return { v: this.position(r.t, s), i: r.i };
    const all = r.t.list(s); return { v: near ? all.slice(0, 1) : all, i: r.i };
  }
  parse(cmd, words, s) {
    const out = [], wrong = i => new Error((words[i] && !isNum(words[i]) ? `I do not know "${words[i]}". ` : '') + 'Usage: ' + (cmd.usage || '/' + cmd.name)); let i = 0;
    for (const a of cmd.args) { const may = a.endsWith('?'), r = this.arg(may ? a.slice(0, -1) : a, words, i, s); if (r === LOST) { if (!may) throw wrong(i); out.push(undefined); } else { out.push(r.v); i = r.i; } }
    if (i < words.length) throw wrong(i); return out;
  }
  /** "goblin.kill(20)" -> ['kill', 'goblin', '20'] */
  words(line) {
    return String(line).trim().replace(/^\//, '').replace(/[(),]/g, ' ').split(/\s+/).filter(Boolean).flatMap(w => /^[a-z_]\w*(\.[a-z_]\w*)+$/i.test(w) ? w.toLowerCase().split('.').reverse() : [w]);
  }
  run(session, line) {
    try {
      const words = this.words(line); let name = (words[0] || '').toLowerCase(), cmd = this.map.get(name), rest = words.slice(1);
      if (!cmd) { for (let n = Math.min(4, words.length); n > 0 && !cmd; n--) { const t = this.exact(words.slice(0, n).join('_').toLowerCase(), session); if (!t) continue; name = t.kind !== 'mob' ? 'position' : t.many || !t.spawn ? 'list' : 'spawn'; cmd = this.map.get(name); rest = [t.name, ...words.slice(n)]; } }
      if (!cmd) return { ok: false, text: 'Unknown command. /help lists them.' };
      if (cmd.op && !session.op) return { ok: false, text: 'You are not allowed to use /' + cmd.name };
      const out = cmd.run(session, cmd.args ? this.parse(cmd, rest, session) : rest); return { ok: true, text: out == null ? '' : String(out) };
    } catch (e) { return { ok: false, text: String(e && e.message || e) }; }
  }
}
