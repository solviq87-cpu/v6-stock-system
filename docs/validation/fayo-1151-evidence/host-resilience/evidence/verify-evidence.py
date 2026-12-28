"""Cross-check retained records. A successful audit preserves partial and failed verdicts."""
from pathlib import Path
import json,hashlib,re,gzip
p=Path(__file__).resolve().parent
def rows(name):return list(map(json.loads,(p/(name+'.jsonl')).read_text().splitlines()))
def events(records,name):return [r for r in records if r.get('event',r.get('label'))==name]
def only(records,name):
 [r]=events(records,name)
 return r
sha=(p/'baseline').read_text().strip()
d=rows('detached')
assert d[0]['sourceSha']==d[-1]['sourceSha']==sha and d[1]['mode']=='normal' and d[-1]['code']=='stopped'
views=events(d,'browser')
assert [(v['phase'],v['width'],v['http'],v['authenticated']) for v in views]==[(phase,w,200,True) for phase in ('before','reopened') for w in (1440,390)]
a=only(d,'closed'); b=only(d,'observed'); start=a['t']; end=b['t']
assert views[1]['t']<start<end<views[2]['t'] and a['disconnected']==2 and b['sameHost']
pre=only(d,'initial-read-only'); post=only(d,'before-reopen-read-only')
assert pre['instanceRole']==post['instanceRole']=='replica' and start<=pre['t']<end<=post['t']<views[2]['t']
old={r['id']:r for r in pre['scheduleTrace']['tasks']}
new={r['id']:r for r in post['scheduleTrace']['tasks']}
assert old.keys()==new.keys()
seen=only(d,'callback-deltas')
for k,v in new.items():
 assert v['calls']-old[k]['calls']==seen['calls'][k]>0
 assert pre['t']<v['lastCallbackAt']<=v['lastSettledAt']<=end
 assert not v['businessSuccessCertified']
failed=sorted(k for k,v in new.items() if v['status']=='callback-rejected')
returned=sorted(k for k,v in new.items() if v['status']=='callback-returned')
assert not any(only(d,'archived-before-reopen')['exists'].values())
assert failed==['allstocks','pool'] and len(returned)==18 and only(d,'stopped')['reason']=='AssertionError'
assert not any(v['snapshotAt'] or v['version'] for v in views)
assert (p/'no-dispatch.json').is_file()
log=json.loads((p/'no-dispatch.json').read_text())
assert start<log['observed']<end and log['pid']==only(d,'entry')['identity'][0]
print(json.dumps(dict(SYS11='partial',closedAt=start,observedThrough=end,seconds=b['elapsed'],tasks=len(new),lastReturned=len(returned),lastRejected=failed,allstocksTick=new['allstocks']['lastCallbackAt'],allstocksRejected=new['allstocks']['lastRejectedAt'],businessVerified=False,strictProbeExit=2)))
r=rows('faults')
assert r[0]['sourceSha']==sha==r[-1]['sourceSha'] and r[-1]['code']=='stopped'
notes=events(r,'on-disk')
assert len(notes)==4 and len(events(r,'interrupted'))==4
for i,(x,restart) in enumerate(zip(notes,events(r,'restarted'),strict=True)):
 n=x['evidence']
 assert n['cut']==restart['cut'] and n['pid']!=restart['pid'] and restart['unchangedAtBoot']
 assert n['old']!=n['next'] and n['live']==n['old' if i<2 else 'next']
assert events(r,'access-check')[-1]['roleAndPrivateHttp']==[['edit',200]]+[[None,403]]*3
print(json.dumps(dict(SYS22='partial',cuts=4,recovered=True,physicalPowerLoss=False,residuals=only(r,'verified')['privateResiduals'])))
for label,good in [('first-red',False),('source-red',False),('source-green',True)]:
 r=rows(label)
 assert r[0]['sourceSha']==sha
 stages=events(r,'backup-precheck')
 assert len(stages)==(4 if good else 3)
 assert only(r,'owner-recovered')['http']==200
 for result in stages[:3]:
  assert result['manifest']['ok'] is good
  assert result['guardLinks']==(1 if good else 2)
  if not good:assert result['manifest']['code']=='unsafe-backup-entry'
 if good:
  assert only(r,'source-run')['changed']==['src/server/access-settings.js']
  assert stages[-1]['manifest']['code']=='unsafe-backup-entry'
  assert not only(r,'foreign-rejected')['removed']
  assert all(i['http']==403 for i in events(r,'invalid-setup')) and len(events(r,'invalid-setup'))==2
 else:assert r[-1].get('reason')=='AssertionError' or r[-2].get('reason')=='AssertionError'
 print(json.dumps(dict(case=label,backupChecks=[s['manifest']['ok'] for s in stages[:3]],sourceRun=label.startswith('source'))))
for name,passed,failed in [('old-suite',43,0),('first-guard-tests',6,0),('first-guard-red',0,1)]:
 tap=gzip.decompress((p/(name+'.tap.gz')).read_bytes()).decode()
 assert int(re.search(r'^# pass (\d+)$',tap,re.M).group(1))==passed
 assert int(re.search(r'^# fail (\d+)$',tap,re.M).group(1))==failed
 print(json.dumps(dict(test=name,passed=passed,failed=failed)))
