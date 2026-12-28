#!/usr/bin/env bash
# Run the core patch and its regressions in a private copy. No shared file changes.
set -euo pipefail
cd "$(dirname "$0")/../../.."
dir=scripts/fayo-c/factors
target=V6_BO/src/core/wb129-research-evidence.cjs
stage=$(mktemp -d "$PWD/$dir/.verify.XXXXXXXX")
trap 'rm -r -- "$stage"' EXIT
mkdir -p "$stage/$dir" "$stage/V6_BO/tests"
cp "$dir/boundaries.cjs" "$stage/$dir/"
cp -R V6_BO/src "$stage/V6_BO/"
ln -s "$PWD/docs" "$stage/docs"
for f in V6_BO/{config,strategies,scripts,tools,package.json,*.js}; do
  ln -s "$PWD/$f" "$stage/$f"
done
cp V6_BO/tests/{fayo-wb129-label-clock.test.js,fayo-recheck-selection.test.js,wb129-research-evidence.test.mjs,factor-redundancy.test.js,factor-purification-marginal-gate.test.js} "$stage/V6_BO/tests/"
echo "Node $(node -v)"
sha256sum "$target" "$dir/training.patch"
if git apply --check "$dir/training.patch" 2>/dev/null; then
  patch --directory="$stage" --batch --forward -p1 --fuzz=0 < "$dir/training.patch"
else
  git apply --reverse --check "$dir/training.patch"
fi
cd "$stage"
sha256sum "$target"
node --check "$target"
node --test --test-reporter=tap "$dir/boundaries.cjs" V6_BO/tests/*.test.*
