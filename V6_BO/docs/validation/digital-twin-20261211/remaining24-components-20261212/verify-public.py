#!/usr/bin/env python3
"""Only saved public hashes/partial chronology; zero Node/network/business calls."""
from pathlib import Path
import json,gzip,io,hashlib
D=Path(__file__).resolve().parent;sha=lambda b:hashlib.sha256(b).hexdigest()
def load(n):return json.loads((D/n).read_text())
p=load('publication.json');s=load('result-summary.json');r=load('run-receipt-public.json');raw={}
for a in p['publicArtifacts']:
 assert Path(a['name']).name==a['name'];b=(D/a['name']).read_bytes();assert len(b)==a['bytes'] and sha(b)==a['sha256']
 if 'rawBytes' in a:
  with gzip.GzipFile(fileobj=io.BytesIO(b)) as f:v=f.read(4*1024*1024+1)
  assert len(v)<=4*1024*1024 and len(v)==a['rawBytes'] and sha(v)==a['rawSha256'];raw[a['name']]=v
x=json.loads(raw['stdout.raw.gz']);assert raw['stderr.raw.gz']==b''
assert s['businessExitCode']==r['businessExitCode']==r['exitCode']==1
assert s['effectiveExitCode']==r['effectiveExitCode']==1
assert not s['wholeGroupPassed'] and s['state']==x['state']=='partial-no-claimed-full-overlap'
assert s['rawOverlap']==x['overlap'] and x['overlap']['fullSameWindow'] is True and x['overlap']['backgroundOriginalRequestActuallyAccepted'] is False
assert s['originalQueue']==x['queue'] and s['actualEvaluator']==x['actualEvaluator']=={'prepareCalls':64,'runCalls':64}
assert s['sourceFailure']==x['sourceFailure'] and s['funds']['coverage']==x['funds']['coverage'] and s['funds']['audit']==x['funds']['audit']
assert r['sourceBefore']==r['sourceAfter'] and r['sourceUnchanged'] and not r['timedOut'] and not r['rssStopTriggered']
assert r['originalReceiptSha256']==s['originalReceiptSha256']==p['originalReceiptSha256']
for key in ['wholeSeconds','postExitRusage','businessGroupAttempts']:assert s[key]==r[key]
t=x['trace'];pick=lambda k:[v for v in t if v['event']==k]
exit_=pick('background-actual-exit')[0];alarms=pick('alarm-sink-received');hold=pick('background-local-http-accepted')[0]
assert exit_==s['backgroundActualExit'] and alarms==s['alarmReceipts'] and [hold]==s['backgroundServerHoldAccepted']
assert exit_['signal']=='SIGKILL' and exit_['pendingAtExit']==54 and exit_['evaluatedAtExit']==10
assert int(exit_['atNs'])<int(alarms[0]['atNs'])<int(hold['atNs'])
assert int(hold['atNs'])-int(exit_['atNs'])==s['holdAcceptedAfterExitNs']==99898271
assert int(hold['atNs'])-int(alarms[0]['atNs'])==s['holdAcceptedAfterFirstAlarmNs']==531935
assert alarms[0]['pendingAtReceive']==44 and alarms[1]['pendingAtReceive']==0
assert not p['approvalBodyPublished'] and not p['approvalPrivatePathPublished']
print(json.dumps({'savedPublicHashesAndPartialFactsVerified':True,'actualRecordedBusinessExitCode':1,'actualRecordedEffectiveExitCode':1,'wholeGroupPassed':False,'businessGroupsExecutedByVerifier':0,'netnsPreflightsRepeated':0,'privateArchiveDownloadedOrRestored':False}))
