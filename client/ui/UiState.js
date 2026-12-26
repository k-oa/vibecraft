// UI state: the only way game systems talk to the HUD. Systems write plain values, UI widgets (client/ui/) render
// them; no system touches the DOM. Replacing the UI means writing new widgets for the same keys.
//   ui.set('crosshair', true)    ui.get('power')    ui.on('radial', value => ...)    ui.say('text')
// Keys used today: crosshair (bool), power (0..1 or null: bow/throw draw), radial ({items, sel} or null: emote menu),
// flying (bool: shows the down button), message (last 'say' text), emotes (list of {icon, label, run}: around the corner button).
export class UiState {
  constructor() { this.values = new Map(); this.listeners = new Map(); }
  get(key) { return this.values.get(key); }
  set(key, v) {
    if (this.values.get(key) === v && (v === null || typeof v !== 'object')) return;
    this.values.set(key, v);
    for (const f of this.listeners.get(key) || []) f(v);
  }
  on(key, fn) { let a = this.listeners.get(key); if (!a) this.listeners.set(key, a = []); a.push(fn); if (this.values.has(key)) fn(this.values.get(key)); }
  say(text) { this.set('message', { text, at: performance.now() }); }
}
