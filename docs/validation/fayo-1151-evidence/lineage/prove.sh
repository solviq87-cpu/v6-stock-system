#!/bin/bash
set -eu -o pipefail
cd /workspace/project
export PATH=/workspace/tools22/node_modules/node-linux-x64/bin:$PATH
sha="$(git rev-parse "${1:?}")"
d=/workspace/accept28/lineage
export GIT_DIR=$d/graph GIT_NO_LAZY_FETCH=1 GIT_ALTERNATE_OBJECT_DIRECTORIES=/workspace/project/.git/objects:/workspace/archA.git/objects
python3 -B "$d/compare.py" "$sha"
orig="$(git rev-parse 6ceda93d^2)"
mapfile -t cases < "$d/removed-tests.txt"
for phase in src changed;do
 if test "$phase" = src;then ref="$orig";else ref="$sha";fi
 tmp=$(mktemp -d "$d/staging-XXXXXXXX")
 mkdir "$tmp/home" "$tmp/cache"
 git archive "$ref" -- V6_BO package.json |tar xf - -C "$tmp"
 if test "$phase" = changed; then git archive "$orig" -- "${cases[@]}" V6_BO/tests/helpers/v6-studio-fixture.js |tar xf - -C "$tmp";fi
 (cd "$tmp";sha256sum "${cases[@]}" V6_BO/tests/helpers/v6-studio-fixture.js) > "$d/$phase.sha256"
 (cd "$tmp";env -i PATH="$PATH" TMPDIR="$tmp/cache" TZ=Asia/Shanghai HOME="$tmp/home" LANG=C.UTF-8 unshare -rn bash -ec 'ip link set lo up; test -z "$(ip route show default)"; node --test --test-concurrency=1 "$@"' sh "${cases[@]}") > "$d/$phase.tap" 2>&1 && s=0 || s=$?
 echo "$s" > "$d/$phase.exit";grep -E '^# (tests|pass|fail|skipped)' "$d/$phase.tap"|tail -4
 python3 -B - "$tmp" <<'PY'
import sys,shutil
from pathlib import Path
tmp=Path(sys.argv[1]);assert tmp.parent==Path('/workspace/accept28/lineage') and tmp.name.startswith('staging-') and not tmp.is_symlink() and (tmp/'V6_BO/server.js').is_file()
shutil.rmtree(tmp)
PY
done
cmp "$d/src.sha256" "$d/changed.sha256"
