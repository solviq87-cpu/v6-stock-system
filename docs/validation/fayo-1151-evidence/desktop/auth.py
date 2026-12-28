from pathlib import Path
import pty,os,sys,subprocess,re,json,time,secrets
from playwright.sync_api import sync_playwright
D=Path(sys.argv[1])
host=Path.home()/'.tian-shu-local'
setup=(host/'run/owner-setup-token').read_text().strip()
pwd=secrets.token_hex(18)
nextPwd=secrets.token_hex(18)
base='http://127.0.0.1:8787'
events=[]
def record(kind,**facts):
 print('probe',kind,facts,flush=True)
 events.append({'event':kind,'at':int(time.time()*1000),**facts})
 (D/'owner.json').write_text(json.dumps(events,indent=2,ensure_ascii=False))
def issue():
 pid,fd=pty.fork()
 if not pid:
  os.chdir(host/'app')
  os.execvp('node',['node','scripts/issue-owner-recovery.js','reset-password'])
 buf=b''
 try:
  while data:=os.read(fd,1024):buf+=data
 except OSError:pass
 os.close(fd)
 assert os.waitpid(pid,0)[1]==0
 codes=re.findall(rb'FYR1-[a-zA-Z0-9_-]{43}',buf)
 assert len(codes)==1
 return codes[0].decode()
def ui(b,width):
 p=b.new_page(viewport={'width':width,'height':844 if width==390 else 930},is_mobile=width==390,has_touch=width==390)
 p.set_default_timeout(23000)
 p.on('pageerror',lambda e:record('pageerror',error=e.name))
 p.goto(base+'/')
 return p
def loaded(p):
 p.wait_for_url(re.compile(r'^http://127\.0\.0\.1:8787/(?:nova/tianshu\.html(?:\?.*)?)?$'))
 p.locator('#bootStatus').wait_for(state='detached',timeout=23000)
 p.locator('#refreshCapsule').wait_for(state='visible')
 assert '所有者' in p.locator('#identityName').inner_text()
 assert p.evaluate('document.documentElement.scrollWidth<=document.documentElement.clientWidth')
def fill_reset(q,key,device='验证端乙'):
 q.locator('input[name=password]').wait_for()
 assert not q.locator('input[name=setupToken]').count()
 q.locator('input[name=device-name]').fill(device)
 q.locator('summary',has_text='找回访问口令').click()
 q.locator('summary',has_text='应急恢复').click()
 q.locator('input[maxlength="256"]').fill(key)
 n=q.locator('input[autocomplete="new-password"]')
 assert n.count()==2
 n.nth(0).fill(nextPwd)
 n.nth(1).fill(nextPwd)
 with q.expect_response('**/api/lock/reset-pwd') as response:
  q.get_by_role('button',name='重设口令',exact=True).click()
 a=response.value
 return {'http':a.status,'ok':a.json().get('ok') is True}
def devices(p):
 assert p.locator('.desk-groups').is_visible()
 item=p.locator('.desk-groups [data-go="account"][data-anchor="deviceCard"]')
 if not p.locator('.desk-groups .dgroup-head',has_text='账户与安全').get_attribute('aria-expanded')=='true':p.locator('.desk-groups .dgroup-head',has_text='账户与安全').click()
 p.wait_for_timeout(320)
 record('devices-menu',visible=item.is_visible(),expand=p.locator('.desk-groups .dgroup-head',has_text='账户与安全').get_attribute('aria-expanded'))
 item.click()
 p.locator('#deviceList .list-item').first.wait_for()
def lock_value(p):
 return p.evaluate("!!localStorage.getItem('qd_device')")
def trace(p,who):
 def log(r):
  path=r.url.split('?')[0].removeprefix(base)
  if not (path in ['/','/api/lock/status','/api/state','/api/auth/me','/api/holdings','/api/lock/devices','/api/lock/unlock','/nova/index.html','/nova/tianshu.html'] or r.status>=400):return
  record('response',device=who,path=path[:100] if re.fullmatch(r'/[a-zA-Z./_-]+',path) else 'other',http=r.status)
 p.on('response',log)
def redacted(p,kind):
 record(kind,url=p.url.split('?')[0].removeprefix(base),session=lock_value(p),login=p.locator('input[name=password]').count(),title=p.title()[:32],offline=not p.evaluate('navigator.onLine'),first=p.locator('body').inner_text()[:64])
def contract(p,tok):
 return p.evaluate("""async key=>{
  const out={};
  for(const [label,path] of Object.entries({holdings:'/api/holdings?view=declared',account:'/api/lock/devices',ledger:'/api/paper/ledger',state:'/api/state',diagnostics:'/api/system/readiness',log:'/api/push-log?n=5'})){
   const r=await fetch(path,{headers:{Authorization:'Bearer '+key,'X-QD-Token':key},cache:'no-store'});
   const d=await r.json();
   out[label]={http:r.status,ok:d.ok===true,locked:d.locked===true||d.needPassword===true||d.invalid===true||d.needAuth===true,owner:d.sessionRole==='edit'&&d.authenticated===true,
    privateRows:Array.isArray(d.items)||Array.isArray(d.holdings)||Array.isArray(d.devices)||Array.isArray(d.log)};
  }
  return out;
 }""",tok)
def restart():
 for cmd in ['stop.sh','start.sh','check.sh']:
  subprocess.run(['sh',cmd],check=True,capture_output=True,timeout=40)
def main():
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
  p=ui(b,1440)
  p.locator('input[name=password]').fill(pwd)
  p.locator('input[name=setupToken]').fill(setup)
  p.locator('input[name=device-name]').fill('验证端甲')
  with p.expect_response('**/api/lock/setup') as response:
   p.get_by_role('button',name='创建口令并进入绯曜').click()
  loaded(p)
  record('initial',http=response.value.status,owner=lock_value(p),bootTokenRemoved=not (host/'run/owner-setup-token').exists())
  key=issue()
  q=ui(b,390)
  v=fill_reset(q,key)
  record('reset',**v)
  assert v['ok']
  loaded(q)
  record('mobile',owner=lock_value(q))
  x=ui(b,390)
  replay=fill_reset(x,key,'重复验证端')
  record('reuse',**replay)
  assert not replay['ok'] and not lock_value(x)
  x.close()
  previous=q.evaluate("localStorage.getItem('qd_device')")
  record('before',read=contract(q,previous))
  p.reload();loaded(p)
  devices(p)
  record('dual',items=p.locator('#deviceList .list-item').count(),firstOwner=lock_value(p),secondOwner=lock_value(q))
  target=p.locator('#deviceList .list-item',has_text='验证端乙')
  target.locator('[data-dev-revoke]').click()
  p.wait_for_timeout(450)
  record('confirmation',visible=p.locator('#modalOk').is_visible(),text=p.locator('#modalOk').inner_text())
  with p.expect_response('**/api/lock/revoke') as revoked:
   p.locator('#modalOk',has_text='确认撤销设备授权').click()
  receipt=revoked.value.json()
  record('revoke',ok=receipt.get('ok') is True,count=receipt.get('revoked'))
  assert receipt.get('revoked')==1
  target.wait_for(state='detached')
  record('afterRevocation',read=contract(p,previous))
  if lock_value(q):q.reload()
  q.locator('input[name=password]').wait_for()
  assert not lock_value(q)
  record('revocationEffective',oldSession=lock_value(q))
  assert contract(p,previous)['holdings']['http']==403
  trace(p,'desktop')
  restart()
  redacted(p,'stopped-return')
  p.goto(base+'/')
  p.wait_for_timeout(3500)
  redacted(p,'returned')
  loaded(p)
  q.goto(base+'/')
  q.locator('input[name=password]').wait_for()
  assert not lock_value(q) and not q.locator('input[name=setupToken]').count()
  assert lock_value(p)
  devices(p)
  assert (host/'app/access.json').is_file()
  if (host/'run/owner-setup-token').exists():
   assert ((host/'run/owner-setup-token').stat().st_mode & 0o777)==0o600
  record('restart',existing=lock_value(p),revoked=lock_value(q),count=p.locator('#deviceList .list-item').count(),tokenFileRemoved=not (host/'run/owner-setup-token').exists())
  assert not p.locator('#deviceList .list-item',has_text='验证端乙').count()
  record('afterRestart',read=contract(p,previous))
  assert not lock_value(q)
  assert q.locator('summary',has_text='找回访问口令').count()==1
  if not lock_value(q):
   again=fill_reset(q,issue(),'验证端丙')
   record('recoverAgain',**again)
   assert again['ok']
   loaded(q)
   newtok=q.evaluate("localStorage.getItem('qd_device')")
   assert newtok and newtok!=previous
   record('renewed',newOwner=lock_value(q),oldRead=contract(q,previous),newRead=contract(q,newtok))
  for e in events:
   for name in ['oldRead','read','newRead']:
    if name not in e:continue
    for kind,v in e[name].items():
     if name=='newRead' or e['event']=='before':
      assert v['http']==200 and (v['ok'] or v['owner'] or v['privateRows']), (kind,v)
     else:
      assert (v['http'] in (401,403) or v['locked']) and not v['owner'] and not v['privateRows'], (kind,v)
  record('verified',boundaries=['revoked','restart','recovery'])
  b.close()
if __name__=='__main__':
 try:main()
 except Exception as e:
  import traceback
  record('stopped',error=type(e).__name__,line=[s.lineno for s in traceback.extract_tb(e.__traceback__) if s.filename==__file__])
  sys.exit(1)
