// Server commands (typed in the client console; the client forwards every command it does not know itself).
// Modules register them in their server systems:
//   commands.register('tp', { usage: '/tp x y z', help: 'teleport', op: true, run(session, args) { ...; return 'text'; } })
// op: only operators may run it (session.op; in single player the local player is an operator, see server.json).
// run() returns the text to print or throws an Error whose message is shown in red. Commands run on the server, so
// they behave the same in single player and multiplayer, and permissions are checked in one place.
export class Commands {
  constructor() { this.map = new Map(); }
  register(name, cmd) { if (this.map.has(name)) throw new Error('Two commands named ' + name); this.map.set(name, { name, op: false, ...cmd }); }
  list(session) { return [...this.map.values()].filter(c => !c.op || session.op); }
  run(session, line) {
    const [raw, ...args] = String(line).trim().replace(/^\//, '').split(/\s+/), cmd = this.map.get((raw || '').toLowerCase());
    if (!cmd) return { ok: false, text: 'Unknown command. /help lists them.' };
    if (cmd.op && !session.op) return { ok: false, text: 'You are not allowed to use /' + cmd.name };
    try { const out = cmd.run(session, args); return { ok: true, text: out == null ? '' : String(out) }; }
    catch (e) { return { ok: false, text: String(e && e.message || e) }; }
  }
}
