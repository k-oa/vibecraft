// node --experimental-vm-modules tools/lib/syntax.mjs files...: parses every file as a module without running it (node --check does one file at a time)
import fs from 'node:fs';
import vm from 'node:vm';
let bad = 0; for (const f of process.argv.slice(2)) try { new vm.SourceTextModule(fs.readFileSync(f, 'utf8').replace(/^#!.*/, ''), { identifier: f }); } catch (e) { bad++; console.log((e.stack || String(e)).split('\n').slice(0, 5).join('\n')); }
process.exit(bad ? 1 : 0);
