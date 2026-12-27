"""Condense private TAPs without copying runtime paths, logs or capture payloads. Recheck independent branch results."""
from pathlib import Path
import hashlib, json, os, re, sys, subprocess
if not __debug__:raise RuntimeError('enable assertions')
base,root,ref,dest=map(lambda s:Path(s).resolve(),sys.argv[1:5])
def obj(p):return json.loads(p.read_bytes())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def digest(x):return hashlib.sha256(x).hexdigest()
def git(*args):return subprocess.check_output(['git','-C',str(ref),*args]).decode().strip()
old='522f98cebfd7adff52c422fb73255dfe01823e55'
head='649386b78cd12f41f0698da6368d01a2973d6f23'
assert git('rev-parse','HEAD')==head and git('rev-parse','HEAD^')==old
assert not git('status','--porcelain')
def parse(p,expected,fail=0):
 t=p.read_text()
 out={k:int(re.findall('^# '+k+r' (\d+)$',t,re.M)[0]) for k in ('tests','pass','fail','cancelled','skipped','todo')}
 assert list(out.values())==[expected,expected-fail,fail,0,0,0]
 labels=re.findall(r'^(?:ok|not ok) \d+ - (.+)$',t,re.M)
 assert len(labels)==int(re.findall(r'^1\.\.(\d+)$',t,re.M)[0])
 out.update(tap=sha(p),top=len(labels),sequence=digest(('\n'.join(labels)+'\n').encode()),milliseconds=float(re.findall(r'^# duration_ms (\d+(?:\.\d+)?)$',t,re.M)[0]))
 if fail:
  assert re.findall(r'^not ok (\d+) ',t,re.M)==['168']
  assert 'radar-public-review-clock.test.js:63:5' in t and '+ undefined' in t and '- null' in t
  out.update(case=168,assertion='tests/radar-public-review-clock.test.js:63',expected='null',actual='undefined')
 return out
def span(d,stem):
 return [(d/(stem+k)).read_text().strip() for k in ['start','finish']]
def row(l,allow=False):
 d=root/l
 runs={}
 for n in ['before','after']:
  fail=int(n=='after' and allow)
  runs[n]=parse(d/(n+'.tap'),259,fail)
  assert int((d/(n+'-exit')).read_text())==fail
  runs[n]['window']=span(d,n+'-')
  patch=n=='after'
  c=obj(d/(n+'-c38.json'))
  assert c['visible'] is patch and c['reported']==1 and c['evaluated']==1
  assert c['delayMs']==2426 and c['rejectedFutureAtPlus1ms'] is True
  assert c['asOf']==c['originalReceipt' if patch else 'originalStart']
  runs[n]['C38']={k:c[k] for k in ('sha256','delayMs','asOf','visible','rejectedFutureAtPlus1ms','reported')}
  stop=obj(d/(n+'-stop.json'))
  assert not stop['writes'] and not stop['externalMessages'] and stop['controls']==4
  cases=stop['cases']
  assert len(cases)==11 and [x['second'] for x in cases[-3:]]==['future','future-received','reversed']
  assert [x['visibleStop'] for x in cases[-3:]]==[patch]*3
  runs[n]['stop']={'displayed':[x['visibleStop'] for x in cases],'consumer':stop['functionsSHA256'],'writer':stop['producerSHA256']}
  radar=obj(d/(n+'-radar.json'))
  file=('radar-clock-6493' if not patch else 'radar-clock-isolated' if allow else 'radar-clock-v2')+'.json'
  expected=obj(base/'strategy'/file)
  if patch and allow: # previous comparison was run at the parent. Only these modules are relevant here.
   expected['pin']=head
  assert radar==expected
  runs[n]['radar']={'comparison':file,'sha256':sha(base/'strategy'/file),'cached':sum(bool(x['cachedConfluence']) for x in radar['cached']),
      'weekend':[x['priceVisible'] for x in radar['origin'] if x['id'] in ('weekend','sunday')]}
  assert runs[n]['radar']['weekend']==[not patch]*2
 assert runs['after']['sequence']==runs['before']['sequence']
 assert runs['after']['stop']['displayed'][:-3]==runs['before']['stop']['displayed'][:-3]
 assert obj(d/'factor.json')==obj(dest/'factor.json')
 return runs
out={'head':head,'tree':git('rev-parse',head+'^{tree}'),'parent':old,'scope':'Local disposable copies only. No production, deployment, notification, live execution, physical device or formal acceptance.', 'patches':{}}
for file in ['strategy/radar-timing.patch','strategy/radar-timing-v1.patch','strategy/fn093-conflicts.patch','market/head522f/C38-clock.diff','business/head-522f/declared-clock.patch']:
 out['patches'][file]=sha(base/file)
out['v1']=row('paired6493',True)
out['v2']=row('paired6493v2')
assert out['v1']['before']['sequence']==out['v2']['before']['sequence']
out['touched']={}
for pin,count in [(old,65),(head,66)]:
 d=root/('check'+pin[:4]);x=parse(d/'affected.tap',count)
 x.update(window=[(d/k).read_text().strip() for k in ['start','end']])
 out['touched'][pin]=x
q=root/'pack6493'
r=obj(q/'verified.json');assert r==obj(q/'build.json')
del r['output']
assert r['sourceSha']==head and r['gitTrackedFiles']==len(git('ls-files').splitlines())==16111
assert r['result']=='verified' and r['productionDeployed'] is False
assert git('rev-parse',head+':docs/validation/fayo-unified-20261226/proof/risk-radar/risk/simulated-views.json')==obj(dest/'bundle.json')['originalBlob']
s=(q/'guard.log').read_text().strip()
assert 'Ran 9 tests' in s and s.endswith('OK')
out['packaging']={**r,'controls':9,'guardLog':sha(q/'guard.log')}
(dest/'tested.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
print('covered',sum(1 for x in out['patches']),'patch versions on',head,'at',out['v2']['after']['window'][1])
