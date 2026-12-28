#!/usr/bin/env bash
set -euo pipefail
umask 077
if [ "${1:-}" != "--offline" ]; then
  exec env -i PATH="$PATH" LANG=C.UTF-8 TZ=Asia/Shanghai FAYO_TEST_PWSH="${FAYO_TEST_PWSH:-pwsh}" unshare -Urn bash "$0" --offline "$@"
fi
shift
ip link set lo up
[ "$(ip -o link|wc -l)" -eq 1 ] && ! ip route |grep -q default || exit 5
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$here/tmp"
work="$(mktemp -d "$here/tmp/verify.XXXXXXXX")"
export HOME="$work/user" TMPDIR="$work" WSL_PROBE_DIR="$work" LOCALAPPDATA="$work/Local App Data"
mkdir -p "$HOME" "$LOCALAPPDATA/TianShuV6" "$work/tools"
trap 'rm -rf "$work"' EXIT
unzip -q "$here/host.zip" -d "$work"
cd "$work/tian-shu-windows-host"
sha256sum --quiet -c SHA256SUMS.txt
grep -q "$(cat "$here/baseline.txt")" manifest.json
sh init.sh --bundle "$PWD"
trap 'sh stop.sh;rm -rf "$work"' EXIT
sh start.sh --smoke
sh check.sh
du -sB1 "$here"|cut -f1
cat > "$work/tools/wsl.exe" <<'WSL'
#!/usr/bin/env python3
import os,sys,json
from pathlib import Path
args=sys.argv[1:]
assert args[0]=='--distribution' and args[2]=='--exec'
with open(Path(os.environ['WSL_PROBE_DIR'])/'args.jsonl','a') as f: f.write(json.dumps(dict(target=args[1],action=args[3]))+'\n')
assert Path(args[-1]).is_file()
if args[3]=='wslpath':print(args[-1])
elif args[3]=='bash':print('FAYO_READY')
else:sys.exit(1)
WSL
chmod +x "$work/tools/wsl.exe"
export PATH="$work/tools:$PATH"
node "$here/wrapper.cjs" "$1"
