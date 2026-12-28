#!/usr/bin/env bash
set -eu
umask 077
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "${1:-.}" && pwd)
src=$(cd "${2:-$here/..}" && pwd)
export TMPDIR=$(mktemp -d)
trap 'rm -rf -- "$TMPDIR"' EXIT
for b in 1ca7 2b9e 01e8;do
 dir="$TMPDIR/$b";mkdir "$dir"
 unzip -q "$src/ci-$b/host.zip" -d "$dir"
 (cd "$dir"; sed 's@  .*/@  @' TianShuV6-Windows-OneClick.zip.sha256 |sha256sum -c - >&2;unzip -q TianShuV6-Windows-OneClick.zip)
done
bash "$here/run-chain.sh" "$root" "$TMPDIR" "$root"
