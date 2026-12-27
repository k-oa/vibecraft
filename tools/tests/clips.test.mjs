// Every clip (client/anim) on every kind of body: nothing is NaN, the body rests on the floor, no arm goes through the head, loops close, and any clip can follow any other without a jump.
import { createRequire } from 'node:module';
globalThis.THREE = createRequire(import.meta.url)('../../client/lib/three.min.js');
const load = f => import('../../' + f),
  { THREE } = await load('client/lib/three.js'),
  { buildCharacter, updateJoint, PX } = await load('client/render/models/character.js'),
  { CLIPS, Animator, humanoid, partsOf, demoOf } = await load('client/anim/index.js'),
  { buildTroll } = await load('vanilla/trolls/client/model.js');
let bad = 0;
const ok = (c, t) => {
    console.log((c ? 'ok   ' : 'FAIL ') + t);
    if (!c) bad++;
  },
  skin = {
    width: 64,
    height: 64,
    getContext: () => ({
      getImageData: () => ({
        data: [9, 9, 9, 255]
      })
    })
  },
  P = new THREE.Vector3(),
  HOME = { x: 0, y: 0, z: 0, yaw: 0 };
const trollBody = () => buildTroll(6, new THREE.Scene()).body,
  bodies = {
    player: () => humanoid(buildCharacter(null, { size: 12, armW: 4, skin })),
    goblin: () => humanoid(buildCharacter(null, { size: 10, armW: 3, skin })),
    small: () => humanoid(buildCharacter(null, { size: 8, armW: 3, skin })),
    troll: trollBody
  };
const joints = b => [b.hips, b.upper, b.head, b.armR, b.armR.lower, b.armL, b.armL.lower, b.legR, b.legR.lower, b.legL, b.legL.lower
  ],
  sane = b => joints(b).every(o => ['x', 'y', 'z'].every(k => Number.isFinite(o.rotation[k]) && Number.isFinite(o.position[k])));
/** how deep forearm and hand are in the head or the chest (pixels; their own half thickness is 2) */
function depth(b) {
  b.root.updateMatrixWorld(true);
  let w = -9;
  const m = b.m;
  for (const a of [b.armL, b.armR])
    for (const t of [.35, .6, .86])
      for (const [o, x0, y1, z0] of [
          [b.head, 4, 8, 4],
          [b.upper, 4, m.dims.size, 2]
        ]) {
        P.set(0, -m.dims.seg * t, 0);
        a.lower.localToWorld(P);
        o.worldToLocal(P);
        P.divideScalar(PX);
        w = Math.max(w, Math.min(x0 - Math.abs(P.x), Math.min(P.y, y1 - P.y), z0 - Math.abs(P.z)));
      }
  return w;
}
const low = b => {
  let y = 9;
  b.root.updateMatrixWorld(true);
  for (const l of [b.legR, b.legL]) {
    P.set(0, -b.leg[1], 0);
    l.lower.localToWorld(P);
    y = Math.min(y, P.y);
    P.set(0, -b.leg[0], 0);
    l.localToWorld(P);
    y = Math.min(y, P.y);
  }
  P.set(0, 0, 0);
  b.upper.localToWorld(P);
  y = Math.min(y, P.y);
  P.set(0, b.trunk, 0);
  b.upper.localToWorld(P);
  y = Math.min(y, P.y);
  P.set(0, 2 * b.skull, 0);
  b.head.localToWorld(P);
  return Math.min(y, P.y);
};
console.log(CLIPS.size + ' clips');
for (const [who, make] of Object.entries(bodies)) {
  const b = make(),
    A = new Animator(b);
  let nan = null,
    worst = [-9],
    sunk = [9],
    floats = [-9];
  for (const c of CLIPS.values())
    for (let i = 0; i <= 40; i++) {
      const t = i / 40 * c.dur * .998;
      A.cut();
      A.add(c.name, t, {
        a: demoOf(c, t)
      });
      A.update(1 / 60, HOME, 0);
      if (!sane(b)) {
        nan ||= [c.name, t];
        continue;
      }
      if (b.clear) {
        const d = depth(b);
        if (d > worst[0]) worst = [d, c.name, t];
      }
      if (A.pose.air < .01 && A.pose.seatK < .01 && !A.pose.feet.length && c.name !== 'gone') {
        const y = low(b) / b.kL - Math.max(0, A.pose.y);
        if (y < sunk[0]) sunk = [y, c.name, t];
        if (y > floats[0] && Math.abs(A.pose.rx) < .3) floats = [y, c.name, t];
      }
    }
  const s = x => `${x[0].toFixed(3)} (${x[1]} at ${(x[2] || 0).toFixed(2)})`;
  ok(!nan, `${who}: all numbers are sound ${nan || ''}`);
  if (b.clear) ok(worst[0] < -.4, `${who}: no hand in the head or chest: ${s(worst)}`);
  ok(sunk[0] > -.04, `${who}: nothing sinks into the floor: ${s(sunk)} m`);
  ok(floats[0] < .25, `${who}: nobody floats: ${s(floats)} m`);
}

// soft bodies (vanilla/avatar/client/soft.js): the chest trails behind a sudden bend, comes to rest, never leaves its limits, and does the same at 12 pictures a second as at 60
{
  const { chest } = await load('vanilla/avatar/client/soft.js');
  const run = (fps, move, T = 3) => {
    const root = new THREE.Group(),
      body = new THREE.Group(),
      obj = new THREE.Group();
    root.add(body);
    body.position.y = .4;
    body.add(obj);
    const m = {
        soft: 1,
        attach: { body }
      },
      o = { obj, baseX: -.5, side: 1, bounce: .5, floppy: .3 };
    let top = 0,
      z = 0;
    for (let i = 0; i <= T * fps; i++) {
      move(root, i / fps);
      chest(m, o, 1 / fps);
      top = Math.max(top, Math.abs(obj.rotation.x + .5));
      z = Math.max(z, Math.abs(obj.rotation.z));
    }
    return {
      top,
      z,
      rest: Math.abs(obj.rotation.x + .5) + Math.abs(obj.rotation.z),
      sane: Number.isFinite(obj.rotation.x + obj.scale.y)
    };
  };
  const hop = (r, t) => {
      r.position.y = Math.max(0, Math.sin(Math.min(1, t / .35) * Math.PI)) * .3;
    },
    a = run(60, hop),
    b = run(12, hop),
    w = run(60, (r, t) => {
      r.rotation.y = Math.min(1, t / .2) * 1.5;
    }),
    jump = run(60, (r, t) => {
      r.position.x = t > .5 ? 40 : 0;
    }),
    wild = run(20, (r, t) => {
      r.position.y = Math.sin(t * 25) * .5;
      r.rotation.set(Math.sin(t * 19), t * 9, 0);
    });
  ok(a.top > .06 && a.rest < .01 && Math.abs(a.top - b.top) < .06,
    `soft: a hop swings it by ${a.top.toFixed(2)} (${b.top.toFixed(2)} at 12 pictures a second) and it comes to rest`
    );
  ok(w.z > .02 && w.rest < .01, `soft: a quick turn swings it sideways by ${w.z.toFixed(2)}`);
  ok(jump.top < .01, 'soft: out of the smoke somewhere else, no whiplash');
  ok(wild.sane && wild.top < .42 && wild.z < .26,
    `soft: whatever she does it stays on her (${wild.top.toFixed(2)}, ${wild.z.toFixed(2)})`);
}

// the succubus is all soft lines: no elbow over 75 and no knee over 80 degrees in what she shows for long (client/anim/clips/succubus.js). On her haunches or curled up she folds completely
{
  const b = bodies.player(),
    folded = new Set(['suc.arrive', 'suc.leave', 'suc.fall', 'suc.perch', 'suc.leap', 'suc.preen']),
    bad = [];
  for (const c of CLIPS.values()) {
    if (!c.name.startsWith('suc.') || folded.has(c.name)) continue;
    let e = 0,
      k = 0,
      te = 0;
    for (let i = 0; i <= 40; i++) {
      const t = i / 40 * c.dur * .998,
        A = new Animator(b);
      A.cut();
      A.add(c.name, t, {
        a: demoOf(c, t)
      });
      A.update(1 / 60, HOME, 0);
      const q = Math.max(-b.armR.lower.rotation.x, -b.armL.lower.rotation.x);
      if (q > e) {
        e = q;
        te = t;
      }
      k = Math.max(k, b.legR.lower.rotation.x, b.legL.lower.rotation.x);
    }
    if (e > 1.31 || k > 1.4) bad.push(
      `${c.name}: elbow ${Math.round(e * 57.3)} at ${te.toFixed(1)}, knee ${Math.round(k * 57.3)}`);
  }
  ok(!bad.length, 'the succubus has no sharp bends' + (bad.length ? ': ' + bad.join('; ') : ''));
}

{
  let open = [0];
  const b = bodies.player();
  for (const c of CLIPS.values()) {
    if (!c.loop || c.start !== undefined || c.round || c.hold || c.group === 'going down') continue;
    const get = t => {
        const A = new Animator(b);
        A.cut();
        A.add(c.name, t, { a: typeof c.demo === 'function' ? c.demo(0) : c.demo });
        A.update(1 / 60, HOME, 0);
        return joints(b).flatMap(o => [o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w]);
      },
      x = get(1e-4),
      y = get(c.dur - 1e-4);
    let d = 0;
    for (let i = 0; i < x.length; i += 4) {
      const q = Math.abs(x[i] * y[i] + x[i + 1] * y[i + 1] + x[i + 2] * y[i + 2] + x[i + 3] * y[i + 3]);
      d = Math.max(d, 2 * Math.acos(Math.min(1, q)));
    }
    if (d > .25) open.push([c.name, +d.toFixed(2)]);
  }
  ok(open.length === 1, 'loops close' + (open.length > 1 ? ': ' + open.slice(1).join(' ') : ''));
}

// a troll that runs evenly holds its body still although its place comes only 20 times a second (it once trembled: half a block at the head); it does lean into a start
{
  const { ahead } = await load('vanilla/trolls/client/model.js'), v = { quick: 0, want: 0, sp: 0 }, lean = [];
  let p = 0,
    r = 0;
  for (let i = 0; i < 180; i++) {
    if (i % 3 === 0) p += 4.7 / 20;
    const x = r;
    r += (p - r) * Math.min(1, 15 / 60);
    const sp = (r - x) * 60;
    v.sp += (sp - v.sp) * Math.min(1, 5 / 60);
    ahead(v, sp, 1 / 60);
    lean.push((v.want - v.sp) * .16);
  }
  const still = lean.slice(120),
    wob = Math.max(...still) - Math.min(...still);
  ok(wob < .02 && Math.max(...lean) > .08,
    `troll: runs without trembling (${wob.toFixed(4)}) and leans into a start (${Math.max(...lean).toFixed(2)})`);
}

// the example from the design: run, take out a sword, jump, take it out again: three clips, both at once
{
  const b = bodies.player(),
    A = new Animator(b),
    run = { sp: 5, run: 1, fast: 0, move: 1, stride: 1 };
  let legs = 0;
  for (let i = 0; i < 40; i++) {
    A.add('move', i / 60 * 1.6, { a: run });
    if (i === 10) A.play('draw.sword');
    A.update(1 / 60, HOME, 1);
    if (i === 20) legs = b.legR.rotation.x;
  }
  const arm = A.own.armR;
  const B = new Animator(bodies.player());
  for (let i = 0; i <= 20; i++) {
    B.add('move', i / 60 * 1.6, { a: run });
    B.update(1 / 60, HOME, 1);
  }
  ok(Math.abs(B.body.legR.rotation.x - legs) < 1e-6,
    'running and drawing the sword: the legs run exactly as without it');
  ok(arm === 'draw.sword' || arm === '', 'the drawing arm has one owner');
  const C = new Animator(bodies.player());
  C.play('cry');
  for (let i = 0; i < 40; i++) {
    C.add('move', i / 60 * 1.6, { a: run });
    if (i === 30) C.play('draw.sword');
    C.update(1 / 60, HOME, 1);
  }
  ok(C.own.armL === 'cry' && C.own.armR === 'draw.sword' && C.own.legs === '',
    'crying, running and drawing a sword at once: left hand cries, right hand draws, legs run');
}

// any clip after any other: the joints never jump further in a frame than the fastest clip itself moves
{
  const b = bodies.player(),
    A = new Animator(b),
    names = [...CLIPS.keys()].filter(n => CLIPS.get(n).layer >= 3 && n !== 'gone');
  let top = [0],
    seed = 7,
    prev = '';
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  let last = null,
    step = 0;
  for (let n = 0; n < 1500; n++) {
    const was = prev,
      c = CLIPS.get(names[Math.floor(rnd() * names.length)]),
      t0 = rnd() * c.dur * .5;
    for (let i = 0; i < 12; i++) {
      const t = t0 + i / 60;
      A.add('move', 0, {
        a: { move: 0, run: 0, fast: 0 }
      });
      A.add(c.name, t, {
        a: demoOf(c, t)
      });
      prev = c.name;
      A.update(1 / 60, HOME, 0);
      const q = [b.upper, b.head, b.armR, b.armL].map(o => o.quaternion.clone());
      if (last && i === 0) q.forEach((x, j) => {
        const d = 2 * Math.acos(Math.min(1, Math.abs(x.dot(last[j]))));
        const over = d - step * 1.3;
        if (over > top[0] && c.name !== was) top = [over, c.name, was, j];
      });
      else if (last) step = Math.max(...q.map((x, j) => 2 * Math.acos(Math.min(1, Math.abs(x.dot(last[j]))))));
      last = q;
    }
  }
  ok(top[0] < .6,
    `any clip can follow any other: the first frame moves a joint at most ${(top[0] * 57.3).toFixed(0)} degrees more than the one before (${top[1]} after ${top[2]})`
    );
}

// nothing jumps: played at 60 frames a second no hand, knee or head is suddenly somewhere else. Where a long act goes on from another place it says so (`cuts`), then the body carries itself over
{
  const { Stage } = await load('vanilla/mimes/client/props.js'), b = bodies.player(), st = new Stage(new THREE.Scene(), 0, 0, 0, 0),
    found = [], pts = () => {
      b.root.updateMatrixWorld(true);
      const o = [];
      for (const [l, L] of [
          [b.armR, b.arm],
          [b.armL, b.arm],
          [b.legR, b.leg],
          [b.legL, b.leg]
        ]) o.push(l.localToWorld(new THREE.Vector3(0, -L[0], 0)), l.lower.localToWorld(new THREE.Vector3(0, -L[1],
        0)));
      o.push(b.head.localToWorld(new THREE.Vector3(0, .2, .2)));
      return o;
    };
  for (const c of CLIPS.values()) {
    if (c.name === 'down.bolt') continue;
    const A = new Animator(b),
      F = [];
    A.cut();
    for (let i = 0; i / 60 < Math.min(c.dur * (c.loop ? 1.1 : 1), 40); i++) {
      const t = i / 60;
      A.add(c.name, t, {
        a: c.group === 'pantomime' ? {
          ...demoOf(c, t),
          place: st.place
        } : demoOf(c, t)
      });
      A.update(1 / 60, HOME, 0);
      F.push(pts());
    }
    const d = F.slice(1).map((q, i) => q.map((x, j) => x.distanceTo(F[i][j])));
    for (let i = 3; i < d.length - 1; i++) d[i].forEach((x, j) => {
      if (x > .28 && x > 2.6 * Math.max(d[i - 1][j], d[i + 1][j]) + .05) found.push(
        `${c.name} at ${((i + 1) / 60).toFixed(2)}: ${(x * 100).toFixed(0)} cm`);
    });
  }
  ok(!found.length, 'no clip has a jump of one frame in it ' + found.join(', '));
}

// a hand goes where a clip tells it, whatever the trunk does
{
  const { clip } = await load('client/anim/clip.js');
  clip('test.hand', {
    pose(p) {
      p.trunk(.2, .3, -.1);
      p.hand(1, .3, 1.3, .4);
      p.hand(-1, -.2, 1.45, .42);
    }
  });
  for (const w of ['player']) {
    const b = bodies[w](),
      A = new Animator(b);
    for (let i = 0; i < 30; i++) {
      A.add('test.hand', i / 60);
      A.update(1 / 60, HOME);
    }
    b.root.updateMatrixWorld(true);
    const k = 1,
      tip = a => a.lower.localToWorld(new THREE.Vector3(0, -b.arm[1], 0)),
      l = tip(b.armL),
      r = tip(b.armR),
      d = Math.max(l.distanceTo(P.set(.3 * k, 1.3 * k, .4 * k)), r.distanceTo(new THREE.Vector3(-.2 * k, 1.45 * k,
        .42 * k)));
    ok(d < .06, `${w}: a hand goes to its point (${(d * 100).toFixed(1)} cm off)`);
  }
  CLIPS.delete('test.hand');
}

// the two halves of a limb meet in one plane
{
  const m = buildCharacter(null, { skin }),
    l = m.P.legR;
  l.lower.rotation.x = 1.2;
  updateJoint(l);
  m.root.updateMatrixWorld(true);
  const inner = o => {
    const g = o.geometry.attributes.position;
    let r = null;
    for (const i of new Set(o.geometry.index.array)) {
      P.fromBufferAttribute(g, i);
      if (Math.abs(P.z + 2 * PX) < 1e-5 && P.x > 0) {
        const y = P.y;
        if (r === null || (o === l ? y < r.y : y > r.y)) r = P.clone();
      }
    }
    return o.localToWorld(r);
  };
  ok(inner(l).distanceTo(inner(l.lower)) < 1e-4,
    'inside the bend the edges meet: nothing overlaps, nothing flickers');
}

// the things of the mimes: on the stage they are where the mime is, visible, and each act that says it uses something shows it
{
  const { Stage, PROPS, stillFor } = await load('vanilla/mimes/client/props.js'), scene = new THREE.Scene();
  let threw = false;
  try {
    new Stage(scene, 0, 0, 0, undefined);
  } catch (e) {
    threw = true;
  }
  ok(threw, 'a stage without a direction is an error, not an invisible stage');
  const none = [];
  for (const c of CLIPS.values())
    if (c.uses && c.uses !== 'glass') {
      const b = bodies.player(),
        A = new Animator(b),
        st = new Stage(scene, 3, 1, 2, 1.1);
      let seen = false;
      for (let t = 0; t < c.dur; t += .1) {
        A.add(c.name, t, {
          a: {
            ...demoOf(c, t),
            place: st.place
          }
        });
        A.update(.1, { x: 3, y: 1, z: 2, yaw: 1.1 });
        for (const [n] of A.pose.props)
          if (!PROPS.includes(n) && n !== 'string') none.push(n);
        st.show(A.pose.props);
        st.update(.1);
        for (const q of st.all.values())
          if (q.t.g.visible) seen = true;
      }
      if (!seen && !stillFor(c.name === 'air.walk' ? 'floor' : c.name).length) none.push(c.name);
      st.dispose();
    } ok(!none.length, 'every act that uses a thing shows it, or stands where it is ' + none);
}
void partsOf;
console.log(bad ? bad + ' FAILED' : 'all good');
process.exit(bad ? 1 : 0);
