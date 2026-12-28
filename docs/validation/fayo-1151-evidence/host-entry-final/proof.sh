#!/usr/bin/env bash
set -euo pipefail
umask 077
here="$(cd "$(dirname "$0")" && pwd)"
installed="${1:?path to privately installed node distribution}"
mkdir -p "$here/tmp"
work="$(mktemp -d "$here/tmp/npm.XXXXXXXX")"
trap 'rm -rf "$work"' EXIT
usr="$work/owner"
pkg="$usr/.local/share/tian-shu-node/$(basename "$installed")"
mkdir -p "$pkg/bin" "$pkg/lib/node_modules" "$usr/.local/bin" "$work/tools" "$work/remote/V6_BO/tests" "$work/qa"
cp -a --reflink=auto "$installed/bin/node" "$installed/bin/npm" "$pkg/bin/"
cp -a --reflink=auto "$installed/lib/node_modules/npm" "$pkg/lib/node_modules/"
ln -s "$pkg/bin/node" "$usr/.local/bin/node"
for cmd in git sh env tar sha256sum mktemp uname python3; do ln -s "$(command -v "$cmd")" "$work/tools/$cmd";done
du -sB1 "$work" |cut -f1
cat >"$work/remote/V6_BO/package.json" <<'JS'
{"name":"offline-update-probe","private":true,"version":"1.0.0","scripts":{"check":"node --check tests/binding.test.cjs","test":"node --test tests/binding.test.cjs"}}
JS
cat >"$work/remote/V6_BO/package-lock.json" <<'JS'
{"name":"offline-update-probe","version":"1.0.0","lockfileVersion":3,"requires":true,"packages":{"":{"name":"offline-update-probe","version":"1.0.0"}}}
JS
cat >"$work/remote/V6_BO/tests/binding.test.cjs" <<'JS'
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
test('commands run in disposable HOME using installed sibling Node and npm',()=>{
 assert.equal(path.basename(process.env.HOME),'synthetic-home');
 const node=path.resolve(process.execPath,'../..');
 assert.equal(fs.realpathSync(process.env.npm_execpath),path.join(node,'lib/node_modules/npm/bin/npm-cli.js'));
 const npm=JSON.parse(fs.readFileSync(path.join(node,'lib/node_modules/npm/package.json')));
 fs.writeFileSync(path.join(process.env.HOME,'result.json'),JSON.stringify({node:process.version,npm:npm.version,privateNpm:true,isolatedHome:true}));
});
JS
(
 export HOME="$usr" GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null
 cd "$work/remote";git init -q;git add .; GIT_AUTHOR_DATE=2026-12-01T00:00Z GIT_COMMITTER_DATE=2026-12-01T00:00Z git -c user.name=FAYO -c user.email=local@example.invalid commit -q -m offline
 git rev-parse HEAD > "$work/sha"
)
export_cmd=(env -i LANG=C.UTF-8 TZ=Asia/Shanghai HOME="$usr" PATH="$usr/.local/bin:$work/tools" TMPDIR="$work")
unshare -Urn "${export_cmd[@]}" /bin/bash "$here/tree/V6_BO/deploy/windows-host/install-node.sh" --offline-dir "$work/not-an-install-attempt"
unshare -Urn "${export_cmd[@]}" "$usr/.local/bin/node" "$here/proof.cjs" "$work" "${2:-after}"
