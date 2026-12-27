"""Offline incremental R18–20. Uses the two original temporary-owner fixtures and no real workspace."""
from pathlib import Path
import hashlib,json,os,shutil,subprocess,sys,tempfile
assert __debug__
D=Path(__file__).resolve().parent
S=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else D.parents[1]/'strategy'
R=Path(sys.argv[1]).resolve()
pin='897c017768298a331107ed202c4399db5ee67882'
def H(b):return hashlib.sha256(b).hexdigest()
def h(f):return H(f.read_bytes())
def run(*args,cwd=None):return subprocess.check_output(list(map(str,args)),cwd=cwd,env=env)
env=dict(PATH=os.environ['PATH'],TZ='UTC',LANG='C.UTF-8',GIT_NO_LAZY_FETCH='1',GIT_OPTIONAL_LOCKS='0')
assert run('git','-C',R,'rev-parse','HEAD').decode().strip()==pin
assert not run('git','-C',R,'status','--porcelain','--','V6_BO')
preload=D.parent/'head-522f/offline.cjs'
node=['node','--require',preload]
files=['radar-clock-check.cjs','radar-layer.cjs','radar-clock-6493.json','radar-layer-6493.json','radar-timing.patch']
result=dict(sha=pin,strategy={n:h(S/n) for n in files},scope='Temporary owner, Beijing simulated dates, no account or market traffic, no notification, no natural sample added.')
assert (S/'radar-timing.patch').read_bytes().startswith((D/'revision-known.patch').read_bytes())
with tempfile.TemporaryDirectory()as tmp:
 t=Path(tmp);local=t/'copy';dst=local/'V6_BO';base=R/'V6_BO'
 env.update(HOME=tmp,TMPDIR=tmp)
 for component in ['src','public/nova','config','strategies']:
  shutil.copytree(base/component,dst/component)
 for name in ['tests/fayo-quant-radar-clock.test.mjs','package.json',*[f.name for f in base.glob('*.js')]]:
  (dst/name).parent.mkdir(exist_ok=True);shutil.copyfile(base/name,dst/name)
 for mode in ['original','isolated']:
  if mode=='isolated':
   run('git','apply','--check',D/'revision-known.patch',cwd=local)
   run('git','apply',D/'revision-known.patch',cwd=local)
  p=t/'clock.json';q=t/'layer.json';fixture=t/'fixture.json'
  run(*node,S/files[0],pin,p,fixture,cwd=dst)
  run(*node,S/files[1],pin,q,cwd=dst)
  known=json.loads(run(*node,D/'origin.mjs',fixture,cwd=dst))
  clock=json.loads(p.read_bytes());layer=json.loads(q.read_bytes())
  assert all((dst/name).exists()and h(dst/name)==v for name,v in layer['sources'].items())
  assert all(clock['sources'][k]==layer['sources'][k]for k in clock['sources'])
  prev=json.loads((S/files[2]).read_bytes());old=json.loads((S/files[3]).read_bytes())
  assert clock['boundary']==prev['boundary'] and [r['observed']for r in clock['boundary']]==[0,0,0,0,1]
  assert [r['cohortCount']for r in clock['boundary']]==[0,0,0,0,1]
  assert [r['visible']for r in clock['delays']]==[False,False,True,True,True]
  assert [r['id'] for r in clock['cached']if r['cachedConfluence']]==['noRevisionTime']
  assert [r['id']for r in layer['cached']if r['guardedDetailAligned']]==['noRevisionTime']
  assert layer['merged']==old['merged']
  flags=[r['native']['serverFlag']for r in layer['reverse']]
  greens=[r['native']['green']for r in layer['reverse']]
  assert flags==([False,True,True,True,True,False,False]if mode=='original'else[False,False,False,True,True,False,False])
  assert greens==[False,False,False,True,True,False,False]
  assert not any(r['native']['tradeOrNotify']for r in layer['reverse'])
  assert clock['pin']==layer['pin']==pin
  result[mode]=dict(sources=layer['sources'],changedFrom6493=sorted(k for k in layer['sources']if layer['sources'][k]!=old['sources'][k]),
    responseHashes=[h(p),h(q)],offsetsMs=[r['ms']for r in layer['reverse']],serviceConfirmed=flags,cardGreen=greens,
    cachedAlignedThen=[r['id']for r in old['cached']if r['guardedDetailAligned']],cachedAlignedNow=[r['id']for r in layer['cached']if r['guardedDetailAligned']],
    cachedCount=len(layer['cached']),serviceBeforeReceipt=[{k:r[k]for k in ['asOf','observed','firstState','cohortCount']}for r in clock['boundary']],
    alteredAsOf=[{k:r[k]for k in ['at','visible']}for r in clock['delays']],selected=known)
for k in ['offsetsMs','cardGreen','cachedAlignedNow','serviceBeforeReceipt','alteredAsOf','selected']:
 assert result['original'][k]==result['isolated'][k]
print(json.dumps(result,indent=2))
