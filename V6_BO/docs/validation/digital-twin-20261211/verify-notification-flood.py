#!/usr/bin/env python3
"""Check fixed flood arithmetic and artifact bindings; never dispatch or simulate queues."""
import hashlib,json,os
from pathlib import Path
HERE=Path(__file__).resolve().parent
REPO=HERE.parents[3]
sha=lambda b:hashlib.sha256(b).hexdigest()
raw=(HERE/'notification-flood-baseline.json').read_bytes();result=json.loads(raw)
receipt=json.loads((HERE/'notification-flood-run-receipt.json').read_text())
assert sha(raw)==receipt['resultFileSha256']
assert sha((HERE/'notification-flood.cjs').read_bytes())==receipt['scriptSha256']==result['driverSha256']
for f in result['sourceFiles']:assert sha((REPO/f['path']).read_bytes())==f['sha256']
body={k:v for k,v in result.items() if k!='resultFingerprint'}
assert sha(json.dumps(body,separators=(',',':'),ensure_ascii=False).encode())==result['resultFingerprint']
assert receipt['exitCode']==0
n=result['protocol']['ordinaryMessages'];p=result['protocol']['unchangedOriginalDefaults']
assert n==5000 and p=={'maxQ':200,'minGap':1200,'retry':2,'guardMs':25000}
checks=[]
for r in result['records']:
 s=r['case'];m=n+s['riskMessages'];terminal=p['maxQ']+1
 assert r['submitted']==r['callbackCount']==m and r['callbacksExactlyOnce'] is True
 assert r['maxQueued']==p['maxQ'] and r['final']['queued']==0 and r['final']['running'] is False
 assert r['final']['dropped']==m-terminal
 assert r['minimumAttemptGapVirtualMs']>=p['minGap']
 if s.get('hungActive'):
  assert r['final']['guarded']==1 and r['riskSinkAttempts']==0
  assert r['sinkAttempts']==terminal-1
  assert r['riskCallbackDelayVirtualMs']==[p['guardMs']+p['minGap']]
  assert r['successfulSyntheticCallbacks']==terminal-2
 elif s.get('rejectActiveAttempts'):
  retries=s['rejectActiveAttempts'];assert r['final']['retried']==retries
  assert r['sinkAttempts']==terminal+retries
  expected_delay=p['minGap']+sum(max(p['minGap'],1500*i) for i in range(1,retries+1))
  assert r['firstRiskAttemptDelayVirtualMs']==expected_delay
  assert r['successfulSyntheticCallbacks']==terminal
 else:
  assert r['sinkAttempts']==r['successfulSyntheticCallbacks']==terminal
  assert r['firstRiskAttemptDelayVirtualMs']==p['minGap']
 if not s.get('hungActive'):
  assert r['riskSinkAttempts']==s['riskMessages']
  assert r['riskCallbackDelayVirtualMs']==[r['firstRiskAttemptDelayVirtualMs']+p['minGap']*i for i in range(s['riskMessages'])]
 # These dispositions are a projection of saved measurements, not another scheduler.
 dispositions={'syntheticSinkAccepted':r['successfulSyntheticCallbacks'],'queueNotDispatched':r['final']['dropped'],
  'unknownTransportOutcome':len(r['guardMessages']),
  'expiryBlockedBeforeTransport':sum(x['ok'] is False and x['info']=='实验有效期已过，未发送' for x in r['riskReceipts'])}
 dispositions['unclassified']=m-sum(dispositions.values());assert dispositions['unclassified']==0
 checks.append({'case':s['id'],'submitted':m,'terminalQueueSlots':terminal,'dispositions':dispositions,'realReceiverConfirmation':{'state':'not-applicable','count':None},'matched':True})
assert len(checks)==5
proof={'schemaVersion':1,'kind':'independent-fixed-scenario-arithmetic-and-disposition-projection','resultSha256':sha(raw),'resultFingerprint':result['resultFingerprint'],
 'independentScriptSha256':sha(Path(__file__).read_bytes()),'status':'matched','mismatchCount':0,'checkedCases':len(checks),'caseChecks':checks,
 'interpretation':'All times are virtual; synthetic sink success is not external delivery. State counts derive from stored callback/queue/guard observations, no queue rerun.',
 'canNotify':False,'canTrade':False}
target=HERE/'notification-flood-independent.json'
with target.open('x') as f:json.dump(proof,f,ensure_ascii=False,indent=2);f.write('\n')
print(json.dumps({'status':'matched','checkedCases':len(checks),'mismatches':0,'queueSimulationsExecuted':0}))
