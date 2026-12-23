// three.js r160 is loaded as a classic script (index.html) so the same file works in every WebView; modules import it
// from here. To switch to the ES module build later, change only this file.
export const THREE = globalThis.THREE;
if (!THREE) throw new Error('three.min.js must be loaded before the game modules');
// Project 2 was tuned on r149 (no colour management, legacy light units). Keep that look on r160: colours and canvas
// textures are used as-is (render/Renderer.js also sets a linear output and legacy lights).
THREE.ColorManagement.enabled = false;
// With antialiasing a pixel at the edge of a face can take its texture from a point outside the face: from the neighbouring picture of an atlas, which shows
// as dashed lines around cut-out things. "centroid" keeps the point inside. (The terrain has its own shader and clamps: render/terrain/TerrainPass.js.)
for (const n of ['uv_pars_vertex', 'uv_pars_fragment']) {
  const s = THREE.ShaderChunk[n], t = s.replace('varying vec2 vMapUv;', 'centroid varying vec2 vMapUv;'); if (t === s) console.error('three.js: no vMapUv in ' + n); THREE.ShaderChunk[n] = t;
}
