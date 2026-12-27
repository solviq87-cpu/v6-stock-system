#!/bin/bash
set -euo pipefail
umask 077
src=$(realpath "$1");d=$(realpath "$2/business/head-aa52");z=$(realpath -m "$3")
pin=$(git -C "$src" rev-parse HEAD)
test "$pin" = aa526144453b477752f72deb06c00f3418e3e3d7
test ! -e "$z";mkdir -p "$z"/{tmp,home}
for m in boundaries summary;do
 for mode in original isolated;do
 p=$src
 args=()
 key=$m
 if [[ "$mode" == isolated ]];then
  key="$m-after"
  p=$z/$m;mkdir -p "$p"
  git -C "$src" archive HEAD V6_BO |tar -x -C "$p"
  if [[ "$m" == boundaries ]];then args+=(projection);fi
  for patch in window-owner summary-rows;do
    git -C "$p" apply --check "$d/$patch.patch"
    git -C "$p" apply "$d/$patch.patch"
  done
 fi
 (
 cd "$p/V6_BO";env -i HOME="$z/home" TMPDIR="$z/tmp" LANG=C.UTF-8 PATH="$PATH" AUDIT_SHA="$pin" unshare -Urn node "$d/$m.cjs" "$src" "${args[@]}"
 ) >"$z/$key.json"
 cmp "$z/$key.json" "$d/$key.json"
 echo "$key confirmed"
 done
done
