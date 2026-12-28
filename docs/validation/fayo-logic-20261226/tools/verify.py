"""Check the actual captured outputs, independently of node:test exit summaries."""
import json,sys,pathlib
d=pathlib.Path(sys.argv[1])
def read(name):
 for ext in ['.json','.jsonl']:
  f=d/(name+ext)
  if f.exists():return json.loads(f.read_text())
 raise FileNotFoundError(name)
def lines(name):
 return [json.loads(x) for x in (d/(name+'.jsonl')).read_text().splitlines() if x]
if not __debug__: raise RuntimeError('Do not disable assertions')
a=read('accounts')
assert a['ok'] and a['candidate']['summary']['closed']==132 and a['baseline']['summary']['closed']==105
for name in ('candidate','baseline'):
 s=a[name]['summary']
 assert s['errors']==0 and s['reported']==s['expected'] and s['difference']==0
 assert s['displayRate']==s['expectedRate']
assert s['reported']==-74981.03 and a['candidate']['summary']['reported']==-60866.76
h=read('http')
z={x['label']:x for x in h['result']}
assert h['protected'] and h['finalCash']==99005 and z['same']['status']==200 and z['reopen']['count']==1
assert z['view']['status']==403 and z['renamed']['status']==400 and z['renamed']['unchanged']
assert read('cent')['actualCents']==7036874417766402 and read('cent')['rejectionPreservesFile']
l=read('learning')
assert l['pairedDays']==108 and l['allCorrect'] and l['mismatches']==0 and not l['formalWeightsChanged']
w=read('window')['cases']
assert len(w)==3 and w[1]['inputs']==w[2]['inputs']
assert [(r['found'],r['latest']['usedTrials'],r['latest']['remainingTrials']) for r in w[1:]]==[(114,5,1)]*2
g=read('governor')
assert g['orphanPreserved'] and g['networkRequests']==0 and g['afterCooldown']['oldTx']['ok'] and g['afterCooldown']['oldEm']['ok']
p=read('runtime-plan')
assert p['transportCalls']==0 and len(p['scenarios'])==6
for k,r in p['scenarios'].items():
 if k=='control':assert r['revisions']==[1,2,3] and r['lastSuccessAt']
 else:assert r['status']=='evidence-unavailable' and r['lastSuccessAt'] is None and not r['callbacks']
n=read('archive')
assert n['externalDispatches']==0 and len(n['outcomes'])==7
assert {(o['start'],o['rotate']) for o in n['outcomes']} >= {(4093,False),(4094,False),(4094,True)}
for row in n['outcomes']:
 assert row['gate']==(row['start']<4094)
 if row['gate']:assert row['settled']['ok'] and row['left']==0
r=lines('concurrent')
assert len(r)==4 and all(v['other']==(v['n']==6) and not v['receiverConfirmed'] for v in r)
c=lines('preference')
assert len(c)>=22 and all(row['ok'] for row in c)
for x in c:
 if x.get('yi') is not None:assert x['bucket']=='admitted' and x['score']==90 and x['preferred']==(50<=x['yi']<=300)
cross=lines('cross')
assert len(cross)==13 and all(not v['trendCapOk'] and v['smallYangRemoved'] for v in cross if v['float']==49.96)
ui=read('c20')['screens']
assert {(v['role'],v['width']) for v in ui}=={(r,w) for r in ['view','edit'] for w in [390,1440]} and all(v['passed'] for v in ui)
u=read('receipt')
assert u['ok'] and u['commands']==0 and u['messages']==0
v=read('pages')
assert not v['dispatch'] and len(v['views'])==3
for case in v['views']:
 assert not case['errors']
 if case['role']=='view':assert not case['requests']
 else:assert case['overflow']==0 and len(case['requests'])==3 and '已读 2/2' in case['after']
m=read('paging')
assert m['loaded']==2 and m['terminal'] and m['inPageChain'] and len(m['checks'])==17
print('Selected business invariants verified. Does not supersede CI, release approval or sign-off.')
