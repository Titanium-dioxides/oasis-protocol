param([string]$Editor="./target/godot/Godot_v4.5.1-stable_win64_console.exe",
      [string]$Template="./target/godot/web_release.zip",
      [string]$LicenseDir="./target/godot")
$ErrorActionPreference='Stop'
Set-Location "$PSScriptRoot/.."
if((Get-FileHash $Template).Hash -ne '7F6C5EFC9952F6F02509ADFB92298161C0152A1F6A81C0BF9B9F4F913676E9C8'){throw 'Expected Godot 4.5.1 web_nothreads_release.zip'}
New-Item -ItemType Directory -Force godot/web | Out-Null
tar.exe -xf $Template -C godot/web godot.js godot.wasm godot.audio.worklet.js godot.audio.position.worklet.js
if($LASTEXITCODE){throw 'Template extraction failed'}
Copy-Item "$LicenseDir/LICENSE.txt","$LicenseDir/COPYRIGHT.txt" -Destination godot/web -Force
& $Editor --headless --path godot --script res://pack.gd
if($LASTEXITCODE){throw 'PCK build failed'}
node -e "const fs=require('node:fs'); for(const ext of ['wasm','js','pck']){const f='godot/web/godot.'+ext;fs.writeFileSync(f+'.gz',require('node:zlib').gzipSync(fs.readFileSync(f)))}"
if($LASTEXITCODE){throw 'Compression failed'}
& $Editor --headless --log-file "$PWD/godot/web/smoke.log" --main-pack "$PWD/godot/web/godot.pck" --quit-after 3
if($LASTEXITCODE -or (Select-String -Path godot/web/smoke.log -Pattern 'ERROR:')){throw 'PCK smoke failed'}
