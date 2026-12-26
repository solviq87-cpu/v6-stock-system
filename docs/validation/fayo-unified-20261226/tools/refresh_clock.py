"""Isolated real page and session. The index clock in the /api/state response is a controlled fixture."""
from pathlib import Path
from datetime import datetime, timezone
import json,sys,subprocess,time
from urllib.parse import urlsplit
sys.path.insert(0,str(Path.cwd()/'scripts'))
from verify_brief58 import main,local_pair,expect
if not __debug__:raise RuntimeError('assertions required')
at=1798425020000 # 2026-12-28 10:30:20 China
instant=lambda ms:datetime.fromtimestamp(ms/1000,timezone.utc)
def verify(browser,base,password,root):
 editor,viewer,key,visitor,origin,headers=local_pair(browser,base,password)
 (root/'wash-events').write_text('')
 cases=[]
 for width,tok,zone,role in [(1440,key,'America/Los_Angeles','edit'),(390,visitor,'UTC','view')]:
  p=browser.new_page(service_workers='block',viewport={'width':width,'height':900},has_touch=width<500,is_mobile=width<500,timezone_id=zone)
  p.set_default_timeout(8000)
  p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(tok)+");localStorage.setItem('qd_role','"+role+"')")
  p.clock.set_fixed_time(instant(at))
  errors=[]
  p.on('pageerror',lambda e:errors.append(e.name))
  def guard(route):
   r=route.request
   if not r.url.startswith(base+'/') or r.method!='GET':return route.abort()
   if urlsplit(r.url).path=='/api/state':
    resp=route.fetch()
    assert resp.status==200
    data=resp.json()
    data['marketClock'].update(trading=True,day='2026-12-28')
    data['dashboard']['marketFrozen']=False
    assert data.get('sessionRole')==role and not data.get('locked')
    data['fastStockMoves']=dict(phase='live',tradeDate='2026-12-28',checkedAt=at-500,items=[dict(code='600000',name='隔离时点',pct=2.5,quoteAt=at-1000)])
    data.update(snapshotRetained=False,isSnapshot=False,marketFrozen=False,snapshotDay='20261228',trading=True)
    data['dashboard']['indices']=[dict(code='sh000001',name='隔离指数',price=100,pct=1,tradeDate='2026-12-28',
      quoteAt=at-1000,receivedAt=at-500,quoteSource='isolated-index',quoteStatus='recent-unverified')]
    return route.fulfill(response=resp,json=data)
   return route.fallback()
  p.route('**/*',guard)
  p.goto(base+('/m' if width<500 else '/'),wait_until='domcontentloaded')
  expect(p.locator('#bootStatus')).to_have_count(0,timeout=35000)
  p.locator('#refreshCapsule').click()
  expect(p.locator('#refreshDrawer')).to_be_visible()
  def read():
   p.wait_for_timeout(550)
   return p.evaluate("""()=>Object.fromEntries(['capState','capUpdated','semCollect','pulseStamp','deskStampC02','keySub','radarList'].map(id=>[id,document.getElementById(id).textContent.slice(0,128)]))""")
  row=dict(role=role,width=width,zone=zone,at=at,initial=read(),errors=errors)
  p.clock.set_fixed_time(instant(at-501))
  row['beforeCheck']=read()
  p.clock.set_fixed_time(instant(at-30000))
  row['rollback']=read()
  p.clock.set_fixed_time(instant(at+14000))
  row['boundary']=read()
  p.clock.set_fixed_time(instant(at+14001))
  row['expired']=read()
  cases.append(row)
  p.close()
 print(json.dumps(cases,ensure_ascii=False),flush=True)
 for row in cases:
  assert not row['errors']
  assert '10:30:20' in row['initial']['semCollect']
  assert '10:30:19' in row['initial']['capUpdated']
  assert '收件时点异常' in row['rollback']['semCollect']
  for field in ['initial','boundary']:
   assert '异动观察' in row[field]['radarList']
  for field in ['beforeCheck','rollback','expired']:
   assert '历史观察' in row[field]['radarList']
  for name in ['capState','pulseStamp']:
   assert '时点异常' in row['rollback'][name]
   assert '过期' not in row['boundary'][name]
   assert '过期' in row['expired'][name]
 return cases
orig=subprocess.Popen
def launch(*args,**kw):
 if args and args[0]==['node','server.js']:
  block=kw['cwd']/'no-external.cjs'
  block.write_text("require('node:net').Socket.prototype.connect=function(){throw Error('Isolated clock test')}")
  kw['env']['NODE_OPTIONS']='--require='+str(block)
 return orig(*args,**kw)
subprocess.Popen=launch
main(verify)
