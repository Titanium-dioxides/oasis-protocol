#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
app=/opt/oasis-test
unit=/etc/systemd/system/oasis-test.service
die() { echo "$*" >&2; exit 1; }
[[ $EUID == 0 && $(uname -sm) == 'Linux x86_64' && -d /run/systemd/system ]] ||
  die 'Expected Linux x86_64 with systemd and root access'
for cmd in systemctl ss awk cmp install; do command -v "$cmd" >/dev/null || die "Missing $cmd"; done
chmod 755 bin/node
bin/node -e "require('node:sqlite'); require('ajv/dist/2020.js')"
if [[ -e $app || -e $unit || -L $app || -L $unit ]]; then
  cmp -s deploy/oasis-test.service "$unit" && cmp -s .bundle "$app/.bundle" ||
    die 'Existing installation differs, leaving it untouched'
else
  [[ ! -e /var/lib/oasis-test && ! -e /var/lib/private/oasis-test ]] || die 'Existing state directory'
  [[ $(systemctl show -p LoadState --value oasis-test.service) == not-found ]] || die 'Unit already exists'
  listeners=$(ss -H -ltn 'sport = :4173')
  [[ -z $listeners ]] || die 'Port 4173 already in use'
  [[ -d /opt ]] || install -d -m 0755 /opt
  mkdir -m 0755 "$app"
  cp -R atlas engine godot bin sdk src client layers examples schema package.json node_modules deploy .bundle "$app/"
  chmod -R u=rwX,go=rX "$app"
  install -m 0644 deploy/oasis-test.service "$unit"
  systemctl daemon-reload
fi
systemctl start oasis-test.service
for i in {1..20}; do
  listeners=$(ss -H -ltn 'sport = :4173' | awk '{print $4}')
  if [[ $listeners == 127.0.0.1:4173 ]] && "$app/bin/node" "$app/deploy/check.mjs"; then
    systemctl is-active --quiet oasis-test.service
    systemctl enable oasis-test.service
    echo 'OASIS 1.7.0 listening on 127.0.0.1:4173'
    exit 0
  fi
  sleep 1
done
systemctl status --no-pager oasis-test.service || true
die 'OASIS readiness check failed'
