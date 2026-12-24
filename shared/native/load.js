// Brings the WebAssembly along and compiles it: for Node, the server and the page (native.js tells who needs what).
import code from './wasm.js';
import { use, compiled } from './native.js';
const bytes = () => { const s = atob(code), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
/** for the page: compiled without holding it up. Returns the module (for `native` in the init message of its workers) */
export const ready = async () => { if (!compiled()) try { use(await WebAssembly.compile(bytes())); } catch (err) { throw new Error('This browser is too old for VibeCraft: it needs WebAssembly with SIMD (Chrome or Android System WebView 91, Firefox 89, Safari 16.4 or newer). ' + err.message); } return compiled(); };
if (typeof document === 'undefined' && !compiled()) use(new WebAssembly.Module(bytes()));
