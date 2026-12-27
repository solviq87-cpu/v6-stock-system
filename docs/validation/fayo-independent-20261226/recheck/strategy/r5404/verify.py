"""Offline validation of derived files, ledger and optional fresh reproduction. No supplier files needed."""
from pathlib import Path
from collections import Counter
import hashlib,json,csv,sys,math
if not __debug__:raise RuntimeError('Assertions required')
O=Path(__file__).resolve().parent
h=lambda f:hashlib.sha256((O/f).read_bytes()).hexdigest()
j=lambda k:json.loads((O/(k+'.json')).read_bytes())
def table(f,key='id'):
 with (O/f).open(newline='')as a:rows=list(csv.DictReader(a))
 assert len({r[key]for r in rows})==len(rows)
 return {r[key]:r for r in rows}
checks={
 'inputs':{'plan':'plan.json','supplement':'supplement.json'},
 'cohort':{'inputs':'inputs.json','details':'cohort.csv','themeRows':'theme-rows.csv'},
 'cost':{'inputs':'cohort.csv','rowsSha256':'cost.csv'},
 'balanced':{'whole':'cost.csv'},'lineage':{'inputs':'inputs.json'},
 'minutes':{'source':'inputs.json','derived':'minutes.csv'},'threshold':{'inputs':'inputs.json'},
 'stages':{'input':'inputs.json','thresholds':'threshold.json'},
 'stages-patched':{'input':'inputs.json','thresholds':'threshold.json'},
 'notice':{'patch':'risk-clock.patch','stageBefore':'stages.json','stageAfter':'stages-patched.json'},
 'risk-tests':{'patch':'risk-clock.patch'},'relabel':{'cohort':'cohort.csv','lineage':'lineage.json'},
 'ledger':{'rows':'rows.csv'}}
for k,d in checks.items():
 for x,f in d.items():assert j(k)[x]==h(f),(k,x,f)
assert all(j('window')['inputs'][k]==h(k+'.json')for k in ('lineage','minutes'))
pin=j('inputs')['pin']
for f in O.glob('*.json'):
 v=json.loads(f.read_bytes());assert v.get('pin',pin)==pin
ledger=j('ledger');combined={}
for f,digest in ledger['inputs'].items():
 f='../'+f;assert h(f)==digest
 combined.update(table(f))
assert combined==table('rows.csv') and len(combined)==78 and Counter(x['decision']for x in combined.values())==ledger['count']
assert all(v['evidence'] and v['next']for v in combined.values())
rows=table('cohort.csv','code');assert len(rows)==67
gate=j('lineage')['gate'];assert gate['matches']==gate['robust']==len(gate['rows'])==50
assert set(r['code']for r in gate['rows'])=={k for k,v in rows.items()if v['status']in('ranked','excluded')}
for g in ['ranked','excluded']:
 sample=[v for v in rows.values()if v['status']==g]
 report=j('cohort')['groups'][g];assert report['n']==len(sample)
 for k in ('gap3','gap5','openPlus3','closeBelowOpen'):
  if k in report:assert sum(int(e[k])for e in sample)==report[k]
 for k in ('sealed','broken','neither'):assert sum(e['nextPriceStatus']==k for e in sample)==report[k]
 for t in ('1','3','5'):
  assert abs(sum(float(e['t'+t+'Bp'])for e in sample)/len(sample)-report['targets'][t]['meanBp'])<0.000002
assert j('relabel')['combinations']==math.comb(40,5)*math.comb(10,4)
m=j('minutes');ms=table('minutes.csv','code')
assert len(ms)==len(m['receipts'])==16 and sum(x['rows']for x in m['receipts'])==3840
assert m['manifest']['trigger']==h('cohort.csv') and all(x['targetRows']==48 for x in m['receipts'])
t=j('threshold');assert sum(t['statuses'].values())==2569 and sum(x['n']for x in t['groups'].values())==2344
assert all(g['counts']['tests']==g['counts']['pass']==18 for g in j('risk-tests')['groups'])
print(pin,len(combined),ledger['count'],len(rows),len(ms))
if len(sys.argv)>1:
 target=Path(sys.argv[1])
 outputs='continuity inputs cohort cost balanced theme threshold stages stages-patched notice minutes lineage relabel window'.split()
 for name in outputs:
  a=j(name);b=json.loads((target/(name+'.json')).read_bytes())
  if name.startswith('stages'):a.pop('readAt');b.pop('readAt')
  if name=='notice':
   for k,file in [('stageBefore','stages.json'),('stageAfter','stages-patched.json')]:
    a.pop(k);assert b.pop(k)==hashlib.sha256((target/file).read_bytes()).hexdigest()
  assert a==b,name
 for f in ('cohort','theme-rows','cost','minutes'):
  f+='.csv';assert (O/f).read_bytes()==(target/f).read_bytes(),f
 print('Matched 14 regenerated reports and four CSVs, accounting only for runtime and derived time hashes.')
