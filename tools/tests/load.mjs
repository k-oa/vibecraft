// Test helpers: load resources and modules from disk (Node), build the shared services, start a server, fake clients.
import './seed.mjs';
import '../../shared/native/load.js';
import fs from 'node:fs';
import { loadGameResources } from '../../shared/resources/index.js';
import { loadModules } from '../../vanilla/modules.js';
import { Container } from '../../shared/ecs/index.js';
import { registerContent } from '../../shared/registry/content.js';
import { createTerrain } from '../../shared/worldgen/Terrain.js';
import { createServer } from '../../server/ServerApp.js';
import { loopbackPair, Endpoint } from '../../shared/net/Transport.js';
const dir = new URL('../../shared/resources/', import.meta.url);
const TEST_ANIMALS = JSON.parse(fs.readFileSync(new URL('./animals.json', import.meta.url), 'utf8'));
export const nodeReader = n => JSON.parse(fs.readFileSync(new URL(n + '.json', dir), 'utf8'));

/** rivers: false = a world without rivers (fast to look at as a whole; rust/src/rivers.rs is tiles of drainage) */
export async function shared(side = null, {
  layeredSand = false,
  rivers = true,
  seed
} = {}) { // seed: a player's world (a report's seed)
  const game = await loadModules(side);
  const res = await loadGameResources(game, nodeReader);
  if (layeredSand) res.blocks = {
    ...res.blocks,
    layeredSand: true
  };
  if (seed !== undefined) res.worldgen = {
    ...res.worldgen,
    seed
  };
  const k = registerContent(new Container(), res);
  const registry = k.get('registry'),
    liquids = k.get('liquids'),
    shapes = k.get('shapes'),
    terrain = createTerrain(rivers || !res.worldgen.relief ? res.worldgen : {
      ...res.worldgen,
      relief: {
        ...res.worldgen.relief,
        rivers: {
          ...res.worldgen.relief.rivers,
          off: true
        }
      }
    }, registry, liquids);
  return { res, game, registry, liquids, shapes, terrain, materials: k.get('materials') };
}

/** a real server whose errors fail the test (they are thrown out of tick()) */
export async function testServer(opts = {}) {
  const game = await loadModules('server', opts.modules, opts.extensions),
    res = await loadGameResources(game, nodeReader);
  if (!opts.biomes) res.worldgen = {
    ...res.worldgen,
    biomes: null
  }; // mechanics tests run on the classic terrain
  if (opts.layeredSand) res.blocks = {
    ...res.blocks,
    layeredSand: true
  }; // sand in 8 levels is switched off in the game (blocks.json), its code is still tested
  if (opts.animals !== false) {
    const have = new Set(res.critters.kinds.map(k => k.name)),
      extra = TEST_ANIMALS.kinds.filter(k => !have.has(k.name));
    res.critters = {
      ...res.critters,
      kinds: [...res.critters.kinds, ...extra]
    };
    const [about, ...more] = res.spawn.rounds;
    res.spawn = {
      ...res.spawn,
      rounds: [{
        ...about,
        rules: [...TEST_ANIMALS.spawn.filter(r => !opts.biomes || !r.classic), ...about.rules]
      }, ...more]
    };
  } // test bodies (animals.json)
  if (opts.patch) opts.patch(res);
  const server = await createServer(res, {
    game,
    onError: (where, err) => {
      err.message = where + ': ' + err.message;
      throw err;
    },
    ...opts
  });
  // tests build with whatever they need; those about surviving ask for it: { survival: true }
  if (!opts.survival) {
    const { c } = server.container.get('ecs');
    server.container.get('events').on('join', s => {
      const abilities = c.abilities?.get(s.e);
      if (abilities) abilities.creative = true;
    });
  }
  return { server, res, game };
}

/**
 * A fake client over the real codec (loopback transport): records every decoded message.
 * cl.send(name, fields), cl.of(name) -> messages received, cl.last(name).
 */
export function fakeClient(server, name = 't', syncRadius = 160) {
  const [a, b] = loopbackPair();
  const ep = new Endpoint(a, server.schema, 's2c', {
    onError: e => {
      throw e;
    }
  });
  const inbox = [];
  ep.unhandled = m => inbox.push(m);
  server.addClient(b);
  ep.send('hello', { fingerprint: server.schema.fingerprint, name, syncRadius });
  return {
    ep,
    inbox,
    send: (t, f = {}) => ep.send(t, f),
    of: t => inbox.filter(m => m.$type === t),
    last: t => inbox.filter(m => m.$type === t).pop(),
    /** the moments of this name it was told about (effects.json) */ fx: name => {
      const n = server.container.get('system:effects').names.indexOf(name);
      return inbox.filter(m => (m.$type === 'effect' || m.$type === 'effect_at') && m.n === n);
    },
    close: () => a.close()
  };
}
