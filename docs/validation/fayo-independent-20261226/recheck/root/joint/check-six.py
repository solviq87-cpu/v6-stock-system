"""Check the same tests independently of exit codes. Never publish raw TAP here."""
import hashlib,json,re,sys
from pathlib import Path
assert __debug__
d=Path(sys.argv[1]);sha=lambda b:hashlib.sha256(b).hexdigest()
r=json.loads((d/'inputs.json').read_bytes())
assert len(r['inputs'])==6 and r['groups']['concurrent']['after']==r['groups']['concurrentPriorFirst']['after']
tests=(d/'test-files').read_text().splitlines()
assert len(set(tests))==len(tests)==17
out=dict(head=r['pin'],scope='Local detached export. Node on loopback only. Grouped recheck, no addition to prior totals.',overlapSha256=sha((d/'inputs.json').read_bytes()),selected=tests,changes=r['groups']['concurrent']['order'],runs={})
for mode in ('original','joint'):
 get=lambda ext:(d/(mode+'.'+ext)).read_bytes()
 tap=get('tap');s=tap.decode()
 assert int(get('rc'))==0 and 'not ok' not in s
 names=re.findall(r'^ok (\d+) - (.+)$',s,re.M)
 keys=[k for k,_ in names];names=[t for _,t in names]
 assert keys==[str(i+1) for i in range(len(keys))]
 counts={k:int(re.findall('^# '+k+r' (\d+)$',s,re.M)[0]) for k in ('tests','pass','fail','cancelled','skipped','todo')}
 assert counts['pass']==counts['tests']==269==len(names) and sum(counts.values())==2*len(names)
 assert s.splitlines()[0]=='v22.23.4'
 out['runs'][mode]=dict(start=get('start').decode().strip(),stop=get('stop').decode().strip(),
  node=s.splitlines()[0],code=0,counts=counts,tapSha256=sha(tap),namesSha256=sha('\n'.join(names).encode()),fileHashes={})
 for f in tests:
  path='V6_BO/'+f;h=sha((d/'tree'/path).read_bytes())
  if path in r['files']:
   assert r['groups']['concurrent']['after'][path]==h
   if mode=='original':h=r['files'][path]
  out['runs'][mode]['fileHashes'][f]=h
 if mode=='original':original=names
 else:out['changedTestNames']=[[i+1,x,y] for i,(x,y) in enumerate(zip(original,names,strict=True)) if x!=y]
print(json.dumps(out,ensure_ascii=False,indent=1))
