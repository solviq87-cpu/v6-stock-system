import shutil,socket,tempfile,subprocess,sys,json
from pathlib import Path
assert __debug__ and {s for _,s in socket.if_nameindex()}=={'lo'}
base=Path(__file__).parent.resolve();root=Path(sys.argv[1]).resolve()
def run(path):return json.loads(subprocess.check_output(['node',base/'partition.cjs',root,path]))
native=run(root)
with tempfile.TemporaryDirectory() as d:
 tmp=Path(d);t=tmp/'V6_BO';t.mkdir()
 for sub in ['config','src']:shutil.copytree(root/'V6_BO'/sub,t/sub)
 (t/'tests').mkdir()
 for f in ['source-coverage-audit.test.js','market-governance-projection.test.js']:shutil.copyfile(root/'V6_BO/tests'/f,t/'tests'/f)
 subprocess.run(['patch','-s','--fuzz=0','--batch','--forward','-p1'],input=(base/'MD08-votes.diff').read_bytes(),cwd=tmp,check=True)
 proposal=run(tmp)
assert proposal['cases']==native['cases'] and proposal['moduleSHA']!=native['moduleSHA']
print(json.dumps({**native,'proposedModuleSHA':proposal['moduleSHA'],'allCasesIdentical':True},indent=2))
