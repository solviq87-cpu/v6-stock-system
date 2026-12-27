"""Apply proposed diffs with no fuzz to a disposable copy of their target files only. No test or source mutation."""
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess,json,hashlib,sys,shutil,difflib
if not __debug__:raise RuntimeError('Assertions required')
O=Path(__file__).resolve().parent
R=Path(sys.argv[1]).resolve()
PRE=Path(sys.argv[2]).resolve()
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
pr=['proxy.patch','action-check.patch','pair-horizon.patch']
prev=['../rollback-clock.patch','../r1973/flow-fields.patch','../r1973/flow-tests.patch']
out=dict(pin='aa526144453b477752f72deb06c00f3418e3e3d7',scope='Patch application only. One private copy, no deployment or test success inferred.',inputs={},files={},overlap={},groups={})
for p in pr+prev:
 f=O/p;raw=f.read_text().splitlines()
 files=[v[6:].split()[0]for v in raw if v.startswith('+++ b/')]
 assert files and files==[v[6:].split()[0]for v in raw if v.startswith('--- a/')]
 out['inputs'][p]=dict(sha256=sha(f),paths=files)
 for k in files:
  assert k.startswith('V6_BO/')and'..'not in k
  out['files'][k]=sha(R/k)
  out['overlap'].setdefault(k,[]).append(p)
out['overlap']={f:v for f,v in out['overlap'].items()if len(v)>1}
def apply(group,order):
 with TemporaryDirectory(prefix='fayo-diff-')as wd:
  w=Path(wd);files=sorted({f for p in order for f in out['inputs'][p]['paths']})
  for f in files:
   (w/f).parent.mkdir(exist_ok=True,parents=True);shutil.copyfile(R/f,w/f)
  logs=[]
  for p in order:
   r=subprocess.run(['patch','-p1','--fuzz=0','--forward','--batch','-i',str(O/p)],cwd=wd,text=True,capture_output=True)
   if r.returncode:raise RuntimeError((p,r.stdout,r.stderr))
   logs.extend(s for s in r.stdout.splitlines()if not s.startswith('patching file '))
  after={f:sha(w/f)for f in files};assert all(after[f]!=out['files'][f]for f in files)
  out['groups'][group]=dict(order=order,logs=logs,after=after)
apply('current',pr);apply('currentReversed',pr[::-1])
apply('concurrent',pr+prev);apply('concurrentPriorFirst',prev+pr)
for a,b in [('current','currentReversed'),('concurrent','concurrentPriorFirst')]:
 assert out['groups'][a]['after']==out['groups'][b]['after']
for diff,rec in [('proxy.patch','proxy-tests.json'),('action-check.patch','action-check-tests.json')]:
 x=json.loads((O/rec).read_bytes())
 assert out['inputs'][diff]['sha256']==x['isolatedPatch']
 for f,h in x['changedInCopy'].items():assert h==out['groups']['current']['after'][f]
x=json.loads((O/'pair-horizon.json').read_bytes());assert out['inputs']['pair-horizon.patch']['sha256']==json.loads((O/'pair-tests.json').read_bytes())['isolatedPatch']
for f,v in x['code'].items():
 if v['proposal']!=v['original']:assert out['groups']['current']['after']['V6_BO/'+f[2:]]==v['proposal']
assert all(sha(R/f)==h for f,h in out['files'].items())
f='V6_BO/public/nova/tianshu.html';before=(PRE/f).read_text().splitlines();after=(R/f).read_text().splitlines()
assert sha(PRE/f)==json.loads((O.parent/'r1973/fn093.json').read_bytes())['sourceHashes'][f[6:]]
delta=[(j+1,u.strip(),v.strip())for j,(u,v)in enumerate(zip(before,after))if u!=v]
assert len(before)==len(after) and len(delta)==1
assert delta[0][1].replace(')return;','||!btn.isConnected)return;')==delta[0][2]
out['fn093Html']=dict(before=sha(PRE/f),after=sha(R/f),differingLines=1,line=delta[0][0],change='riskReloadSeq guard additionally requires btn.isConnected')
(O/'overlap.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
print(len(out['files']),out['overlap'],[v['logs']for v in out['groups'].values()])
