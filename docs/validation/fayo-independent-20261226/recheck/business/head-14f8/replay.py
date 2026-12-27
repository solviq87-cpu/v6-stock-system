"""Rebuild only the pinned business controls against the new shared route."""
from pathlib import Path
import hashlib,sys,tempfile,subprocess as sp,os,json,shutil
D=Path(__file__).resolve().parent
R=Path(sys.argv[1]).resolve()
O=Path(sys.argv[2]).resolve()
old='aa526144453b477752f72deb06c00f3418e3e3d7'
head='14f8c342c683ac91c04c73a39988521ff708d72e'
def source():
 assert sp.check_output(['git','rev-parse','HEAD'],cwd=R).decode().strip()==head
 assert not sp.check_output(['git','--no-optional-locks','status','--porcelain=v1'],cwd=R)
source()
assert O!=D and not O.is_relative_to(R)
O.mkdir(parents=True,exist_ok=True)
with tempfile.TemporaryDirectory(prefix='14f8-paper-') as T:
 t=Path(T)
 (t/'tools').mkdir()
 (t/'settlement').mkdir()
 shutil.copyfile(D.parent/'settlement/costs.json',t/'settlement/costs.json')
 env=dict(HOME=T,PATH=os.environ['PATH'],LANG='C.UTF-8',TZ='UTC',TMPDIR=T,AUDIT_SHA=head,GIT_NO_LAZY_FETCH='1',GIT_OPTIONAL_LOCKS='0')
 for name in (sys.argv[3:] or ['summary','boundaries','projection']):
  assert name in ['summary','boundaries','projection']
  if name in ['summary','boundaries']:
   script=(D.parent/'head-aa52'/(name+'.cjs')).read_text()
   assert script.count(old)==1
   entry=t/'tools'/(name+'.cjs')
   entry.write_text(script.replace(old,head))
  else:
   entry=D/'projection.cjs'
  args=['node','--require',str(D.parent/'head-522f/offline.cjs'),str(entry),str(R)]
  if name=='boundaries':args.append('projection')
  raw=sp.check_output(args,env=env,cwd=R/'V6_BO')
  assert json.loads(raw)['sha']==head
  (O/(name+'.json')).write_bytes(raw)
  print(name,hashlib.sha256(raw).hexdigest(),flush=True)
source()
