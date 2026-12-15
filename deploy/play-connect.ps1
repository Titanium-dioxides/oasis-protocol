param([Parameter(Mandatory=$true)][string]$Server,[string]$User='root')
$ErrorActionPreference='Stop'
Write-Host 'OASIS 1.9.1 - keep this SSH window open'
Write-Host 'Game  http://127.0.0.1:4298/'
Write-Host 'ATLAS http://127.0.0.1:4299/'
ssh.exe -T -N -o StrictHostKeyChecking=yes -o BatchMode=yes -o ExitOnForwardFailure=yes -o ConnectTimeout=12 -o ServerAliveInterval=35 -o ServerAliveCountMax=3 -L 127.0.0.1:4298:127.0.0.1:4298 -L 127.0.0.1:4299:127.0.0.1:4299 "$User@$Server"
exit $LASTEXITCODE
