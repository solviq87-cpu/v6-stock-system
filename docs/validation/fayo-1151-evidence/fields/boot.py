"""Authenticated disposable owner on a sealed loopback, with no outbound connectivity."""
import contextlib,hashlib,json,os,secrets,shutil,socket,subprocess,sys,tempfile,time,urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT=Path(os.environ.get('FIELD_ROOT',Path.cwd())).resolve()
if (ROOT/'V6_BO/server.js').is_file():ROOT=ROOT/'V6_BO'
assert (ROOT/'server.js').is_file()
OUT=Path(os.environ.get('FIELD_OUT',Path(__file__).parent/'evidence')).resolve()
OUT.mkdir(exist_ok=True)
base='http://127.0.0.1:4005'
sha=subprocess.check_output(['git','-C',str(ROOT),'rev-parse','HEAD'],text=True).strip()
def record(name,d):
 out=OUT/name
 out.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def instrument(g):
 return {f:hashlib.sha256((ROOT/f).read_bytes()).hexdigest() for f in g}
@contextlib.contextmanager
def owner(width=1440,market=None):
 assert [n for i,n in socket.if_nameindex()]==['lo']
 with tempfile.TemporaryDirectory() as folder, tempfile.TemporaryFile() as log, sync_playwright() as pw:
  w=Path(folder)
  for name in ['public','src','config','scripts','strategies','server']: shutil.copytree(ROOT/name,w/name)
  for source in [*ROOT.glob('*.js'),ROOT/'package.json',ROOT/'package-lock.json']: shutil.copy(source,w)
  setup=secrets.token_hex(24);pwd=secrets.token_hex(15)
  env=dict(HOME=str(w),PATH=os.environ['PATH'],TZ='Asia/Shanghai',QD_SETUP_TOKEN=setup,HOST='127.0.0.1',PORT='4005',QD_CLOUD='1',V6_ISOLATED_BOOT_SMOKE='1')
  if market:
   d=Path(market).resolve()
   receipt=json.loads((ROOT/'config/close-membership-receipts.json').read_text())['2026-12-25']
   assert hashlib.sha256((d/'close/2026-12-25.json').read_bytes()).hexdigest()==receipt['archiveSha256']
   for code,digest in receipt['history'].items():
    assert hashlib.sha256((d/f'kline/{code}.json').read_bytes()).hexdigest()==digest
   env.update(V6_LOCAL_BREADTH_DIR=str(d/'close'),V6_CLOSE_HISTORY_DIR=str(d/'kline'),V6_LOCAL_READONLY_MARKET='1')
  if os.getenv('ARCHIVE_REPLAY')=='1':
   (w/'pushlog.json').write_text('[]')
   # Isolated weekend playback. Shift server observation wall clock only. Keep historical input bytes intact.
   replay=w/'testclock.cjs'
   replay.write_text("const D=Date,base=D.parse('2026-12-27T21:00:00+08:00'),t=D.now();global.Date=class extends D{constructor(...a){super(...(a.length?a:[base+D.now()-t]))}static now(){return base+D.now()-t}};")
   env.update(NODE_OPTIONS='--require '+str(replay))
  proc=subprocess.Popen(['node','server.js'],cwd=w,env=env,stdout=log,stderr=subprocess.STDOUT)
  try:
   for _ in range(150):
    if proc.poll()!=None: raise RuntimeError('boot failed')
    try:
     with urllib.request.urlopen(base+'/api/lock/status',timeout=1) as r:
      assert json.load(r)['hasPassword']==False
      break
    except OSError:time.sleep(.1)
   else:raise RuntimeError('timeout')
   b=pw.chromium.launch(executable_path=os.environ.get('V6_UI_BROWSER','/usr/bin/chromium'),args=['--no-sandbox'])
   p=b.new_page(viewport={'width':width,'height':920},has_touch=width==390,service_workers='block')
   p.set_default_timeout(12000)
   errors=[]
   p.on('pageerror',lambda e:errors.append(e.name))
   p.goto(base+'/nova/index.html',wait_until='domcontentloaded')
   p.locator('input[name=password]').fill(pwd)
   p.locator('input[name=setupToken]').fill(setup)
   with p.expect_response(lambda r: '/api/state' in r.url and r.status==200):
    p.get_by_role('button',name='创建口令并进入绯曜').click()
   p.wait_for_timeout(1000)
   yield p,w
   assert not errors,errors
   b.close()
  finally:
   proc.terminate();proc.wait(timeout=12)
