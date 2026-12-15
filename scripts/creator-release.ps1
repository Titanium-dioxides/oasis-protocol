$ErrorActionPreference='Stop'
Set-Location "$PSScriptRoot/.."
$env:NODE_NO_WARNINGS='1'
$dist=(New-Item -ItemType Directory -Force target/atlas-release).FullName
$stage=(New-Item -ItemType Directory "target/creator-build-$([guid]::NewGuid().ToString('N'))").FullName
npm.cmd pack --silent --ignore-scripts --pack-destination $dist
if ($LASTEXITCODE){throw 'npm pack failed'}
tar.exe -xf "$dist/oasis-creator-sdk-1.6.1.tgz" -C $stage
if ($LASTEXITCODE){throw 'unpack failed'}
Copy-Item -LiteralPath package-lock.json -Destination "$stage/package"
Push-Location "$stage/package"
try{
    if(!(Test-Path 'godot/web/godot.wasm')){throw 'Run scripts/build-godot.ps1 first'}
    npm.cmd ci --omit=dev --ignore-scripts --no-fund --no-audit --prefer-offline
    if ($LASTEXITCODE){throw 'runtime dependencies failed'}
    node sdk/cli.js pack layers/starport --out starport.oasis
    if ($LASTEXITCODE){throw 'starter pack failed'}
    Copy-Item -LiteralPath starport.oasis -Destination "$dist/starport.oasis" -Force
    $deps = @('ajv','fast-deep-equal','fast-uri','json-schema-traverse','require-from-string','three/LICENSE','three/package.json','three/build/three.module.min.js','three/build/three.core.min.js') | ForEach-Object { "node_modules/$_" }
    tar.exe -a -cf "$dist/oasis-godot-starter-1.4.0.zip" -C engine/starter .
    if ($LASTEXITCODE){throw 'Godot starter zip failed'}
    tar.exe -a -cf "$dist/oasis-genesis-1.6.1.zip" atlas engine godot docs scripts README.md hub HUB.md CREATOR.md PROTOCOL.md sdk src client examples layers schema starport.oasis package.json package-lock.json @deps
    if ($LASTEXITCODE){throw 'offline zip failed'}
}finally{Pop-Location}
Get-FileHash -Path "$dist/*.tgz","$dist/*.zip","$dist/*.oasis" | ForEach-Object { $_.Hash.ToLowerInvariant()+'  '+[IO.Path]::GetFileName($_.Path) } | Set-Content -Encoding ascii "$dist/SHA256SUMS.txt"
