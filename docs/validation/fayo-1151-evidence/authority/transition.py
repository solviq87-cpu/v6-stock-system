"""Hold unmodified client reads at transport completion. Let a real later denial supersede them."""
from flows import *
from playwright.sync_api import expect
import os
def devices(p):
 if p.viewport_size['width']==1440:
  a.devices(p)
 else:
  p.locator('#bottomMore').tap()
  button=p.locator('#sideDrawer .dgroup-head',has_text='账户与安全')
  if button.get_attribute('aria-expanded')!='true':button.tap()
  p.locator('#sideDrawer [data-go="account"][data-anchor="deviceCard"]').tap()
  p.locator('#deviceList .list-item').first.wait_for()
 expect(p.locator('#deviceList .list-item')).to_have_count(2)
def delay(p):
 # A separate client on the same signed-in origin. Store only the response
 # status and digest. Do not change data, roles or API handlers.
 return p.evaluate("""async()=>{
 const {createClient}=await import('/nova/client.js');
 const c=window.checkLate={denials:0,completed:[],received:[],errors:[],displayed:[],released:false};
 c.impl=createClient({onUnauthorized(){c.denials++}});
 let ready;c.gate=new Promise(r=>ready=r);c.release=()=>{c.released=true;ready()};
 const original=window.fetch;
 const urls=['/api/state','/api/quant-picks?board=all&max=50','/api/strategy/dashboard','/api/risk-workbench','/api/paper/ledger','/api/research/agent-status','/api/learn-status','/api/lock/devices'];
 const started=new Set();
 window.fetch=async function(input,opts){
   const path=new URL(input,location.origin),id=path.pathname+path.search;
   if(!urls.includes(id)||started.has(id))return original.apply(this,arguments);
   started.add(id);
   const r=await original.apply(this,arguments);
   const data=await r.clone().arrayBuffer();
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
   c.received.push({id,status:r.status,digest,bytes:data.byteLength});
   await c.gate;return r;
 };
 c.work=Promise.all(urls.map(path=>c.impl.api(path).then(()=>c.displayed.push(path),e=>c.errors.push([path,e.name])).finally(()=>c.completed.push(path))));
 window.fetch=original;
 return urls.length;
}""")
def run():
 targetWidth=int(os.getenv('TARGET','390'))
 paused=os.getenv('PAUSE')=='yes'
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium')
  d=b.new_context(viewport={'width':1440,'height':930}).new_page();d.set_default_timeout(22000);d.goto(a.base+'/');d.locator('input[name=password]').fill(a.pwd)
  d.locator('input[name=setupToken]').fill(a.setup)
  d.locator('input[name=device-name]').fill('验证甲')
  d.get_by_role('button',name='创建口令并进入绯曜').click();a.loaded(d)
  m=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True).new_page()
  m.set_default_timeout(16500);m.goto(a.base+'/m')
  assert a.fill_reset(m,a.issue(),'验证乙')['ok'];a.loaded(m)
  d.reload();a.loaded(d)
  actor,target,name=(d,m,'验证乙') if targetWidth==390 else (m,d,'验证甲')
  devices(actor);devices(target)
  old=target.evaluate("localStorage.getItem('qd_device')")
  victim=actor.locator('#deviceList .list-item',has_text=name)
  assert victim.count()==1
  a.record('ready',width=targetWidth,paused=paused)
  if paused:
   target.locator('#refreshCapsule').click()
   target.locator('#pauseBtn').click()
   target.locator('#drawerClose').click()
   expect(target.locator('#capState')).to_contain_text('已暂停')
  watched=[]
  from urllib.parse import urlsplit
  target.on('response',lambda r:watched.append([urlsplit(r.url).path,r.status]) if '/api/' in r.url else None)
  side=target.context.new_page();side.goto(a.base+'/nova/client.js')
  assert side.evaluate("!!localStorage.getItem('qd_device')")
  if targetWidth==390:
   # These routes are public login/recovery entry points, never authenticated business responses.
   # Empty form submissions omit every identifier and cannot issue a code or select a recipient.
   bootstrap=routes()[1]
   reply=http(side,'local-invalid-session',bootstrap)
   snapshot('bootstrap',reply)
   assert not any(v['owner'] or v['accessGranted'] for v in reply)
  victim.locator('[data-dev-revoke]').click()
  entry=actor.locator('#modalOk',has_text='确认撤销设备授权')
  entry.wait_for()
  n=delay(side)
  side.wait_for_function('n=>checkLate.received.length===n',arg=n,timeout=11000)
  seen=side.evaluate('checkLate.received')
  snapshot('held',seen)
  assert all(v['status']==200 for v in seen)
  a.record('held',count=len(seen))
  with actor.expect_response('**/api/lock/revoke') as result:entry.click()
  assert result.value.json()['revoked']==1
  start=time.monotonic()
  late=side.evaluate("""async()=>{
  const c=checkLate;
  try{await c.impl.api('/api/lock/devices')}catch(e){c.trigger=e.status}
  c.release();await c.work;
  return {denied:c.denials,trigger:c.trigger,completed:c.completed,shown:c.displayed,errors:c.errors};
  }""")
  snapshot('late',late)
  a.record('late',shown=late['shown'],events=len(late['errors']),keys=late['denied'],trigger=late.get('trigger'))
  assert late['trigger']==403 and late['denied']==1 and not late['shown'] and len(late['errors'])==n
  assert all(e[1]=='AbortError' for e in late['errors'])
  try:target.locator('input[name=password]').wait_for(timeout=17500)
  except Exception:pass
  elapsed=round((time.monotonic()-start)*1000)
  count=target.locator('#deviceList .list-item').count()
  a.record('retired',elapsed=elapsed,privateRows=count,oldSession=a.lock_value(target),visibleLogin=target.locator('input[name=password]').count())
  snapUI(target,'status')
  snapshot('watched',watched)
  assert not count and not a.lock_value(target) and target.locator('input[name=password]').count()==1
  assert not a.lock_value(target) and target.locator('#identityName,#deviceList,#authCodeVal,#sessionFacts,#modalOk').count()==0
  assert a.fill_reset(target,a.issue(),'验证丙')['ok'];a.loaded(target)
  fresh=target.evaluate("localStorage.getItem('qd_device')")
  assert fresh and fresh!=old
  allowed=http(target,fresh,[dict(id=v['id'],path=v['id'],method='GET') for v in seen])
  snapshot('recovered',allowed)
  assert all(v['http']==200 and not v['denied'] for v in allowed)
  a.record('complete',restored=len(allowed),noNetwork=True,external=False,realDevice=False)
  b.close()
try:run()
except Exception as exc:
 a.record('stopped',type=type(exc).__name__,reason=re.sub(r'[a-zA-Z0-9_~-]{15,}','…',str(exc).splitlines()[0])[:112] if str(exc) else None,loc=[f.lineno for f in traceback.extract_tb(exc.__traceback__) if f.filename.endswith('.py')][-6:])
 sys.exit(1)
