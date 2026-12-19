// Binary codec driven by schemas. Every message and every replicated component is described by a schema, and the
// SAME encoder runs in single player (Web Worker) and over the network, so a message that could not travel to a
// remote client fails in single player too.
//
// Schema notation (plain data):
//   'bool' 'u8' 'u16' 'u32' 'i8' 'i16' 'i32' 'f32' 'f64'   numbers (floats: NaN / Infinity decode as 0)
//   'str'                                                   UTF-8 string (max 65535 bytes)
//   'u8[]' 'u16[]' 'u32[]' 'i16[]' 'i32[]' 'f32[]' 'f64[]'  typed arrays (decoded as the same typed array)
//   'any'                                                   JSON (escape hatch for debug data, avoid in hot paths)
//   { a: T, b: T }                                          struct (fields in key order)
//   list(T)                                                 array of T
//   opt(T)                                                  T or null/undefined
// Decoding never trusts the input: wrong lengths throw (the Endpoint drops the message), numbers are range-limited
// by their type, strings by `maxStr`.

const TEXT_E = new TextEncoder(), TEXT_D = new TextDecoder();
export const list = of => ({ $list: of });
export const opt = of => ({ $opt: of });

const ARR = { 'u8[]': Uint8Array, 'u16[]': Uint16Array, 'u32[]': Uint32Array, 'i16[]': Int16Array, 'i32[]': Int32Array, 'f32[]': Float32Array, 'f64[]': Float64Array };
const finite = v => (v === v && v !== Infinity && v !== -Infinity) ? v : 0;

export class Writer {
  constructor(size = 256) { this.buf = new ArrayBuffer(size); this.u8 = new Uint8Array(this.buf); this.dv = new DataView(this.buf); this.p = 0; }
  need(n) {
    if (this.p + n <= this.buf.byteLength) return;
    let s = this.buf.byteLength * 2; while (s < this.p + n) s *= 2;
    const b = new ArrayBuffer(s), u = new Uint8Array(b); u.set(this.u8.subarray(0, this.p));
    this.buf = b; this.u8 = u; this.dv = new DataView(b);
  }
  u8v(v) { this.need(1); this.dv.setUint8(this.p, v); this.p += 1; }
  u16v(v) { this.need(2); this.dv.setUint16(this.p, v, true); this.p += 2; }
  u32v(v) { this.need(4); this.dv.setUint32(this.p, v, true); this.p += 4; }
  i8v(v) { this.need(1); this.dv.setInt8(this.p, v); this.p += 1; }
  i16v(v) { this.need(2); this.dv.setInt16(this.p, v, true); this.p += 2; }
  i32v(v) { this.need(4); this.dv.setInt32(this.p, v, true); this.p += 4; }
  f32v(v) { this.need(4); this.dv.setFloat32(this.p, v, true); this.p += 4; }
  f64v(v) { this.need(8); this.dv.setFloat64(this.p, v, true); this.p += 8; }
  str(s) { const b = TEXT_E.encode(String(s ?? '')); if (b.length > 65535) throw new Error('string too long'); this.u16v(b.length); this.bytes(b); }
  bytes(b) { this.need(b.length); this.u8.set(b, this.p); this.p += b.length; }
  /** the written bytes as an exactly-sized ArrayBuffer (transferable) */
  finish() { return this.buf.slice(0, this.p); }
}

export class Reader {
  constructor(buf, maxStr = 65535) { this.u8 = new Uint8Array(buf); this.dv = new DataView(this.u8.buffer, this.u8.byteOffset, this.u8.byteLength); this.p = 0; this.maxStr = maxStr; }
  need(n) { if (this.p + n > this.u8.byteLength) throw new Error('message truncated'); }
  u8v() { this.need(1); return this.dv.getUint8(this.p++); }
  u16v() { this.need(2); const v = this.dv.getUint16(this.p, true); this.p += 2; return v; }
  u32v() { this.need(4); const v = this.dv.getUint32(this.p, true); this.p += 4; return v; }
  i8v() { this.need(1); return this.dv.getInt8(this.p++); }
  i16v() { this.need(2); const v = this.dv.getInt16(this.p, true); this.p += 2; return v; }
  i32v() { this.need(4); const v = this.dv.getInt32(this.p, true); this.p += 4; return v; }
  f32v() { this.need(4); const v = this.dv.getFloat32(this.p, true); this.p += 4; return finite(v); }
  f64v() { this.need(8); const v = this.dv.getFloat64(this.p, true); this.p += 8; return finite(v); }
  str() { const n = this.u16v(); if (n > this.maxStr) throw new Error('string too long'); this.need(n); const s = TEXT_D.decode(this.u8.subarray(this.p, this.p + n)); this.p += n; return s; }
  bytes(n) { this.need(n); const b = this.u8.slice(this.p, this.p + n); this.p += n; return b; }
  get done() { return this.p === this.u8.byteLength; }
}

/** Compile a schema into {write(w, v), read(r)} (compiled once per schema, reused for every message). */
export function compile(schema) {
  if (typeof schema === 'string') {
    switch (schema) {
      case 'bool': return { write: (w, v) => w.u8v(v ? 1 : 0), read: r => r.u8v() !== 0 };
      case 'u8': return { write: (w, v) => w.u8v(clampInt(v, 0, 255)), read: r => r.u8v() };
      case 'u16': return { write: (w, v) => w.u16v(clampInt(v, 0, 65535)), read: r => r.u16v() };
      case 'u32': return { write: (w, v) => w.u32v(clampInt(v, 0, 4294967295)), read: r => r.u32v() };
      case 'i8': return { write: (w, v) => w.i8v(clampInt(v, -128, 127)), read: r => r.i8v() };
      case 'i16': return { write: (w, v) => w.i16v(clampInt(v, -32768, 32767)), read: r => r.i16v() };
      case 'i32': return { write: (w, v) => w.i32v(clampInt(v, -2147483648, 2147483647)), read: r => r.i32v() };
      case 'f32': return { write: (w, v) => w.f32v(+v || 0), read: r => r.f32v() };
      case 'f64': return { write: (w, v) => w.f64v(+v || 0), read: r => r.f64v() };
      case 'str': return { write: (w, v) => w.str(v), read: r => r.str() };
      case 'any': return { write: (w, v) => w.str(JSON.stringify(v ?? null)), read: r => JSON.parse(r.str()) };
    }
    const T = ARR[schema];
    if (T) return {
      write(w, v) {
        const a = v instanceof T ? v : T.from(v || []);
        w.u32v(a.length); w.bytes(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
      },
      read(r) {
        const n = r.u32v(), b = n * T.BYTES_PER_ELEMENT; if (n > 1 << 26) throw new Error('array too long');
        const bytes = r.bytes(b); const out = new T(bytes.buffer, 0, n);
        if (T === Float32Array || T === Float64Array) for (let i = 0; i < n; i++) out[i] = finite(out[i]);
        return out;
      },
    };
    throw new Error('Unknown schema type ' + schema);
  }
  if (schema && schema.$list) {
    const it = compile(schema.$list);
    return {
      write(w, v) { v = v || []; w.u32v(v.length); for (const x of v) it.write(w, x); },
      read(r) { const n = r.u32v(); if (n > 1 << 22) throw new Error('list too long'); const a = new Array(n); for (let i = 0; i < n; i++) a[i] = it.read(r); return a; },
    };
  }
  if (schema && schema.$opt) {
    const it = compile(schema.$opt);
    return { write(w, v) { if (v === undefined || v === null) w.u8v(0); else { w.u8v(1); it.write(w, v); } }, read: r => r.u8v() ? it.read(r) : null };
  }
  if (schema && typeof schema === 'object') {
    const keys = Object.keys(schema), parts = keys.map(k => compile(schema[k]));
    return {
      write(w, v) { v = v || {}; for (let i = 0; i < keys.length; i++) parts[i].write(w, v[keys[i]]); },
      read(r, into = {}) { for (let i = 0; i < keys.length; i++) into[keys[i]] = parts[i].read(r); return into; },
    };
  }
  throw new Error('Bad schema ' + JSON.stringify(schema));
}
function clampInt(v, lo, hi) { v = Math.round(+v || 0); return v < lo ? lo : v > hi ? hi : v; }

/** FNV-1a hash of a string, as 8 hex digits (protocol fingerprints) */
export function hashString(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
