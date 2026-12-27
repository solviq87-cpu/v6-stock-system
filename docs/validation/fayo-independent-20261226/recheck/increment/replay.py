"""Offline regression only. No external configuration or production data."""
import hashlib,json,os,re,shutil,subprocess,sys,tempfile,socket
from pathlib import Path
HERE=Path(__file__).resolve().parent
ROOT,OUT=map(lambda x:Path(x).resolve(),sys.argv[1:3])
assert ROOT.name and ROOT!=OUT and not OUT.is_relative_to(ROOT) and OUT!=HERE
assert not {name for _,name in socket.if_nameindex()}-{'lo'}
assert subprocess.check_output(['git','-C',ROOT,'rev-parse','HEAD']).decode().strip()=='aa526144453b477752f72deb06c00f3418e3e3d7'
OUT.mkdir(exist_ok=True)
def sha(x):return hashlib.sha256(x).hexdigest()
tests=['tests/eastmoney-current-board-members.test.js','tests/public-sector-research.test.js','tests/sector-relations-capture-bridge.test.js']
extra='tests/eastmoney-selected-category-independent.test.js'
with tempfile.TemporaryDirectory() as d:
 p=Path(d)
 v=p/'V6_BO'
 for x in ['src','scripts','config','public','tests/helpers']:
  shutil.copytree(ROOT/'V6_BO'/x,v/x)
 for x in ['package.json',*tests]:shutil.copy2(ROOT/'V6_BO'/x,v/x)
 def apply(name):
  body=(HERE/(name+'.diff')).read_bytes()
  subprocess.run(['patch','-s','-p1','--fuzz=0','--batch'],input=body,cwd=p,check=True)
 apply('fn082-page-clock.test')
 apply('fn082-incomplete.test')
 result={'candidate':'aa526144453b477752f72deb06c00f3418e3e3d7','runtime':subprocess.check_output(['node','-v']).decode().strip(),'networkInterfaces':[name for _,name in socket.if_nameindex()],'tests':tests+[extra],'patchHashes':{f.name:sha(f.read_bytes())for f in sorted(HERE.glob('fn082*.diff'))},'controls':{}}
 ca='a later directory page must not lend its clock to an earlier quote'
 cb='partial selected categories cannot freeze a daily quote; other categories are independent'
 for name,change,expected in [('before',None,[ca,cb]),('clock','fn082-page-clock',[cb]),('both','fn082-incomplete',[])]:
  if change:apply(change)
  body=subprocess.check_output(['node',HERE/'boards.cjs',p],cwd=v)
  f='boards-'+name+'.json'
  (OUT/f).write_bytes(body)
  x=json.loads(body)['fn082']
  assert x['firstPageFuture']['frozen']==int(name=='before')
  assert all(x[t]['frozen']==int(name!='both')for t in ['catalogueChanged','catalogueDuplicate','catalogueMissing'])
  r=subprocess.run(['node','--test','--test-concurrency=1',*tests,extra],cwd=v,capture_output=True,text=True)
  fail=re.findall(r'^not ok \d+ - (.+)$',r.stdout,re.M)
  n=int(re.search(r'^# tests (\d+)',r.stdout,re.M)[1])
  passed=int(re.search(r'^# pass (\d+)',r.stdout,re.M)[1])
  assert n==47 and passed+len(expected)==n and set(fail)==set(expected) and (r.returncode!=0)==bool(expected),(n,passed,fail,r.stderr[:300])
  result['controls'][name]=dict(total=n,originalTestsPassed=45,passCount=passed,newFailures=sorted(fail),nativeFile=f,nativeSha256=sha(body))
 (OUT/'replay.json').write_text(json.dumps(result,indent=2)+'\n')
