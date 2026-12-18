// Rendering at the end of the frame:
//   terrain (90): mesh uploads, LOD, job queue (render/terrain/TerrainRenderer.js)
//   render (100): culling, world, first-person arms on top, stats. With the "skip rendering when nothing changes" option,
//                 culling and drawing are skipped while the camera is still and nothing called renderer.bump().
export const terrainSystem = {
  name: 'terrain', order: 90, deps: ['terrainRenderer', 'renderer'],
  create: ({ terrainRenderer, renderer }) => ({ update() { terrainRenderer.update(renderer.cam); } }),
};

export const renderSystem = {
  name: 'render', order: 100, deps: ['terrainRenderer', 'renderer', 'options', 'debugPanel', 'system:viewmodel'],
  create({ terrainRenderer, renderer, options, debugPanel, 'system:viewmodel': viewmodel }) {
    const { R, scene, cam } = renderer, lastMat = new Float64Array(16); let lastVer = -1, last = performance.now();
    const camChanged = () => { const a = cam.matrixWorld.elements; let ch = false; for (let i = 0; i < 16; i++) if (lastMat[i] !== a[i]) { lastMat[i] = a[i]; ch = true; } return ch; };
    return {
      update() {
        const t0 = performance.now(), iv = t0 - last; last = t0;
        const moved = camChanged();
        if (options.values.idle && !moved && renderer.ver === lastVer) { debugPanel.frame(iv, performance.now() - t0, true); return; }
        lastVer = renderer.ver;
        terrainRenderer.cull(cam);
        const timing = debugPanel.gpuBegin();
        R.render(scene, cam);
        viewmodel.render(R);
        debugPanel.gpuEnd(timing);
        debugPanel.frame(iv, performance.now() - t0, false);
      },
    };
  },
};
