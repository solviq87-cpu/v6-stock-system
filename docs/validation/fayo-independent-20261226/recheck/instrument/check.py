"""Check original and isolated 689009 guard before and after the optional 302132 consumer changes."""
from pathlib import Path
import json,re,os,hashlib,shutil,socket,subprocess,tempfile,sys
assert __debug__ and {s for _,s in socket.if_nameindex()}=={'lo'}
repo,market=[Path(x).resolve() for x in sys.argv[1:3]]
base=Path(__file__).resolve().parent
env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1','GIT_OPTIONAL_LOCKS':'0'}
def run(*cmd,**kwargs):return subprocess.check_output(cmd,env=env,**kwargs)
candidate=run('git','-C',repo,'rev-parse','HEAD').decode().strip()
assert candidate=='19739e0ab5c7fef6c40ec41002877c2fe1c30e89'
def h(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def read(*alt):return json.loads(run('node',base/'identity.cjs',repo,*alt))
def tests(root,n,files):
 p=subprocess.run(['node','--test','--test-concurrency=1',*files],cwd=root/'V6_BO',capture_output=True,text=True,env=env)
 bad=re.findall(r'(?m)^not ok \d+ - (.+)$',p.stdout)
 assert len(bad)==n and int(re.search(r'(?m)^# fail (\d+)$',p.stdout).group(1))==n and p.returncode==int(bool(n)),(p.stdout[-510:],bad)
 return dict(passed=int(re.search(r'(?m)^# pass (\d+)$',p.stdout).group(1)),failures=bad)
test='tests/confirmed-depositary-receipt.test.js';original='src/core/confirmed-position-projection.js'
d=base/'689009.diff';previous=[market/'fixes'/f for f in ['302132.diff','302132-consumers.diff']]
before=read()
with tempfile.TemporaryDirectory() as folder:
 tmp=Path(folder);v=tmp/'V6_BO';v.mkdir()
 shutil.copytree(repo/'V6_BO',v,dirs_exist_ok=True,ignore=shutil.ignore_patterns('node_modules','.git'))
 def patch(f):run('patch','--batch','-s','--fuzz=0','--forward','-p1','-i',f,cwd=tmp)
 patch(d)
 alone=read(tmp)
 testFiles=[test,'test/muse-tencent-roster.test.mjs','tests/quote-volume-consistency.test.js']
 results=tests(tmp,0,testFiles)
 shutil.copyfile(repo/'V6_BO'/original,v/original)
 negative=tests(tmp,1,[test]);assert negative['failures'][0].startswith('MD02 depositary receipt')
 (v/test).unlink()
 for f in previous:patch(f)
 patch(d)
 plus=read(tmp,'with302132')
 assert alone['counts']==plus['counts']
 together=tests(tmp,0,testFiles)
 assert together==results
print(json.dumps(dict(candidate=candidate,digests={p.name:h(p)for p in [d]+previous},tests=testFiles,original=before,proposed=alone,
 proposedAfter302132=plus,negative=negative,isolatedTests=results,combinedTests=together),indent=2))
