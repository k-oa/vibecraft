// Small HUD widgets driven by UiState keys (client/ui/UiState.js). The game systems never touch these elements.
import { icon, iconURL } from './icons.js';

export function installWidgets(ui) {
  const $ = id => document.getElementById(id);
  const cross = $('cross'), power = $('power'), radial = $('radial'), down = $('down'), info = $('info');
  ui.on('crosshair', on => { cross.style.display = on ? 'block' : 'none'; });
  ui.on('power', p => { power.style.display = p == null ? 'none' : 'block'; if (p != null) power.firstChild.style.width = Math.min(100, p * 100) + '%'; });
  ui.on('flying', on => { down.style.display = on ? 'flex' : 'none'; document.body.classList.toggle('fly', !!on); });
  // stamina wheel (Breath of the Wild): {value 0..1, glide} while gliding or refilling, null when full
  const stamina = $('stamina'), ring = stamina.querySelector('.fg');
  ui.on('stamina', st => {
    stamina.style.display = st ? 'block' : 'none'; if (!st) return;
    ring.style.strokeDasharray = `${Math.max(0, st.value * 100)} 100`;
    stamina.classList.toggle('low', st.value < .25); stamina.classList.toggle('idle', !st.glide && !st.tired); stamina.classList.toggle('tired', !!st.tired); if (st.no) { stamina.classList.remove('no'); void stamina.offsetWidth; stamina.classList.add('no'); }
  });
  // wet: 0..1, null when dry
  const wet = $('wet'); ui.on('wet', v => { wet.style.display = v ? 'block' : 'none'; if (v) wet.style.setProperty('--w', v); });
  // a sign with its verb on what one can use nearby (vanilla/player/client/coach.js), and the ring around a finger that digs (mining.js): places as parts of the screen, 0..1
  const prompt = $('prompt'), dig = $('dig'), digRing = dig.querySelector('.fg');
  ui.on('prompt', p => { prompt.style.display = p ? 'block' : 'none'; if (!p) return; prompt.style.left = p.x * 100 + '%'; prompt.style.top = p.y * 100 + '%'; if (prompt.firstChild.textContent !== p.text) prompt.firstChild.textContent = p.text; });
  // dots on everything else in reach: a few elements, moved with transform only
  const spots = $('spots'), dots = Array.from({ length: 6 }, () => spots.appendChild(document.createElement('i'))); ui.on('spots', l => dots.forEach((e, i) => { const p = l?.[i]; e.style.display = p ? 'block' : 'none'; if (p) e.style.transform = `translate(${(p[0] * innerWidth).toFixed(1)}px,${(p[1] * innerHeight).toFixed(1)}px)`; }));
  ui.on('dig', d => { dig.style.display = d ? 'block' : 'none'; if (!d) return; dig.style.left = d.x * 100 + '%'; dig.style.top = d.y * 100 + '%'; dig.classList.toggle('never', !!d.never); digRing.style.strokeDasharray = `${d.k * 100} 100`; });
  // hints: the ghost of a thumb. Those about a button make the button itself beat
  const hint = $('hint'), round = '<svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="16" pathLength="100"/></svg>', HINT = {
    walk: ['<s></s><u class="walk"></u>', 'Slide to walk', 80, .17, .54], look: ['<u class="look"></u>', 'Slide to look around', 40, .7, .5], dig: [round + '<u class="press"></u>', 'Hold to dig', 58], build: ['<u class="tap"></u>', 'Tap to build', 40],
    zoom: ['<u class="p1"></u><u class="p2"></u>', 'Two fingers: look closer', 72, .66, .46], glide: ['', 'Open the glider', 0, 0, 0, 'jump'], aim: ['', 'Hold to aim', 0, 0, 0, 'attack'], aimWorld: [round + '<u class="press"></u>', 'Hold to aim, let go to shoot', 58, .68, .45],
  }, the = id => HINT[id === 'aim' && !$('attack').classList.contains('on') ? 'aimWorld' : id]; let hinted = null;
  ui.on('hint', h => {
    if (hinted?.id !== h?.id) { document.querySelectorAll('.look-here').forEach(e => e.classList.remove('look-here')); if (h) { const [pic, text, y, , , btn] = the(h.id); hint.innerHTML = `${pic}<span style="top:${y}px">${text}</span>`; if (btn) $(btn).classList.add('look-here'); } }
    hinted = h; hint.style.display = h ? 'block' : 'none'; if (!h) return; const [, , , x, y, btn] = the(h.id); if (btn) { const r = $(btn).getBoundingClientRect(); hint.style.left = Math.min(r.left + r.width / 2, innerWidth - 74) + 'px'; hint.style.top = r.top - 40 + 'px'; } else { hint.style.left = (h.x ?? x) * 100 + '%'; hint.style.top = (h.y ?? y) * 100 + '%'; }
  });
  // the thermometer (after Zelda), only when the weather is worth a thought: a small dial from blue to red with a needle; it shakes when it gets dangerous. Under water: bubbles
  const vc = $('vitals'), vg = vc.getContext('2d'), bc = $('breath'), bg = bc.getContext('2d'), px = (g, x, y, c, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  // breath: six bubbles. The last one swells and trembles while its air is used, bursts into droplets, and only then is gone
  let air = 1, shownAir = 1, bubbling = false, seen = 6, last = 0; const pops = [];
  const ball = (g, cx, cy, r, big) => { for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) { const d = Math.hypot(x + .5, y + .5); if (d > r) continue; const edge = d > r - 1.05, lit = x < -r * .15 && y < -r * .15 && !edge && x > -r * .8; px(g, Math.round(cx + x), Math.round(cy + y), edge ? (big ? '#c7dcd0' : '#4d9be6') : lit ? '#ffffff' : y > r * .3 ? '#4d9be6' : '#8fd3ff'); } };
  function bubbles(now) {
    const dt = Math.min(.1, (now - last) / 1000), g = bg; last = now; shownAir += (air - shownAir) * Math.min(1, dt * (air > shownAir ? 9 : 5)); g.clearRect(0, 0, 60, 12); const n = shownAir * 6, whole = Math.ceil(n - .04);
    while (seen > whole && seen > 0) { seen--; pops.push({ i: seen, t: 0 }); ui.set('bubble', now); } if (whole > seen) seen = whole;
    for (let i = 0; i < whole; i++) { const f = Math.min(1, n - i), lastOne = i === whole - 1 && air <= shownAir + .01, k = lastOne ? Math.max(0, 1 - f / .55) : 0, j = k > .35 ? Math.sin(now * .05) * k * 1.1 : 0; ball(g, 5 + i * 10 + j, 6 + Math.sin(now * .003 + i) * .5, 3.3 + k * 1.5, k > .6 && Math.sin(now * .03) > 0); }
    for (let i = pops.length; i--;) { const p = pops[i], x = 5 + p.i * 10; p.t += dt; const u = p.t / .34; if (u >= 1) { pops.splice(i, 1); continue; } if (u < .2) ball(g, x, 6, 5.4, true); else for (let a = 0; a < 8; a++) { const r = 3 + u * 4.5; if (u > .7 && a & 1) continue; px(g, Math.round(x + Math.cos(a * .785) * r - .5), Math.round(6 + Math.sin(a * .785) * r * .8 + u * u * 2 - .5), a & 1 ? '#ffffff' : '#8fd3ff', u < .45 ? 2 : 1, u < .45 ? 2 : 1); } }
    bc.style.display = 'block'; if (air >= .99 && shownAir > .985 && !pops.length || vc.style.display === 'none') { bubbling = false; shownAir = air; bc.style.display = 'none'; return; } requestAnimationFrame(bubbles);
  }
  ui.on('vitals', v => {
    vc.style.display = v ? 'block' : 'none'; if (!v) return; vc.classList.toggle('quiet', v.felt > 1 && v.felt < 35 && Math.abs(v.exp) < .04 && v.spark < .05 && !v.buff);
    const g = vg, S = 30, m = 14.5; g.clearRect(0, 0, S, S); const pos = Math.max(0, Math.min(1, (v.felt + 30) / 100));   // -30 .. 70 degrees
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x - m, dy = y - m, d = Math.hypot(dx, dy); if (d > 14.4) continue; if (d > 13.2) { px(g, x, y, '#2e222f'); continue; }
      const a = (Math.atan2(dx, -dy) / 2.3 + 1) / 2;   // 0..1 along the arc, open at the bottom
      if (d > 9.4 && a >= 0 && a <= 1) { const lit = Math.abs(a - pos) < .07; px(g, x, y, a < .28 ? (lit ? '#8fd3ff' : '#4d65b4') : a < .68 ? (lit ? '#cddf6c' : '#1ebc73') : a < .84 ? (lit ? '#fbff86' : '#f79617') : (lit ? '#fca790' : '#e83b3b')); }
      else px(g, x, y, d > 9.4 ? '#3e3546' : '#2e222fdd');
    }
    const a = (pos * 2 - 1) * 2.3, sx = Math.sin(a), sy = -Math.cos(a); for (let r = 0; r < 11; r += .5) px(g, Math.round(m + sx * r - .5), Math.round(m + sy * r - .5), r > 8 ? '#fff' : '#ffffffd0', r < 6 ? 2 : 1, r < 6 ? 2 : 1); px(g, 13, 13, '#c7dcd0', 4, 4);
    const e = v.exp; if (Math.abs(e) > .04) { const n = Math.round(Math.abs(e) * 12); px(g, 9, 23, '#2e222f', 12, 4); px(g, 9, 24, e < 0 ? '#8fd3ff' : '#fb6b1d', n, 2); }   // how much of it you can still take
    if (v.spark > .05) { const c = '#fbff86'; for (const [x, y, w] of [[15, 4, 3], [14, 5, 3], [13, 6, 3], [12, 7, 6], [15, 8, 2], [14, 9, 2], [13, 10, 2]]) px(g, x, y, c, w); }
    if (v.buff) px(g, 22, 22, v.buff > 0 ? '#e83b3b' : '#8ff8e2', 5, 5);
    vc.classList.toggle('bad', Math.abs(e) > .55 || v.spark > .3 || v.air < .4);
    air = v.air; if (air < .99 && !bubbling) { bubbling = true; seen = 6; last = performance.now(); requestAnimationFrame(bubbles); }
  });
  // the sword: its buttons, the charge ring, the blade's energy
  const atk = $('attack'); ui.on('combat', v => { document.body.classList.toggle('sword', !!v); if (!v) return; atk.style.setProperty('--c', v.charge); atk.style.setProperty('--e', v.energy); atk.style.setProperty('--ch', v.charge >= 1 ? '#fbff86' : '#8ff8e2'); atk.classList.toggle('full', v.energy >= 1); atk.classList.toggle('rage', v.rage); $('target').classList.toggle('on', v.lock); });
  // hearts: with the sword in hand, or when some are missing
  const hearts = $('hearts'), url = `url(${iconURL('heart')})`; let hpWas = 10; const drawHearts = () => {
    const hp = ui.get('vitals')?.hp ?? 10, on = hp < 10 || !!ui.get('combat'); hearts.style.display = on ? 'block' : 'none'; document.body.classList.toggle('hurt', on);
    // full, half, empty; a heart that has just been lost breaks away (.gone), one that came back springs in (.back), and the last ones beat (.low)
    const lost = i => Math.min(2, Math.max(0, hpWas - i * 2)) - Math.min(2, Math.max(0, hp - i * 2));
    if (on) hearts.innerHTML = [0, 1, 2, 3, 4].map(i => { const f = hp - i * 2, n = lost(i), gone = n > 0 ? `<u class="gone${n < 2 ? (f >= 1 ? ' r' : ' l') : ''}" style="background-image:${url}"></u>` : '', back = n < 0 ? ' back' : ''; return f >= 2 ? `<i class="f${back}" style="background-image:${url}">${gone}</i>` : f === 1 ? `<i class="h${back}"><s style="background-image:${url}"></s><b style="background-image:${url}"></b>${gone}</i>` : `<i><s style="background-image:${url}"></s>${gone}</i>`; }).join('');
    hearts.classList.toggle('low', hp <= 3 && hp > 0); if (hp < hpWas) { hearts.classList.remove('hurt'); void hearts.offsetWidth; hearts.classList.add('hurt'); } hpWas = hp; }; ui.on('vitals', drawHearts); ui.on('combat', drawHearts);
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
  // An answer to a tap appears where the finger was: that is where one is looking ("Something is in the way"). Everything else stands at the top
  let t = 0, tn = 0, tapped = null; const near = $('near'); addEventListener('pointerup', e => { if (e.target.tagName === 'CANVAS') tapped = { x: e.clientX, y: e.clientY, at: performance.now() }; }, true);
  ui.on('message', m => { if (!m) return;
    if (tapped && performance.now() - tapped.at < 450 && m.text.length < 60) { near.textContent = m.text; near.style.left = Math.max(125, Math.min(innerWidth - 125, tapped.x)) + 'px'; near.style.top = Math.max(60, tapped.y - 34) + 'px'; near.classList.remove('in'); void near.offsetWidth; near.classList.add('in'); clearTimeout(tn); tn = setTimeout(() => { near.textContent = ''; }, 1500 + m.text.length * 25); return; }
    info.textContent = m.text; info.classList.remove('in'); void info.offsetWidth; info.classList.add('in'); clearTimeout(t); t = setTimeout(() => { info.textContent = ''; }, 1600 + m.text.length * 25); });
}
