// Small HUD widgets driven by UiState keys (client/ui/UiState.js). The game systems never touch these elements.
export function installWidgets(ui) {
  const $ = id => document.getElementById(id);
  const cross = $('cross'), power = $('power'), radial = $('radial'), down = $('down'), info = $('info');
  ui.on('crosshair', on => { cross.style.display = on ? 'block' : 'none'; });
  ui.on('power', p => { power.style.display = p == null ? 'none' : 'block'; if (p != null) power.firstChild.style.width = Math.min(100, p * 100) + '%'; });
  ui.on('flying', on => { down.style.display = on ? 'flex' : 'none'; });
  const RPOS = [[0, -92], [92, 0], [0, 92], [-92, 0]];
  let built = null;
  ui.on('radial', r => {
    if (!r) { radial.style.display = 'none'; return; }
    if (built !== r.items) { built = r.items; radial.innerHTML = r.items.map((e, i) => `<div style="left:${RPOS[i][0]}px;top:${RPOS[i][1]}px" class="${e.on ? '' : 'off'}">${e.icon}<small>${e.label}</small></div>`).join(''); }
    radial.style.display = 'block'; [...radial.children].forEach((ch, i) => ch.classList.toggle('sel', i === r.sel));
  });
  let t = 0;
  ui.on('message', m => { if (!m) return; info.textContent = m.text; clearTimeout(t); t = setTimeout(() => { info.textContent = ''; }, 1800); });
}
