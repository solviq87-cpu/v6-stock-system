import json,sys,os,hashlib,socket,tempfile,shutil,time,subprocess
from pathlib import Path as P
from datetime import datetime,timezone
from urllib.request import urlopen
from playwright.sync_api import sync_playwright,expect
sys.path.insert(0,str(P('scripts').resolve()))
from verify_wash55 import seed_owner
work=P(__file__).resolve().parent
def product(name):
 if '--baseline' in sys.argv and name in ['holdings.js','src/core/quote-observation-view.js']:
  return subprocess.check_output(['git','show','HEAD:V6_BO/'+name])
 return P(name).read_bytes()
def launch(root):
 for name in ['public','src','config','scripts','strategies','server']: shutil.copytree(name,root/name)
 for src in [*P('.').glob('*.js'),P('package.json'),P('package-lock.json')]:shutil.copy(src,root)
 for name in ['holdings.js','src/core/quote-observation-view.js']:
  (root/name).write_bytes(product(name))
 owner=seed_owner(root)
 (root/'no-external-tools').mkdir();(root/'no-external-tools'/'flock').symlink_to(shutil.which('flock'))
 (root/'holdings.json').write_text(json.dumps(dict(capital=100000,items=[dict(code='000001',name='本地对照',cost=10,shares=1000)])))
 (root/'.holdings_push.json').write_text(json.dumps(dict(rep={},once=[])))
 with socket.socket() as s:
  s.bind(('127.0.0.1',0));port=s.getsockname()[1]
 env=dict(TZ='Asia/Shanghai',LANG='C.UTF-8',HOME=str(root),TMPDIR=str(root),V6_ISOLATED_BOOT_SMOKE='1',PORT=str(port),HOST='127.0.0.1',QD_CLOUD='1',PATH=str(root/'no-external-tools'),V6_STOCK_OBSERVATIONS_DIR=str(root/'observations'),V6_ORDER_ACCOUNTS_DIR=str(root/'accounts'))
 process=subprocess.Popen([shutil.which('node'),'--require',str(work/'timeout-preload.cjs'),'server.js'],env=env,cwd=root,stdin=subprocess.PIPE,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 return process,owner,'http://127.0.0.1:'+str(port)
from urllib.request import Request
def check(root,process,owner,base):
 deadline=time.monotonic()+35
 while process.poll() is None and time.monotonic()<deadline:
  try:
   with urlopen(base+'/api/lock/status',timeout=3) as res:break
  except OSError:time.sleep(.1)
 else:raise RuntimeError('isolated service not ready')
 headers={'Origin':base,'Authorization':'Bearer '+owner.desktop,'Content-Type':'application/json'}
 def req(path,body=None):
  q=Request(base+path,headers=headers,data=None if body is None else json.dumps(body).encode())
  with urlopen(q,timeout=20) as res:
   assert res.status==200
   return json.load(res)
 auth=req('/api/lock/unlock',dict(password=owner,role='edit',fp='FAYO_WASH_EDITOR'))
 assert auth['ok'] and auth.get('token')
 headers['Authorization']='Bearer '+auth['token']
 result={}
 for label in ['start','hang','resume']:
  ack=root/'clock-ack';ack.unlink(missing_ok=True)
  process.stdin.write((label+'\n').encode());process.stdin.flush()
  for i in range(350):
   if ack.exists() and ack.stat().st_size:break
   time.sleep(.02)
  sample=json.loads(ack.read_text());assert sample.get('label')==label
  start=time.monotonic()
  d=req('/api/holdings?view=declared')
  elapsed=round((time.monotonic()-start)*1000)
  row=d['items'][0]
  result[label]=dict(ok=d['ok'],status=d['valuationStatus'],price=row['price'],elapsedMs=elapsed,
   stop=any(a['type']=='止损' for a in row['acts']),positionPct=d['summary']['positionPct'])
  print(label,result[label],file=sys.stderr,flush=True)
 assert result['hang']['status']=='pending' and result['hang']['price'] is None and result['hang']['positionPct'] is None
 assert not result['hang']['stop'] and result['hang']['elapsedMs']<3000
 assert result['resume']['status']=='valued' and result['resume']['stop'] and result['resume']['price']==9
 assert not (root/'forbidden-send').exists()
 paths=['server.js','holdings.js','src/core/quote-observation-view.js','src/core/stock-measurements.js']
 assert all((root/name).read_bytes()==product(name) for name in paths)
 return dict(scope='Original /api/holdings?view=declared on a loopback server after test-owner sign in. Disposable stock rows and market clock, no supplier I/O, account, broker or notification.',digests={name:hashlib.sha256(product(name)).hexdigest() for name in paths},observations=result)
with tempfile.TemporaryDirectory() as tmp:
 root=P(tmp);process,owner,base=launch(root)
 try:print(json.dumps(check(root,process,owner,base),ensure_ascii=False,indent=2))
 finally:
  process.terminate()
  try:process.wait(timeout=4)
  except subprocess.TimeoutExpired:process.kill();process.wait()
