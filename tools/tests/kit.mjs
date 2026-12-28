// What every test needs: `check` (ok / end), `arena` (a server, a player and a flat stone floor high in the air), `pace` for limits on time, `quick`.
//   const { ok, end } = check('belt'); const { floor, put, ticks, X, Y, Z } = await arena(); floor(); put(0, 0, 0, 'shaft'); ticks(5); ok(...); end();
import { testServer, fakeClient, shared } from './load.mjs';
export { testServer, fakeClient, shared };

/** node tools/test.mjs --quick: a smaller world, fewer rounds */
export const quick = !!process.env.VC_QUICK;

/** ok(condition, text) prints a line for each check; fail(text) without a condition; end() says how it went and leaves */
export function check(what = '') {
  let bad = 0;
  const ok = (c, t) => {
    console.log((c ? 'ok   ' : 'FAIL ') + t);
    if (!c) bad++;
    return !!c;
  };
  return {
    ok,
    fail: t => ok(false, t),
    get bad() {
      return bad;
    },
    end() {
      console.log(bad ? bad + ' FAILED' : `all ${what ? what + ' tests ' : ''}passed`);
      process.exit(bad ? 1 : 0);
    }
  };
}

/** how much slower than a good moment this machine is now (1 or more): multiply limits on time by it */
export function pace() {
  let best = 1e9;
  for (let n = 0; n < 5; n++) {
    const t = performance.now(),
      m = new Map();
    let x = 1;
    for (let i = 0; i < 60000; i++) {
      x = Math.imul(x, 48271) + i | 0;
      m.set(x & 16383, i);
    }
    best = Math.min(best, performance.now() - t + (m.size ? 0 : 1));
  }
  return Math.max(1, best / 2.2);
}

/**
 * A server with one player, and an empty place at X, Y, Z (150 blocks up) to build in. Everything a test asks for by name comes with it:
 * server get c world reg items id ticks · cl s p a (the fake client, its session, position, avatar) · ph st ents status (machines, structure, entities, vanilla/status).
 * Nothing disturbs: no hunger or heat, clear weather that stays, nothing falls for want of support, and the floor counts as natural ground.
 *   structure: true   what hangs in the air falls (off while the floor is laid)      bare: true   change nothing, only put the player there
 */
export async function arena({
  structure = false,
  bare = false,
  ...options
} = {}) {
  const { server, res } = await testServer(options), k = server.container, get = n => k.get(n), cl = fakeClient(server), c = get(
    'ecs').c, world = get('world'), reg = get('registry');
  const id = n => reg.id(n),
    ticks = n => {
      for (let i = 0; i < n; i++) server.tick();
    };
  ticks(40);
  const s = [...get('sessions')][0],
    p = c.pos.get(s.e),
    a = c.avatar.get(s.e),
    X = Math.round(p.x),
    Z = Math.round(p.z),
    Y = 150,
    st = get('system:structure'),
    ents = get('entities');
  if (!bare) {
    get('system:survival').on = false;
    get('system:weather').set('clear', true);
    get('commands').run(s, 'weather hold');
    if (!structure) st.enabled = false;
    const nat = world.isNatural.bind(world);
    world.isNatural = (x, y, z) => (structure ? y < Y : y === Y - 1) || nat(x, y, z);
  }
  /** an empty stone floor: away with all things, r blocks to every side, h high, the player at `at`, then `wait` ticks. layers = cell-state layers to empty */
  function floor({
    r = 14,
    h = 8,
    at = [-12, -12],
    wait = 60,
    layers = []
  } = {}) {
    if (structure) st.enabled = false;
    for (const l of layers)
      for (let i = -r; i <= r; i++)
        for (let j = -r; j <= r; j++)
          for (let y = -1; y < h; y++) l.set(X + i, Y + y, Z + j, 0);
    for (const [e] of [...c.prefab])
      if (c.pos.get(e) && !c.anchor.has(e)) ents.remove(e);
    for (let i = -r; i <= r; i++)
      for (let j = -r; j <= r; j++) {
        world.setCell(X + i, Y - 1, Z + j, id('stone'), 0, 0);
        for (let y = 0; y < h; y++) world.setCell(X + i, Y + y, Z + j, 0, 0, 0);
      }
    Object.assign(p, { x: X + at[0], y: Y, z: Z + at[1] });
    if (structure) st.enabled = true;
    ticks(wait);
  }
  /** a block by name at a place counted from the middle of the floor */
  const put = (x, y, z, block, state = 0) => world.set(X + x, Y + y, Z + z, typeof block === 'string' ? id(
    block) : block, state);
  return {
    server,
    res,
    k,
    get,
    cl,
    c,
    world,
    reg,
    items: get('items').byName,
    id,
    ticks,
    s,
    p,
    a,
    X,
    Y,
    Z,
    st,
    ph: get('system:physicsWorld'),
    status: get('system:status'),
    ents,
    floor,
    put
  };
}
