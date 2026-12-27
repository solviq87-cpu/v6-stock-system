"""Recheck the aggregate evidence without the raw vendor files. Supply the exact 6493 checkout and this directory."""
from pathlib import Path
import hashlib,json,sys,subprocess
assert __debug__
repo,d=map(lambda s:Path(s).resolve(),sys.argv[1:3])
read=lambda x:json.loads((d/x).read_bytes())
def git(*a):return subprocess.check_output(['git','-C',str(repo),*a])
def hashfile(pin,f):
 return hashlib.sha256(git('show',pin+':V6_BO/'+f)).hexdigest()
p=read('input-result.json');a=read('train.json');b=read('read.json')
assert a.pop('mode')=='train' and a.pop('meta')=={'added':91266,'recomputed':True}
assert b.pop('mode')=='read' and a==b
assert a['addedOnRepeat']==0 and a['unchangedAfterReread'] and not a['eligibleForDecision']
assert p['initial']==sum(p['firstExclusion'].values())+p['kept']==1496
assert p['kept']==b['codes']==1113 and b['dayCount']==82 and b['dayKeys']==p['signals']
n=p['targetsFromOriginalDailyNumbers']
assert n['samples']==p['kept']*a['dayCount']==b['samples']==91266
assert n['upByPublishedPct']==b['up3']==10141 and n['nearIntradayOrClose']==b['zt']==3262
assert n['upDisagreement']==17 and n['nearHighOnly']==1218 and n['sealedAtLimit']==2002
for key in ('up3','zt'):
 for family in ('single','pair'):
  for r in a['checks'][key][family]:
   assert 0<=r['hits']<=r['n']<=a['samples']
   assert float(format(r['hits']/r['n']*100,'.1f'))==r['rate']
   assert float(format((r['hits']/r['n'])/(a[key]/a['samples']),'.2f'))==r['lift']
expected=[a['checks'][k]['single'][i]['rate'] for i in range(3) for k in ['up3','zt']][:5]
assert expected==[42.1,39.4,27.0,14.8,22.4]
for tag in ('3e29','6493'):
 view=read('view-'+tag+'.json')
 pin=view['candidate']
 assert pin.startswith(tag) and git('rev-parse',pin).decode().strip()==pin
 assert view['model']==a['currentFingerprint']
 for name,h in list(a['sources'].items())+list(view['hashes'].items()):
  assert hashfile(pin,name)==h
 assert [r['width'] for r in view['results']]==[390,1440]
 assert len({r['httpBodyHash'] for r in view['results']})==1
 for r in view['results']:
  assert not r['errors'] and r['withheld']==0 and r['allTrafficLocal'] and not r['heldOut']
  assert r['status']==200 and r['ruleRowsVerified']==40
  if tag=='6493':
   assert r['exactFiveChecked'] and r['renderedRates']==expected
   q=r['window'];assert q['doc']==q['window'] and q['content']<=q['box'] and q['ruleContent']<=q['ruleWidth'] and q['ruleNeeded']<=q['ruleHeight']
  else:
   assert r['renderedRates'][0]==4210 and not r['exactFiveChecked']
print('verified',n['samples'],'two widths per revision, first five %',expected)
