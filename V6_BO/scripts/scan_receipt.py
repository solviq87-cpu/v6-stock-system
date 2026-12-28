"""Match original 22 December 2026 Tencent backup rows to archived roster and server receipts."""
from pathlib import Path
import hashlib,json,subprocess

here=Path(__file__).resolve()

def check_version(root,path,a,trace):
    raw=path.read_bytes()
    rows=json.loads(raw)['rows']
    subprocess.run(['node','-e',"""
const assert=require('node:assert/strict'),r=require('./src/server/exchange-roster').readRoster(process.argv[1],'2026-12-22');
const data=require(process.argv[2]);
assert(r.identity.verifiedMembership);
assert.equal(r.sha256,process.argv[3]);
assert.equal(require('./src/server/market-snapshot-runtime').snapshotVersionOf(data),process.argv[4]);
assert.equal(data.snapshotVersion,process.argv[4]);
assert.equal(+process.argv[5],r.receivedAt);
assert.equal(r.codes.size,5582);
assert(data.rows.every(q=>r.codes.has(q.code)));
""",str(root/'roster'),str(path),a['rosterSha256'],a['snapshotVersion'],str(a['listings']['receivedAt'])],cwd=here.parents[1],check=True)
    assert len(rows)==len(set(q['code'] for q in rows))==a['listings']['covered']
    assert all(q['quoteSource']=='tencent' and q['tradeDate']==a['listings']['day'] and q['quoteAt']<=q['receivedAt']<=a['stockSnapshotAt']
               and a['startedAt']<=q['receivedAt'] and q['speed'] is None for q in rows)
    saved=next(r['receipt'] for r in trace['storageChanges'] if r['receipt'].get('status')=='normal'
               and r['receipt']['consumerVersion']==a['snapshotVersion'])
    assert saved['persistedVersion']==saved['consumerVersion'] and saved['acceptedRows']==len(rows)
    assert saved['lastAttemptAt']<=a['startedAt']<=saved['lastSaveAttemptAt']==a['stockSnapshotAt']<=saved['lastSaveSuccessAt']<=a['publishedAt']
    return dict(sha256=hashlib.sha256(raw).hexdigest(),sample=a,storage=saved),rows
