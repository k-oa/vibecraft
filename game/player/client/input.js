// Touch input (Project 2) -> components only. Left third: floating joystick (intent). Right: drag = look (view, full
// vertical range). Tap = use item / pick apple. Long-press = break block under the finger (mining) or, for charge items
// (bow, throw), aim mode: first-person + crosshair, hold time = power, release = shoot along the crosshair. Dragging still
// rotates the camera in both modes. Holding the screen centre with no block in reach opens the emote menu.
// Two fingers on the right side, one gesture: apart = closer (camera nearer -> through the player's eyes -> magnified), together = back again. The distance is kept.
// Sneak button, or a double tap on the stick: crouch or stand up (b.crouch). Running shows a runner above the thumb: slide onto it, let go, and
// the player keeps sprinting (i.sprint: faster than a run, costs stamina) where the camera looks, until you take the stick, attack, break or use something, or open a panel.
// Installed as a system (no update): it only writes components and calls the player systems below.
export default {
  name: 'input', order: 1, deps: ['events', 'renderer', 'ecs', 'player', 'hotbar', 'flight', 'options', 'ui', 'system:outline', 'system:aim', 'system:emote', 'system:tools'],
  create({ events, renderer, ecs, player, hotbar, flight, options, ui, 'system:outline': sel, 'system:aim': aim, 'system:emote': emotes, 'system:tools': tools }) {
    installTouchInput({ events, renderer, ecs, player, hotbar, flight, options, ui, sel, aim, emotes, tools });
    return {};
  },
};

function installTouchInput({ events, renderer, ecs, player, hotbar, flight, options, ui, sel, aim, emotes, tools }) {
  const c = ecs.c, cv = renderer.R.domElement, i = c.intent.get(player), v = c.view.get(player);
  const $ = id => document.getElementById(id), base = $('stickBase'), knob = $('knob');
  const RAD = 72, SENS = .0055, HOLD = 250, PMAX = 1.56, look = {}, st = { id: null, x: 0, y: 0 };
  // what the player has just done by hand: the hints (coach.js) stop explaining it
  const did = what => events.emit('did', what);
  const turn = (dx, dy) => {
    const k = SENS * (options.values.lookSpeed || 1); v.yaw -= dx * k; v.pitch = Math.max(-PMAX, Math.min(PMAX, v.pitch - dy * k)); v.idle = 0;
    if (v.ret) v.ret.look = false;                                     // player took over the camera: skip the orientation return
    if ((turned += Math.abs(dx) + Math.abs(dy)) > 160) { turned = 0; did('look'); }
  };
  let turned = 0; const looking = () => { v.looking = Object.keys(look).length > 0; };   // the camera does not follow by itself while a finger holds it (camera.js)
  v.dist = v.cur = options.values.camDist;
  const ndc = e => [e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2];
  // ---- run lock
  const lock = $('runLock'), run = { on: false, over: false }, MARGIN = 8, ABOVE = 132;   // it stands above the place where the thumb came down: slide up onto it
  const onLock = e => { const r = lock.getBoundingClientRect(); return r.width > 0 && e.clientX > r.left - MARGIN && e.clientX < r.right + MARGIN && e.clientY > r.top - MARGIN && e.clientY < r.bottom + MARGIN; };
  const showLock = (show, over = false) => { lock.classList.toggle('show', show || run.on); lock.classList.toggle('over', over); lock.classList.toggle('on', run.on); run.over = over; };
  const setRun = on => { if (run.on === on) return; run.on = on; i.sprint = on; if (on) { did('run'); i.mx = 0; i.mz = -1; c.body.get(player).crouch = false; } else if (st.id === null) i.mx = i.mz = 0; showLock(false); };
  const stopRun = () => setRun(false);
  lock.addEventListener('pointerdown', stopRun);
  events.on('attack', k => { if (['tap', 'press', 'down'].includes(k)) stopRun(); }); for (const ev of ['use', 'release', 'panel', 'creator:open', 'teleported']) events.on(ev, stopRun); $('menuBtn').addEventListener('pointerdown', stopRun);
  let tapT = 0, pz = null;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  // One gesture for all of it: fingers apart = closer. The camera comes nearer, then looks through the player's eyes, then magnifies; together = the way back.
  const NEAR = 1.7, FAR = 9;
  const pinchStart = (a, b) => { clearTimeout(a.timer); clearTimeout(b.timer); a.pinch = b.pinch = true; pz = { a, b, r: Math.max(40, dist(a, b)), d: v.dist }; c.zoom.set(player, { target: 1, cx: innerWidth / 2, cy: innerHeight / 2 }); };
  const pinchMove = () => {
    if (!pz) return; const r = Math.max(40, dist(pz.a, pz.b)), z = c.zoom.get(player), k = (r + 90) / (pz.r + 90); v.idle = 0;
    z.cx = (pz.a.x + pz.b.x) / 2; z.cy = (pz.a.y + pz.b.y) / 2; if (Math.abs(k - 1) > .15) did('zoom');
    if (!v.first) { const d = pz.d / k; if (d < NEAR) { v.first = true; pz.r = r; } else { v.dist = Math.min(FAR, d); v.cur += (v.dist - v.cur) * .5; } }
    else if (k < .85) { v.first = false; v.dist = pz.d = NEAR + .3; pz.r = r; }
    z.target = v.first ? Math.min(7.5, 1 + Math.max(0, r - pz.r) / (innerHeight * .25)) : 1;
  };
  const pinchEnd = l => { if (!pz) return; const o = pz.a === l ? pz.b : pz.a; c.zoom.get(player).target = 1; o.pinch = false; o.d = 99; pz = null; options.values.camDist = Math.round(v.dist * 10) / 10; options.save(); };
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId);
    if (e.clientX < innerWidth / 3 && st.id == null) {
      stopRun(); st.id = e.pointerId; st.t = e.timeStamp; st.far = 0; st.x = e.clientX; st.y = e.clientY; base.style.display = 'flex';
      base.style.left = st.x - RAD + 'px'; base.style.top = st.y - RAD + 'px'; knob.style.transform = '';
      lock.style.left = st.x - 24 + 'px'; lock.style.top = Math.max(70, st.y - ABOVE) - 24 + 'px';
    } else {
      const l = look[e.pointerId] = { x: e.clientX, y: e.clientY, d: 0, t: performance.now(), mode: null, n: ndc(e), px: e.clientX, py: e.clientY, center: Math.hypot(e.clientX - innerWidth / 2, e.clientY - innerHeight / 2) < 60 };
      looking(); c.focus.set(player, { sx: l.n[0], sy: l.n[1], id: e.pointerId });                      // outline the block under this finger
      l.timer = setTimeout(() => {
        if (l.d >= 12) return; if (l.center && !sel.pick(l.n[0], l.n[1])) { l.mode = 'radial'; stopRun(); emotes.open(); return; }   // centre hold: emote menu only when no block is in reach
        if (hotbar.current().kind === 'sword') { l.mode = 'charge'; events.emit('attack', 'down'); return; }
        const draw = hotbar.current().kind === 'charge'; l.mode = draw ? 'draw' : 'mine';
        stopRun(); if (draw) { aim.begin(); c.drawing.set(player, { t: 0 }); } else { c.mining.set(player, { t: 0, key: null, sx: l.n[0], sy: l.n[1] }); }
      }, HOLD);
      const o = Object.values(look).find(m => m !== l && !m.mode && !m.pinch); if (o) pinchStart(o, l);
    }
  });
  cv.addEventListener('pointermove', e => {
    if (e.pointerId === st.id) {
      let dx = e.clientX - st.x, dy = e.clientY - st.y; const l = Math.hypot(dx, dy);
      if (l > RAD) { const k = (l - RAD) / l; st.x += dx * k; st.y += dy * k; dx -= dx * k; dy -= dy * k; base.style.left = st.x - RAD + 'px'; base.style.top = st.y - RAD + 'px'; }
      knob.style.transform = `translate(${dx}px,${dy}px)`;
      const m = Math.hypot(dx, dy) / RAD; st.far = Math.max(st.far, m); if (m > .5) did('walk'); if (m > .75) { if (!lock.classList.contains('show')) showLock(true); showLock(true, onLock(e)); } else showLock(false); i.mx = m < .12 ? 0 : dx / RAD; i.mz = m < .12 ? 0 : dy / RAD;
    } else if (look[e.pointerId]) {
      const l = look[e.pointerId];
      if (l.mode === 'radial') return emotes.aim(e.clientX - innerWidth / 2, e.clientY - innerHeight / 2);
      if (l.pinch) { l.x = e.clientX; l.y = e.clientY; return pinchMove(); }
      const dx = e.clientX - l.x, dy = e.clientY - l.y; l.x = e.clientX; l.y = e.clientY; l.n = ndc(e); l.d += Math.abs(dx) + Math.abs(dy);
      const fo = c.focus.get(player); if (fo && fo.id === e.pointerId) { fo.sx = l.n[0]; fo.sy = l.n[1]; }
      turn(dx, dy);
      if (l.mode === 'mine') { const m = c.mining.get(player); if (m) { m.sx = l.n[0]; m.sy = l.n[1]; } }   // mining follows the finger
    }
  });
  const up = e => {
    if (e.pointerId === st.id) { 
      const keep = e.type === 'pointerup' && run.over, now = e.timeStamp;   // when the finger moved, not when a slow frame got to it
      st.id = null; i.mx = i.mz = 0; base.style.display = 'none'; showLock(false); if (keep) return setRun(true);
      if (e.type === 'pointerup' && st.far < .2 && now - st.t < 300) { if (now - tapT < 500) { sneak(); tapT = 0; } else tapT = now; } else tapT = 0;
    }
    const l = look[e.pointerId]; if (!l) return; delete look[e.pointerId]; looking(); clearTimeout(l.timer);
    if (c.focus.get(player)?.id === e.pointerId) c.focus.delete(player);
    if (l.pinch) return pinchEnd(l);
    const ok = e.type === 'pointerup';
    if (l.mode === 'radial') return emotes.close(ok);
    if (l.mode === 'charge') return events.emit('attack', 'up');
    if (l.mode === 'mine') c.mining.delete(player);
    else if (l.mode === 'draw') {
      const d = c.drawing.get(player); c.drawing.delete(player);
      if (ok) tools.release(Math.min(1, .25 + (d ? d.t : 0) * .75));
      aim.end();
    } else if (ok && l.d < 12 && performance.now() - l.t < HOLD) tools.use(l.n[0], l.n[1]);
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  const hold = (el, fn) => { el.addEventListener('pointerdown', e => { try { el.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ } fn(true); }); for (const t of ['pointerup', 'pointercancel']) el.addEventListener(t, () => fn(false)); };
  let lastJump = 0, jumpT = 0, jumping = false;
  const sneak = () => { const b = c.body.get(player); b.crouch = !b.crouch; did('sneak'); };
  // The big button uses what is in the hand (HUD: its picture): the sword strikes, bow and apple are drawn while it is held. A finger on it still turns the camera.
  const act = $('attack'); let pull = null;
  act.addEventListener('pointerdown', e => {
    try { act.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ }
    pull = { id: e.pointerId, x: e.clientX, y: e.clientY, draw: hotbar.current().kind === 'charge' }; v.looking = true;
    if (pull.draw) { stopRun(); aim.begin(); c.drawing.set(player, { t: 0 }); did('aim'); } else events.emit('attack', 'press');
  });
  act.addEventListener('pointermove', e => { if (!pull || e.pointerId !== pull.id) return; turn(e.clientX - pull.x, e.clientY - pull.y); pull.x = e.clientX; pull.y = e.clientY; });
  for (const t of ['pointerup', 'pointercancel']) act.addEventListener(t, e => {
    if (!pull || e.pointerId !== pull.id) return; const p = pull; pull = null; looking(); if (!p.draw) return events.emit('attack', 'up');
    const d = c.drawing.get(player); c.drawing.delete(player); if (e.type === 'pointerup' && d) tools.release(Math.min(1, .25 + d.t * .75)); aim.end();
  });
  hold($('dodge'), d => { if (d) events.emit('attack', 'dodge'); }); hold($('target'), d => { if (d) events.emit('attack', 'target'); }); hold($('sneak'), d => { if (d) sneak(); });
  hold($('jump'), d => {
    if (d) { const q = { used: false }; events.emit('attack', 'jump', q); if (q.used) return; }
    // a quick tap counts for an eighth of a second: pressed just before landing, it still jumps
    jumping = d; if (d) { i.jump = true; jumpT = performance.now(); did('jump'); } else { const rest = 125 - (performance.now() - jumpT); if (rest > 0) setTimeout(() => { if (!jumping) i.jump = false; }, rest); else i.jump = false; }
    if (!d || !flight.canFly) return;
    const now = performance.now();
    if (now - lastJump < 300) { flight.setFlying(!flight.flying); lastJump = 0; c.body.get(player).vy = 0; } else lastJump = now;   // double-tap: fly <-> walk
  });
  hold($('down'), d => i.down = d);   // only visible while flying (ui 'flying': /fly, /noclip)
  document.addEventListener('contextmenu', e => e.preventDefault());
}
