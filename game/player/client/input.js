// Touch input (Project 2) -> components only. Left third: joystick (intent); it appears where the thumb comes down and stays there. Right: drag = look (view, full
// vertical range). Tap = use item / pick apple. Long-press = break block under the finger (mining) or, for charge items
// (bow, throw), aim mode: first-person + crosshair, hold time = power, release = shoot along the crosshair. Dragging still
// rotates the camera in both modes. Holding the screen centre with no block in reach opens the emote menu.
// Two-finger pinch on the right side: zoom in first person; spreading in 3rd person -> 1st person, pinching in 1st -> 3rd. Pinching in 3rd person is free: it will open the map.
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
    const k = SENS * (options.values.lookSpeed || 1); v.yaw -= dx * k; v.pitch = Math.max(-PMAX, Math.min(PMAX, v.pitch - dy * k));
    if (v.ret) v.ret.look = false;                                     // player took over the camera: skip the orientation return
    if ((turned += Math.abs(dx) + Math.abs(dy)) > 160) { turned = 0; did('look'); }
  };
  let turned = 0;
  const ndc = e => [e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2];
  // ---- run lock
  const lock = $('runLock'), run = { on: false, over: false, armed: false, timer: 0, x: 0, y: 0 }, R = 28, HIT = 32, ABOVE = 182, NEAR = 160, TOP = R + 8;
  // For thumbs that drag far without meaning it: it stands high above the ring (74 px from the rim to its edge), straight above the place where the thumb came down, only while one pushes
  // forward to the rim. It grows when the thumb is on it, and turns yellow once the thumb has rested there (REST_ON); only letting go of the yellow one counts. A thumb that slides over it
  // does nothing. It never comes nearer than NEAR: where the thumb came down too high on the screen for that, there is none.
  const REST_ON = 160, room = () => st.y0 - Math.max(TOP, st.y0 - ABOVE) >= NEAR, disarm = () => { clearTimeout(run.timer); run.armed = false; lock.classList.remove('armed'); };
  const onLock = e => { const r = lock.getBoundingClientRect(); return r.width > 0 && Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2) < HIT; };
  const showLock = (show, over = false, e = null) => {
    lock.classList.toggle('show', show || run.on); lock.classList.toggle('over', over); lock.classList.toggle('on', run.on);
    if (!over) disarm(); else if (!run.armed && (!run.over || Math.hypot(e.clientX - run.x, e.clientY - run.y) > 12)) { disarm(); run.x = e.clientX; run.y = e.clientY; run.timer = setTimeout(() => { run.armed = true; lock.classList.add('armed'); }, REST_ON); }
    run.over = over;
  };
  const setRun = on => { if (run.on === on) return; run.on = on; i.sprint = on; if (on) { did('run'); i.mx = 0; i.mz = -1; c.body.get(player).crouch = false; } else if (st.id === null) i.mx = i.mz = 0; showLock(false); };
  const stopRun = () => setRun(false);
  lock.addEventListener('pointerdown', stopRun);
  events.on('attack', k => { if (['tap', 'press', 'down'].includes(k)) stopRun(); }); for (const ev of ['use', 'release', 'panel', 'creator:open', 'teleported']) events.on(ev, stopRun); $('menuBtn').addEventListener('pointerdown', stopRun);
  let tapT = 0, pz = null;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const pinchStart = (a, b) => { clearTimeout(a.timer); clearTimeout(b.timer); a.pinch = b.pinch = true; pz = { a, b, d0: dist(a, b), sw: false, base: 0 }; c.zoom.set(player, { target: 1, cx: innerWidth / 2, cy: innerHeight / 2 }); };
  const pinchMove = () => {
    if (!pz) return; const s = dist(pz.a, pz.b) - pz.d0, z = c.zoom.get(player), THR = 70;
    z.cx = (pz.a.x + pz.b.x) / 2; z.cy = (pz.a.y + pz.b.y) / 2;
    if (!pz.sw) { if (!v.first && s > THR) { v.first = true; pz.sw = true; pz.base = s; } else if (v.first && s < -THR) { v.first = false; pz.sw = true; } if (pz.sw) did('zoom'); }
    z.target = v.first ? Math.min(7.5, 1 + Math.max(0, s - pz.base) / (innerHeight * .25)) : 1;
  };
  const pinchEnd = l => { if (!pz) return; const o = pz.a === l ? pz.b : pz.a; c.zoom.get(player).target = 1; o.pinch = false; o.d = 99; pz = null; };
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId);
    if (e.clientX < innerWidth / 3 && st.id == null) {
      stopRun(); st.id = e.pointerId; st.t = e.timeStamp; st.far = 0; st.x = e.clientX; st.y = e.clientY; base.style.display = 'flex';
      base.style.left = st.x - RAD + 'px'; base.style.top = st.y - RAD + 'px'; knob.style.transform = '';
      st.y0 = st.y; lock.style.left = st.x - R + 'px'; lock.style.top = Math.max(TOP, st.y - ABOVE) - R + 'px';
    } else {
      const l = look[e.pointerId] = { x: e.clientX, y: e.clientY, d: 0, t: performance.now(), mode: null, n: ndc(e), px: e.clientX, py: e.clientY, center: Math.hypot(e.clientX - innerWidth / 2, e.clientY - innerHeight / 2) < 60 };
      c.focus.set(player, { sx: l.n[0], sy: l.n[1], id: e.pointerId });                      // outline the block under this finger
      l.timer = setTimeout(() => {
        if (l.d >= 12) return; if (l.center && !sel.pick(l.n[0], l.n[1])) { l.mode = 'radial'; stopRun(); emotes.open(); return; }   // centre hold: emote menu only when no block is in reach
        if (hotbar.current().kind === 'sword') { l.mode = 'charge'; events.emit('attack', 'down'); return; }
        const draw = hotbar.current().kind === 'charge'; l.mode = draw ? 'draw' : 'mine';
        stopRun(); if (draw) { did('aim'); aim.begin(); c.drawing.set(player, { t: 0 }); } else { c.mining.set(player, { t: 0, key: null, sx: l.n[0], sy: l.n[1] }); }
      }, HOLD);
      const o = Object.values(look).find(m => m !== l && !m.mode && !m.pinch); if (o) pinchStart(o, l);
    }
  });
  cv.addEventListener('pointermove', e => {
    if (e.pointerId === st.id) {
      let dx = e.clientX - st.x, dy = e.clientY - st.y; const l = Math.hypot(dx, dy);
      if (l > RAD) { dx *= RAD / l; dy *= RAD / l; }   // the ring stays where the thumb came down; only the knob goes along, as far as the rim
      knob.style.transform = `translate(${dx}px,${dy}px)`;
      const m = Math.hypot(dx, dy) / RAD; st.far = Math.max(st.far, m); if (m > .5) did('walk'); if (m > .97 && dy < -RAD * .82 && room()) { if (!lock.classList.contains('show')) showLock(true); showLock(true, onLock(e), e); } else showLock(false); i.mx = m < .12 ? 0 : dx / RAD; i.mz = m < .12 ? 0 : dy / RAD;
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
      const keep = e.type === 'pointerup' && run.over && run.armed, now = e.timeStamp;   // when the finger moved, not when a slow frame got to it
      st.id = null; i.mx = i.mz = 0; base.style.display = 'none'; showLock(false); if (keep) return setRun(true);
      if (e.type === 'pointerup' && st.far < .2 && now - st.t < 300) { if (now - tapT < 500) { sneak(); tapT = 0; } else tapT = now; } else tapT = 0;
    }
    const l = look[e.pointerId]; if (!l) return; delete look[e.pointerId]; clearTimeout(l.timer);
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
  // The big button uses what is in the hand (HUD: its picture): the sword strikes; with the option handButton bow and apple are drawn while it is held, and everything else works on
  // what is in the middle of the screen. A finger on it still turns the camera.
  const act = $('attack'); let pull = null;
  act.addEventListener('pointerdown', e => {
    try { act.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ }
    pull = { id: e.pointerId, x: e.clientX, y: e.clientY, draw: hotbar.current().kind === 'charge', sword: hotbar.current().kind === 'sword' };
    if (pull.draw) { stopRun(); aim.begin(); c.drawing.set(player, { t: 0 }); did('aim'); }
    else if (pull.sword) events.emit('attack', 'press'); else pull.timer = setTimeout(() => { pull.dig = true; stopRun(); c.mining.set(player, { t: 0, key: null, sx: 0, sy: 0 }); }, HOLD);   // like a finger on the middle of the screen: a tap uses or builds, holding digs
  });
  act.addEventListener('pointermove', e => { if (!pull || e.pointerId !== pull.id) return; turn(e.clientX - pull.x, e.clientY - pull.y); pull.x = e.clientX; pull.y = e.clientY; });
  for (const t of ['pointerup', 'pointercancel']) act.addEventListener(t, e => {
    if (!pull || e.pointerId !== pull.id) return; const p = pull; pull = null; if (p.sword) return events.emit('attack', 'up'); if (!p.draw) { clearTimeout(p.timer); if (p.dig) c.mining.delete(player); else if (e.type === 'pointerup') tools.use(0, 0); return; }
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
