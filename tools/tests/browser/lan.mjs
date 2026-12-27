// Browser test of local network play: two pages with a fake LAN layer (fakeLan.js). The first finds no game and
// hosts; the second finds it and joins; both see each other; a block placed by the host reaches the guest; when the
// guest closes, the host sees them leave.
//   python3 -m http.server 8123 (repo root), then: node tools/tests/browser/lan.mjs [http://127.0.0.1:8123]
import fs from 'node:fs';

/** the named one, else an installed package, else where tools/dev/vc.mjs finds it too */
async function findPlaywright() {
  if (process.env.VC_PLAYWRIGHT) return import(process.env.VC_PLAYWRIGHT);
  try {
    return await import('playwright');
  } catch (error) {
    if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
    return import('/opt/npm-tools/node_modules/playwright/index.mjs');
  }
}
const { chromium } = await findPlaywright();
const browserPath = process.env.VC_CHROME || ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(f => fs.existsSync(f));
const base = (process.argv[2] || 'http://127.0.0.1:8123') + '/client/index.html';
const fake = fs.readFileSync(new URL('./fakeLan.js', import.meta.url), 'utf8');
let fails = 0;
const ok = (c, m) => {
  console.log((c ? 'ok   ' : 'FAIL ') + m);
  if (!c) fails++;
};
const browser = await chromium.launch({
  executablePath: browserPath,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
});
const ctx = await browser.newContext({
  viewport: { width: 640, height: 360 }
});
await ctx.addInitScript(fake);
await ctx.addInitScript(() => {
  localStorage.vibecraftOptions = JSON.stringify({
    radius: 64,
    res: .5,
    antialias: false,
    workers: 1,
    volume: 0,
    clouds: false,
    shadows: false
  });
}); // two games at once on a machine without a graphics card
const errs = [];
async function open(tag) {
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(tag + ' pageerror: ' + e.message));
  page.on('console', m => {
    if (m.type() === 'error' && !/404|Failed to load resource/.test(m.text())) errs.push(tag + ': ' + m
    .text());
  });
  await page.goto(base);
  for (let i = 0; i < 90; i++) {
    await page.waitForTimeout(1000);
    if (await page.evaluate(() => {
        const l = document.getElementById('loading');
        return !!(globalThis.vibecraft && l && l.style.display === 'none');
      })) break;
  }
  await page.evaluate(() => document.querySelector('[data-act=done]')?.click());
  return page;
}
/** closes a page. Its goodbye goes out first: a browser may end a page before a message from `pagehide` is sent (a real connection is closed by the system) */
const leave = async p => {
  await p.evaluate(() => dispatchEvent(new Event('pagehide')));
  await p.waitForTimeout(100);
  await p.close({ runBeforeUnload: true });
};
const players = p => p.evaluate(() => {
  const c = vibecraft.container.get('ecs').c;
  return [...c.player.values()].map(x => x.name).sort();
});
const mode = p => p.evaluate(() => vibecraft.net.mode);
const host = await open('host');
await host.evaluate(() => {
  globalThis.heard = [];
  vibecraft.net.on('say', m => heard.push(m.text));
  vibecraft.net.on('command_result', m => heard.push('result: ' + JSON.stringify(m)));
});
ok(await mode(host) === 'lan-host', 'the first player finds no game on the network and hosts');
const guest = await open('guest');
ok(await mode(guest) === 'lan-guest', 'the second player finds it and joins');
await host.waitForTimeout(1500);
const hp = await players(host),
  gp = await players(guest);
ok(hp.length === 2 && gp.length === 2 && hp.join() === gp.join(), `both see both players: ${hp.join(', ')}`);
const said = (await host.evaluate(() => heard)).join(' | ');
ok(/Tester_\w+ joined the game/.test(said), 'the host is told that the guest joined');
// the host (the operator) places a block: the guest's world gets it from the shared server
const spot = await host.evaluate(() => {
  const k = vibecraft.container,
    p = k.get('ecs').c.transform.get(k.get('player')).pos,
    W = k.get('world'),
    reg = k.get('registry'),
    solid = reg.defs.map((d, i) => d && reg.collision[i] && reg.render[i] === 1 ? 1 : 0);
  const x = Math.floor(p.x) + 2,
    z = Math.floor(p.z);
  let y = 200;
  while (y > 0 && !solid[W.id(x, y - 1, z)]) y--; // on the ground, not on a flower or leaves (it would fall)
  vibecraft.net.send('command', {
    line: `fill ${x} ${y} ${z} ${x} ${y} ${z} stone`
  });
  return { x, y, z };
});
const seen = await guest.evaluate(async s => {
  const id = () => vibecraft.container.get('world').id(s.x, s.y, s.z);
  for (let i = 0; i < 100 && !id(); i++) await new Promise(f => setTimeout(f, 100));
  return id();
}, spot);
ok(seen > 0, 'a block the host places appears in the guest\'s world (id ' + seen + ')');
await leave(guest);
for (let i = 0; i < 100 && (await players(host)).length > 1; i++) await host.waitForTimeout(200);
ok((await players(host)).length === 1,
  'when the guest closes the game, the host sees them leave (goodbyes that arrived: ' + await host.evaluate(() =>
    globalThis.byes || 0) + ')');
const guest2 = await open('guest2');
ok(await mode(guest2) === 'lan-guest', 'another player joins the same host');
await leave(host);
let msg = '';
const t0 = Date.now(); // a slow machine without a graphics card may need a few seconds for its next frame
while (!msg && Date.now() - t0 < 40000) {
  await guest2.waitForTimeout(250);
  msg = await guest2.evaluate(() => [...document.querySelectorAll('#err')].map(e => e.textContent).join(' '));
}
console.log(`     (told after ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
ok(/closed the game/.test(msg), 'when the host closes the game, the guest is told: "' + msg.slice(0, 60) + '…"');
errs.splice(0, errs.length, ...errs.filter(e => !/closed the game/.test(e)));
ok(!errs.length, 'no errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
