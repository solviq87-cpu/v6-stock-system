"""Offline addendum. Validate the immutable 73-row baseline, keyed changes, and the resulting view."""
from pathlib import Path
import csv,hashlib,json,sys,subprocess
from collections import Counter
assert __debug__
D=Path(__file__).resolve().parent
R=Path(sys.argv[1]).resolve()
def read(f):return json.loads(f.read_bytes())
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def data(n):
 with (D/n).open(encoding='utf-8-sig')as f:x=list(csv.DictReader(f))
 assert x and all(v and v.strip()for r in x for v in r.values())
 assert len(x)==len(set(r['id']for r in x))
 return {r['id']:r for r in x}
base,delta,latest=map(data,['../rows.csv','changes.csv','rows.csv'])
assert digest(D.parent/'rows.csv')=='482a3190d2f0ceb401f32b9aab40521cd977b5749c19c10d5d97fb4d6804bbfc'
assert len(base)==len(latest)==73 and list(base)==list(latest)
assert len(delta)==27 and set(delta)=={k for k,r in base.items()if r!=latest[k]}
assert Counter(r['decision']for r in latest.values())=={'建议通过':16,'保留':57}
assert [(k,r['decision'],latest[k]['decision'])for k,r in base.items()if r['decision']!=latest[k]['decision']]==[('STATE07','保留','建议通过')]
for k,r in delta.items():
 assert r['previous']==base[k]['decision'] and {a:b for a,b in r.items()if a!='previous'}==latest[k]
assert all(latest[k]['decision']=='保留'for k in data('minimum.csv'))
for k in ('EV05','FLOW09','FLOW10','SYS41','SITE02','SITE03'):assert latest[k]['decision']=='保留'
coverage=read(D/'owner-coverage.json')
assert coverage['comparison']['status']=='identical'
assert coverage['comparison']['base']==subprocess.check_output(['git','-C',R,'rev-parse','HEAD']).decode().strip()
assert coverage['comments']['comments']==21 and not coverage['comments']['exactTitle']
assert coverage['comments']['issueNumber']==1151
assert 'feishuPrivateOwnerBinding' in (R/'V6_BO/server.js').read_text()
for p in ('owner-state.json','owner-bound.json'):
 j=read(D/p);assert all(s['afterLogin']['legacyStatusField'] and s['afterLogin']['legacyIdleField']for s in j['sessions'])
 assert j['done'] and not j['afterReload']['privateDOM'] and j['afterReload']['absent']
assert not read(D.parent/'trigger/linkage.json')['liveLinkageProven']
assert read(D.parent/'trigger/replay.json')['remaining']['initialStatus']=='partial'
print('73 IDs, 27 evidence/condition changes, one new recommendation STATE07, 16 recommended, 57 retained. Baseline unchanged.')
