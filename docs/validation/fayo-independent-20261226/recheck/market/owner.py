"""Ephemeral owner, local HTTP and Chromium. Run under unshare -Urn and enable loopback only."""
import hashlib,json,subprocess,os,tempfile,sys,shutil,time,socket,secrets
from urllib.request import Request,urlopen
from urllib.error import HTTPError
from pathlib import Path
from contextlib import contextmanager
from playwright.sync_api import sync_playwright,expect
sha=lambda x:hashlib.sha256(x).hexdigest()
@contextmanager
def native(source):
 assert {p[1] for p in socket.if_nameindex()}=={'lo'},'network namespace must contain only lo'
 with tempfile.TemporaryDirectory() as d:
  root=Path(d)/'V6_BO';root.mkdir(mode=0o700)
  for item in ['public','src','config','scripts','strategies','server']:shutil.copytree(source/item,root/item)
  for f in [*source.glob('*.js'),source/'package.json',source/'package-lock.json']:shutil.copyfile(f,root/f.name)
  pwd=secrets.token_hex(24);salt=secrets.token_hex(16)
  h=hashlib.scrypt(pwd.encode(),salt=salt.encode(),n=16384,r=8,p=1,dklen=32)
  (root/'access.json').write_text(json.dumps(dict(salt=salt,hash=h.hex(),devices={})))
  with socket.socket() as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
  base=f'http://127.0.0.1:{port}'
  env=dict(PATH=os.environ['PATH'],HOME=str(root),HOST='127.0.0.1',PORT=str(port),QD_CLOUD='1',TZ='Asia/Shanghai',V6_ISOLATED_BOOT_SMOKE='1',V6_ORDER_ACCOUNTS_DIR=str(root/'accounts'),TMPDIR=d)
  child=subprocess.Popen(['node','server.js'],cwd=root,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  try:
   for _ in range(140):
    assert child.poll() is None
    try:
     with urlopen(base+'/api/lock/status',timeout=1):break
    except OSError:time.sleep(.2)
   with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--disable-background-networking','--disable-sync'])
    page=browser.new_page(service_workers='block')
    access=page.request.post(base+'/api/lock/unlock',data={'role':'edit','password':pwd,'fp':'FAYO_QA_OWNER'},headers={'Origin':base}).json()
    key=access['token']
    page.close()
    def get(path,*,payload=None):
     data=None if payload is None else json.dumps(payload,separators=(',',':')).encode()
     request=Request(base+path,data=data,headers={'Origin':base,'Authorization':'Bearer '+key,'Content-Type':'application/json'})
     try:r=urlopen(request,timeout=15)
     except HTTPError as e:r=e
     body=r.read()
     return dict(code=r.status,sha=sha(body),size=len(body)),json.loads(body)
    def newpage(width):
     p=browser.new_page(service_workers='block',viewport={'width':width,'height':960},has_touch=width<500,is_mobile=width<500,timezone_id='UTC')
     p.add_init_script("localStorage.qd_device="+json.dumps(key)+";localStorage.qd_role='edit'")
     p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') and r.request.method=='GET' else r.abort())
     return p
    yield root,base,env,get,newpage
    browser.close()
  finally:
   child.terminate()
   try:child.wait(timeout=10)
   except subprocess.TimeoutExpired:child.kill();child.wait()
