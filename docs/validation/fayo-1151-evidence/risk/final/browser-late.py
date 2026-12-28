import json,sys,os,hashlib,socket,tempfile,shutil,time,subprocess
from pathlib import Path as P
from datetime import datetime,timezone
from urllib.request import urlopen
from playwright.sync_api import sync_playwright,expect
sys.path.insert(0,str(P('scripts').resolve()))
from verify_wash55 import seed_owner
work=P(__file__).resolve().parent
def product(name):
 if '--predecessor' in sys.argv and name=='holdings.js':return (work/'holdings-v1.js').read_bytes()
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
 process=subprocess.Popen([shutil.which('node'),'--require',str(work/'preload-late.cjs'),'server.js'],env=env,cwd=root,stdin=subprocess.PIPE,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 return process,owner,'http://127.0.0.1:'+str(port)
def session(p,origin,fp,password,key):
 r=p.request.post(origin+'/api/lock/unlock',data=dict(password=password,role='edit',fp=fp),headers={'Origin':origin,'Authorization':'Bearer '+key},max_redirects=0)
 j=r.json()
 assert r.status==200 and j.get('ok') and j.get('token'),r.status
 token=j['token']
 p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
 return token
def run(browser,root,process,owner,base):
 deadline=time.monotonic()+40
 while process.poll() is None and time.monotonic()<deadline:
  try:
   with urlopen(base+'/api/lock/status',timeout=1) as res:break
  except OSError:time.sleep(.1)
 else:raise RuntimeError('isolated service not ready')
 def focus(label):
  ack=root/'clock-ack';ack.unlink(missing_ok=True)
  process.stdin.write((label+'\n').encode());process.stdin.flush()
  for i in range(180):
   if ack.exists() and ack.stat().st_size:break
   time.sleep(.015)
  j=json.loads(ack.read_text());assert j.get('label')==label,j.get('error')
  return datetime.fromtimestamp(j['sample']/1000,timezone.utc)
 paths=['server.js','holdings.js','src/core/quote-observation-view.js','public/nova/tianshu.html','public/nova/account-readout.mjs']
 sha={name:hashlib.sha256(product(name)).hexdigest() for name in paths}
 assert all((root/name).read_bytes()==product(name) for name in paths)
 t=focus('start')
 owners=[];errors=[];prohibited=[];results=[]
 for width,fp,key in [(1440,'FAYO_WASH_EDITOR',owner.desktop),(390,'FAYO_OWNER_PHONE',owner.mobile)]:
  p=browser.new_page(service_workers='block',viewport={'width':width,'height':920},has_touch=width==390,is_mobile=width==390)
  p.set_default_timeout(40000)
  p.route('**/*',lambda route:route.continue_() if route.request.url.startswith(base+'/') else route.abort())
  p.on('pageerror',lambda e:errors.append(e.name))
  p.on('request',lambda r:prohibited.append('write') if r.method=='POST' and any(s in r.url for s in ['/api/holdings','/api/paper','/api/push']) else None)
  p.clock.set_fixed_time(t)
  token=session(p,base,fp,owner,key)
  signIn={'Origin':base,'Authorization':'Bearer '+token}
  owners.append((p,width,signIn))
  with p.expect_response(lambda r:r.url==base+'/api/holdings?view=declared') as got:p.goto(base+('/' if width==1440 else '/m'),wait_until='domcontentloaded')
  expect(p.locator('#identityName')).to_contain_text('当前会话',timeout=42000)
  print('logged',width,got.value.json()['valuationStatus'],file=sys.stderr,flush=True)
  nav=p.locator('[data-go=assets]:visible').first;nav.tap() if width==390 else nav.click()
  expect(p.locator('#riskReload')).to_be_visible()
 for label in ['start','trigger','withdrawn','secondTrigger','lateRead','normal','conflict','feedWithdrawn','expired','missing','healthy'][:6 if '--predecessor' in sys.argv else None]:
  if label=='lateRead':focus('withdrawn')
  if label!='start':t=focus(label)
  for p,width,headers in owners:
   p.clock.set_fixed_time(t)
   url=base+'/api/holdings?view=declared'
   btn=p.locator('#riskReload')
   with p.expect_response(lambda r:r.url==url) as got:
    btn.tap() if width==390 else btn.click()
   expect(btn).to_be_enabled(timeout=36000)
   d=got.value.json()
   assert got.value.status==200 and d.get('ok') and 'no-store' in got.value.headers['cache-control']
   row=d['items'][0]
   stamp=p.locator('#deskStampC09').text_content()
   card=p.locator('#holdingRows').text_content()
   exposure=p.locator('#riskExposure').text_content()
   alerts=p.locator('#riskAlerts').text_content()
   pane=p.locator('[data-declared-marks="09"]')
   details=pane.locator('summary')
   mark=details.text_content() if details.count() else None
   if details.is_visible() and not pane.evaluate('node=>node.open'):
    details.tap() if width==390 else details.click()
   detailsOpen=pane.is_visible() and pane.evaluate('node=>node.open')
   detailRow=pane.locator('p').first.text_content() if pane.locator('p').count() else None
   stampVisible=p.locator('#deskStampC09').is_visible()
   print(width,label,d['valuationStatus'],row['price'],[x['type'] for x in row['acts']],stamp,exposure,card[:68],alerts[:39],file=sys.stderr,flush=True)
   results.append(dict(width=width,label=label,status=d['valuationStatus'],canNotify=row.get('quoteQuality',{}).get('canNotify'),price=row['price'],deskStamp=stamp,warningZero='警告 0 项' in stamp,exposure=exposure,holdingStop='止损' in card,holdingUnknown='待核' in card,alertStop='止损' in alerts,privateNoStore=True,
     summary=mark,detailOpened=detailsOpen,detailRow=detailRow,stampVisible=stampVisible,
     holdingVisible=p.locator('#holdingRows').is_visible(),exposureVisible=p.locator('#riskExposure').is_visible(),
     holdingState=p.locator('#holdingRows .tag').first.text_content()))
   home=p.locator('[data-go=home]:visible').first
   home.tap() if width==390 else home.click()
   card=p.locator('#homeHoldings' if width==390 else '#dashHoldRows')
   expect(card).to_be_visible()
   homeVisible=card.inner_text()
   stampOnHome=p.locator('#deskStampC09')
   visibleStamp=stampOnHome.inner_text() if stampOnHome.is_visible() else None
   results[-1].update(homeVisible=True,homeStop='止损' in homeVisible,homeUncertain='估值待核对' in homeVisible or '风险待核对' in homeVisible,
     homeHold='持有' in homeVisible,homeWarningZero=bool(visibleStamp and '警告 0 项' in visibleStamp),
     homeStamp=visibleStamp)
   print('home',width,label,repr(visibleStamp),homeVisible[:90].replace('\n',' '),file=sys.stderr,flush=True)
   nav=p.locator('[data-go=assets]:visible').first;nav.tap() if width==390 else nav.click()
   expect(p.locator('#riskReload')).to_be_visible()
 assert all((root/name).read_bytes()==product(name) for name in paths)
 assert not (root/'forbidden-send').exists() and not prohibited
 return dict(scope='Test-only owner login and private focus receipts at a controlled trading clock. Unmodified local server and UI. Holdings runtime and quote evidence identified by SHA-256. No supplier calls, broker, real holdings, physical devices, or live or production claims.',digests=sha,observations=results,pageErrors=errors,holdingPaperPushPosts=len(prohibited),pushCalls=0)
with tempfile.TemporaryDirectory() as tmp:
 root=P(tmp);process,owner,base=launch(root)
 try:
  with sync_playwright() as pw:
   browser=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--no-sandbox','--disable-background-networking','--disable-component-update','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
   result=run(browser,root,process,owner,base);browser.close()
  print(json.dumps(result,ensure_ascii=False,indent=2))
 finally:
  process.terminate()
  try:process.wait(timeout=4)
  except subprocess.TimeoutExpired:process.kill();process.wait()
