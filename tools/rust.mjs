#!/usr/bin/env node
// Builds rust/ into shared/native/wasm.js (WebAssembly as text, committed: nobody who does not change Rust needs Rust).
//   node tools/rust.mjs            build        --check   is the committed one made from these sources? (tools/check.sh asks)
// Needs rustc with the target wasm32-unknown-unknown: `rustup target add wasm32-unknown-unknown`, or on Ubuntu `apt install rustc-1.97 cargo-1.97 libstd-rust-1.97-dev-wasm32`.
// (wasm-opt was tried: it gains nothing here.)
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { execFileSync, spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), DIR = path.join(ROOT, 'rust'), OUT = path.join(ROOT, 'shared/native/wasm.js');
/** a fingerprint of the sources: is the built one still theirs? */
export function sources() { const h = createHash('sha256'); for (const f of ['Cargo.toml', ...fs.readdirSync(path.join(DIR, 'src')).sort().map(f => 'src/' + f)]) h.update(f + '\n' + fs.readFileSync(path.join(DIR, f), 'utf8')); return h.digest('hex').slice(0, 16); }
export const built = () => fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').match(/SOURCES = '(\w+)'/)?.[1] : null;
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) { const ok = built() === sources(); console.log(ok ? 'ok    the WebAssembly is built from the Rust that is here' : 'FAIL  rust/ has changed since the last build: node tools/rust.mjs'); process.exit(ok ? 0 : 1); }
  const v = ['', '-1.97'].find(v => { const r = spawnSync('rustc' + v, ['--print', 'target-libdir', '--target', 'wasm32-unknown-unknown'], { encoding: 'utf8' }); return r.status === 0 && fs.existsSync(r.stdout.trim()); });
  if (v === undefined) { console.error('no Rust with the target wasm32-unknown-unknown here (see the top of tools/rust.mjs)'); process.exit(1); }
  const cargo = v && fs.existsSync('/usr/lib/rust' + v + '/bin/cargo') ? '/usr/lib/rust' + v + '/bin/cargo' : 'cargo', target = process.env.CARGO_TARGET_DIR || path.join(DIR, 'target');
  execFileSync(cargo, ['build', '--release', '--target', 'wasm32-unknown-unknown'], { cwd: DIR, stdio: 'inherit', env: { ...process.env, RUSTC: v ? '/usr/lib/rust' + v + '/bin/rustc' : 'rustc', RUSTFLAGS: '-C target-feature=+simd128,+bulk-memory,+nontrapping-fptoint,+sign-ext,+mutable-globals -C link-arg=--initial-memory=33554432' } });
  const b = fs.readFileSync(path.join(target, 'wasm32-unknown-unknown/release/vibecraft.wasm')); fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, `// Made by tools/rust.mjs from rust/: do not edit. The world generator, light, meshes, shadows and culling as WebAssembly.\nexport const SOURCES = '${sources()}';\nexport default '${b.toString('base64')}';\n`); console.log(`shared/native/wasm.js  ${(b.length / 1024).toFixed(0)} KB`);
}
