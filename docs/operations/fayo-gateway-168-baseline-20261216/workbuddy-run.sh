#!/usr/bin/env bash
# Run only after the user authorizes this exact release and archive digest.
set -euo pipefail
umask 077
fayo_bundle_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
cd -- "$fayo_bundle_dir"
fayo_approved_release=${1:?Provide the exact user-authorized release.json SHA256}
if [[ $# -ne 1 || "$fayo_approved_release" != '5a102637c8189851ef147f36411f4676842d933517af3fe9295bbc7056d1069d' ]]; then
  echo 'EXACT_PRODUCTION_AUTHORIZATION_REQUIRED' >&2
  exit 1
fi
sha256sum --check --strict SHA256SUMS
fayo_actual_release=$(sha256sum release.json)
fayo_actual_release=${fayo_actual_release%% *}
[[ "$fayo_actual_release" == "$fayo_approved_release" ]]
fayo_run_dir=$(mktemp -d /workspace/fayo-baseline-run.XXXXXX)
node maintenance.cjs prepare "$fayo_approved_release" > "$fayo_run_dir/prepared.json"
fayo_capsule_id=$(node -e 'const fs=require("node:fs");const x=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));if(!x.ok||!x.signatureVerified||!x.isolatedProgramRestore)process.exit(1);console.log(x.id)' "$fayo_run_dir/prepared.json")
node maintenance.cjs apply "$fayo_capsule_id" "$fayo_approved_release" > "$fayo_run_dir/applied.json"
node maintenance.cjs verify "$fayo_capsule_id" > "$fayo_run_dir/verified.json"
node -e 'const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");const dir=process.argv[1];for(const name of ["prepared.json","applied.json","verified.json"]){const b=fs.readFileSync(path.join(dir,name));console.log(JSON.stringify({file:name,sha256:crypto.createHash("sha256").update(b).digest("hex"),result:JSON.parse(b)}));}' "$fayo_run_dir"
