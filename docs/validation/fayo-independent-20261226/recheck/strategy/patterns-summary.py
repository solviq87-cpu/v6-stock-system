"""Bounded audit summaries. Never copy supplier rows, bodies, or the temporary local owner credentials."""
from pathlib import Path
from collections import Counter
from hashlib import sha256
import json,os,gzip,sys,re
if not __debug__:raise RuntimeError('Enable assertions')
D=Path(os.environ['FAYO_PRIVATE']);O,L=map(Path,sys.argv[1:3])
read=lambda p:json.loads(p.read_bytes())
z=lambda name:json.loads(gzip.decompress((D/(name+'.json.gz')).read_bytes()))
digest=lambda p:sha256(p.read_bytes()).hexdigest()
dump=lambda p,x:(O/p).write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
x=z('extended');p=z('panel')
assert p['summary']['archive']==digest(D/'extended.json.gz')
summary=p['summary']|dict(sourceReceipts=x['sources'],summarySha=digest(D/'panel.json.gz'),noImplicitLive=True,probes='')
summary['probes']={k:Counter(''.join(r[k] for r in p['rows']))for k in ['six','fourteen','research36','scan']}
dump('panel-summary.json',summary)
a=read(L/'scan-http-before.json');b=read(L/'scan-http-after.json')
gate=read(O/'scan-delta.json')
cases=[];counts=Counter()
for t,v in zip(a['witnesses'],b['witnesses'],strict=True):
 assert [t[k]for k in ['symbol','day','id','request']]==[v[k]for k in ['symbol','day','id','request']]
 assert t['verified'] and v['verified'] and t['status']==v['status']==200
 assert t['prior']==t['detected'] and t['expected']==v['detected'] and t['prior']!=t['expected']
 counts[t['id']+'-'+t['prior']+v['detected']]+=1
 cases.append(dict(code=t['symbol'],day=t['day'],id=t['id'],actual=t['detected'],expected=v['detected'],requestSha256=t['request'],responseBefore=t['response'],responseAfter=v['response']))
assert not a['deniedAttempts'] and not b['deniedAttempts']
assert a['sourceHashes']['server.js']==b['sourceHashes']['server.js']
for row,h in zip((a,b),gate['sha256']):assert row['sourceHashes']['src/strategy/a-share-patterns.js']==h[0]
proof=(L/'pattern-check.tap').read_text()
assert re.search(r'tests 17\b',proof) and re.search(r'pass 17\b',proof) and re.search(r'fail 0\b',proof)
dump('scan-http.json',dict(baseline='362a0802b64468a437e8b1f29bafefee45adb5f1',scope='Real imported data, historical and late. Owner-only POST /api/research/scan over loopback. Outbound requests disabled by test harness. Before and after use identical requests and original server. All retained discrepancies whose verified contiguous prefix is at least 27 bars.',beforeSha=digest(L/'scan-http-before.json'),afterSha=digest(L/'scan-http-after.json'),server=a['sourceHashes']['server.js'],deniedBefore=a['deniedAttempts'],deniedAfter=b['deniedAttempts'],matchedBefore=a['matchedExpected'],matchedAfter=b['matchedExpected'],tested=len(cases),httpBefore=a['statuses'],httpAfter=b['statuses'],counts=counts,cases=cases,
 targeted={'files':['tests/a-share-patterns.test.js','tests/browser-contract-parity.test.js'],'pass':17,'fail':0,'logSha256':digest(L/'pattern-check.tap')}))
print(len(cases),counts)
