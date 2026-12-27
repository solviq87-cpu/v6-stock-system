"""Apply only the five isolated changes to a disposable 897c build. No live interfaces."""
from pathlib import Path
import hashlib,json,os,re,shutil,socket,subprocess,sys,tempfile
assert __debug__ and {s for _,s in socket.if_nameindex()}=={'lo'}
repo=Path(sys.argv[1]).resolve();here=Path(__file__).resolve().parent
private=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else None
git=lambda *args:subprocess.check_output(['git','-C',repo,*args]).decode().strip()
head=git('rev-parse','HEAD');assert head=='897c017768298a331107ed202c4399db5ee67882'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
data=lambda p:json.loads(p.read_bytes())
def checks(root,phase):
 log={}
 for file,old in [('boards','boards-'+('both' if phase=='after' else 'before')+'.json'),('link-controls','link-'+phase+'.json')]:
  r=json.loads(subprocess.check_output(['node',here/(file+'.cjs'),root]))
  expected=data(here/old)
  fields=['cases'] if file=='link-controls' else ['fn082','fn083']
  assert all(r[k]==expected[k] for k in fields)
  log[file]={'matches':old,'hashes':r.get('hashes',r.get('sourceHashes'))}
 if private:
  r=json.loads(subprocess.check_output(['node',here/'observation.cjs',root,private]))
  expected=data(here/'302132-observation.json')[phase]
  assert set(r)==set(expected)
  assert all(r[k]==expected[k] for k in r if k not in ['sourceSha','runtime'])
  log['observation']={'matches':'302132-observation.json','hashes':r['sourceSha']}
 return log
names=['fn082-page-clock','fn082-incomplete','302132-observation','md25-same-day','C18-read-clock']
result=dict(head=head,node=subprocess.check_output(['node','--version']).decode().strip(),before=checks(repo,'before'),inputs={},include302132Packet=bool(private))
tests=[]
with tempfile.TemporaryDirectory()as d:
 work=Path(d);app=work/'V6_BO';src=repo/'V6_BO'
 for sub in ['src','config','scripts','strategies','public','tests/helpers']:
  shutil.copytree(src/sub,app/sub)
 for pattern in ['*.js','*.cjs']:
  for f in src.glob(pattern):shutil.copy2(f,app/f.name)
 for filename in ['em.js','package.json','tests/eastmoney-current-board-members.test.js']:
  shutil.copy2(src/filename,app/filename)
 (app/'test').mkdir()
 def add(name):
  f=here/(name+'.diff');result['inputs'][f.name]=sha(f)
  if name.endswith('.test'):tests.append(re.search(r'(?m)^\+\+\+ b/V6_BO/(.*)$',f.read_text()).group(1))
  subprocess.run(['patch','-p1','--batch','--forward','--fuzz=0','-s','-i',f],cwd=work,check=True)
 def trial(original):
  pattern='^(?:a later directory page|partial selected categories|302132 is|research code bounds|current membership cannot backfill|C18 reads the original)'
  p=subprocess.run(['node','--test','--test-concurrency=1','--test-name-pattern='+pattern,*tests],cwd=app,capture_output=True,text=True,env={**os.environ,'TZ':'UTC'})
  failures=re.findall('(?m)^not ok [0-9]+ - (.+)$',p.stdout)
  assert 'Cannot find module' not in p.stdout,re.findall(r'Cannot find module[^\n]*',p.stdout)
  n=int(re.search(r'(?m)^# pass (\d+)$',p.stdout).group(1))
  assert n+len(failures)==15 and p.returncode==int(original) and len(failures)==(10 if original else 0),(n,failures,p.stdout[-800:])
  return dict(passed=n,failed=len(failures),failureNames=failures)
 for name in names:add(name+'.test')
 result['tests']=tests
 result['baseline']=trial(True)
 for name in names:add(name)
 result['proposed']=trial(False)
 result['after']=checks(work,'after')
print(json.dumps(result,ensure_ascii=False,indent=2))
