// The server's helper: makes columns of land in a thread of its own, so that a tick only has to put them in their place (Generator.js). Started by main.worker.js in the browser
// and by server/node/gen.mjs in Node.   {type:'init', blocks, liquids, worldgen, seed, native}   {type:'col', cx, cz} -> {type:'col', cx, cz, part}   river tiles: TileShare.js
import { BlockRegistry } from '../../shared/registry/BlockRegistry.js';
import { LiquidRegistry } from '../../shared/registry/LiquidRegistry.js';
import { createTerrain } from '../../shared/worldgen/Terrain.js';
import { shareTiles } from '../../shared/worldgen/TileShare.js';
import { use } from '../../shared/native/native.js';

let T = null;
const on = shareTiles(self, () => T, ({ type, cx, cz }) => { if (type === 'col') { const part = T.column(cx, cz); self.postMessage({ type: 'col', cx, cz, part }, [part.ids.buffer, part.sts.buffer, part.liq.buffer]); } });
self.onmessage = ({ data }) => { if (data.type !== 'init') return on(data); use(data.native); const reg = new BlockRegistry(data.blocks); T = createTerrain({ ...data.worldgen, seed: data.seed }, reg, new LiquidRegistry(data.liquids, reg)); };
