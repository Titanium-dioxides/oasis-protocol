$ErrorActionPreference='Stop'
Set-Location "$PSScriptRoot/.."
$env:NODE_NO_WARNINGS='1'
$dist=(New-Item -ItemType Directory -Force target/sdk191).FullName
$stage=(New-Item -ItemType Directory "target/creator-build-$([guid]::NewGuid().ToString('N'))").FullName
$godot=Join-Path (Get-Location) 'target/godot'
npm.cmd pack ./engine/unity --silent --ignore-scripts --pack-destination $dist
if ($LASTEXITCODE){throw 'UPM pack failed'}
npm.cmd pack --silent --ignore-scripts --pack-destination $dist
if ($LASTEXITCODE){throw 'npm pack failed'}
tar.exe -xf "$dist/oasis-creator-sdk-1.9.1.tgz" -C $stage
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
    tar.exe -a -cf "$dist/OasisEngine-UE5-1.9.0.zip" -C engine/unreal OasisEngine
    if ($LASTEXITCODE){throw 'plugin zip failed'}
    tar.exe -a -cf "$dist/oasis-engine-1.9.1.zip" test atlas engine godot docs scripts README.md hub HUB.md CREATOR.md PROTOCOL.md sdk src client examples layers schema starport.oasis package.json package-lock.json @deps
    if ($LASTEXITCODE){throw 'offline zip failed'}
    if(Test-Path "$godot/Godot_v4.5.1-stable_win64.exe"){
        New-Item -ItemType Directory runtime | Out-Null
        foreach($file in 'Godot_v4.5.1-stable_win64.exe','LICENSE.txt','COPYRIGHT.txt'){
            Copy-Item -LiteralPath "$godot/$file" -Destination runtime
        }
        @('@echo off','cd /d "%~dp0"','node --no-warnings scripts/native-play.mjs %*','if errorlevel 1 (pause & exit /b 1)') | Set-Content -Encoding ascii Start-OASIS.cmd
        @('@echo off','cd /d "%~dp0"','set NODE_NO_WARNINGS=1','node sdk/runtime-cli.js demo --port 4198 --ops-port 4199 --data .oasis-runtime/play','if errorlevel 1 (pause & exit /b 1)') | Set-Content -Encoding ascii Start-World.cmd
        @('@echo off','cd /d "%~dp0"','"runtime\Godot_v4.5.1-stable_win64.exe" --path engine/native -- --server=http://127.0.0.1:4198 --claim') | Set-Content -Encoding ascii Godot-Handover.cmd
        @('@echo off','cd /d "%~dp0"','"runtime\Godot_v4.5.1-stable_win64.exe" --path engine/native -- --server=http://127.0.0.1:4198') | Set-Content -Encoding ascii Godot-World.cmd
        tar.exe -a -cf "$dist/OASIS-Native-Windows-1.9.1.zip" Start-OASIS.cmd Start-World.cmd Godot-World.cmd Godot-Handover.cmd runtime scripts/native-play.mjs engine/native docs/ENGINE-1.7.md docs/WORLD-RUNTIME.md docs/IDENTITY.md docs/OPERATIONS.md package.json sdk src atlas client examples layers schema @deps
        if ($LASTEXITCODE){throw 'Windows zip failed'}
    }
}finally{Pop-Location}
Get-FileHash -Path "$dist/*.tgz","$dist/*.zip","$dist/*.oasis" | ForEach-Object { $_.Hash.ToLowerInvariant()+'  '+[IO.Path]::GetFileName($_.Path) } | Set-Content -Encoding ascii "$dist/SHA256SUMS.txt"
