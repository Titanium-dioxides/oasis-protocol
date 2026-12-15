param(
    [Parameter(Mandatory=$true)][ipaddress]$Server,
    [switch]$TunnelOnly,
    [switch]$Batch
)
$ErrorActionPreference = 'Stop'
$target = "root@$Server"
$options = @('-o','StrictHostKeyChecking=yes','-o','ConnectTimeout=12',
    '-o','ServerAliveInterval=25','-o','ServerAliveCountMax=3',
    '-o','IdentitiesOnly=yes','-i',"$HOME\.ssh\id_ed25519")
if ($Batch) { $options += @('-o','BatchMode=yes') }
$forward = @('-T','-o','ExitOnForwardFailure=yes','-L','127.0.0.1:4173:127.0.0.1:4173')
if ($TunnelOnly) {
    Write-Host 'Connecting to OASIS. Keep this window open for http://127.0.0.1:4173/'
    ssh.exe @options @forward -N $target
    exit $LASTEXITCODE
}
$archive = "$PSScriptRoot\..\target\oasis-linux\oasis-1.0.0-linux-x64.tar.gz"
$digest = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
$file = 'oasis-' + [guid]::NewGuid().ToString('N') + '.tgz'
Write-Host 'Uploading OASIS 1.0.0. Enter your password only at the SSH prompt if asked.'
scp.exe @options $archive "${target}:/root/$file"
if ($LASTEXITCODE) { throw 'SCP upload failed' }
$remote = @'
set -eu
cd /root
file=ARCHIVE_NAME
work=$(mktemp -d /root/oasis-install.XXXXXXXX)
cleanup() { rm -f -- $file; rm -rf -- ${work:?}; }
trap cleanup EXIT
echo 'EXPECTED_HASH  ARCHIVE_NAME' | sha256sum -c -
tar -xzf $file -C $work
echo 'EXPECTED_HASH' > $work/.bundle
bash $work/deploy/install.sh
cleanup
trap - EXIT
echo 'OASIS_READY  http://127.0.0.1:4173/  Keep this window open. Ctrl+C disconnects.'
exec cat >/dev/null
'@
# Avoid nested command-line quoting differences between Windows PowerShell and pwsh.
$remote = $remote.Replace('ARCHIVE_NAME',$file).Replace('EXPECTED_HASH',$digest).Replace("`r",'')
Write-Host 'Checking the archive and installing the test service. SSH may prompt again.'
ssh.exe @options @forward $target $remote
if ($LASTEXITCODE) { throw 'Deployment or tunnel failed' }
