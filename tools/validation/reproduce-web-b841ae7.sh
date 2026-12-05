#!/usr/bin/env bash
# Run with bash from an existing repository clone on a non-production Node 22 host.
# Only a new output directory is written; does not push, deploy or change the calling worktree.
set -euo pipefail
base=b841ae7ba7a17415d880ff138ac098a974fc1cfc
file=V6_WEB/dist/assets/analysis.bundle.js
old=350a88d16f90a67cbac80229b40ea396018ec784
repo=$(git rev-parse --show-toplevel)
[[ $(node -p 'process.versions.node.split(".")[0]') == 22 ]]
[[ $(git -C "$repo" rev-parse "$base^{commit}") == "$base" ]]
out=$(mktemp -d)
out=$(cd "$out" && pwd -P)
work=$out/checkout
trap 'rm -rf -- "$work"' EXIT
# Independent checkout with no network remote or push step. Existing npm lock is authoritative.
git clone --quiet --no-hardlinks --no-checkout -- "$repo" "$work"
git -C "$work" remote remove origin
git -C "$work" checkout --quiet --detach "$base"
cd "$work"
[[ $(git hash-object "$file") == "$old" ]]
cmp V6_WEB/src/vendor/feed-quality.js V6_BO/src/strategy/feed-quality.js
(cd V6_WEB && npm ci --ignore-scripts --no-audit --no-fund && npm run build && npm test && node --test ../V6_BO/scripts/build-fayo-static.test.js)
[[ $(git diff --name-only HEAD) == "$file" ]]
[[ -z $(git ls-files --others --exclude-standard) ]]
new=$(git hash-object "$file")
git diff --full-index --binary HEAD -- "$file" > "$out/rebuild.patch.tmp"
# Reapply the exact patch to the original blob and verify the registered output is reproducible.
git restore --source=HEAD -- "$file"
git apply --index "$out/rebuild.patch.tmp"
[[ $(git rev-parse ":$file") == "$new" ]]
(cd V6_WEB && npm run build)
git diff --exit-code
[[ $(git diff --cached --name-only) == "$file" ]]
[[ -z $(git ls-files --others --exclude-standard) ]]
mv "$out/rebuild.patch.tmp" "$out/rebuild.patch"
printf 'base=%s\nold_blob=%s\nnew_blob=%s\nnode=%s\nnpm=%s\n' "$base" "$old" "$new" "$(node -v)" "$(npm -v)" > "$out/receipt.txt"
printf 'Verified local web patch and receipt: %s\n' "$out"
