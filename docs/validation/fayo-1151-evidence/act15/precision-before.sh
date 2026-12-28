#!/bin/bash
set -euo pipefail
target=$(realpath "$1")
cd "$target"; cp screens.py original/;mkdir -p original/evidence; cp -a data/precision/. original/data/precision/
cd original
bash offline.sh python3 "$PWD/screens.py" wide >evidence/wide.ndjson
bash offline.sh python3 "$PWD/screens.py" touch mobile >evidence/touch.ndjson
