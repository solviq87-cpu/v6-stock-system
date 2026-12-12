#!/usr/bin/env python3
"""Read public DTL39 artifacts only. Never imports/runs replay or a business child."""
from pathlib import Path
import json,hashlib,gzip,io
D=Path(__file__).resolve().parent
sha=lambda b:hashlib.sha256(b).hexdigest()
def load(n):return json.loads((D/n).read_text())
p=load('publication.json');s=load('result-summary.json');r=load('run-receipt-public.json')
raw={}
for a in p['publicArtifacts']:
 assert Path(a['name']).name==a['name']
 b=(D/a['name']).read_bytes();assert len(b)==a['bytes'] and sha(b)==a['sha256']
 if 'rawBytes' in a:
  with gzip.GzipFile(fileobj=io.BytesIO(b)) as f:v=f.read(4*1024*1024+1)
  assert len(v)<=4*1024*1024 and len(v)==a['rawBytes'] and sha(v)==a['rawSha256']
  raw[a['name']]=v
x=json.loads(raw['stdout.raw.gz']);assert raw['stderr.raw.gz']==b''
assert len(x['reports'])==s['completedControls']==s['plannedControls']==16
assert sum(z['checkPassed'] for z in x['reports'])==s['passedControls']==16
assert not x['failed'] and s['unexpectedFailures']==0 and s['automaticRetries']==0
assert s['original']==x['original'] and s['candidate']==x['candidate']
assert sha((D/'original-source.js.txt').read_bytes())==x['original']['originalSha256']==x['originalDiskSha256After']
assert sha((D/'candidate-source.js.txt').read_bytes())==x['candidate']['loadedSha256']
assert x['runtimeLoadedSourceBefore']==x['runtimeLoadedSourceAfter']
assert r['sourceBefore']==r['sourceAfter'] and r['sourceUnchanged'] and r['exitCode']==0 and not r['timedOut']
assert r['exactOriginalReceiptSha256']==s['originalRunReceiptSha256']
for k in ['sourceBase','actualGitHead','startedAt','exitCode','timedOut','wholeChildSeconds','postExitRusage','businessGroupAttempts']:
 assert r[k]==s[k],k
assert [z['id'] for z in x['reports']]==[z['id'] for z in s['reports']]
for original,projected in zip(x['reports'],s['reports']):
 a=original['candidate'] or {};o=original['original'] or {};pending=a.get('pendingExit') or {};exit_=a.get('exit') or {};entry=a.get('entry') or {}
 expected={'controlPassed':original['checkPassed'],'originalStatus':o.get('status'),'candidateStatus':a.get('status'),
 'entryAt':entry.get('at'),'exitAt':exit_.get('at'),'exitReason':exit_.get('reason'),'invalidAt':pending.get('invalidAt'),
 'knownAt':pending.get('knownAt'),'triggerDecisionAt':pending.get('triggerDecisionAt'),'entryFee':entry.get('fee'),
 'exitFee':exit_.get('fee'),'totalCosts':a.get('totalCosts'),'unexpectedCheckError':original['error']}
 for k,v in expected.items():assert projected[k]==v,(original['id'],k)
 assert projected['originalExpectedGateError']==(original['originalError']['message'] if original['originalError'] else None)
 assert projected['candidateExpectedGateError']==(original['candidateError']['message'] if original['candidateError'] else None)
assert p['approvalReceiptContentPublished'] is False and p['approvalPrivatePathPublished'] is False
assert s['formalCInvalidationApiFixed'] is False and s['production'] is False
print(json.dumps({'publicHashesAndProjectionPassed':True,'actualRecordedControls':16,'actualRecordedExitCode':0,
 'businessCallsExecutedByVerifier':0,'experimentsRepeated':0,'privateArchiveNotIndependentlyRestored':True}))
