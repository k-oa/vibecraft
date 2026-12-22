// Debug console (settings > Debug > Open console, or the ` key). Commands are either local (registered by client systems: they only change this client's
// view, e.g. /freeze, /hitbox) or run on the server (everything else: /tp, /fly, /cycle...). Unknown names go to the
// server, which answers with 'command_result', so a command works the same in single player and multiplayer.
//   console.register('freeze', { usage: '/freeze', help: '...', run(args) { return 'text'; } })
// /help lists both. The last commands are remembered (↑ / ↓ in the input on a keyboard).
import { icon } from '../ui/icons.js';

export class Console {
  constructor({ net }) {
    this.net = net; this.commands = new Map(); this.history = []; this.hpos = 0;
    const root = this.root = document.createElement('div'); root.id = 'console';
    root.innerHTML = `<div id="conLog"></div><form id="conForm"><input id="conIn" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="send" placeholder="/help"><button>Run</button><button type="button" id="conX" aria-label="Close">${icon('close', 's')}</button></form>`;
    document.body.append(root);
    this.log = root.querySelector('#conLog'); this.input = root.querySelector('#conIn');
    addEventListener('keydown', e => { if (e.key === '`') { e.preventDefault(); this.toggle(); } });
    root.querySelector('#conX').onclick = () => this.toggle(false);
    root.querySelector('#conForm').onsubmit = e => { e.preventDefault(); const line = this.input.value.trim(); this.input.value = ''; if (line) this.run(line); };
    this.input.onkeydown = e => {
      if (e.key === 'ArrowUp' && this.history.length) { this.hpos = Math.max(0, this.hpos - 1); this.input.value = this.history[this.hpos]; e.preventDefault(); }
      if (e.key === 'ArrowDown') { this.hpos = Math.min(this.history.length, this.hpos + 1); this.input.value = this.history[this.hpos] || ''; e.preventDefault(); }
      e.stopPropagation();
    };
    net.on('command_result', r => { if (r.text) this.print(r.text, r.ok ? '' : 'err'); });
    this.register('help', { usage: '/help', help: 'list commands', run: () => { this.net.send('command', { line: 'help' }); return [...this.commands.values()].map(c => c.usage.padEnd(16) + ' ' + c.help).join('\n'); } });
  }
  register(name, cmd) { if (this.commands.has(name)) throw new Error('Two console commands named ' + name); this.commands.set(name, cmd); }
  toggle(show = this.root.style.display !== 'flex') { this.root.style.display = show ? 'flex' : 'none'; if (show) this.input.focus(); else this.input.blur(); }
  print(text, cls = '') { const d = document.createElement('div'); d.textContent = text; if (cls) d.className = cls; this.log.append(d); while (this.log.children.length > 60) this.log.firstChild.remove(); this.log.scrollTop = 1e9; }
  run(line) {
    this.onRun?.(line); this.history.push(line); this.hpos = this.history.length; this.print('> ' + line, 'cmd');
    const [name, ...args] = line.replace(/^\//, '').split(/\s+/), cmd = this.commands.get(name.toLowerCase());
    if (!cmd) return this.net.send('command', { line });
    try { const out = cmd.run(args); if (out) this.print(out); } catch (e) { this.print(String(e.message || e), 'err'); }
  }
}
