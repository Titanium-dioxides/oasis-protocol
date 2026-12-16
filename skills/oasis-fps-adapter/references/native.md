# L2 and L3

Use the SDK with sdk/native-world.js, examples/native-worlds and scripts/import-native.mjs. Port 4336 hosts the imported worlds. The gallery on 4322 remains a different service.

## Registration

Use the pinned projects from [engine notes](engines.md) and run from the SDK root.

```sh
npm run worlds:import -- "<ramps-source>" "<crypt-source>" target/native-worlds
npm run worlds:host
```

Check target/native-worlds/unity.json and unreal.json against the original scenes. The offline readers are specific to the pinned Unity scene and UE 5.0 external actor descriptors. Unexpected counts or missing scene dependencies warrant reviewing the map. The importer projects static footprints and bounding boxes. It cannot transfer material, native physics scripts, curved gravity, AI or Blueprint logic. Do not assume a bounding box exactly matches a blocking volume.

For another project implement a reader producing schema/native-map.schema.json, then call nativeSeries(sources, routes). Supply finite deck footprints, positive obstacles, and a native anchor in OASIS units. Local coordinates are relative to the spawn. Unity uses (x,y,-z), Unreal uses (Y,Z,-X)/100. Keep the original native view only for a known matching local map. Generic clients render shared primitives. Reserve deck and void for generated collision. Keep a clear standing capsule at spawn, NPC and door. Test holes, seams and raised objects on both runtimes.

Edit examples/native-worlds/routes.json for the sample's NPC, one-time event and exit. Use unique IDs. The world host owns the event. A use action targets the server's current near ID. Check the native state on every reply including deltas. Scene ID tracks geometry, frame tracks a visit, native.revision tracks room events. Shared state lasts until host restart. This sample attaches authored events, it does not infer arbitrary native gameplay rules.

## Acceptance

Prepare each game using the matching sample flag. F6 or ToggleNative enters the imported series, while F7 is the original gallery. Keep one visit active per pawn. Verify original geometry, proxy geometry, the guide and peers separately. Use a second client to test that one interaction unlocks both players' door. Check camera and input after returning. Do not count the editor as passed without a build and actual play.

```sh
npm run fps:verify -- --unity "<unity-copy>" --unreal "<unreal-copy>" --worlds target/native-worlds --report target/paired.json
npm run worlds:cross
```

The paired check uses Node HTTP replay plus a real-time pair on Windows with .NET HttpClient and WinHTTP. The latter needs MSVC and a Windows SDK with C++/WinRT. The second command connects a real browser and the Godot client headlessly. Set GODOT to a Godot 4 executable. On Windows it defaults to Edge. Select a Rust worker through OASIS_RUNTIME_BIN and add --backend rust to fps:verify. Keep editor, compiled-probe and browser/Godot evidence separate.
