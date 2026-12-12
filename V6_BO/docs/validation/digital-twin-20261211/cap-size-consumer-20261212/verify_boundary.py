#!/usr/bin/env python3
"""Read-only public boundary artifacts. Never executes Node, models or tests."""
from pathlib import Path
import gzip,hashlib,json
P=Path(__file__).resolve().parent;sha=lambda b:hashlib.sha256(b).hexdigest()
def read(n):
 assert Path(n).name==n
 f=P/n;assert not f.is_symlink() and f.stat().st_size<=2*1024*1024
 return f.read_bytes()
pub=json.loads(read('boundary-publication.json'));raw={}
for m in pub['members']:
 z=read(m['gzipName']);assert len(z)==m['gzipBytes'] and sha(z)==m['gzipSha256']
 with gzip.open(P/m['gzipName'],'rb') as f:b=f.read(2*1024*1024+1)
 assert len(b)<=2*1024*1024 and len(b)==m['rawBytes'] and sha(b)==m['rawSha256'];raw[m['sourceName']]=b
r=json.loads(raw['boundary-result.json']);rr=json.loads(raw['receipt.json']);s=json.loads(read('boundary-summary.json'))
assert json.loads(raw['stdout.raw'])==r
assert sha(raw['receipt.json'])==pub['originalReceiptSha256']==s['originalReceiptSha256']
assert sha(raw['boundary-result.json'])==s['originalResultSha256']
assert rr['sourceUnchanged'] and rr['sourceBefore']==rr['sourceAfter']
assert s['controlsPassed']==sum(x['passed'] for x in r['controls']) and s['controlsTotal']==len(r['controls'])
def original_v2_consumer():
 latest=json.loads(read('consumer-revision-3.json'));old=gzip.decompress(read(latest['archiveName']))
 assert sha(old)==latest['consumerV2Sha256'] and sha(read('consumer.cjs'))==latest['currentConsumerSha256']
 return old
for n,k in [('boundary-plan.json','planSha256'),('boundary-controls.cjs','controlsSha256'),('check_boundary.py','launcherSha256'),('consumer.cjs','consumerSha256'),('consumer-revision.json','revisionSha256')]:assert sha(original_v2_consumer() if n=='consumer.cjs' else read(n))==pub['bindings'][k]
revision=json.loads(read('consumer-revision.json'));old=gzip.decompress(read(revision['archiveName']))
assert sha(old)==revision['originalConsumerSha256'] and sha(original_v2_consumer())==revision['currentConsumerSha256']
plan=json.loads(read('boundary-plan.json'))
for t in plan['tools']:assert sha(original_v2_consumer() if Path(t['path']).name=='consumer.cjs' else read(Path(t['path']).name))==t['sha256']
print(json.dumps({'readOnlyBoundaryCheck':True,'controls':len(r['controls']),'recordedBusinessExit':rr['businessExit'],'recordedEffectiveExit':rr['effectiveExit'],'businessCallsByVerifier':0,'oldGroupsRerun':False}))
