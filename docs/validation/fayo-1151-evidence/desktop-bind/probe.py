from pathlib import Path
import pty,os,sys,subprocess,re,json,time,secrets
from playwright.sync_api import sync_playwright
D=Path(sys.argv[1])
phase=sys.argv[2]
host=Path.home()/'.tian-shu-local'
assert str(host).startswith(str(Path(os.environ["TMPDIR"]).resolve())+'/')
setup=(host/'run/owner-setup-token').read_text().strip()
pwd=secrets.token_hex(18)
nextPwd=secrets.token_hex(18)
base='http://127.0.0.1:8787'
events=[]
def record(kind,**facts):
 events.append({'event':kind,'at':int(time.time()*1000),**facts})
 (D/'re-entry.json').write_text(json.dumps(events,indent=2,ensure_ascii=False))
 print('probe',kind,facts,flush=True)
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
def loaded(p):
 p.wait_for_url('**/nova/tianshu.html**')
 p.locator('#bootStatus').wait_for(state='detached')
 p.locator('#refreshCapsule').wait_for(state='visible')
 assert '所有者' in p.locator('#identityName').inner_text()
 assert p.evaluate('document.documentElement.scrollWidth<=document.documentElement.clientWidth')
def role_status(p):
 return p.evaluate("""async()=>{ const t=localStorage.getItem('qd_device')||localStorage.getItem('qd_token');
 let r=await fetch('/api/lock/status',{cache:'no-store',headers:t?{'Authorization':'Bearer '+t,'X-QD-Token':t}:{}});
 let d=await r.json();return {stored:!!t,http:r.status,owner:d.role==='edit',configured:d.hasPassword===true}}""")
def login(p,password,way='unlock'):
 p.locator('input[name=password]').fill(password)
 with p.expect_response('**/api/lock/'+way) as response:
  p.get_by_role('button',name='进入绯曜' if way=='unlock' else '信任本设备并登录',exact=True).click()
 r=response.value
 d=r.json()
 assert set(d)<=set(['ok','code','purpose','error','recovery'])
 assert all(not x or x not in json.dumps(d,ensure_ascii=False) for x in [pwd,password,setup,nextPwd,'隔离重登验证','FYR1-'])
 return dict(http=r.status,privateFields=False,accepted=d.get('ok') is True,otpUnavailable=d.get('code')=='OTP_CHANNEL_UNAVAILABLE',issued=bool(d.get('token') or d.get('deviceToken')),recovery=d.get('recovery')=='windows-local')
def start(p):
 p.goto(base+'/')
 p.locator('input[name=password]').fill(pwd)
 p.locator('input[name=setupToken]').fill(setup)
 p.locator('input[name=device-name]').fill('隔离重登验证')
 with p.expect_response('**/api/lock/setup') as response:
  p.get_by_role('button',name='创建口令并进入绯曜').click()
 loaded(p)
 st=role_status(p)
 assert st['owner'] and st['stored']
 record('initial',setup=response.value.status,**st)
def logout(p):
 head=p.locator('.desk-groups .dgroup-head',has_text='账户与安全')
 if head.get_attribute('aria-expanded')!='true': head.click()
 p.locator('.desk-groups [data-go="account"]:not([data-anchor])').click()
 p.locator('#logoutBtn2').click()
 p.get_by_role('button',name="确认退出",exact=True).click()
 p.locator('input[name=password]').wait_for()
 st=role_status(p)
 assert st['configured'] and not st['owner'] and not st['stored'] and not p.locator('#identityName').count()
 record('logout',**st)
def run():
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-background-networking'])
  p=b.new_page(viewport={'width':1440,'height':930})
  p.set_default_timeout(18000)
  start(p)
  logout(p)
  wrong=login(p,secrets.token_hex(16))
  assert not any(wrong[k] for k in ['accepted','otpUnavailable','issued'])
  record('wrong',**wrong)
  assert not wrong['recovery'] and not p.locator('input[maxlength="256"]').is_visible()
  proxy=p.evaluate('''async password=>{
   let r=await fetch('/api/lock/unlock',{method:'POST',headers:{'Content-Type':'application/json','X-Forwarded-For':'127.0.0.1'},body:JSON.stringify({password,role:'edit',fp:'isolated-device'})});
   let d=await r.json();return {http:r.status,accepted:d.ok===true,recovery:d.recovery==='windows-local',issued:!!(d.token||d.deviceToken)} }''',pwd)
  record('forwarded',**proxy)
  assert not proxy['accepted'] and not proxy['recovery'] and not proxy['issued']
  attempt=login(p,pwd)
  record('known-password',**attempt)
  assert attempt['otpUnavailable'] and not attempt['accepted'] and not attempt['issued']
  alt=login(p,pwd,'trust')
  assert alt['otpUnavailable'] and not alt['accepted'] and not alt['issued']
  record('trust',**alt)
  p.wait_for_timeout(250)
  body=p.locator('body').inner_text()
  guided='issue-owner-recovery.js reset-password' in body and '私密' in body
  opened=p.locator('input[maxlength="256"]').is_visible()
  record('return-path',guided=guided,opened=opened,cleared=not p.locator('input[name=password]').input_value())
  assert guided and opened and not p.locator('input[name=password]').input_value() and attempt['recovery'] and alt['recovery']
  assert '一次性' in body and pwd not in body and setup not in body and 'FYR1-' not in body
  assert not p.locator('[data-auth-purpose="reset-password"]').is_visible()
  assert p.locator('summary',has_text='使用设备授权码').is_visible()
  for w,h in [(320,568),(375,812),(390,844),(393,852),(430,932),(1024,768),(1366,768),(1536,864),(1920,1080),(1440,930)]:
   p.set_viewport_size({'width':w,'height':h})
   p.locator('input[maxlength="256"]').scroll_into_view_if_needed()
   assert p.evaluate('document.documentElement.scrollWidth<=document.documentElement.clientWidth')
   box=p.locator('input[maxlength="256"]').bounding_box()
   assert box and box['x']>=0 and box['x']+box['width']<=w
   if w in (390,1440):p.screenshot(path=D/f'recovery-{w}.png',full_page=True)
   record('layout',width=w,noOverflow=True)
  key=issue()
  def reset(code):
   p.locator('input[maxlength="256"]').fill(code)
   n=p.locator('input[autocomplete="new-password"]')
   assert n.count()==2
   n.nth(0).fill(nextPwd)
   n.nth(1).fill(nextPwd)
   with p.expect_response('**/api/lock/reset-pwd') as response:
    p.get_by_role('button',name='重设口令',exact=True).click()
   a=response.value
   d=a.json()
   return dict(http=a.status,accepted=d.get('ok') is True,issued=bool(d.get('deviceToken')))
  bad=reset('FYR1-'+secrets.token_urlsafe(32))
  record('invalid-recovery',**bad)
  assert not bad['accepted'] and not bad['issued'] and not role_status(p)['owner']
  good=reset(key)
  record('real-terminal-recovery',**good)
  assert good['accepted'] and good['issued']
  loaded(p)
  assert role_status(p)['owner']
  again=p.evaluate('''async ([code,fresh])=>{
   let r=await fetch('/api/lock/reset-pwd',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({recoveryCode:code,newPassword:fresh,fp:'isolated-replay'})});
   let d=await r.json();return {http:r.status,accepted:d.ok===true,issued:!!(d.token||d.deviceToken)} }''',[key,secrets.token_hex(20)])
  record('used-again',**again)
  assert not again['accepted'] and not again['issued']
  for cmd in ['stop.sh','start.sh','check.sh']:subprocess.run(['sh',cmd],check=True,capture_output=True,timeout=40)
  p.reload()
  loaded(p)
  st=role_status(p)
  assert st['owner'] and st['stored']
  state=p.evaluate('''async()=>{const t=localStorage.getItem('qd_device');
   let r=await fetch('/api/state',{headers:{Authorization:'Bearer '+t,'X-QD-Token':t},cache:'no-store'});
   const d=await r.json(); return {http:r.status,role:d.sessionRole,authenticated:d.authenticated===true,replica:d.systemReadiness?.instanceRole==='replica',sync:d.localMarket?.syncEnabled,hasDate:!!d.snapshotDay};}''')
  record('after-restart',session=st,state=state)
  assert state['authenticated'] and state['replica'] and state['role']=='edit' and state['sync'] is False
  b.close()
try: run()
except Exception as ex:
 import traceback
 record('stopped',reason=type(ex).__name__,line=next((tb.lineno for tb in reversed(traceback.extract_tb(ex.__traceback__)) if tb.filename==__file__),None))
 sys.exit(1)
