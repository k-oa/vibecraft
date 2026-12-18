// Debug console (⌨ button). Type a command and press Enter (or "Run"). Commands are registered by name, so adding one is
// one entry in client/debug/commands.js. The last commands are remembered (↑ / ↓ in the input on a keyboard).
export class Console {
  constructor() {
    this.commands = new Map(); this.history = []; this.hpos = 0;
    const root = this.root = document.createElement('div'); root.id = 'console';
    root.innerHTML = '<div id="conLog"></div><form id="conForm"><input id="conIn" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="send" placeholder="/help"><button>Run</button><button type="button" id="conX">✕</button></form>';
    document.body.append(root);
    this.log = root.querySelector('#conLog'); this.input = root.querySelector('#conIn');
    const btn = document.getElementById('conBtn');
    btn.onpointerdown = e => { e.preventDefault(); this.toggle(); };
    root.querySelector('#conX').onclick = () => this.toggle(false);
    root.querySelector('#conForm').onsubmit = e => { e.preventDefault(); const line = this.input.value.trim(); this.input.value = ''; if (line) this.run(line); };
    this.input.onkeydown = e => {
      if (e.key === 'ArrowUp' && this.history.length) { this.hpos = Math.max(0, this.hpos - 1); this.input.value = this.history[this.hpos]; e.preventDefault(); }
      if (e.key === 'ArrowDown') { this.hpos = Math.min(this.history.length, this.hpos + 1); this.input.value = this.history[this.hpos] || ''; e.preventDefault(); }
      e.stopPropagation();
    };
  }
  register(name, cmd) { this.commands.set(name, cmd); }
  toggle(show = this.root.style.display !== 'flex') { this.root.style.display = show ? 'flex' : 'none'; if (show) this.input.focus(); else this.input.blur(); }
  print(text, cls = '') { const d = document.createElement('div'); d.textContent = text; if (cls) d.className = cls; this.log.append(d); while (this.log.children.length > 40) this.log.firstChild.remove(); this.log.scrollTop = 1e9; }
  run(line) {
    this.history.push(line); this.hpos = this.history.length; this.print('> ' + line, 'cmd');
    const [name, ...args] = line.replace(/^\//, '').split(/\s+/), cmd = this.commands.get(name.toLowerCase());
    if (!cmd) return this.print('Unknown command. /help lists them.', 'err');
    try { const out = cmd.run(args); if (out) this.print(out); } catch (e) { this.print(String(e.message || e), 'err'); }
  }
}
