#!/bin/bash
set -eu
D=$(cd "$(dirname "$0")" && pwd)
for stage in clean corrupt restore;do
 env -i PATH="$PATH" HOME="$HOME" LANG=C.UTF-8 PYTHONDONTWRITEBYTECODE=1 python3 "$D/pagination.py" "$D/$1-$stage.json" "$stage" "$1"
done
