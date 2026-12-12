#!/usr/bin/env python3
"""Only original hook output/hash review; no Node/business/market/test execution."""
from pathlib import Path
import gzip,hashlib,json
P=Path(__file__).resolve().parent
sha=lambda b:hashlib.sha256(b).hexdigest()
def read(n):
 assert Path(n).name==n
 p=P/n;assert not p.is_symlink() and p.stat().st_size<=2*1024*1024
 return p.read_bytes()
def original_consumer(expected):
 b=read('consumer.cjs')
 if sha(b)==expected:return b
 revision=json.loads(read('consumer-revision.json'));z=read(revision['archiveName'])
 assert sha(z)==revision['archiveSha256']
 if sha(b)!=revision['currentConsumerSha256']:
  latest=json.loads(read('consumer-revision-3.json'));v2=gzip.decompress(read(latest['archiveName']))
  assert sha(v2)==latest['consumerV2Sha256']==revision['currentConsumerSha256'] and sha(b)==latest['currentConsumerSha256']
 old=gzip.decompress(z);assert sha(old)==revision['originalConsumerSha256']==expected
 return old
pub=json.loads(read('hook-publication.json'));raw={}
for m in pub['members']:
 z=read(m['gzipName']);assert len(z)==m['gzipBytes'] and sha(z)==m['gzipSha256']
 with gzip.open(P/m['gzipName'],'rb') as f:b=f.read(2*1024*1024+1)
 assert len(b)<=2*1024*1024 and len(b)==m['rawBytes'] and sha(b)==m['rawSha256'];raw[m['sourceName']]=b
r=json.loads(raw['hook-result.json']);receipt=json.loads(raw['receipt.json']);s=json.loads(read('hook-summary.json'))
assert json.loads(raw['stdout.raw'])==r
assert sha(raw['receipt.json'])==pub['originalReceiptSha256']==s['originalReceiptSha256']
assert sha(raw['hook-result.json'])==s['originalResultSha256']
assert receipt['sourceUnchanged'] and receipt['sourceBefore']==receipt['sourceAfter']
assert s['controlsPassed']==sum(c['passed'] for c in r['controls']) and s['controlsTotal']==len(r['controls'])
assert r['actualNativeOpsRunCalls']==r['actualCapacityCalls']==0 and all(e['state']=='needs-data' and e['capacityModelCalls']==0 for e in r['journalEvents'])
for n,k in [('hook-plan.json','planSha256'),('hook-controls.cjs','hookControlsSha256'),('check_hook.py','hookLauncherSha256'),('consumer.cjs','consumerSha256')]:assert sha(original_consumer(pub['bindings'][k]) if n=='consumer.cjs' else read(n))==pub['bindings'][k]
assert sha((P.parent/'archive-monitor.cjs').read_bytes())==pub['bindings']['monitorSha256']
plan=json.loads(read('hook-plan.json'));assert len(plan['sources'])==s['sourceFiles']
for x in plan['tools']:assert sha(original_consumer(x['sha256']) if Path(x['path']).name=='consumer.cjs' else read(Path(x['path']).name))==x['sha256']
print(json.dumps({'readOnlyHookHashCheck':True,'controls':len(r['controls']),'actualBusinessExit':receipt['businessExit'],'actualEffectiveExit':receipt['effectiveExit'],'businessCallsByVerifier':0,'oldGroupsRerun':False}))
