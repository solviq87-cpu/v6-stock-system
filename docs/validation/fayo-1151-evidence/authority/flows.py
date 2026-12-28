"""Loopback-only QA, temporary owner, original UI revocation and protected routes from the 105-row manifest."""
from pathlib import Path
import csv,sys,json,re,subprocess,hashlib,time,traceback
from playwright.sync_api import sync_playwright
sys.path.insert(0,str(Path(__file__).resolve().parent))
import auth as a
assert not subprocess.check_output(['ip','route','show','default']).strip()
assert Path.home().resolve().is_relative_to('/tmp') and not (a.host/'app/access.json').exists()
def routes():
 p=Path(__file__).resolve().parent/'routes.json'
 rows=json.loads(p.read_text())
 assert len(set(r['id'] for r in rows))==105 and all(re.fullmatch('/api/[a-z0-9/-]+',r['path']) and r['method'] in ('POST','GET') for r in rows)
 public=set(re.findall(r"p === '(/api/[^']+)'",(a.host/'app/server.js').read_text().split('const isAuth = p === ',1)[1].split(';',1)[0]))
 public.add('/api/lock/status')
 return [r for r in rows if r['path'] not in public],[r for r in rows if r['path'] in public]
def snapshot(label,records):
 (a.D/(label+'.json')).write_text(json.dumps(records,ensure_ascii=False,indent=2)+'\n')
def http(q,token,requests):
 assert token and q.url.startswith(a.base+'/')
 return q.evaluate("""async ([key,entries])=>{
 const rows=[];
 for(const {id,path,method} of entries){
  const opt={method,headers:{Authorization:'Bearer '+key,'X-QD-Token':key},cache:'no-store',signal:AbortSignal.timeout(12000)};
  if(method==='POST'){opt.headers['Content-Type']='application/json';opt.body='{}';}
  const resp=await fetch(path,opt);
  const bytes=await resp.arrayBuffer();
  const body=JSON.parse(new TextDecoder().decode(bytes));
  const keys=Object.keys(body);
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  const denied=body.ok===false&&body.needPassword===true&&body.locked===true&&keys.every(k=>['ok','reason','msg','error','needPassword','locked'].includes(k));
  rows.push({id,path,method,http:resp.status,denied,owner:body.authenticated===true&&body.sessionRole==='edit',
    accessGranted:!!(body.token||body.deviceToken||body.resetToken||body.ticket||body.code&&body.code!=='OTP_CHANNEL_UNAVAILABLE'||body.sessionRole==='edit'||body.role==='edit'||body.authenticated===true),channelUnavailable:body.code==='OTP_CHANNEL_UNAVAILABLE',ok:body.ok===true,via:resp.type,cache:resp.headers.get('cache-control'),bytes:bytes.byteLength,digest});
 }
 return rows;
 }""",[token,requests])
def status(p,key,phase):
 # Read-only checks span all nine destinations, signs of data absence are separate.
 urls=['/api/state','/api/mobile-digest','/api/auction-log','/api/quant-picks?board=all&max=50','/api/v6/matches','/api/search?q=600519','/api/lock/devices','/api/paper/ledger','/api/holdings?view=declared','/api/risk-workbench','/api/decision-center','/api/learn-status','/api/push-log','/api/strategy/dashboard','/api/system/readiness']
 out=http(p,key,[dict(path=z,method='GET',id=n) for n,z in enumerate(urls)])
 snapshot(phase,out)
 a.record(phase,states=[v['http'] for v in out],owner=out[0]['owner'])
 assert out[0]['owner'] and all(not v['denied'] for v in out)
def snapUI(p,name):
 p.screenshot(path=a.D/(name+'.png'))
def revoke(p,identity):
 a.devices(p)
 target=p.locator('#deviceList .list-item',has_text=identity)
 target.locator('[data-dev-revoke]').click()
 with p.expect_response('**/api/lock/revoke') as rev:
  p.locator('#modalOk',has_text='确认撤销设备授权').click()
 assert rev.value.json()['revoked']==1
 target.wait_for(state='detached')
 a.record('revoked',http=rev.value.status,count=1)
def matrix(p,key,phase):
 rows,auth=routes()
 blocked=http(p,key,rows)
 snapshot(phase,dict(at=int(time.time()*1000),protected=blocked,bootstrap=auth))
 misses=[r['id'] for r in blocked if r['http']!=403 or not r['denied'] or 'no-store' not in (r['cache'] or '')]
 a.record(phase,covered=len(set(x['id'] for x in blocked)),methods=len(rows),authExceptions=len(auth),misses=misses)
 assert not misses
def run():
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
  p=a.ui(browser,1440)
  p.locator('input[name=password]').fill(a.pwd)
  p.locator('input[name=setupToken]').fill(a.setup)
  p.locator('input[name=device-name]').fill('本地甲')
  p.get_by_role('button',name='创建口令并进入绯曜').click()
  a.loaded(p)
  snapUI(p,'created')
  mobile=a.ui(browser,390)
  res=a.fill_reset(mobile,a.issue(),'本地乙')
  a.record('recovery',**res);assert res['ok']
  a.loaded(mobile);snapUI(mobile,'mobile')
  old=mobile.evaluate("localStorage.getItem('qd_device')")
  status(mobile,old,'allowed')
  p.reload();a.loaded(p)
  trace=[]
  def observer(r):
   if r.url.startswith(a.base+'/api/'):trace.append((r.status,r.url.split('?')[0].removeprefix(a.base)))
  mobile.on('response',observer)
  revoke(p,'本地乙')
  start=time.monotonic()
  matrix(p,old,'denied')
  mobile.locator('input[name=password]').wait_for(timeout=35000)
  assert not a.lock_value(mobile) and mobile.locator('#refreshCapsule').count()==0
  a.record('retiredUI',observedMs=round((time.monotonic()-start)*1000),noSession=True,noWorkspace=True,status=[r for r in trace if r[0]==403][:3])
  snapUI(mobile,'locked')
  a.restart()
  p.goto(a.base+'/');a.loaded(p)
  matrix(p,old,'restart')
  mobile.goto(a.base+'/')
  assert not a.lock_value(mobile)
  res=a.fill_reset(mobile,a.issue(),'本地丙');assert res['ok']
  a.loaded(mobile)
  latest=mobile.evaluate("localStorage.getItem('qd_device')")
  assert latest!=old
  status(mobile,latest,'restored')
  matrix(mobile,old,'still-denied')
  snapUI(mobile,'restored')
  assert not any(t.get('event')=='pageerror' for t in a.events)
  a.record('complete',live=False,physical=False,external=False)
  browser.close()
