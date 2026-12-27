"""Recheck a public research file through the optional projection and terminal's own DOM harness."""
from pathlib import Path
import hashlib,json,os,re,socket,shutil,subprocess,sys,tempfile
assert __debug__ and {name for _,name in socket.if_nameindex()}=={'lo'}
repo=Path(sys.argv[1]).resolve();v=repo/'V6_BO';here=Path(__file__).resolve().parent
head=subprocess.check_output(['git','-C',repo,'rev-parse','HEAD']).decode().strip()
assert head=='897c017768298a331107ed202c4399db5ee67882'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
tests=['tests/'+n+'.test.js' for n in ['data-source-catalog','optional-research-sources','risk-evidence-view','terminal-dashboard','fayo-optional-flow']]
result={'head':head,'runtime':subprocess.check_output(['node','-v']).decode().strip(),'tests':tests,'sha':{}}
with tempfile.TemporaryDirectory() as work:
 root=Path(work);app=root/'V6_BO'
 for d in ['src','config','public','scripts','strategies']:
  shutil.copytree(v/d,app/d)
 for f in v.glob('*.js'):shutil.copyfile(f,app/f.name)
 (app/'tests').mkdir()
 for t in tests[:-1]:shutil.copyfile(v/t,app/t)
 def test(version,expected):
  env={**os.environ,'TZ':'UTC','V6_NATIVE_PYTHON':sys.executable,'PYTHONDONTWRITEBYTECODE':'1'}
  p=subprocess.run(['node','--test','--test-concurrency=1',*tests],env=env,cwd=app,capture_output=True,text=True)
  failed=re.findall('(?m)^not ok [0-9]+ - (.+)$',p.stdout)
  n=int(re.search(r'(?m)^# pass (\d+)$',p.stdout).group(1))
  assert len(failed)==expected and p.returncode==int(expected>0) and n+len(failed)==38 and 'Cannot find module' not in p.stdout,(n,failed,p.stdout[-450:])
  record=json.loads(subprocess.check_output(['node',here/'risk.cjs',repo,root],env=env))
  shown=[k for k,a in record['cases'].items() if a['display']['showsAmount']]
  for k in ['retained','zero','positive','previousDated']:
   item=record['cases'][k];assert k in shown
   for key in ['showsCode','showsReportTime','labelsEstimated']:assert item['display'][key]==(expected==0)
  assert len(shown)==(13 if expected else 4)
  assert [record['cases'][k]['sign'] for k in ['retained','zero','positive']]==[-1,0,1]
  assert all(v['display']['clearOnRemoval'] for v in record['cases'].values())
  result[version]={'pass':n,'fail':failed,'displayed':shown,'readback':record}
 def apply(name):
  p=here/name;result['sha'][name]=sha(p)
  subprocess.run(['patch','--batch','--forward','-F0','-p1','-s','-i',p],cwd=root,check=True)
 apply('optional-flow.test.diff')
 test('original',3)
 apply('optional-flow.diff')
 test('proposed',0)
print(json.dumps(result,ensure_ascii=False,indent=2))
