#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
dir=scripts/fayo-c/limits
target=V6_BO/src/core/total-taskbook-closure-runtime.cjs
stage=$(mktemp -d "$PWD/$dir/.verify.XXXXXXXX")
trap 'rm -r -- "$stage"' EXIT
mkdir -p "$stage/$dir" "$stage/V6_BO/tests"
cp "$dir/control.cjs" "$stage/$dir/"
cp -R V6_BO/src "$stage/V6_BO/"
ln -s "$PWD/docs" "$stage/docs"
for f in V6_BO/{config,strategies,scripts,tools,package.json,*.js}; do
  ln -s "$PWD/$f" "$stage/$f"
done
cp V6_BO/tests/{fayo-recheck-selection.test.js,wb129-research-evidence.test.mjs} "$stage/V6_BO/tests/"
echo "Node $(node -v)"
sha256sum "$target" "$dir/limit-reference.patch" docs/validation/fayo-c/limits/execution.json
if git apply --check "$dir/limit-reference.patch" 2>/dev/null; then
  patch --directory="$stage" --batch --forward -p1 --fuzz=0 < "$dir/limit-reference.patch"
else
  git apply --reverse --check "$dir/limit-reference.patch"
fi
cd "$stage"
sha256sum "$target"
node --check "$target"
node --test --test-reporter=tap "$dir/control.cjs" V6_BO/tests/*.test.*
