#!/usr/bin/env bash
# Trusted original WorkBuddy operator must verify the external archive/release
# digests BEFORE executing this file. No production action without actual approval.
set -euo pipefail
umask 077
fayo_bundle_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
cd -- "$fayo_bundle_dir"
fayo_action=${1:-preflight}
fayo_run_dir=$(mktemp -d /workspace/fayo-baseline-run.XXXXXX)
printf '{"phase":"run_directory","path":"%s"}\n' "$fayo_run_dir"
fayo_phase=initializing
fayo_finish() {
  fayo_exit=$?
  trap - EXIT
  node -e 'const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");const [dir,phase,code]=process.argv.slice(1);const results=[];for(const name of ["preflight.json","prepared.json","applied.json","verified.json","restored.json"]){const f=path.join(dir,name);if(!fs.existsSync(f))continue;const bytes=fs.readFileSync(f);let result;try{result=JSON.parse(bytes);}catch{result={ok:false,code:"INCOMPLETE_RECEIPT"};}results.push({file:name,sha256:crypto.createHash("sha256").update(bytes).digest("hex"),result});}console.log(JSON.stringify({status:Number(code)===0?"completed":"failed",exitCode:Number(code),phase,recoveryLocator:dir,eventsFile:path.join(dir,"events.jsonl"),receipts:results}));' "$fayo_run_dir" "$fayo_phase" "$fayo_exit"
  exit "$fayo_exit"
}
trap fayo_finish EXIT
sha256sum --check --strict SHA256SUMS
if [[ "$fayo_action" == preflight ]]; then
  [[ $# -le 1 ]]
  fayo_phase=preflight
  node maintenance.cjs preflight > "$fayo_run_dir/preflight.json" 2> >(tee -a "$fayo_run_dir/events.jsonl" >&2)
  node -e 'const fs=require("node:fs");const x=JSON.parse(fs.readFileSync(process.argv[1]));if(x.ok!==true||x.preflightOnly!==true||x.productionProgramWrites!==0||x.originalKeyChallengeVerified!==true||x.independentProgramRestoreReadinessProbe!==true)process.exit(1)' "$fayo_run_dir/preflight.json"
else
  [[ "$fayo_action" == execute || "$fayo_action" == rollback || "$fayo_action" == recover ]]
  fayo_approval=${2:?Original owner approval JSON is required}
  fayo_window=${3:?Original owner exclusive-window JSON is required}
  fayo_archive=${4:?Exact externally approved archive is required}
  fayo_capsule=${5:--}
  node -e 'const fs=require("node:fs"),c=require("node:crypto");const [a,r,z]=process.argv.slice(1);const x=JSON.parse(fs.readFileSync(a));const hash=f=>c.createHash("sha256").update(fs.readFileSync(f)).digest("hex");if(hash(r)!==x.releaseSha256||hash(z)!==x.zipSha256||!(/^[a-f0-9]{40}$/).test(x.commitSha)||!x.userAuthorizationRef)process.exit(1)' "$fayo_approval" release.json "$fayo_archive"
  if [[ "$fayo_action" == execute ]]; then
    [[ $# -eq 4 ]]
    fayo_phase=prepare
    node maintenance.cjs prepare - "$fayo_approval" "$fayo_window" > "$fayo_run_dir/prepared.json" 2> >(tee -a "$fayo_run_dir/events.jsonl" >&2)
    fayo_capsule=$(node -e 'const fs=require("node:fs"),x=JSON.parse(fs.readFileSync(process.argv[1]));if(!x.ok||!x.signatureVerified||!x.isolatedProgramRestore||!x.independentRecoveryRetained)process.exit(1);console.log(x.id)' "$fayo_run_dir/prepared.json")
    printf '{"phase":"capsule_ready","id":"%s"}\n' "$fayo_capsule"
    fayo_phase=apply
    node maintenance.cjs apply "$fayo_capsule" "$fayo_approval" "$fayo_window" > "$fayo_run_dir/applied.json" 2> >(tee -a "$fayo_run_dir/events.jsonl" >&2)
    fayo_phase=verify
    node maintenance.cjs verify "$fayo_capsule" > "$fayo_run_dir/verified.json" 2> >(tee -a "$fayo_run_dir/events.jsonl" >&2)
    node -e 'const fs=require("node:fs"),[f,a]=process.argv.slice(1),x=JSON.parse(fs.readFileSync(f)),p=JSON.parse(fs.readFileSync(a));if(!x.ok||x.status!=="installation_verified"||x.signatureVerified!==true||x.auditVerified!==true||x.sourceSha256!=="e4f42cf7ef7f57531f824fd20100aafe6891e0869e4b6a25bd1f2456fdf9ad7d"||x.registryBeforeSha256!==x.registryAfterSha256||x.releaseSha256!==p.releaseSha256||x.zipSha256!==p.zipSha256||x.commitSha!==p.commitSha)process.exit(1)' "$fayo_run_dir/verified.json" "$fayo_approval"
  else
    [[ $# -eq 5 ]]
    fayo_phase=$fayo_action
    node maintenance.cjs "$fayo_action" "$fayo_capsule" "$fayo_approval" "$fayo_window" > "$fayo_run_dir/restored.json" 2> >(tee -a "$fayo_run_dir/events.jsonl" >&2)
  fi
fi
fayo_phase=done
