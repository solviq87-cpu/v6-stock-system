"""Run the held SDK controls and, when supplied, the private pool response in an offline copy."""
from pathlib import Path
import hashlib,json,os,re,socket,shutil,subprocess,sys,tempfile
assert __debug__ and {name for _,name in socket.if_nameindex()}=={'lo'}
here=Path(__file__).resolve().parent
repo=Path(sys.argv[1]).resolve();v=repo/'V6_BO';private=[Path(s).resolve()for s in sys.argv[2:]]
assert len(private) in [0,2]
head=subprocess.check_output(['git','-C',repo,'rev-parse','HEAD']).decode().strip()
assert head=='897c017768298a331107ed202c4399db5ee67882'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
tests=['tests/'+n+'.test.js' for n in ['public-market-context','linked-market-intelligence','fayo-pool-price']]
result={'head':head,'runtime':subprocess.check_output(['node','-v']).decode().strip(),'tests':tests,'sha':{}}
with tempfile.TemporaryDirectory() as work:
 root=Path(work);app=root/'V6_BO'
 for d in ['src','config','public','scripts','strategies','tests/helpers']:
  shutil.copytree(v/d,app/d)
 for f in v.glob('*.js'):shutil.copyfile(f,app/f.name)
 for t in tests[:-1]:shutil.copyfile(v/t,app/t)
 def test(version,expected):
  p=subprocess.run(['node','--test','--test-concurrency=1',*tests],cwd=app,capture_output=True,text=True)
  failed=re.findall('(?m)^not ok [0-9]+ - (.+)$',p.stdout)
  n=int(re.search(r'(?m)^# pass (\d+)$',p.stdout).group(1))
  errors=re.findall(r"Cannot find module[^\n]+",p.stdout)
  assert len(failed)==expected and p.returncode==int(expected>0) and n+len(failed)==24 and not errors,(n,failed,errors)
  record=json.loads(subprocess.check_output(['node',here/'context.cjs',repo,root,*private]))
  if private:
   for tag,x in record['pool']['cases'].items():
    shouldRetain=expected>0 or tag!='aboveUpper'
    for k in ['sealRate','renderedRate','independentRead']:
     assert x[k]==(24/39 if shouldRetain else None),(k,tag,x)
    assert x['brokenRows']==15 and x['brokenInvalid']==int(not shouldRetain)
  result[version]={'pass':n,'failed':failed,'readback':record}
 def apply(name):
  p=here/name;result['sha'][name]=sha(p)
  subprocess.run(['patch','--batch','--forward','-F0','-p1','-s','-i',p],cwd=root,check=True)
 apply('pool-price.test.diff')
 test('original',3)
 apply('pool-price.diff')
 test('proposed',0)
 assert result['proposed']['readback']['stock']==result['original']['readback']['stock']
print(json.dumps(result,ensure_ascii=False,indent=2))
