// Small HUD widgets driven by UiState keys (client/ui/UiState.js). The game systems never touch these elements.
export function installWidgets(ui) {
  const $ = id => document.getElementById(id);
  const cross = $('cross'), power = $('power'), radial = $('radial'), down = $('down'), info = $('info');
  ui.on('crosshair', on => { cross.style.display = on ? 'block' : 'none'; });
  ui.on('power', p => { power.style.display = p == null ? 'none' : 'block'; if (p != null) power.firstChild.style.width = Math.min(100, p * 100) + '%'; });
  ui.on('flying', on => { down.style.display = on ? 'flex' : 'none'; });
  // stamina wheel (Breath of the Wild): {value 0..1, glide} while gliding or refilling, null when full
  const stamina = $('stamina'), ring = stamina.querySelector('.fg');
  ui.on('stamina', st => {
    stamina.style.display = st ? 'block' : 'none'; if (!st) return;
    ring.style.strokeDasharray = `${Math.max(0, st.value * 100)} 100`;
    stamina.classList.toggle('low', st.value < .25); stamina.classList.toggle('idle', !st.glide);
  });
  let built = null, builtN = 0;
  ui.on('radial', r => {
    if (!r) { radial.style.display = 'none'; return; }
    if (built !== r.items || builtN !== r.items.length) {   // slots in a circle, slot 0 at the top, clockwise
      built = r.items; builtN = r.items.length; const n = builtN, R = n <= 4 ? 92 : n <= 8 ? 112 : 128;
      radial.innerHTML = r.items.map((e, i) => { const a = i / n * 2 * Math.PI; return `<div style="left:${Math.round(Math.sin(a) * R)}px;top:${Math.round(-Math.cos(a) * R)}px" class="${e.on ? '' : 'off'}">${e.icon}<small>${e.label}</small></div>`; }).join('');
    }
    radial.style.display = 'block'; [...radial.children].forEach((ch, i) => ch.classList.toggle('sel', i === r.sel));
  });
  // full-screen menus (the character creator) hide the HUD
  ui.on('creator', on => document.body.classList.toggle('menu-open', !!on));
  let t = 0;
  ui.on('message', m => { if (!m) return; info.textContent = m.text; clearTimeout(t); t = setTimeout(() => { info.textContent = ''; }, 1800); });
}
