"""Check C18 extraction in a disposable network-disabled copy. Use a retained field directory only if held."""
import json,hashlib,sys,pathlib,subprocess,tempfile,shutil,socket,re
from pathlib import Path
assert __debug__ and {s for _,s in socket.if_nameindex()}=={'lo'}
assert len(sys.argv) in [2,3]
base=Path(__file__).resolve().parent;head=Path(sys.argv[1]).resolve()
pin=subprocess.check_output(['git','-C',head,'rev-parse','HEAD']).decode().strip()
assert pin=='19739e0ab5c7fef6c40ec41002877c2fe1c30e89'
tmpPatch=base/'C18-clock.diff'
original='public/nova/muse-p1a43-extract.mjs';test='test/muse-p1a43-extract.test.mjs'
def inputs(alt=None):
 return json.loads(subprocess.check_output(['node',base/'flows.mjs',head,sys.argv[2],*([alt]if alt else[])]))
def run(where,n):
 p=subprocess.run(['node','--test',test],cwd=where/'V6_BO',capture_output=True,text=True)
 failed=re.findall(r'(?m)^not ok \d+ - (.+)$',p.stdout)
 assert len(failed)==n and p.returncode==int(n>0) and all(s.startswith('C18 ')for s in failed),(failed,p.stdout[-500:])
 return dict(passed=int(re.search(r'(?m)^# pass (\d+)$',p.stdout).group(1)),failed=failed)
with tempfile.TemporaryDirectory()as d:
 root=Path(d);v=root/'V6_BO';v.mkdir()
 for p in ['public','src','config']:shutil.copytree(head/'V6_BO'/p,v/p)
 (v/'test').mkdir();shutil.copy2(head/'V6_BO'/test,v/test)
 orig=run(root,0)
 subprocess.run(['patch','--fuzz=0','--batch','--forward','-s','-p1','-i',tmpPatch],cwd=root,check=True)
 result=run(root,0)
 summary=dict(candidate=pin,diff=hashlib.sha256(tmpPatch.read_bytes()).hexdigest(),original=orig,patched=result,reprocessed=bool(len(sys.argv)==3))
 if len(sys.argv)==3:
  summary.update(controls=inputs(),after=inputs(root))
 shutil.copy2(head/'V6_BO'/original,v/original)
 summary['newAgainstOriginal']=run(root,2)
 assert result['passed']==orig['passed']+2
print(json.dumps(summary,ensure_ascii=False,indent=2))
