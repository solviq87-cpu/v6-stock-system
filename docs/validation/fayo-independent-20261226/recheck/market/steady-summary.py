"""Read only. Historical process interrupted before minute 130. Never starts or resumes it."""
from pathlib import Path
import sys,json,hashlib,csv,statistics
src=Path(sys.argv[1]);dest=Path(sys.argv[2]);original=Path(sys.argv[3])
h=lambda b:hashlib.sha256(b).hexdigest()
start,before,*checks=[json.loads(l) for l in src.read_bytes().splitlines()]
assert start['phase']=='start' and start['minutes']==130
assert start['commit']=='40186199c07e7bcc1f327a894e38e01da410d8e5'
assert start['sha256']==h((original/'V6_BO/server.js').read_bytes())
assert start['network']==[[1,'lo']] and start['smoke'] is False
assert before['phase']=='before' and len(before['pages'])==2
assert all(s['readRole']==s['role'] and s['status']==200 for s in before['pages'])
assert [r['minute'] for r in checks]==list(range(91))
assert all(r['phase']=='closed' and 'error' not in r for r in checks)
measures=[]
for x in checks:
 sample={k:x[k] for k in ('utc','minute','elapsed','rssKiB','fd','dataCount','dataBytes')}
 if 'readiness' in x:
  rd=x['readiness'];d=x['diag'];s=x['short']
  assert all(z['status']==200 for z in [rd,d,s])
  assert not rd['locked'] and not d['locked'] and d.get('archive') is False
  assert s['readable']==(x['minute']<60)
  assert (s.get('locked') is True)==(x['minute']>=60)
  assert not rd['faults'] and all(j['businessSuccessCertified'] is False for j in rd['jobs'])
  sample.update(shortSessionReadable=s['readable'],shortLocked=s.get('locked'),readinessHash=rd['sha256'],diagHash=d['sha256'],receiverDeliveryCertified=d['archive'],trace=rd['trace'])
  for j in rd['jobs']:
   assert j['dropped']==0
   sample[j['id']]=j['calls']
 measures.append(sample)
with (dest/'steady-series.csv').open('w',newline='') as f:
 w=csv.DictWriter(f,list(measures[0]),lineterminator='\n')
 w.writeheader();w.writerows(measures)
probes=[r for r in measures if 'trace' in r]
last=probes[-1]
callback={j['id']:{k:j[k] for k in ['intervalMs','calls','registeredAt','lastSettledAt','lastRejectedAt','dropped','businessSuccessCertified']} for j in checks[-1]['readiness']['jobs']}
for key in callback:
 vals=[p[key] for p in probes]
 assert vals==sorted(vals)
stats={}
for metric in ['rssKiB','fd','dataCount','dataBytes']:
 vals=[r[metric] for r in measures]
 stats[metric]=dict(first=vals[0],last=vals[-1],min=min(vals),max=max(vals),delta=vals[-1]-vals[0])
record=dict(status='interrupted-after-minute-90',ids=['SYS11','SYS31'],original=start,sha256=h(src.read_bytes()),runnerSha256=h(Path(__file__).with_name('steady.py').read_bytes()),openedThenClosed=before['utc'],historicalRoleScope='Before the later owner-only instruction. The original closed browser process was never restarted.',closedLast=last['utc'],samples=len(measures),elapsedSeconds=last['elapsed'],probeMinutes=[r['minute'] for r in probes],probeCount=len(probes),samplesWithoutHttp=len(measures)-len(probes),shortLockedMinutes=[r['minute'] for r in probes if r['shortLocked']],callbacks=callback,resource=stats,reopened=None,exit=None,certifiedTradingInputs=False,scope='Temporary copy, real weekend clock, loopback only. Receipt counts are scheduler callbacks, not scan outputs. Aggregate file size excludes code trees. No later records, final status or reopening inferred. Distinct from the prior 136-minute run.')
(dest/'steady-summary.json').write_text(json.dumps(record,ensure_ascii=False,indent=2)+'\n')
print(len(measures),len(probes),last['elapsed'],stats)
