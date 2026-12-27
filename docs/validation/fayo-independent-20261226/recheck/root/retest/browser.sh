#!/bin/bash
# Fresh local services. All outbound networking disabled.
set -euo pipefail
umask 077
P=$(realpath "$1");D=$(realpath "$2");Z=$(realpath -m "$3")
test ! -e "$Z" && test "$(node -v)" = v22.23.4
test "$(git -C "$P" rev-parse HEAD)" = 19739e0ab5c7fef6c40ec41002877c2fe1c30e89
test -z "$(git -C "$P" status --porcelain)"
mkdir -p "$Z"/{tmp,home}
cd "$P/V6_BO"
for script in c32-boundaries c32 layout sweep; do
 rc=0
 env -i PATH="$PATH" LANG=C.UTF-8 HOME="$Z/home" TMPDIR="$Z/tmp" PYTHONPATH="$PWD/scripts:$D/root" unshare -Urn bash -euc 'ip link set lo up;python3 -c "import socket;assert socket.if_nameindex()==[(1,\"lo\")]" ; python3 -B "$1" "$2"' -- "$D/root/$script.py" "$Z/$script.json" >"$Z/$script.log" 2>&1 || rc=$?
 echo "$script $rc"|tee -a "$Z/status.txt"
done
test -z "$(git -C "$P" status --porcelain)"
! grep -qvE '^[a-z0-9-]+ 0$' "$Z/status.txt"
