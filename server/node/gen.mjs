// server/world/gen.worker.js for Node's threads: gives it the `self` of a browser's worker
import { parentPort } from 'node:worker_threads';
globalThis.self = { postMessage: (m, t) => parentPort.postMessage(m, t), onmessage: null };
const early = []; parentPort.on('message', data => { if (self.onmessage) self.onmessage({ data }); else early.push(data); });
await import('../world/gen.worker.js'); for (const data of early) self.onmessage({ data });
