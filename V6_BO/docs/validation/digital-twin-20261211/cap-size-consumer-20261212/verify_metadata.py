#!/usr/bin/env python3
"""Only public original bytes/hashes; no evaluator/business execution."""
from pathlib import Path
import gzip,hashlib,json
P=Path(__file__).resolve().parent;sha=lambda b:hashlib.sha256(b).hexdigest()
def read(n):
 assert Path(n).name==n
 f=P/n;assert not f.is_symlink() and f.stat().st_size<=2*1024*1024
 return f.read_bytes()
pub=json.loads(read('metadata-publication.json'));raw={}
for m in pub['members']:
 z=read(m['gzipName']);assert len(z)==m['gzipBytes'] and sha(z)==m['gzipSha256']
 with gzip.open(P/m['gzipName'],'rb') as f:b=f.read(2*1024*1024+1)
 assert len(b)<=2*1024*1024 and len(b)==m['rawBytes'] and sha(b)==m['rawSha256'];raw[m['sourceName']]=b
r=json.loads(raw['metadata-result.json']);rr=json.loads(raw['receipt.json']);s=json.loads(read('metadata-summary.json'))
assert json.loads(raw['stdout.raw'])==r
assert sha(raw['receipt.json'])==pub['originalReceiptSha256']==s['originalReceiptSha256']
assert sha(raw['metadata-result.json'])==s['originalResultSha256']
assert rr['sourceUnchanged'] and rr['sourceBefore']==rr['sourceAfter']
for n,h in pub['bindings'].items():assert sha(read(n))==h
assert s['controlsPassed']==sum(x['passed'] for x in r['controls']) and s['controlsTotal']==len(r['controls'])
assert sha(gzip.decompress(read('consumer-v2.cjs.gz')))==r['oldV2SourceSha256']
assert sha(read('consumer.cjs'))==r['currentSourceSha256']
print(json.dumps({'readOnlyMetadataCheck':True,'controls':len(r['controls']),'recordedBusinessExit':rr['businessExit'],'recordedEffectiveExit':rr['effectiveExit'],'capacityCalls':r['capacityCalls'],'businessCallsByVerifier':0}))
