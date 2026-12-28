#!/bin/bash
set -euo pipefail
umask 077
repo=$(realpath "$1")
target=$(realpath "$2")
cd "$target"
mkdir -p original/{tmp,home,logs}
cp -a tree data check.py touch.py offline.sh original/
git -C "$repo" rev-parse 283cd41f >original/baseline.txt
# Verify that all the payload differences are exactly the changes listed, then replay using identical input bytes.
python3 -B - "$repo" <<'PY'
from pathlib import Path
import sys,subprocess
repo=sys.argv[1];root=Path('original/tree')
def git(*args):return subprocess.check_output(['git','-C',repo,*args])
base=Path('original/baseline.txt').read_text().strip();target=Path('baseline.txt').read_text().strip()
for name in git('diff','--name-only',base,target,'--','V6_BO').decode().splitlines():
 p=root/name
 if not p.is_file():continue
 assert p.read_bytes()==git('show',target+':'+name),name
 p.write_bytes(git('show',base+':'+name))
PY
(cd original; bash offline.sh python3 "$PWD/check.py" before >logs/before.ndjson)
cp original/logs/before.ndjson logs/before.ndjson
