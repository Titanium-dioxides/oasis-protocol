param([Parameter(Mandatory=$true)][string]$Server,[string]$User='root')
$ErrorActionPreference='Stop'
Write-Host 'ATLAS at http://127.0.0.1:4192/ - keep this SSH session open'
ssh.exe -T -N -o StrictHostKeyChecking=yes -o BatchMode=yes -o IdentitiesOnly=yes -o ExitOnForwardFailure=yes -o ConnectTimeout=12 -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -i "$HOME\.ssh\id_ed25519" -L 127.0.0.1:4192:127.0.0.1:4192 "$User@$Server"
exit $LASTEXITCODE
