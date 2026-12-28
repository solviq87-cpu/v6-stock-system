#!/bin/bash
# Requires local baseline commit, Node 22, Python Playwright, Chromium and disabled outbound traffic.
set -euo pipefail
umask 077
repo="$(cd "${1:?local repository}" && pwd)"
scripts="$(cd "$(dirname "$0")" && pwd)"
mkdir -m700 "${2:?unused scratch directory outside repository}"
target="$(cd "$2" && pwd)"
cd "$target"
mkdir -p tree original home logs tmp
cp "$scripts"/{offline.sh,baseline.txt,browser.py,review-c03.cjs,verify.py} .
sha="$(cat baseline.txt)"
git -C "$repo" archive "$sha" -- ':(glob)V6_BO/*.js' V6_BO/package{,-lock}.json V6_BO/{config,src,strategies,scripts} V6_BO/public/{assets,manifest.json,sw.js,nova} V6_BO/tests/{phoenix-focus-dashboard,system-pick-core-independence,fayo-simple-picks,market-workspace-refresh,automatic-research-and-close}.test.js V6_BO/tests/{phoenix-home-stock-fields,fayo-pulse-clocks}.test.mjs docs/validation/fayo-1149-{opening-108,market-priority,published-age}.json |tar -xf - -C tree
git -C "$repo" archive "$sha" -- V6_BO/public/{sw.js,nova/tianshu.html,nova/market.js}|tar -xf - -C original
git -C tree init -q
git -C "$repo" diff "$sha" 934c05adcba1bdc880a4874c7ab210e1c0a5a905 -- V6_BO/public/{sw.js,nova/market.js,nova/tianshu.html} > pending.patch
cp review-c03.cjs tree/V6_BO/tests/
bash offline.sh node tests/review-c03.cjs >logs/before.ndjson
git -C tree apply --check "$target/pending.patch"
git -C tree apply "$target/pending.patch"
bash offline.sh node tests/review-c03.cjs >logs/after.ndjson
bash offline.sh python3 -B "$target/browser.py" before >logs/ui-before.ndjson
bash offline.sh python3 -B "$target/browser.py" after >logs/ui-after.ndjson
bash offline.sh python3 -B "$target/browser.py" after mobile >logs/ui-after-mobile.ndjson
bash offline.sh node scripts/sw-cache-version.js --check >logs/sw.txt
bash offline.sh node --test --test-concurrency=2 tests/{phoenix-focus-dashboard,system-pick-core-independence,fayo-simple-picks,market-workspace-refresh,automatic-research-and-close}.test.js tests/{phoenix-home-stock-fields,fayo-pulse-clocks}.test.mjs >logs/related-final.tap
python3 -B verify.py |tee logs/verified.txt
