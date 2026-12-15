$ErrorActionPreference='Stop'
Set-Location "$PSScriptRoot/.."
$dest=(New-Item -ItemType Directory -Force target/backrooms).FullName
$stage=(New-Item -ItemType Directory "$dest/build-$([guid]::NewGuid().ToString('N'))").FullName
$zip="$dest/OASIS-Backrooms-00-10.zip"
$meta=Get-Content -Raw -Encoding UTF8 package.json | ConvertFrom-Json
[ordered]@{
    name='oasis-backrooms-lab'
    version='0.5.1'
    private=$true
    type='module'
    engines=$meta.engines
    dependencies=$meta.dependencies
    scripts=[ordered]@{
        'backrooms'=$meta.scripts.backrooms
        'unified'=$meta.scripts.unified
        'bench:unified'=$meta.scripts.'bench:unified'
        'test:backrooms'=$meta.scripts.'test:backrooms'
    }
} | ConvertTo-Json -Depth 5 | Set-Content -Encoding ascii "$stage/package.json"
@('@echo off','cd /d "%~dp0"','echo Open http://127.0.0.1:4320/ in your browser. Keep this window open.','node --no-warnings series/backrooms/server.js','if errorlevel 1 pause') | Set-Content -Encoding ascii "$stage/Start-Backrooms.cmd"
$readme=Get-Content -Raw -Encoding UTF8 'series/backrooms/README.md'
$readme=$readme.Replace('](../../','](https://github.com/Titanium-dioxides/oasis-protocol/blob/main/')
$readme -replace '\]\(([\w.-]+\.(?:m?js|md))\)','](series/backrooms/$1)' | Set-Content -Encoding UTF8 "$stage/README.md"
Copy-Item -LiteralPath 'series/backrooms/CREDITS.md' -Destination "$stage/CREDITS.md"
$deps=@('ajv','fast-deep-equal','fast-uri','json-schema-traverse','require-from-string','three/LICENSE','three/package.json','three/build/three.module.min.js','three/build/three.core.min.js') | ForEach-Object { "node_modules/$_" }
cargo build --release --locked --bin oasis-runtime
if($LASTEXITCODE){throw 'Runtime build failed'}
tar.exe -a -cf $zip target/release/oasis-runtime.exe sdk/motion.js sdk/unified-host.js sdk/gateway.js sdk/unified.js schema/unified.schema.json schema/unified-response.schema.json src/ecs-worker.js docs/UNIFIED.md scripts/unified.mjs scripts/unified-bench.mjs series/backrooms sdk/settings.js schema/settings.schema.json docs/SETTINGS.md docs/ENGINE-1.7.md docs/ENGINE-INTEROP.md examples/interop/settings.json client/movement.js client/spatial.js src/spatial.js src/engine-view.js src/runtime-world.js src/appearance.js src/federation.js src/world.js sdk/registry.js sdk/package.js sdk/interop.js sdk/engine.js schema/world.schema.json schema/interop.schema.json schema/engine.schema.json examples/timetables.json @deps -C $stage Start-Backrooms.cmd README.md CREDITS.md package.json
if($LASTEXITCODE){throw 'Archive failed'}
Get-FileHash -LiteralPath $zip | Format-List
