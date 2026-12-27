#!/bin/bash
# Original packager and original boundary tests. All archives are disposable, no relabeling of on-disk ledgers.
set -euo pipefail
umask 077
C=$(realpath "$1")
L=$(realpath -m "$2")
head=649386b78cd12f41f0698da6368d01a2973d6f23
prev=522f98cebfd7adff52c422fb73255dfe01823e55
test "$(git -C "$C" rev-parse HEAD)" = "$head"
test -z "$(git -C "$C" status --porcelain)"
mkdir -p "$L"/{home,tmp}
test ! -e "$L/verified.json"
D=docs/validation/fayo-unified-20261226/proof/risk-radar
blob=$(git -C "$C" rev-parse "$prev:$D/risk/paper.json")
test "$blob" = 664227f88e0625a71ce66bee54e13addf692ef48
test "$blob" = "$(git -C "$C" rev-parse "$head:$D/risk/simulated-views.json")"
test ! -e "$C/$D/risk/paper.json"
grep -Fq 'simulated-views.json' "$C/$D/README.md"
git -C "$C" diff --exit-code "$prev" "$head" -- V6_BO/scripts/build-complete-engineering-bundle.py V6_BO/tests/test_complete_engineering_bundle.py
cd "$C/V6_BO"
export PYTHONDONTWRITEBYTECODE=1
python3 -B -m unittest discover -s tests -p 'test_complete_engineering_bundle.py' -v >"$L/guard.log" 2>&1
z=$(mktemp -d "$L/tmp/pack-XXXXXXXX")
trap 'rm -f "$z/source.zip";rmdir "$z"' EXIT
python3 -B scripts/build-complete-engineering-bundle.py build --repo "$C" --sha "$head" --output "$z/source.zip" > "$L/build.json"
python3 -B scripts/build-complete-engineering-bundle.py verify --repo "$C" --sha "$head" --output "$z/source.zip" > "$L/verified.json"
cmp "$L/build.json" "$L/verified.json"
test -z "$(git -C "$C" status --porcelain)"
tail -4 "$L/guard.log"
python3 -B -c "import json,sys; q=json.load(open(sys.argv[1])); del q['output']; print(json.dumps(q,sort_keys=True))" "$L/verified.json"
