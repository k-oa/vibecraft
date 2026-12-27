// Headless game for testing the engine protocol without any vanilla systems.
import { resolveModules } from '../../shared/modules.js';
import core from '../../shared/net/core.js';

export function devTest(side, packs = []) {
  return resolveModules(side, [{ name: core.name, manifest: () => core }, ...packs]);
}
