set -euo pipefail
umask 077
here=$(cd "$(dirname "$0")" && pwd)
out="${1:-$here/before}"
mkdir -p "$out"
export PATH=/workspace/tools22/node_modules/node-linux-x64/bin:$PATH
work=$(mktemp -d)
export HOME="$work/user"
mkdir "$HOME"
trap 'rm -rf "$work"' EXIT
unzip -q "${ARTIFACT:-/workspace/rc7b30/ci/windowshost.zip}" -d "$work"
cd "$work"
if test -f TianShuV6-Windows-OneClick.zip; then
  sed 's@  .*/@  @' TianShuV6-Windows-OneClick.zip.sha256 | sha256sum -c -
  unzip -q TianShuV6-Windows-OneClick.zip
fi
cd tian-shu-windows-host
sha256sum -c SHA256SUMS.txt --quiet
sh init.sh --bundle "$PWD"
trap 'sh stop.sh; rm -rf "$work"' EXIT
sh start.sh --smoke
sh stop.sh
sh start.sh
sh check.sh
python3 -u "$here/${SCRIPT:-desktop.py}" "$out"
