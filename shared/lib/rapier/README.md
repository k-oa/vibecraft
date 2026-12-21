Rapier 3D physics engine, `@dimforge/rapier3d-compat` 0.21.0 (Apache-2.0, see LICENSE), `dist/rapier.mjs` unchanged except
the source-map comment removed. The WebAssembly is inlined (base64), so it loads the same way in the server worker,
in Node and in the Android WebView. Used only by the server (game/physics/server.js).
Update: `npm pack @dimforge/rapier3d-compat@<version>` and copy `package/dist/rapier.mjs` here.
