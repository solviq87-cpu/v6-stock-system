"""Check all aggregate claims using derived files, without site access."""
import json,csv,math,sys,hashlib
from pathlib import Path
from collections import Counter
if not __debug__:raise RuntimeError('Assertions required')
O=Path(__file__).resolve().parent;S=O.parent/'r5404';J=lambda k:json.loads((O/(k+'.json')).read_bytes());H=lambda f:hashlib.sha256((O/f).read_bytes()).hexdigest()
a,b,z=J('native'),J('after'),J('observed')
assert a['plan']==b['plan']==z['plan']==H('plan.json') and z['earlier']==H('../r5404/inputs.json')
assert a['pin']==b['pin']==z['pin']==J('plan')['pin']
assert a['replay']==b['replay']and a['detail']==b['detail']
assert len(a['detail'])==26 and all(t['same']==t['retained'] and not t['invalid'] and t['missing603069']=='opening-required' for t in a['replay'])
assert sum(t['same']for t in a['replay'])==74 and [len(t['changed'])for t in a['replay']]==[4,0,0]
assert len(a['controls'])==28 and sum(v['exact']for v in a['controls'].values())==15 and sum(v['exact']for v in b['controls'].values())==4
for name,x in [('original',a),('candidate-fix',b)]:
 pos=sum(r['exact'] for r in x['panel'] if r['key']=='valid')
 neg=sum(r['exact']for r in x['panel']if r['key']!='valid')
 assert pos==74 and (neg==370 if name=='original'else neg==0)
 print(name,pos,neg)
assert z['slotsFile']==H('points.csv')and z['symbolsFile']==H('symbols.csv')
with (O/'points.csv').open() as f:points=list(csv.DictReader(f))
with (O/'symbols.csv').open()as f:items=list(csv.DictReader(f))
assert len(points)==len(set((p['code'],p['batch'])for p in points))==108
assert len(items)==43 and [x['code']for x in items]==J('plan')['originalSorted']
for i,grp in enumerate(z['checks']):
 rows=[p for p in points if int(p['batch'])==i];assert len(rows)==[24,42,42][i] and all(p['referenceMatch']==p['inDailyRange']=='True'for p in rows)
 assert sum(p['knownByBatch']=='True'for p in rows)==grp['knownAtPublication']==[20,42,42][i] and Counter(p['direction']for p in rows)==grp['allDirections']
assert z['slots']==215 and len(z['absent'])==1 and not z['conflicts']and not z['previousCloseBreaks']
assert len([r for r in items if r['strongOpening']=='True'])==8 and len([r for r in items if r['strongOpening']=='True'and r['closeDirection']=='below'])==2
print('43 securities, 108 sparse points, 74 exact replay matches, 214/215 daily rows')
turns=J('turns');assert turns['original']==H('observed.json') and turns['oldMinutes']==H('../r5404/minutes.json')
assert not turns['missing']and turns['inside']==turns['traceEligible']==48
for f,d in turns['files'].items():assert H(f)==d
with (O/'turns.csv').open()as file:rows=list(csv.DictReader(file))
assert len(rows)==8 and sum(bool(r['firstLowBelowOpen'])for r in rows)==6 and sum(bool(r['firstCloseBelowOpen'])for r in rows)==4
assert {r['code']for r in rows if float(r['15:00'])<0}=={'601515','603069'}
assert {r['code']for r in rows if r['firstCloseBackToOpen']=='09:45'}=={'000888','002045'}
tests=J('tests');assert tests['patch']==H('follow-clock.patch')and tests['definition']==H('native.cjs')
assert all(r['counts']['tests']==r['counts']['pass']==9 and r['report']==H(n+'.json') for r,n in zip(tests['runs'],['native','after']))
print('8 high openings, 48 cross-provider quote checks, 9/9 original tests on both copies')
