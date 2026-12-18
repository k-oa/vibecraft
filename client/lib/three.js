// three.js r160 is loaded as a classic script (index.html) so the same file works in every WebView; modules import it
// from here. To switch to the ES module build later, change only this file.
export const THREE = globalThis.THREE;
if (!THREE) throw new Error('three.min.js must be loaded before the game modules');
// Project 2 was tuned on r149 (no colour management, legacy light units). Keep that look on r160: colours and canvas
// textures are used as-is (render/Renderer.js also sets a linear output and legacy lights).
THREE.ColorManagement.enabled = false;
