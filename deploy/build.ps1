$ErrorActionPreference = 'Stop'
Set-Location "$PSScriptRoot/.."
$dest = (New-Item -ItemType Directory -Force target/oasis-linux).FullName
$stage = (New-Item -ItemType Directory "$dest/build-$([guid]::NewGuid().ToString('N'))").FullName
$runtime = "$dest/node-linux-x64-24.24.0.tgz"
if (!(Test-Path $runtime)) {
    npm.cmd pack node-linux-x64@24.24.0 --ignore-scripts --silent --pack-destination "$dest"
    if ($LASTEXITCODE) { throw 'Runtime download failed' }
}
if ((Get-FileHash $runtime -Algorithm SHA512).Hash -ne 'C5837803B5C0718C66A8806DB5293B7EA73E6C9CEC668203EEF3A446DD10D793F6D528DCF4D7683905A4F78618B3C2D035A09484DECFD0ACF4AAE0BB43AFBF4C') {
    throw 'Linux Node.js checksum mismatch'
}
if (!(Test-Path godot/web/godot.wasm)) { throw 'Run scripts/build-godot.ps1 first' }
tar.exe -cf "$dest/app.tar" --exclude=smoke.log package.json package-lock.json atlas src client sdk schema/world.schema.json schema/engine.schema.json schema/interop.schema.json engine/demo layers/echowell layers/starport examples/runtime examples/portals.json examples/fogharbor-v1.json examples/skypier-v1.json examples/timetables.json godot/index.html godot/frame.js godot/web
if ($LASTEXITCODE) { throw 'Cannot archive 1.9.1' }
tar.exe -xf "$dest/app.tar" -C $stage
if ($LASTEXITCODE) { throw 'Cannot unpack app' }
New-Item -ItemType Directory "$stage/deploy" | Out-Null
foreach ($name in 'oasis-test.service','install.sh','check.mjs') {
    $content = [IO.File]::ReadAllText("$PSScriptRoot/$name").Replace("`r`n","`n")
    [IO.File]::WriteAllText("$stage/deploy/$name",$content)
}
Push-Location $stage
try {
    npm.cmd ci --omit=dev --ignore-scripts --no-audit --no-fund --prefer-offline
    if ($LASTEXITCODE) { throw 'Dependency installation failed' }
    tar.exe -xf $runtime --strip-components 1 package/bin/node package/LICENSE
    if ($LASTEXITCODE) { throw 'Cannot unpack runtime' }
    Move-Item -LiteralPath LICENSE -Destination bin/LICENSE
    $deps = @('ajv','fast-deep-equal','fast-uri','json-schema-traverse','require-from-string','three/LICENSE','three/package.json','three/build/three.module.min.js','three/build/three.core.min.js') | ForEach-Object { "node_modules/$_" }
    tar.exe -czf "$dest/oasis-1.9.1-linux-x64.tar.gz" atlas engine godot bin client layers examples schema sdk src package.json deploy @deps
    if ($LASTEXITCODE) { throw 'Cannot build archive' }
    Get-FileHash "$dest/oasis-1.9.1-linux-x64.tar.gz" | Format-List
} finally { Pop-Location }
