# Rapier 3D runtime

VibeCraft vendors `@dimforge/rapier3d-compat` 0.21.0 under the [Apache 2.0 license](LICENSE).
The file comes from `dist/rapier.mjs`. The source map comment was removed. Its inline WebAssembly
keeps the server worker, Node process and Android WebView on the same physics implementation.

## Upgrade procedure

1. Fetch the intended package with `npm pack @dimforge/rapier3d-compat@<version>` outside this directory.
2. Compare the package license and distribution layout. Copy the module and retain the license.
3. Update the version above. Avoid editing the embedded binary or changing solver defaults incidentally.
4. From the root run `node tools/test.mjs physics contacts glue piston multiplayer`.
   Review the capsule workaround and the voxel collision case before changing collider shapes.
5. Exercise a moving grid with a rider and a joining client. Measure tick cost with the physics
   suite running alone. Record the runtime version and machine used for the comparison.
