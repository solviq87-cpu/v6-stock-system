"""Call only the two coverage suites in a disposable offline copy."""
import subprocess,shutil,tempfile,json,sys,re,hashlib,socket
from pathlib import Path
assert __debug__ and {s for _,s in socket.if_nameindex()}=={'lo'}
repo=Path(sys.argv[1]).resolve()
base=Path(__file__).parent.resolve()
run=lambda *args:subprocess.check_output(args)
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
candidate=run('git','-C',repo,'rev-parse','HEAD').decode().strip()
assert candidate=='649386b78cd12f41f0698da6368d01a2973d6f23'
diff=base/'MD08-votes.diff'
tests=['tests/source-coverage-audit.test.js','tests/market-governance-projection.test.js']
rel='src/core/source-coverage-audit.js'
def suite(path,n):
 p=subprocess.run(['node','--test',*(path/'V6_BO'/f for f in tests)],capture_output=True,text=True)
 names=re.findall(r'(?m)^not ok \d+ - (.+)$',p.stdout)
 assert len(names)==n and int(re.search(r'(?m)^# fail (\d+)$',p.stdout).group(1))==n and p.returncode==int(n>0),(p.stdout[-1100:],names)
 return dict(passed=int(re.search(r'(?m)^# pass (\d+)$',p.stdout).group(1)),failures=names)
before=suite(repo,0)
native=json.loads(run('node',base/'votes.cjs',repo))
with tempfile.TemporaryDirectory() as d:
 tmp=Path(d);t=tmp/'V6_BO';t.mkdir()
 for sub in ['config','src']:shutil.copytree(repo/'V6_BO'/sub,t/sub)
 (t/'tests').mkdir()
 for f in tests:shutil.copyfile(repo/'V6_BO'/f,t/f)
 subprocess.run(['patch','-s','--fuzz=0','--batch','--forward','-p1'],input=diff.read_bytes(),cwd=tmp,check=True)
 proposal=sha(t/rel)
 corrected=json.loads(run('node',base/'votes.cjs',repo,tmp))
 after=suite(tmp,0)
 shutil.copyfile(repo/'V6_BO'/rel,t/rel)
 negative=suite(tmp,3)
 assert all(s.startswith('MD08 ') for s in negative['failures']) and after['passed']==before['passed']+3==negative['passed']+3
print(json.dumps(dict(candidate=candidate,files={f:sha(repo/'V6_BO'/f) for f in tests+[rel]},patch=sha(diff),proposedFile=proposal,node=run('node','-v').decode().strip(),before=before,additionalTestsAgainstOriginal=negative,after=after,native=native,proposal=corrected),indent=2))
