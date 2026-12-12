#!/usr/bin/env python3
"""Read public original bytes/hashes only. No Node, business helper, market or network."""
from pathlib import Path
import argparse,gzip,hashlib,json,subprocess
P=Path(__file__).resolve().parent;ROOT=P.parents[4]
sha=lambda b:hashlib.sha256(b).hexdigest()
def read(name):
 assert Path(name).name==name
 f=P/name;assert not f.is_symlink() and f.stat().st_size<=2*1024*1024
 return f.read_bytes()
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
def main(git_source=False):
 pub=json.loads(read('publication.json'));raw={}
 for m in pub['members']:
  b=read(m['gzipName']);assert len(b)==m['gzipBytes'] and sha(b)==m['gzipSha256']
  with gzip.open(P/m['gzipName'],'rb') as f:r=f.read(2*1024*1024+1)
  assert len(r)<=2*1024*1024 and len(r)==m['rawBytes'] and sha(r)==m['rawSha256'];raw[m['sourceName']]=r
 result=json.loads(raw['control-result.json']);receipt=json.loads(raw['receipt.json']);summary=json.loads(read('summary.json'))
 assert json.loads(raw['stdout.raw'])==result
 assert receipt['businessExit']==summary['businessExit'] and receipt['effectiveExit']==summary['effectiveExit']
 assert sha(raw['receipt.json'])==pub['originalReceiptSha256']==summary['originalReceiptSha256']
 assert sha(raw['control-result.json'])==summary['originalResultSha256']
 assert summary['controlsPassed']==sum(c['passed'] for c in result['controls']) and summary['controlsTotal']==len(result['controls'])
 assert result['originalCapacityCalls']==0 and all(e['state']=='needs-data' and e['capacityModelCalls']==0 for e in result['actualJournalEvents'])
 assert receipt['sourceUnchanged'] and receipt['sourceBefore']==receipt['sourceAfter']
 plan=json.loads(read('wiring-plan.json'));assert sha(read('wiring-plan.json'))==pub['sourceBindings']['planSha256']
 for n,k in [('consumer.cjs','consumerSha256'),('controls.cjs','controlsSha256'),('check_controls.py','launcherSha256')]:assert sha(original_consumer(pub['sourceBindings'][k]) if n=='consumer.cjs' else read(n))==pub['sourceBindings'][k]
 for t in plan['tools']:
  assert sha(original_consumer(t['sha256']) if Path(t['path']).name=='consumer.cjs' else read(Path(t['path']).name))==t['sha256']
 if git_source:
  for s in plan['sources']:
   b=subprocess.check_output(['git','--no-optional-locks','-C',str(ROOT),'show',plan['sourceBase']+':'+s['path']]);assert len(b)==s['bytes'] and sha(b)==s['sha256']
 print(json.dumps({'readOnlyPublicCheck':True,'gitSourceChecked':git_source,'controls':len(result['controls']),'receiptBusinessExit':receipt['businessExit'],'receiptEffectiveExit':receipt['effectiveExit'],'businessCallsExecutedByVerifier':0,'old528dGroupExecuted':False}))
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('--git-source',action='store_true');v=a.parse_args();main(v.git_source)
