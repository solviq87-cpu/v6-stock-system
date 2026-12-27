"""Review the newer C38 and evidence clocks alongside the older result. No live collector or network."""
import pathlib,json,csv,hashlib,tempfile,subprocess,shutil,sys,socket
from pathlib import Path
base=Path(__file__).resolve().parent
repo,old=map(lambda p:Path(p).resolve(),sys.argv[1:3])
assert __debug__ and {n for _,n in socket.if_nameindex()}=={'lo'},'run in unshare -Urn'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def read(p):return json.loads(p.read_bytes())
def run(*args):return subprocess.check_output([str(x) for x in args])
def pin(d):
 return run('git','-C',d,'rev-parse','HEAD').strip().decode()
head=pin(repo)
assert head=='522f98cebfd7adff52c422fb73255dfe01823e55' and pin(old)=='3e29ad446a3b3f053d8090ed46a85015617723fe'
rel='docs/validation/fayo-unified-20261226/'
def data(path):
 with path.open(encoding='utf-8-sig',newline='') as f:return {r[0]:r for r in list(csv.reader(f))[1:]}
s1=data(old/rel/'open.csv');s2=data(repo/rel/'open.csv')
assert len(s1)==len(s2)==276 and set(s1)==set(s2)
changed=[k for k,r in s2.items() if s1[k]!=r];mine=set(data(base.parent/'rows.csv'))
assert len(mine)==50 and not mine.intersection(changed) and len(changed)==7
c38=data(repo/rel/'ids.csv')['C38'];assert '正式签收' in c38 and 'C38' not in s2
checks={}
for f,k in [('prior-clocks','inputs'),('intraday','inputs'),('catalog','hashes'),('focus-route','files'),('price-check','files')]:
 for path,h in read(base.parent/(f+'.json'))[k].items():
  assert sha(repo/path)==sha(old/path)==h,path;checks[path]=h
for name,key in [('news','digests'),('quote-clock','digests'),('turnover','hashes')]:
 j=read(base/(name+'.json'));assert j['candidate']==head
 for path,h in j[key].items():
  assert sha(repo/path)==h;checks[path]=h
for name in ['news','quote-clock']:
 assert run('node',base/(name+'.cjs'),repo)==(base/(name+'.json')).read_bytes()
with tempfile.TemporaryDirectory(prefix='market522f-') as t:
 tmp=Path(t);(tmp/'V6_BO').mkdir()
 shutil.copyfile(repo/'V6_BO/server.js',tmp/'V6_BO/server.js')
 diff=base/'C38-clock.diff'
 subprocess.run(['patch','-s','--fuzz=0','--batch','--forward','-p1'],input=diff.read_bytes(),cwd=tmp,check=True)
 rec=read(base/'move.json')
 assert rec['candidate']==head and rec['hashes']['proposed/server.js']==sha(tmp/'V6_BO/server.js')
 for name,h in rec['hashes'].items():
  if name.startswith('proposed/'):continue
  path=(old/'V6_BO'/name[9:]) if name.startswith('3e29ad44/') else repo/'V6_BO'/name
  assert sha(path)==h,(name,path)
 run(sys.executable,'-B',base.parent/'prior-clocks.py',repo,tmp)
 for name in ['prior-batches.csv','first-on-time.csv','prior-clocks.json']:
  assert sha(tmp/name)==sha(base.parent/name)
 if len(sys.argv)==6:
  raw,local,other=map(lambda p:Path(p).resolve(),sys.argv[3:])
  assert run(sys.executable,'-B',base/'turnover.py',repo,raw,local)==(base/'turnover.json').read_bytes()
  inp=tmp/'prices.json';inp.write_bytes(run(sys.executable,'-B',base/'move-input.py',raw,local,other))
  assert rec['normalizedInputHash']==sha(inp)
  assert run('node',base/'move.mjs',repo,old,inp,tmp)==(base/'move.json').read_bytes()
 else:assert len(sys.argv)==3
print(json.dumps(dict(candidate=head,prior=pin(old),openSHA256=sha(repo/rel/'open.csv'),changedOpenIDs=changed,marketOriginalIDs=len(mine),marketOriginalChanges=sorted(mine.intersection(changed)),C38=c38,otherVerifiedFiles=len(checks),node=run('node','-v').decode().strip(),C38Proposal=sha(base/'C38-clock.diff'),cachedSourceRecheck=len(sys.argv)==6,scope='Offline only. Existing C38 signature unchanged and excluded from counts. New recovery clocks are isolated replays. Original records were retained.'),ensure_ascii=False,indent=2))
