---
name: oasis-fps-adapter
description: Adapt Unity and Unreal first-person games to OASIS Unified, register native map collisions and shared events, and test direct C#/C++ and Godot/browser visits. Use for 绿洲第一人称接入, L1 portals, L2 world adapters and L3 shared worlds. Excludes general game generation and cloud streaming.
---

# OASIS first-person adapter

Work from an OASIS SDK root with `engine/unity`, `engine/unreal/OasisEngine`, and `examples/unified/gallery.mjs`. Resolve helper paths relative to this skill. Use the user's language for results.

## Decide what crosses the boundary

- Inspect the game version, license and third-party exclusions, startup level, local pawn, input stack, camera and transport requirements. Record source revision and missing assets. Keep third-party game files out of the SDK and skill distribution.
- For a reversible visit to an OASIS room, retain the local game and switch control and view only after a valid first snapshot. That is what the included sample adapters implement.
- To register a native level or verify L3, first read [native worlds](references/native.md). Confirm map identity, static collision, bounds, spawn, units and gameplay scripts. A visit to the gallery proves no native map conversion.
- For a shared room keep exactly one simulation authority. For local-only games avoid uploading raw play state. Use the separate execution profile if needed. `/execution` from the sailing demo cannot process Unified movement.

## Prepare and attach

Read [engine notes](references/engines.md) for the chosen engine and sample-specific constraints. For existing projects create a clean staging directory. With Node.js 22.13+ run

```sh
node "<skill>/scripts/prepare.mjs" --sdk "<oasis>" --project "<game>" --out "<new-copy>"
```

Use `--sample ramps` or `--sample crypt` only on the matching examples. Generic mode installs sources but requires wiring the instance and inputs. Avoid double attachment. Preparation refuses an existing destination, conflicting adapters, and unexpected sample hooks. Inspect the mismatch before changing a patch. Do not run third-party build callbacks merely to inspect an unknown project.

## Verify at the strongest available level

1. Follow [protocol and verification](references/verify.md). Run source checks and native probes when the corresponding tools are present. Keep both players in the same process-backed room during the test.
2. When editors are available, build the staged projects. Enter a room, move with held and released keys, check remote motion, move through the door, return, toggle back to the game and verify that camera, controls and session counts recover. Repeat with the host disconnected.
3. Report exact projects, versions, modified paths, runtime backend, tests, untested paths and reproducible failures. Distinguish source wiring, syntax, compiled probes, HTTP sessions, editor builds and in-engine play. A JSON relay cannot certify an editor or the plugin lifecycle.
4. Keep generated work local unless publication is requested. Preserve original notices and distinguish upstream game licensing from separately licensed engine and marketplace content.
