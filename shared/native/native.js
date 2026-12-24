// The Rust part of the game (rust/, built by tools/rust.mjs into wasm.js) for every thread: the world generator, light, meshes, shadows, culling.
// Compiled once, then every world and every worker gets an instance of its own:
//   Node, server and page   import './load.js' (the page has to wait for `ready()`: a browser's main thread may not compile big things at once)
//   workers of the page     get the compiled module with their 'init' message (`native`) and hand it to `use()`
let MOD = null;
export const use = m => { if (m) MOD = m; };
export const compiled = () => MOD;
const text = new TextDecoder(), enc = new TextEncoder();
/** One instance. env: what Rust asks of JavaScript, looked up when it asks: feature(index) -> Int32Array, shape(id, state, above) -> Float64Array (their first number is overwritten with the length) */
export function instance(env) {
  if (!MOD) throw new Error('The WebAssembly is not there yet: import shared/native/load.js, or use() the module of the init message');
  const ask = n => (...a) => { const v = env[n](...a); v[0] = v.length; return put(v); };
  const ex = new WebAssembly.Instance(MOD, { env: { feature: ask('feature'), shape: ask('shape'), fail: (p, n) => { throw new Error('Rust: ' + text.decode(new Uint8Array(ex.memory.buffer, p, n))); } } }).exports, mem = ex.memory, io = ex.io();
  let F = new Float64Array(mem.buffer, io, 4096);
  /** copy a typed array into the memory; ex.free(pointer, bytes) afterwards */
  const put = a => { const p = ex.alloc(a.byteLength); new Uint8Array(mem.buffer, p, a.byteLength).set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)); return p; };
  /** call f(pointer, length) with a typed array inside the memory */
  const lend = (a, f) => { if (!a.length) return f(0, 0); const p = put(a), n = a.length, b = a.byteLength; const r = f(p, n); ex.free(p, b); return r; };
  return {
    ex, env, put, lend, text: s => enc.encode(s),
    // views of what is in the memory: they live until the next call (it may grow and move)
    f64: (p, n) => new Float64Array(mem.buffer, p, n), f32: (p, n) => new Float32Array(mem.buffer, p, n), i32: (p, n) => new Int32Array(mem.buffer, p, n), i16: (p, n) => new Int16Array(mem.buffer, p, n), u16: (p, n) => new Uint16Array(mem.buffer, p, n), u8: (p, n) => new Uint8Array(mem.buffer, p, n),
    /** the numbers that came out of the last call */
    io: () => F.length ? F : F = new Float64Array(mem.buffer, io, 4096), bytes: () => mem.buffer.byteLength,
  };
}
