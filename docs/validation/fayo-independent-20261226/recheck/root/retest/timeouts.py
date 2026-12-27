"""Verify one full run without dropping its failures and two untouched, separate reruns."""
from pathlib import Path
import hashlib,re,json,sys
assert __debug__
d=Path(__file__).resolve().parent
digest=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def tap(p):
 b=p.read_text()
 summary={k:int(v) for k,v in re.findall('^# (tests|pass|fail|cancelled|skipped|todo) (\\d+)$',b,re.M)}
 return dict(**summary,sha256=digest(p),duration=float(re.findall('^# duration_ms ([0-9.]+)$',b,re.M)[-1]))
if len(sys.argv)>1:
 full,serial=map(Path,sys.argv[1:3])
 j=next((full/'scratch').glob('*/full.tap'))
 first=j.read_text()
 assert 'spawnSync' in first and 'ETIMEDOUT' in first and 'stock-observation-store.test.js:152:15' in first
 assert 'test timed out after 300000ms' in first and 'tests/stock-observation-queue.test.js:1:1' in first
 assert (full/'exit').read_text().strip()=='1'
 pin=(full/'head').read_text().strip()
 assert pin=='649386b78cd12f41f0698da6368d01a2973d6f23'
 x=dict(head=pin,full=dict(**tap(j),start=(full/'started').read_text().strip(),finish=(full/'finished').read_text().strip(),concurrency=2,exit=1,store='spawnSync ETIMEDOUT 45000',queue='testTimeoutFailure 300000'))
 assert (serial/'status').read_text().splitlines()==['store 0','queue 0']
 for k,title in [('store','a full validated 180 revision by 500 bar archive can be read with a 96MiB heap'),('queue','intent capacity is 1000, duplicates still reuse the archive at capacity')]:
  f=serial/(k+'.tap')
  run=tap(f)
  ms=float(re.search(r'ok \d+ - '+re.escape(title)+r'\n  ---\n  duration_ms: ([0-9.]+)',f.read_text())[1])
  x[k]=dict(**run,at=(serial/(k+'-start')).read_text().strip(),end=(serial/(k+'-end')).read_text().strip(),file=(serial/(k+'.sha256')).read_text().split()[0],control=title,controlDuration=ms)
 print(json.dumps(x,indent=1))
else:
 x=json.loads((d/'limits.json').read_bytes())
 for k,n,p,f,c in [('full',19120,19118,1,1),('store',21,21,0,0),('queue',26,26,0,0)]:
  assert (n,p,f,c)==tuple(x[k][i]for i in ('tests','pass','fail','cancelled'))
  assert x[k]['todo']==x[k]['skipped']==0
 print('The full result remains failed. The two isolated runs passed with the original timeouts.')
