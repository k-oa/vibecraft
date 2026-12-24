// Rendering at the end of the frame:
//   terrain (90): mesh uploads, LOD, job queue (render/terrain/TerrainRenderer.js)
//   render (100): culling, terrain opaque, three.js scene (with the sky and clouds), sun visibility, terrain transparent,
//                 renderer.overlays (first-person arms), sun glare, stats. With the "skip rendering when nothing changes" option,
//                 culling and drawing are skipped while the camera is still and nothing called renderer.bump().
export const terrainSystem = {
  name: 'terrain', order: 90, deps: ['terrainRenderer', 'renderer'],
  create: ({ terrainRenderer, renderer }) => ({ update() { terrainRenderer.update(renderer.cam); } }),
};

export const renderSystem = {
  name: 'render', order: 100, deps: ['terrainRenderer', 'renderer', 'options', 'debugPanel', 'sky', 'decals'],
  create({ terrainRenderer, renderer, options, debugPanel, sky, decals }) {
    const { R, scene, cam } = renderer, lastMat = new Float64Array(16); let lastVer = -1, last = performance.now();
    const camChanged = () => { const a = cam.matrixWorld.elements; let ch = false; for (let i = 0; i < 16; i++) if (lastMat[i] !== a[i]) { lastMat[i] = a[i]; ch = true; } return ch; };
    return {
      update() {
        const t0 = performance.now(), iv = t0 - last; last = t0;
        if (renderer.stage) { const st = renderer.stage; renderer.frame.fx.flash[3] = 0; renderer.frame.fx.under = 0; R.setRenderTarget(null); renderer.frame.begin(); R.setClearColor(st.clear, 1); R.clear(); R.render(st.scene, st.cam); renderer.frame.end(); debugPanel.frame(iv, performance.now() - t0, false); return; }
        const moved = camChanged();
        if (options.values.idle && !moved && renderer.ver === lastVer) { debugPanel.frame(iv, performance.now() - t0, true); return; }
        lastVer = renderer.ver;
        terrainRenderer.cull(cam);
        const timing = debugPanel.gpuBegin();
        R.setRenderTarget(null); renderer.frame.begin(); R.clear();
        terrainRenderer.drawOpaque(cam);               // raw WebGL terrain (render/terrain/TerrainPass.js)
        R.autoClear = false; terrainRenderer.onlySeen(scene, () => R.render(scene, cam));     // characters, apples, effects, outlines
        sky.glare.measure(cam);                        // how much of the sun the world leaves visible
        terrainRenderer.drawTransparent(cam);          // water, glass, slime last, blended
        decals.drawWater(R, cam);                      // ripples, wakes and foam on the water
        R.autoClear = true;
        for (const draw of renderer.overlays) draw(R);   // first-person arms and other screen-space layers
        sky.glare.draw(R);
        renderer.frame.end();                          // antialiasing resolve, post effects
        debugPanel.gpuEnd(timing);
        debugPanel.frame(iv, performance.now() - t0, false);
      },
    };
  },
};
