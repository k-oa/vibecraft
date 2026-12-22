// Small HUD widgets driven by UiState keys (client/ui/UiState.js). The game systems never touch these elements.
import { icon, iconURL } from './icons.js';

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
  // wet: 0..1, null when dry
  const wet = $('wet'); ui.on('wet', v => { wet.style.display = v ? 'block' : 'none'; if (v) wet.style.setProperty('--w', v); });
  // the thermometer (after Zelda): a small dial from blue to red with a needle; it shakes when it gets dangerous. Under water: bubbles
  const vc = $('vitals'), vg = vc.getContext('2d'), bc = $('breath'), bg = bc.getContext('2d'), px = (g, x, y, c, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  ui.on('vitals', v => {
    vc.style.display = v ? 'block' : 'none'; if (!v) { bc.style.display = 'none'; return; }
    const g = vg, S = 30, m = 14.5; g.clearRect(0, 0, S, S); const pos = Math.max(0, Math.min(1, (v.felt + 30) / 100));   // -30 .. 70 degrees
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x - m, dy = y - m, d = Math.hypot(dx, dy); if (d > 14.4) continue; if (d > 13.2) { px(g, x, y, '#1a1626'); continue; }
      const a = (Math.atan2(dx, -dy) / 2.3 + 1) / 2;   // 0..1 along the arc, open at the bottom
      if (d > 9.4 && a >= 0 && a <= 1) { const lit = Math.abs(a - pos) < .07; px(g, x, y, a < .28 ? (lit ? '#8fd3ff' : '#4d65b4') : a < .68 ? (lit ? '#cddf6c' : '#1ebc73') : a < .84 ? (lit ? '#fbff86' : '#f79617') : (lit ? '#ff9d7a' : '#e83b3b')); }
      else px(g, x, y, d > 9.4 ? '#3e3546' : '#2e222fdd');
    }
    const a = (pos * 2 - 1) * 2.3, sx = Math.sin(a), sy = -Math.cos(a); for (let r = 0; r < 11; r += .5) px(g, Math.round(m + sx * r - .5), Math.round(m + sy * r - .5), r > 8 ? '#fff' : '#ffffffd0', r < 6 ? 2 : 1, r < 6 ? 2 : 1); px(g, 13, 13, '#c7dcd0', 4, 4);
    const e = v.exp; if (Math.abs(e) > .04) { const n = Math.round(Math.abs(e) * 12); px(g, 9, 23, '#1a1626', 12, 4); px(g, 9, 24, e < 0 ? '#8fd3ff' : '#fb6b1d', n, 2); }   // how much of it you can still take
    if (v.spark > .05) { const c = '#fbff86'; for (const [x, y, w] of [[15, 4, 3], [14, 5, 3], [13, 6, 3], [12, 7, 6], [15, 8, 2], [14, 9, 2], [13, 10, 2]]) px(g, x, y, c, w); }
    if (v.buff) px(g, 22, 22, v.buff > 0 ? '#e83b3b' : '#8ff8e2', 5, 5);
    vc.classList.toggle('bad', Math.abs(e) > .55 || v.spark > .3 || v.air < .4);
    bc.style.display = v.air < .99 ? 'block' : 'none'; if (v.air < .99) { bg.clearRect(0, 0, 48, 8); const n = v.air * 6; for (let i = 0; i < 6; i++) { const f = n - i; if (f <= .05) continue; const X = i * 8, big = f > .5; bg.fillStyle = '#4d9be6'; if (big) { bg.fillRect(X + 2, 1, 3, 6); bg.fillRect(X + 1, 2, 5, 4); bg.fillStyle = '#8fd3ff'; bg.fillRect(X + 2, 2, 3, 4); bg.fillStyle = '#fff'; bg.fillRect(X + 2, 2, 1, 1); } else { bg.fillRect(X + 2, 3, 3, 3); bg.fillStyle = '#fff'; bg.fillRect(X + 3, 3, 1, 1); } } }
  });
  // the sword: its buttons, the charge ring, the blade's energy
  const atk = $('attack'); ui.on('combat', v => { document.body.classList.toggle('sword', !!v); if (!v) return; atk.style.setProperty('--c', v.charge); atk.style.setProperty('--e', v.energy); atk.style.setProperty('--ch', v.charge >= 1 ? '#fbff86' : '#8ff8e2'); atk.classList.toggle('full', v.energy >= 1); atk.classList.toggle('rage', v.rage); $('target').classList.toggle('on', v.lock); });
  // hearts: with the sword in hand, or when some are missing
  const hearts = $('hearts'), url = `url(${iconURL('heart')})`; let hpWas = 10; const drawHearts = () => { const hp = ui.get('vitals')?.hp ?? 10, on = hp < 10 || !!ui.get('combat'); hearts.style.display = on ? 'block' : 'none'; if (on) hearts.innerHTML = [0, 1, 2, 3, 4].map(i => { const f = hp - i * 2; return f >= 2 ? `<i style="background-image:${url}"></i>` : f === 1 ? `<i class="h"><i class="e" style="background-image:${url};position:absolute;left:0"></i><b style="background-image:${url}"></b></i>` : `<i class="e" style="background-image:${url}"></i>`; }).join(''); if (hp < hpWas) { hearts.classList.remove('hurt'); void hearts.offsetWidth; hearts.classList.add('hurt'); } hpWas = hp; }; ui.on('vitals', drawHearts); ui.on('combat', drawHearts);
  let built = null, builtN = 0;
  ui.on('radial', r => {
    if (!r) { radial.style.display = 'none'; return; }
    if (built !== r.items || builtN !== r.items.length) {   // slots in a circle, slot 0 at the top, clockwise
      built = r.items; builtN = r.items.length; const n = builtN, R = Math.max(96, n * 74 / 6.283);
      radial.innerHTML = r.items.map((e, i) => { const a = i / n * 2 * Math.PI; return `<div style="left:${Math.round(Math.sin(a) * R)}px;top:${Math.round(-Math.cos(a) * R)}px" class="${e.on ? '' : 'off'}">${icon(e.icon)}<small>${e.label}</small></div>`; }).join('');
    }
    radial.style.display = 'block'; [...radial.children].forEach((ch, i) => ch.classList.toggle('sel', i === r.sel));
  });
  // full-screen menus (the character creator) hide the HUD
  ui.on('creator', on => document.body.classList.toggle('menu-open', !!on));
  let t = 0;
  ui.on('message', m => { if (!m) return; info.textContent = m.text; info.classList.remove('in'); void info.offsetWidth; info.classList.add('in'); clearTimeout(t); t = setTimeout(() => { info.textContent = ''; }, 1600 + m.text.length * 25); });
}
