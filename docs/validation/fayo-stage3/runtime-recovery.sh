#!/usr/bin/env bash
# Invoke inside a fresh network namespace with only loopback enabled.
set -euo pipefail
umask 077
[[ $# = 3 && -f "$1" && "$2" =~ ^[a-f0-9]{40}$ && "$(python3 -c 'import socket; print(" ".join(n for _,n in socket.if_nameindex()))')" = lo ]] || exit 2
bundle_zip=$(realpath "$1")
expected_sha=$2
mkdir -p "$3"
reports=$(realpath "$3")
case_dir=$(mktemp -d)
instance="$case_dir/install"
unzip -q "$bundle_zip" -d "$case_dir"
bundle="$case_dir/tian-shu-windows-host"
controller="$bundle/host-runtime.js"
cleanup() { node "$controller" stop --home "$instance" >/dev/null 2>&1 || true; rm -rf -- "$case_dir"; }
trap cleanup EXIT
run() { local label=$1; shift; node "$controller" "$@" --home "$instance" > "$reports/$label.json"; }
run init init --bundle "$bundle"
run start start
run check check
node "$bundle/host-audit.js" --runtime --home "$instance" > "$reports/diagnostic-running.json"
# In the disposable installation, verify PID, working directory and source before interrupting it.
python3 - "$instance" "$expected_sha" "$reports" <<'PY'
import hashlib,json,os,pathlib,signal,sys
root=pathlib.Path(sys.argv[1]); expected=sys.argv[2]; reports=pathlib.Path(sys.argv[3])
for name in ('check','start'):
 r=json.loads((reports/(name+'.json')).read_text())
 assert r['sourceSha']==expected and r['mode']=='normal' and r['health'] is True
proc=json.loads((root/'run/process.json').read_text());pid=proc['pid']
assert proc['sourceSha']==expected and os.path.realpath('/proc/'+str(pid)+'/cwd')==str(root/'app')
def fingerprint(p):return hashlib.sha256(p.read_bytes()).hexdigest()
files={name:fingerprint(root/'app'/name) for name in ('config.json','paper.json')}
(reports/'before.json').write_text(json.dumps(files))
os.kill(pid,signal.SIGKILL)
PY
for i in {1..40}; do
  node "$controller" check --home "$instance" > "$reports/interrupted.json"
  if node -e 'process.exit(require(process.argv[1]).code==="stopped"?0:1)' "$reports/interrupted.json"; then break; fi
  sleep 0.1
done
node -e 'if(require(process.argv[1]).code!=="stopped")throw Error("termination not observed")' "$reports/interrupted.json"
run restart start
run check2 check
node "$bundle/host-audit.js" --runtime --home "$instance" > "$reports/diagnostic-recovered.json"
run stop stop
python3 - "$instance" "$expected_sha" "$reports" <<'PY'
import hashlib,json,pathlib,sys
root=pathlib.Path(sys.argv[1]);expected=sys.argv[2];reports=pathlib.Path(sys.argv[3])
before=json.loads((reports/'before.json').read_text())
assert all(hashlib.sha256((root/'app'/name).read_bytes()).hexdigest()==value for name,value in before.items())
r=json.loads((reports/'diagnostic-recovered.json').read_text())
assert r['runningSha']==expected and r['health'] and r['mode']=='normal'
(reports/'continuity.json').write_text(json.dumps(dict(sourceSha=expected,normalProcessRestarted=True,configurationUnchanged=True,paperLedgerUnchanged=True,network='loopback-only',production=False)))
PY
