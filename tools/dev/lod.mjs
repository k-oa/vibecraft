// What the presets cost and how much of the picture they get wrong (node tools/dev/vc.mjs lod [views] [--presets flagship,midrange,budget] [--quick]; called by vc.mjs).
// Every view (lodviews.mjs) is drawn with real chunks for 1400 blocks first: that is the truth. Then with each preset, the whole view built from nothing. For each it tells
//   quads and calls drawn, memory of the meshes, how long the mesh workers worked (two of them), and the share of the land's pixels that visibly differ from the truth:
//   both pictures slightly blurred (1.5 pixels: grain does not count), then a colour distance over 6 in CIELAB. Pictures: <out>/lod_<view>_<preset>.png
// The numbers hold for any device, but not the time a frame takes: that needs the phone (Settings > Measure speed).
import { VIEWS } from './lodviews.mjs';
export async function lod({ vc, page, save, print }, rest, O) {
  const only = rest.length ? rest.map(Number) : [0, 3, 6, 7], presets = (O.presets || 'flagship,midrange,budget').split(','), far = O.quick ? 700 : 1400, sum = {};
  await vc.hud(false); await vc.cmd('/weather clear hold'); await vc.cmd('/god on'); await vc.cmd('/cycle 0');
  await page(async () => { (await import('/client/debug/LodBench.js')).install(vibecraft.container); lodBench.was = { ...lodBench.O.values }; });
  for (const i of only) {
    const [kind, biome, up] = VIEWS[i]; await vc.thaw(); await page(() => { const B = lodBench; Object.assign(B.O.values, B.was, { radius: 120 }); B.all(); }); const p = await vc.go(biome); await vc.wait(2.5); await vc.freeze();
    for (const name of ['truth', ...presets]) {
      const r = await page(async ([p, up, name, far]) => {
        const B = lodBench, V = B.O.values, truth = name === 'truth'; Object.assign(V, B.was, { workers: 2 }); if (B.tr.pool.length !== 2) B.tr.spawnWorkers(); B.O.choose(truth ? 'midrange' : name); Object.assign(V, { res: 1.5, antialias: true, occlusion: !truth }); B.tr.applyOptions();
        const a = B.outlook(p[0], p[2]), e = [p[0] + .5, up < 5 ? p[1] + up : B.ground(p[0], p[2]) + 1 + up, p[2] + .5]; B.aim(e, [e[0] + Math.sin(a) * 100, e[1] - (up < 5 ? 3 : 14), e[2] + Math.cos(a) * 100]); if (!truth) B.all();
        const t = await B.build({ level: truth ? 1 : 0, radius: truth ? far : V.radius, fresh: true }), k = await B.cost({ occlusion: !truth }), out = { quads: k.quads, calls: k.calls, MB: k.bytes / 1048576, work: t.work / 1000, pic: B.shot() }; if (truth) B.truth = B.pixels(); else out.off = B.differs(B.truth, B.pixels(), far); return out;
      }, [p, up, name, far]);
      save(`lod_${i}_${name}`, r.pic); print(`${kind.padEnd(10)} ${name.padEnd(9)} ${String(Math.round(r.quads / 1000)).padStart(5)}k quads ${String(r.calls).padStart(5)} calls ${r.MB.toFixed(1).padStart(6)} MB  built in ${r.work.toFixed(1).padStart(5)} s of work${r.off === undefined ? '' : `   ${(r.off * 100).toFixed(1).padStart(5)} % of the land differs`}`);
      const s = sum[name] ||= { n: 0, quads: 0, calls: 0, MB: 0, work: 0, off: 0 }; s.n++; for (const q of ['quads', 'calls', 'MB', 'work', 'off']) s[q] += r[q] || 0;
    }
  }
  print('\nmean'); for (const [name, s] of Object.entries(sum)) print(`${name.padEnd(9)} ${Math.round(s.quads / s.n / 1000)}k quads, ${Math.round(s.calls / s.n)} calls, ${(s.MB / s.n).toFixed(1)} MB, ${(s.work / s.n).toFixed(1)} s${name === 'truth' ? '' : `, ${(s.off / s.n * 100).toFixed(1)} % differs`}`);
}
