// Sky, clouds, wind and shared heat: the parts every player must agree on.
import fs from 'fs';
import { check, testServer } from './kit.mjs';
import { sunAngle, cloudMap, cloudLevels, CLOUD } from '../../shared/atmosphere/atmosphere.js';
import { SkyPalette } from '../../client/render/sky/SkyPalette.js';
import { defaults, sanitize } from '../../vanilla/avatar/appearance.js';
const { ok, end } = check('atmosphere');
const json = n => JSON.parse(fs.readFileSync(new URL(`../../shared/resources/${n}.json`, import.meta.url)));

// the sun's path: noon, sunset, midnight and sunrise stay where the clock says; the horizon takes longer
ok([0, .25, .5, .75].every(u => Math.abs(sunAngle(u) - u) < 1e-9),
  'the sun is at the right place at 12:00, 18:00, 00:00 and 06:00');
let mono = true;
for (let i = 0; i < 1000; i++)
  if (sunAngle((i + 1) / 1001) <= sunAngle(i / 1001)) mono = false;
const slow = (sunAngle(.26) - sunAngle(.24)) / .02;
ok(mono && slow < .6, `it never runs backwards and lingers at sunset (${slow.toFixed(2)}x speed)`);

// clouds: cover is exact, the map tiles
for (const c of [.27, .6, 1]) {
  let n = 0;
  for (let i = 0; i < CLOUD.N ** 2; i++)
    if (cloudLevels(i, c)) n++;
  ok(Math.abs(n / CLOUD.N ** 2 - c) < .005,
    `cover ${c}: ${(n / CLOUD.N ** 2 * 100).toFixed(1)} % of the sky is cloud`);
}
ok(cloudMap() === cloudMap(), 'the cloud map is built once');

// sky colours: smooth all day, for every profile, and biomes blend
const cfg = json('sky'),
  P = new SkyPalette(cfg);
let jump = 0;
for (const name of Object.keys(cfg.profiles)) {
  P.setBiomes([
    [name, 1]
  ], true);
  let last = null;
  for (let i = 0; i <= 2400; i++) {
    const v = P.eval(i / 2400),
      now = [...v.zenith, ...v.horizon, ...v.light];
    if (last) now.forEach((x, k) => {
      jump = Math.max(jump, Math.abs(x - last[k]));
    });
    last = now;
  }
}
ok(jump < .05, `no sudden colour change in any profile (largest step ${jump.toFixed(3)})`);
P.setBiomes([
  ['default', 1]
], true);
const a = P.eval(0).horizon.slice();
P.setBiomes([
  ['blossom', 1]
]);
P.update(cfg.blendSeconds / 2);
const mid = P.eval(0).horizon.slice();
P.update(cfg.blendSeconds);
const b = P.eval(0).horizon.slice();
ok(Math.abs(mid[1] - (a[1] + b[1]) / 2) < .01 && Math.abs(a[1] - b[1]) > .02,
  'crossing into another biome blends the sky over a few seconds');

// server: weather, wind that is the same for everyone, heat aboard = heat in the world
const { server } = await testServer(), get = n => server.container.get(n), wind = get('wind'), weather = get('system:weather'), step =
  n => {
    for (let i = 0; i < n; i++) weather.update(.05);
  };
const lo = wind.at(5000, 64, 5000),
  hi = wind.at(5000, 200, 5000);
ok(Math.hypot(hi.x, hi.z) > Math.hypot(lo.x, lo.z) * 1.5 && hi.y === 0,
  `the breeze is stronger higher up (${Math.hypot(lo.x, lo.z).toFixed(1)} -> ${Math.hypot(hi.x, hi.z).toFixed(1)} blocks/s)`
  );
weather.set('rain');
step(20 * 40);
ok(weather.state.v.cover === 1 && weather.state.v.gloom >= .74 && weather.state.v.fall > .5,
  'rain weather closes the sky and it rains');
weather.set('clear');
step(20 * 40);
ok(weather.state.v.cover < .36 && weather.state.v.gloom === 0 && weather.state.v.fall === 0 && weather.state.v.rainbow > 0,
  'and it clears again, with a rainbow');
wind.hot.set(1, { x: 5000, y: 100, z: 5000, n: 1 });
const on = wind.at(5000, 104, 5000).y,
  off = wind.at(5010, 104, 5000).y,
  above = wind.at(5000, 125, 5000).y;
wind.hot.clear();
ok(on > 3 && off === 0 && above === 0,
  `a burner aboard makes the same updraft as a fire (${on.toFixed(1)} blocks/s 4 blocks up, none beside it or far above)`
  );

// appearance: every outfit's hat and tail exist, painters exist for all, tall outfits only on the tallest body
const o = json('appearance'),
  paint = fs.readFileSync(new URL('../../vanilla/avatar/client/paint.js', import.meta.url), 'utf8');
ok(o.outfits.every(x => new RegExp(`\\n  ${x.id}\\(P, d`).test(paint)),
  `all ${o.outfits.length} outfits have a painter`);
ok(o.outfits.every(x => (!x.headwear || o.headwear.some(h => h.id === x.headwear)) && (!x.tail || o.tails.some(h =>
  h.id === x.tail))), 'their hats and tails exist');
ok(o.outfits.every((x, i) => !x.tall || sanitize({
  ...defaults(o),
  size: 0,
  outfit: i
}, o).size === o.sizes.length - 1), 'outfits cut for the tallest body set that height');
end();
