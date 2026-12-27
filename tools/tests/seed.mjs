// Loaded before every test (tools/test.mjs: --import, and by load.mjs): the same dice every time, and a note of the files that were read.
// VC_SEED = other dice; VC_READS = where to write the list (the runner uses it to know which tests a changed file concerns).
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { fileURLToPath } from 'node:url';
import inspector from 'node:inspector';

if (!globalThis.__vcSeed) {
  let a = (globalThis.__vcSeed = Number(process.env.VC_SEED || 1)) * 0x9e3779b1 >>> 0;
  Math.random = () => {
    a = a + 0x6d2b79f5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }; // mulberry32
  if (process.env.VC_READS) {
    const root = fileURLToPath(new URL('../../', import.meta.url)),
      seen = new Set(),
      read = fs.readFileSync;
    fs.readFileSync = (p, ...r) => {
      try {
        const f = p instanceof URL ? fileURLToPath(p) : String(p);
        if (f.startsWith(root)) seen.add(f.slice(root.length));
      } catch {
        /* not a path */ }
      return read(p, ...r);
    };
    syncBuiltinESMExports();
    // which functions ran: only whether, not how often and not which branches, or everything takes three times as long
    const v8 = new inspector.Session();
    v8.connect();
    v8.post('Profiler.enable');
    v8.post('Profiler.startPreciseCoverage', { callCount: false, detailed: false });
    process.on('exit', () => v8.post('Profiler.takePreciseCoverage', (e, r) => fs.writeFileSync(process.env
      .VC_READS, JSON.stringify({
        read: [...seen],
        ran: r?.result.filter(q => q.url.startsWith('file://')) ?? []
      }))));
  }
}
