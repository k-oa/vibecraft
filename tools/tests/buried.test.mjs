// vanilla/buried: how deep a point lies in a block (the real shapes: slab, snow layer, stairs), and which part of a body is in the ground or in a wall.
import { createRequire } from 'node:module';
import { check, arena } from './kit.mjs';
globalThis.THREE = createRequire(import.meta.url)('../../client/lib/three.min.js');
const { THREE } = await import('../../client/lib/three.js'), { depthIn, deepest } = await import('../../vanilla/buried/depth.js');

const { ok, end } = check('buried'), { floor, put, X, Y, Z, get } = await arena();
floor();
const ph = get('physics'),
  near = (a, b) => Math.abs(a - b) < .01,
  d = (x, y, z) => {
    const r = depthIn(ph, X + x, Y + y, Z + z);
    return r ? r.d : 0;
  };
put(0, 0, 0, 'stone_slab', 0);
put(2, 0, 0, 'snow_layer', 3);
put(4, 0, 0, 'stone_stairs', 0);
put(6, 0, 0, 'stone');
put(6, 1, 0, 'stone');

// ---- points
ok(d(.5, .7, .5) === 0 && d(.5, 1.5, .5) === 0, 'above a slab, a point is in the open');
ok(near(d(.5, .2, .5), .3), `0.3 into a slab: ${d(.5, .2, .5).toFixed(3)}`);
ok(near(d(2.5, .2, .5), 3 / 8 - .2), `into a snow layer of 3 eighths: ${d(2.5, .2, .5).toFixed(3)}`);
ok(near(d(4.5, .2, .25), .3) && near(d(4.5, .2, .75), .8),
  `stairs: the low half (${d(4.5, .2, .25).toFixed(2)}) and the tall half (${d(4.5, .2, .75).toFixed(2)})`);
ok(near(d(6.5, .1, .5), 1.9), `the foot of a wall two high: ${d(6.5, .1, .5).toFixed(3)}`);
ok(near(d(.5, -.25, .5), .75), `through the floor and the slab on it: ${d(.5, -.25, .5).toFixed(3)}`);

// ---- a body of two boxes (legs below, an arm to the side): where it stands decides what is found
const body = (x, z, legs, armX = 0) => {
  const g = new THREE.Group(),
    leg = new THREE.Mesh(new THREE.BoxGeometry(.25, .7, .25)),
    arm = new THREE.Mesh(new THREE.BoxGeometry(.2, .6, .2));
  leg.name = 'legs';
  arm.name = 'arm';
  leg.position.set(0, .35 + legs, 0);
  arm.position.set(armX, 1.1, 0);
  g.add(leg, arm);
  g.position.set(X + x, Y, Z + z);
  return g;
};
ok(deepest(ph, body(10.5, 3.5, 0), Y) === null, 'standing on the floor: nothing');
ok(deepest(ph, body(.5, .5, .5), Y + .5) === null, 'standing on a slab: nothing');
const sunk = deepest(ph, body(10.5, 3.5, -.4), Y);
ok(sunk && sunk.kind === 'ground' && sunk.part === 'legs' && near(sunk.d, .4),
  `legs 0.4 in the floor are in the ground: ${JSON.stringify(sunk && { kind: sunk.kind, part: sunk.part, d: +sunk.d.toFixed(2) })}`
  );
ok(deepest(ph, body(10.5, 3.5, -.1), Y) === null, 'a tenth of a block is allowed (boxes meet the floor)');
const wall = deepest(ph, body(5.8, .5, 0, .6), Y);
ok(wall && wall.kind === 'block' && wall.part === 'arm',
  `an arm in the wall beside is in a block, not in the ground: ${JSON.stringify(wall && { kind: wall.kind, part: wall.part })}`
  );
end();
