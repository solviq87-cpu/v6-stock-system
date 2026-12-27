#!/bin/bash
set -eu
export HEAD_PATH="$(git rev-parse --show-toplevel)"
export ARCHIVED_TX_GBK="$(python3 -B - "$HEAD_PATH" <<'PY'
import base64, json, sys
archive=json.load(open(sys.argv[1]+'/V6_BO/integration/free-urllib-probe-20261106bg.json'))
body=next(r['body'] for r in archive['results'] if r['id']=='tencent')
print(base64.b64encode(body.encode('gbk')).decode())
PY
)"
node "$(dirname "$0")/quotes.cjs"
