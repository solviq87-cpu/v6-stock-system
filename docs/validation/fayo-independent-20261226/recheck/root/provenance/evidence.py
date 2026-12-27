"""Read locally produced TAP and JSON results. Do not upload temporary captures or authentication state."""
import sys,hashlib,json,re,subprocess,collections
from pathlib import Path
assert __debug__
here=Path(__file__).resolve().parent
def sha(b):return hashlib.sha256(b).hexdigest()
def audit(d,old,key,fail,passed):
 raw=(d/key).read_bytes()
 text=raw.decode()
 parts={n:int(re.findall(r'^# '+n+r' (\d+)$',text,re.M)[-1]) for n in ['tests','pass','fail','cancelled','skipped','todo']}
 assert parts==dict(tests=fail+passed,fail=fail,**{'pass':passed},cancelled=0,skipped=0,todo=0)
 names=[s for s in re.findall(r'^[ \t]*(?:not )?ok \d+ - (.+)$',text,re.M)]
 bad=[x.strip() for x in re.findall(r'^[ \t]*not ok \d+ - (.+)$',text,re.M)]
 if fail:
  assert text.count("error: 'Missing expected exception.'")==11 and len(bad)==11
 if old:
  assert old['testNamesSha']==sha(json.dumps(names).encode())
 return {**parts,'failed':bad,'testNamesSha':sha(json.dumps(names).encode()),'rawSHA':sha(raw)}
def get(d,filename):
 return json.loads((d/filename).read_text())
def check(d):
 raw=[];ext=[]
 for v,a,b,x,y in [('original',26,0,31,13),('v1',0,0,28,13),('v2',0,0,0,0)]:
  z=get(d,v+'-capture.json')
  rows=z['sources']
  assert len(rows)==33 and [r['k'] for r in z['events']]==[0,1,5]
  assert all(r['exactReplay']=='already-frozen-identical' and r['originalBound'] for r in z['events'])
  for k,n in [('directFrozen',a),('agentFrozen',b)]:
   assert sum(r[k] for r in rows if not r['positive'])==n
   assert sum(r[k] for r in rows if r['positive'])==6
  assert len(z['reads'])==8 and all(r['untouched'] for r in z['reads'])
  for i,r in enumerate(z['reads']):
   state=r['direct']
   assert state['status']==('recorded' if i in (0,7) else 'unverified')
   assert all(state[k] is False for k in ['canTrade','canNotify','eligibleForPromotion','autoPromotion','prospectiveCertified'])
  u=z['reads'][6]
  assert u['cohortEqual'] and u['featuresEqual'] and not u['inputEqual'] and u['directWriterChangedInput']=='refused'
  raw.append([[r[k] for k in ('kind','field','value','positive')]for r in rows])
  e=get(d,v+'-ext.json')
  assert len(e['results'])==39
  ext.append([[r[k] for k in ('kind','field','keys','positive','group')]for r in e['results']])
  for k,n in [('direct',x),('agent',y)]:
   assert sum(r[k] for r in e['results'] if not r['positive'])==n
   assert sum(r[k] for r in e['results'] if r['positive'])==7
   assert all(r[k+'Artifacts']==3*int(r[k]) for r in e['results'])
 assert raw[0]==raw[1]==raw[2] and ext[0]==ext[1]==ext[2]
check(here)
if __name__=='__main__':
 if len(sys.argv)==1:
  index=get(here,'evidence.json')
  assert sha((here/'exercise.cjs').read_bytes())==index['scenarioSource']
  assert len(index['observed'])==2
  for pin,run in index['observed'].items():
   assert len(run['modes'])==4
   for key,hsh in run['modes'].items():assert sha((here/key).read_bytes())==hsh
   tests=run['tests']
   assert [(x['pass'],x['fail']) for x in tests[:2]]==[(1,11),(12,0)]
   assert tests[0]['testNamesSha']==tests[1]['testNamesSha']
   assert len(tests)>=3 and all(x['pass']==405 and not(x['fail'] or x['skipped']) for x in tests[2:])
   print(pin[:8], 'matrices, scope and counts agree')
  sys.exit()
 src,dest=map(Path,sys.argv[1:3])
 entries={}
 for h,prefix,taps in [('19739e0ab5c7fef6c40ec41002877c2fe1c30e89','guard1973',('base-case.tap','repaired-case.tap')),('aa526144453b477752f72deb06c00f3418e3e3d7','guardaa52',('original-case.tap','v2-case.tap'))]:
  d=dest/prefix
  def git(*args):return subprocess.check_output(['git','-C',src,*args])
  sources={p:sha(git('show',h+':V6_BO/'+p)) for p in get(here,'original-capture.json')['source']}
  assert sources==get(here,'original-capture.json')['source']
  ext=get(here,'original-ext.json')
  assert all(sources[p]==digest for p,digest in ext['files'].items())
  results={}
  for v in ['original','v2']:
   for k in ['capture','ext']:
    file=v+'-'+k+'.json'
    b=((dest/'check1973'/'capture.json') if prefix=='guard1973' and file=='original-capture.json' else d/file).read_bytes()
    assert b==(here/file).read_bytes()
    results[file]=sha(b)
  tests=[audit(d,None,taps[0],11,1)]
  tests.append(audit(d,tests[0],taps[1],0,12))
  if prefix=='guard1973':
   first=audit(d,None,'v1.tap',0,405)
   tests += [first,audit(d,first,'v2.tap',0,405)]
  else:
   tests.append(audit(d,next(iter(entries.values()))["tests"][-1],"v2.tap",0,405))
  entries[h]=dict(tree=git('rev-parse',h+'^{tree}').decode().strip(),modes=results,tests=tests)
 print(json.dumps({'observed':entries,'hashScope':'original local stdout files, only failures and aggregate counts retained','scenarioSource':sha((here/'exercise.cjs').read_bytes())},ensure_ascii=False,indent=1))
