// The survival bag: the player in the world with what he wears, what lies at his feet, and his slots standing on the hotbar. Second page: making things.
//   tap a thing         what it is and what one can do with it
//   tap it twice        it goes where it belongs (worn, hotbar, bag)
//   hold and drag       into any slot, onto the body, or out into the world: that puts it on the ground
// The window only asks (messages of ../module.js); what it shows is always what the server says. Where things stand: layout.js.
import {
  HOTBAR, RANGES, WORN, freeSlot, isFull, openSlots, roomOf, stackAt, stackSize, wornPlace,
} from '../../player/inventory.js';
import { glyph } from '../../../client/ui/glyphs.js';
import { iconURL } from '../../../client/ui/icons.js';
import { have, times } from '../recipes.js';
import { CSS } from './style.js';
import {
  BORDER, CELL, GROUND, HEIGHT, HOT_Y, PANEL, POCKET_Y, STEP, WORN_AT, WORN_CELL, cellAt, groundHeight,
} from './layout.js';

const NEAR = 4.4;      // so far one reaches things on the ground
const LEAST = 800;     // the window is never narrower than this (in its own units)
const ANYWHERE = 255;
const COLOURS = { burns: '#ff9a4d', floats: '#7fd0ff', sinks: '#a3a9ff', conducts: '#ffd84a' };
const HOW = { block: 'Build with it', sword: 'Tap to strike, hold for a strong blow', charge: 'Hold to draw, let go to shoot' };

export class BagWindow {
  constructor(deps) {
    Object.assign(this, deps);
    this.tab = 'bag';
    this.chosen = null;    // key of the thing whose card is open
    this.status = null;    // name of the status whose card is open
    this.recipe = null;
    this.amount = 1;
    this.drag = null;
    this.lastTap = [null, 0];
    this.hits = false;     // debug: show the touch areas (/hitbox)
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.append(style);
    this.root = document.createElement('div');
    this.root.id = 'bag';
    this.root.innerHTML = '<div class="st"><div class="view"></div><div class="a hi"></div><div class="a hits"></div><div class="ghost"></div><div class="a say"></div></div>';
    document.body.append(this.root);
    const $ = s => this.root.querySelector(s);
    [this.stage, this.view, this.mark, this.areas, this.ghost, this.saying] = ['.st', '.view', '.hi', '.hits', '.ghost', '.say'].map($);
    // what is under a finger must not be exchanged before it is lifted: the tap would get lost (client.js waits for this)
    this.pressed = false;
    const lifted = () => setTimeout(() => { this.pressed = false; }, 0);
    this.root.addEventListener('pointerdown', () => { this.pressed = true; }, true);
    for (const name of ['pointerup', 'pointercancel']) addEventListener(name, lifted, true);
    this.root.addEventListener('pointerdown', e => this.down(e));
    this.root.addEventListener('pointermove', e => this.moved(e));
    this.root.addEventListener('pointerup', e => this.up(e));
    this.root.addEventListener('pointercancel', e => this.up(e));
    this.root.addEventListener('click', e => this.click(e));
    addEventListener('resize', () => {
      if (!this.isOpen) return;
      this.fit();
      this.draw();
    });
    this.ui.on('message', m => m && this.isOpen && this.say(m.text));
  }

  // ---- open and close
  get isOpen() {
    return this.root.style.display === 'block';
  }
  open(tab = 'bag') {
    this.tab = tab;
    this.chosen = this.status = null;
    this.root.style.display = 'block';
    document.body.classList.add('busy');
    this.fit();
    this.hero.open();
    this.draw();
  }
  close() {
    if (!this.isOpen) return;
    this.finishDrag();
    this.pressed = false;
    this.root.style.display = 'none';
    this.saying.style.display = 'none';
    document.body.classList.remove('busy');
    this.hero.close();
  }
  /** the window fills the height of the screen; what is left of the width is world */
  fit() {
    const css = getComputedStyle(document.documentElement), inset = n => parseFloat(css.getPropertyValue(n)) || 0;
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;left:var(--sl);right:var(--sr);top:0;height:0';
    document.body.append(probe);
    const box = probe.getBoundingClientRect();
    probe.remove();
    const left = box.width ? box.left : inset('--sl'), width = box.width || innerWidth;
    this.k = Math.min(innerHeight / HEIGHT, width / LEAST);
    this.W = width / this.k;
    this.left = left;
    this.topAt = innerHeight - HEIGHT * this.k;
    this.stage.style.cssText = `left:${left}px;top:${this.topAt}px;width:${this.W}px;transform:scale(${this.k})`;
    this.hero.put({ left, bottom: 0, k: this.k });
  }
  point(e) {
    return [(e.clientX - this.left) / this.k, (e.clientY - this.topAt) / this.k];
  }
  /** a place counted from the right edge, as one from the left */
  x(x) {
    return x < 0 ? this.W + x : x;
  }

  // ---- what there is
  get inv() {
    return this.ecs.c.inventory.get(this.player);
  }
  ground() {
    const c = this.ecs.c, at = c.transform.get(this.player).pos, list = [];
    for (const [e, d] of c.drop) {
      const r = c.rpos.get(e), id = c.net.get(e)?.id;
      if (!r || !id || Math.hypot(r.x - at.x, r.z - at.z) > NEAR || Math.abs(r.y - at.y - .6) > NEAR) continue;
      list.push({ key: 'g' + id, id, name: d.name, count: d.count, inside: d.inside });
    }
    return list.sort((a, b) => b.id - a.id).slice(0, GROUND.most);
  }
  carried() {
    return this.inv.items.map(s => ({ key: 'c' + s.at, at: s.at, name: s.name, count: s.count, inside: s.inside, fresh: s.fresh }));
  }
  find(key) {
    return [...this.carried(), ...this.ground()].find(q => q.key === key) || null;
  }
  item(name) {
    return this.items.byName.get(name);
  }
  picture(name) {
    const it = this.item(name);
    return it ? this.itemViews.iconHTML(it) : '';
  }
  rows() {
    return roomOf(this.inv, this.items, 'back') / 7;
  }
  cell(at) {
    const [x, y, size] = cellAt(at, this.rows());
    return [this.x(x), y, size];
  }
  /** upper edge of the plate with the pockets */
  top() {
    const rows = this.rows();
    return (rows ? POCKET_Y - 6 - rows * STEP : POCKET_Y) - BORDER;
  }

  // ---- drawing
  box(x, y, w, h, html, cls = '', more = '') {
    return `<div class="a ${cls}" style="left:${this.x(x)}px;top:${y}px;width:${w}px;height:${h}px" ${more}>${html}</div>`;
  }
  thing(q, x, y, size) {
    const n = q.count > 1 ? q.count : q.inside?.length ? '+' + q.inside.length : '';
    return `<div class="i ${this.chosen === q.key ? 'sel' : ''}" data-key="${q.key}" aria-label="${this.item(q.name)?.label || q.name}" style="left:${x}px;top:${y}px;width:${size}px;height:${size}px">`
      + `${this.picture(q.name)}${n ? `<em>${n}</em>` : ''}${q.fresh ? '<u></u>' : ''}</div>`;
  }
  slots(range, n) {
    let s = '';
    for (let i = 0; i < n; i++) {
      const [x, y, size] = this.cell(RANGES[range][0] + i);
      s += `<div class="c" style="left:${x}px;top:${y}px;width:${size}px;height:${size}px"></div>`;
    }
    return s;
  }
  draw() {
    if (!this.isOpen) return;
    const scroll = this.view.querySelector('.list')?.scrollTop;
    const html = (this.tab === 'bag' ? this.bagPage() : this.craftPage()) + this.head();
    if (html === this.html) return;
    this.html = html;
    this.view.innerHTML = html;
    if (scroll) {
      const list = this.view.querySelector('.list');
      if (list) list.scrollTop = scroll;
    }
    this.showAreas();
  }
  bagPage() {
    const chosen = this.chosen && this.find(this.chosen), wear = chosen && !wornPlace(chosen.at) ? this.item(chosen.name)?.wear : null;
    const carried = this.carried(), ground = this.ground(), h = groundHeight(ground.length);
    let s = `<div class="a land"><span>${glyph('sink')}On the ground</span></div>`;
    if (h) {
      const y = HEIGHT - 4 - h;
      s += this.box(12, y, Math.min(GROUND.columns, ground.length) * GROUND.step + 14, h, '', 'pl');
      s += ground.map((q, i) => this.thing(q, GROUND.x + i % GROUND.columns * GROUND.step, y + BORDER + Math.floor(i / GROUND.columns) * GROUND.step, 48)).join('');
    }
    for (const [place, [x, y, picture]] of Object.entries(WORN_AT)) {
      const q = carried.find(o => o.at === WORN[place]);
      s += `<div class="c eq ${wear === place ? 'can' : ''}" data-place="${place}" style="left:${x}px;top:${y}px;width:${WORN_CELL}px;height:${WORN_CELL}px">${q ? '' : `<img alt="" src="${iconURL(picture)}">`}</div>`;
      if (q) s += this.thing(q, x, y, WORN_CELL);
    }
    const belt = roomOf(this.inv, this.items, 'belt'), top = this.top(), bottom = POCKET_Y + 3 * STEP - 2 + BORDER;
    if (belt) s += this.box(PANEL.x - STEP - 6, POCKET_Y - BORDER, STEP + 12, bottom - POCKET_Y + BORDER, '', 'pan');
    s += this.box(PANEL.x, top, PANEL.w, bottom - top, '', 'pan mine') + this.box(PANEL.x, HOT_Y - BORDER, PANEL.w, CELL + 2 * BORDER, '', 'pan mine');
    s += this.slots('back', this.rows() * 7) + this.slots('pockets', RANGES.pockets[1]) + this.slots('belt', belt) + this.slots('hot', HOTBAR);
    for (const q of carried) if (!wornPlace(q.at)) s += this.thing(q, ...this.cell(q.at));
    return s + (chosen ? this.card(chosen, h) : '');
  }
  /** properties a thing gets from what it is made of, as signs in their colours */
  signs(it) {
    const p = it.props || {}, block = it.kind === 'block', list = [];
    if (p.flammable) list.push(['fire', 'burns']);
    if (block && p.density) list.push(p.density < 1 ? ['float', 'floats'] : ['sink', 'sinks']);
    if (p.conducts && !p.insulates) list.push(['bolt', 'conducts']);
    return list.map(([sign, word]) => `<span style="color:${COLOURS[word]}" title="${word}">${glyph(sign)}</span>`).join('');
  }
  card(q, groundH) {
    const it = this.item(q.name), hand = this.hotbar.inHand(q.name), how = it.how || HOW[hand.kind] || HOW[it.kind] || '', b = [];
    const button = (act, label) => b.push(`<button data-act="${act}">${label}</button>`);
    if (q.id) button(isFull(q) ? 'wear' : 'take', isFull(q) ? 'Wear' : 'Take');
    else if (wornPlace(q.at)) button('off', 'Take off');
    else if (it.wear) button('wear', 'Wear');
    else if (it.hearts) button('eat', 'Eat');
    else if (q.at < HOTBAR) button('stow', 'Stow');
    else button('hand', 'To hand');
    if (q.count > 1 && !q.id) button('split', 'Split');
    if (!q.id) button('drop', 'Drop');
    return `<div class="a pl card" style="left:12px;bottom:${(groundH ? groundH + 8 : 4)}px;width:406px">${this.picture(q.name)}<div><h3>${it.label}${this.signs(it)}</h3><p>${how}</p>${it.lore ? `<p class="lore">${it.lore}</p>` : ''}</div>${b.join('')}</div>`;
  }
  /** what one is under now: [name, sign, colour, title, words] */
  states() {
    const c = this.ecs.c, list = [], v = this.ui.get('vitals') || {}, wet = this.ui.get('wet');
    if (c.burning?.has(this.player)) list.push(['burning', 'fire', '#ff7a3d', 'On fire', 'Water puts it out.']);
    if (wet) list.push(['wet', 'drop', '#4aa8ff', 'Wet', 'Cold and lightning are worse. A fire dries you.']);
    if (v.exp < -.12) list.push(['cold', 'drop', '#8fd3ff', 'Cold', 'Find a fire, or put on something dry.']);
    if (v.exp > .12) list.push(['hot', 'fire', '#ff9a3d', 'Hot', 'Find shade or water.']);
    if (v.buff) list.push(['eaten', v.buff > 0 ? 'fire' : 'drop', '#7ed957', v.buff > 0 ? 'Warm inside' : 'Cool inside', `${Math.abs(v.buff)} seconds left.`]);
    return list;
  }
  hearts() {
    const hp = this.ui.get('vitals')?.hp ?? 10, src = iconURL('heart');
    return [0, 1, 2, 3, 4].map(i => {
      const f = hp - i * 2;
      if (f >= 2) return `<img alt="" src="${src}">`;
      return `<i><img class="dim" alt="" src="${src}">${f >= 1 ? `<img class="half" alt="" src="${src}">` : ''}</i>`;
    }).join('');
  }
  head() {
    const list = this.states(), open = list.find(q => q[0] === this.status);
    let s = `<div class="a row" style="left:12px;top:8px;gap:4px"><div class="pl hp">${this.hearts()}</div>`;
    for (const [name, sign, colour, title] of list) {
      const on = open?.[0] === name;
      s += `<button class="sg" data-status="${name}" aria-label="${title}" style="box-shadow:inset 0 0 0 2px ${colour};background:color-mix(in srgb,${colour} ${on ? 55 : 22}%,#2e222f)">${glyph(sign)}${on ? `<span>${title}</span>` : ''}</button>`;
    }
    s += '</div>';
    if (open) s += `<div class="a pl card" style="left:12px;top:56px;min-height:44px;padding:4px 14px;z-index:3">${open[4]}</div>`;
    const tab = (name, label, x, w) => `<button class="a top ${this.tab === name ? 'on' : ''}" data-tab="${name}" style="left:${this.x(x)}px;top:8px;width:${w}px;height:46px">${label}</button>`;
    return s + tab('bag', 'Bag', -238, 70) + tab('craft', 'Crafting', -162, 96)
      + `<button class="a top" data-act="close" aria-label="Close" style="left:${this.x(-60)}px;top:8px;width:48px;height:46px">${glyph('close')}</button>`;
  }
  /** what can be made comes first, then what lacks something. One of many alike (each wood's stairs) only shows up when one has a part of it */
  recipeList() {
    return this.recipes.map(r => ({ r, n: times(this.inv, r) }))
      .filter(({ r, n }) => n > 0 || !r.quiet)
      .sort((a, b) => (b.n > 0) - (a.n > 0) || a.r.id - b.r.id);
  }
  craftPage() {
    const list = this.recipeList(), at = list.find(q => q.r.id === this.recipe) || list[0], { r, n } = at;
    this.recipe = r.id;
    this.amount = Math.max(1, Math.min(this.amount, n || 1));
    const it = this.item(r.name), made = r.n * this.amount, x = PANEL.x + BORDER, w = PANEL.w - 2 * BORDER;
    const parts = r.parts.map(p => {
      const has = have(this.inv, p), need = p.n * this.amount, show = p.names.find(name => have(this.inv, { names: [name] })) || p.names[0];
      return `<div class="${has < need ? 'no' : ''}">${this.picture(show)}<span>${p.label}</span><b>${has} / ${need}</b></div>`;
    }).join('');
    return this.box(PANEL.x, 62, PANEL.w, HEIGHT - 66, '', 'pan')
      + this.box(x, 70, w, 162, list.map(q => `<button class="${q.n ? '' : 'miss'} ${q.r === r ? 'on' : ''}" data-recipe="${q.r.id}" aria-label="${this.item(q.r.name).label}">${this.picture(q.r.name)}</button>`).join(''), 'list')
      + this.box(x, 240, w, 100, `<div class="row"><img alt="" style="width:36px;height:36px" src="${this.src(r.name)}"><h3>${it.label}${made > 1 ? ' ×' + made : ''}</h3></div><div class="need" style="grid-template-columns:${r.parts.length > 2 ? '1fr 1fr' : '1fr'}">${parts}</div>`)
      + this.box(x, 344, w, 52, `<div class="row"><button data-more="-1" style="width:50px;height:52px;padding:0;font-size:20px" aria-label="Less">−</button><b style="width:26px;text-align:center;font-size:18px">${this.amount}</b>`
        + `<button data-more="1" style="width:50px;height:52px;padding:0;font-size:20px" aria-label="More">+</button><button class="go" data-act="craft" ${n ? '' : 'disabled'} style="flex:1;height:52px;font-size:17px">Craft</button></div>`);
  }
  src(name) {
    return /src="([^"]*)"/.exec(this.picture(name))?.[1] || '';
  }
  say(text) {
    this.saying.textContent = text;
    this.saying.style.display = 'flex';
    clearTimeout(this.sayT);
    this.sayT = setTimeout(() => { this.saying.style.display = 'none'; }, 2600);
  }

  // ---- what one can do with a thing
  send(name, m) {
    this.net.send(name, m);
  }
  put(from, to, n = 0) {
    this.send('bag_move', { from, to, n });
  }
  free(range) {
    const [first, size] = RANGES[range], n = range === 'hot' || range === 'pockets' ? size : roomOf(this.inv, this.items, range);
    return freeSlot(this.inv, this.items, Array.from({ length: n }, (_, i) => first + i));
  }
  freeInBag() {
    return ['pockets', 'back', 'belt'].map(r => this.free(r)).find(at => at >= 0) ?? -1;
  }
  act(name, q) {
    const it = this.item(q.name);
    if (name === 'drop') return this.send('bag_drop', { from: q.at, n: 0 });
    if (name === 'eat') return this.send('bag_eat', { from: q.at });
    if (name === 'wear') return q.id ? this.send('bag_take', { id: q.id, to: WORN[it.wear] }) : this.put(q.at, WORN[it.wear]);
    if (name === 'take') return this.send('bag_take', { id: q.id, to: ANYWHERE });
    if (name === 'hand') {
      const at = this.free('hot');
      return this.put(q.at, at >= 0 ? at : this.hotbar.index);
    }
    const to = name === 'split' ? freeSlot(this.inv, this.items) : this.freeInBag();
    if (to < 0) return this.say(name === 'split' ? 'No free slot' : 'No room for it');
    this.put(q.at, to, name === 'split' ? Math.floor(q.count / 2) : 0);
  }
  /** tapped twice: where it belongs */
  quick(q) {
    const it = this.item(q.name);
    if (q.id) return this.act(isFull(q) ? 'wear' : 'take', q);
    if (wornPlace(q.at)) return this.act('off', q);
    if (it.wear) return this.act('wear', q);
    this.act(q.at < HOTBAR ? 'stow' : 'hand', q);
  }
  click(e) {
    const b = e.target.closest('button');
    if (!b || this.drag?.on) return;
    const { tab, status, recipe, more, act } = b.dataset;
    if (act === 'close') return this.close();
    if (act === 'craft') this.send('craft', { id: this.recipe, times: this.amount });
    else if (act) {
      const q = this.find(this.chosen);
      if (act !== 'split' && act !== 'eat') this.chosen = null;
      if (q) this.act(act, q);
    } else if (tab) {
      this.tab = tab;
      this.chosen = this.status = null;
    } else if (status) {
      this.status = this.status === status ? null : status;
      this.chosen = null;
    } else if (recipe) {
      this.recipe = +recipe;
      this.amount = 1;
    } else if (more) {
      const r = this.recipes[this.recipe];
      this.amount = Math.max(1, Math.min(times(this.inv, r) || 1, 50, this.amount + +more));
    }
    this.draw();
  }

  // ---- dragging
  /** every place it can be let go on: { box: what one sees, hit: [left, top, right, bottom] that counts, ok, ... }. One list for the finger and for /hitbox */
  zones(q) {
    const list = [], it = this.item(q.name), full = isFull(q);
    for (const [place, [x, y]] of Object.entries(WORN_AT)) {
      if (q.at === WORN[place]) continue;
      const ok = it.wear === place && !wornPlace(q.at), m = ok ? 26 : -4;
      list.push({ to: WORN[place], ok, box: [x, y, WORN_CELL], hit: [x - m, y - m, x + WORN_CELL + m, y + WORN_CELL + m] });
    }
    const emptyFirst = (q.at === WORN.back || q.at === WORN.belt) && this.carried().some(o => {
      const [first, size] = RANGES[wornPlace(q.at)];
      return o.at >= first && o.at < first + size;
    });
    for (const at of openSlots(this.inv, this.items)) {
      const [x, y, size] = this.cell(at), there = stackAt(this.inv, at);
      const joins = !!there && there.name === q.name && stackSize(it) > 1 && there.count < stackSize(it);
      const swaps = !!there && !joins && !wornPlace(q.at);
      list.push({ to: at, ok: !full && !emptyFirst && (!there || joins || swaps || at === q.at), full, emptyFirst, free: !there, box: [x, y, size], hit: this.around(at, x, y) });
    }
    const right = this.x(PANEL.x) - 64;
    list.push({ ground: true, ok: true, far: true, hit: [0, 0, right, HEIGHT] }, { ground: true, ok: true, far: true, hit: [right, 0, this.W, this.top() - 42] });
    return list;
  }
  /** slots touch each other without gaps, and the outer ones reach further */
  around(at, x, y) {
    const e = STEP - CELL, l = [x, y, x + CELL + e, y + CELL + e], rows = this.rows();
    if (at >= RANGES.belt[0]) return [x - 10, y - (at === RANGES.belt[0] ? 40 : 0), x + STEP, l[3]];
    const column = at < HOTBAR ? at : (at - RANGES.pockets[0]) % 7;
    if (column === 0) l[0] -= 6;
    if (column === 6) l[2] += 14;
    if (at < HOTBAR) return [l[0], y - 6, l[2], HEIGHT];
    const top = rows ? RANGES.back[0] : RANGES.pockets[0];
    if (at >= top && at < top + 7) l[1] -= 40;
    else if (rows && at >= RANGES.pockets[0] && at < RANGES.pockets[0] + 7) l[1] -= 6;
    return l;
  }
  /** under the finger: something that fits before something that does not, then the nearest */
  target() {
    const d = this.drag, px = d.x, py = d.y - d.lift;
    let best = null, score = Infinity;
    const middle = z => z.box ? [z.box[0] + z.box[2] / 2, z.box[1] + z.box[2] / 2] : [(z.hit[0] + z.hit[2]) / 2, (z.hit[1] + z.hit[3]) / 2];
    for (const z of d.zones) {
      const [l, t, r, b] = z.hit;
      if (px < l || px > r || py < t || py > b) continue;
      const [x, y] = middle(z), v = Math.hypot(px - x, py - y) + (z.far ? 5000 : 0);
      if (v < score) [best, score] = [z, v];
    }
    return best;
  }
  down(e) {
    const el = e.target.closest('[data-key]');
    // a tap beside an open card closes it
    if ((this.chosen || this.status) && !e.target.closest('.card,button') && !el) {
      this.chosen = this.status = null;
      this.draw();
    }
    if (!el || this.drag) return;
    const q = this.find(el.dataset.key);
    if (!q) return;
    const [x, y] = this.point(e);
    this.drag = { q, id: e.pointerId, x, y, x0: x, y0: y, on: false, lift: e.pointerType === 'mouse' ? 0 : 26 };
    try {
      this.root.setPointerCapture(e.pointerId);
    } catch (err) { /* the finger is already gone */ }
  }
  moved(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    [d.x, d.y] = this.point(e);
    if (!d.on) {
      if (Math.hypot(d.x - d.x0, d.y - d.y0) < 7) return;
      d.on = true;
      this.chosen = this.status = null;
      this.draw();
      d.zones = this.zones(d.q);
      this.view.classList.add('drag');
      this.view.querySelector(`[data-key="${d.q.key}"]`)?.classList.add('src');
      for (const z of d.zones) if (z.ok && wornPlace(z.to)) this.view.querySelector(`[data-place="${wornPlace(z.to)}"]`).classList.add('can');
      if (d.q.id) for (const p of this.view.querySelectorAll('.mine')) p.classList.add('panel-can');
      this.ghost.innerHTML = this.thing({ ...d.q, fresh: false }, 0, 0, 48);
      this.ghost.style.display = 'block';
    }
    const t = d.target = this.target();
    this.view.querySelector('.land')?.classList.toggle('in', !!t?.ground && !d.q.id);
    this.mark.style.display = t?.box ? 'block' : 'none';
    if (t?.box) {
      this.mark.className = 'a hi ' + (t.ok ? 'ok' : 'no');
      Object.assign(this.mark.style, { left: t.box[0] + 'px', top: t.box[1] + 'px', width: t.box[2] + 'px', height: t.box[2] + 'px' });
    }
    Object.assign(this.ghost.style, { left: d.x - 24 + 'px', top: d.y - d.lift - 24 + 'px' });
    this.showAreas();
  }
  finishDrag() {
    const d = this.drag;
    this.drag = null;
    this.view.classList.remove('drag');
    this.html = '';   // the classes set while dragging go with the next drawing
    this.mark.style.display = this.ghost.style.display = 'none';
    return d;
  }
  up(e) {
    if (!this.drag || e.pointerId !== this.drag.id) return;
    const { q, on, target: t } = this.finishDrag();
    if (e.type === 'pointercancel') return this.draw();
    if (!on) return this.tapped(q, e.timeStamp);
    if (t && !t.ok) this.say(t.full ? 'It is full. Wear it to take it along' : t.emptyFirst ? 'Empty it first, or drop it with everything in it' : 'That does not go there');
    else if (t?.ground) {
      if (!q.id) this.send('bag_drop', { from: q.at, n: 0 });
    } else if (t) {
      if (q.id) this.send('bag_take', { id: q.id, to: t.to });
      else if (t.to !== q.at) this.put(q.at, t.to);
    }
    this.draw();
  }
  /** now: when the finger was lifted, not when a slow phone got round to it */
  tapped(q, now) {
    const [key, at] = this.lastTap;
    if (key === q.key && now - at < 350) {
      this.lastTap = [null, 0];
      this.chosen = null;
      this.quick(q);
      return this.draw();
    }
    this.lastTap = [q.key, now];
    this.status = null;
    this.chosen = this.chosen === q.key ? null : q.key;
    if (q.fresh) this.send('bag_seen', { at: q.at });
    this.draw();
  }
  showAreas() {
    if (!this.hits) {
      this.areas.innerHTML = '';
      return;
    }
    const d = this.drag;
    if (!d?.on) return;
    this.areas.innerHTML = d.zones.map(z => `<div class="a" style="left:${z.hit[0]}px;top:${z.hit[1]}px;width:${z.hit[2] - z.hit[0]}px;height:${z.hit[3] - z.hit[1]}px;border:1px solid ${z.ok ? '#7dff8a' : '#ff6a55'};background:${z === d.target ? '#7dff8a55' : 'none'}"></div>`).join('');
  }
}
