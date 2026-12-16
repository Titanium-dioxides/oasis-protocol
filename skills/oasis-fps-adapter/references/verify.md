# Verification

Start a shared gallery using `node examples/unified/gallery.mjs` from the SDK directory after installing repository dependencies. Check `GET /.well-known/oasis-unified.json` and `GET /stats` on port 4322. The wire version is `oasis-unified/2.0.0`. The entry level is 0. An HTTP endpoint is not a browser-rendered game.

Use the SDK adapter for `POST /v2/spatial`. Enter once, retain the session locally, then send increasing seq values with the latest frame, known scene ID and world-space actions. Omitting ack requests full poses. Regions may be omitted when the scene ID matches. Change frame on confirmed traversal, reset held actions and update capabilities. Send use only for the confirmed near door. Leave on teardown. Do not include session values in reports.

## Paired probes

Use trusted staged sources and a trusted SDK. The script compiles C# and C++ files from the supplied copies. Requires Node.js 22.13+, .NET 8 SDK and either x64 MSVC with Windows SDK or a C++17 compiler on PATH.

```sh
node "<skill>/scripts/verify.mjs" --sdk "<oasis>" --unity "<unity-copy>" --unreal "<unreal-copy>" --report "<new-report.json>"
```

For Rust pass `--backend rust` with the matching runtime executable configured via OASIS_RUNTIME_BIN. This test creates a separate loopback server with a controlled clock and closes it afterwards. The C# pass parses Unity-dependent source with Roslyn and compiles the plain protocol encoder. The C++ pass compiles the movement helper and SDK math. Node supplies the HTTP transport and Unreal envelope. No UnityEngine, UHT, engine module or rendering is exercised.

Expected observations include two visible players, a plinth in front of the second spawn, an accessible garden door down the central aisle, jump available only in the garden, a working return door, disappearance of a departing peer and zero sessions at the end.

For the imported-world variant, use [native worlds](native.md). On Windows its additional direct test runs two desktop clients without Node relaying their requests.

## Native acceptance

Run each actual editor build separately before testing two simultaneous clients. Check import and module logs, first snapshot, physical key release and camera direction, switch focus, observe both views and try each exit. In a private test host compare active counts before and after. Test loss of connection while moving. Native evidence should include engine version, build log or capture and any remaining gameplay limitations.
