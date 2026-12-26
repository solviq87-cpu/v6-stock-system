from pathlib import Path
import json,sys,shutil,time
from datetime import datetime,timezone
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright,expect
D=Path(__file__).resolve().parent
cfg=json.load(sys.stdin)
clock=cfg['now']
base=cfg['base']
effects=json.loads((D/'state-fixtures.json').read_text())
out=dict(sha=cfg['sha'],hashes=cfg['hashes'],utc=datetime.now(timezone.utc).isoformat(),fixture='Local authenticated state. Substitute three task groups and matching date. All POSTs intercepted with synthetic acknowledgements or refused. No real scan or publishing.',roles={})
def save():(D/(sys.argv[1]+'.json')).write_text(json.dumps(out,ensure_ascii=False,indent=2))
def exercise(browser,role):
 mobile=role=='view'
 p=browser.new_page(viewport={'width':390 if mobile else 1280,'height':910},is_mobile=mobile,has_touch=mobile,timezone_id='Asia/Shanghai',service_workers='block')
 p.set_default_timeout(12000)
 rec=out['roles'][role]=dict(errors=[],states=[],acks=[],network=[],width=p.viewport_size['width'])
 current='success'
 raw=[]
 def guard(route):
  r=route.request;u=urlsplit(r.url)
  if not r.url.startswith(base+'/') or 'force=1' in u.query:return route.abort()
  if r.method!='GET':
   if r.method=='POST' and u.path in ['/api/steady-up','/api/trend-scan','/api/ztpre'] and not mobile:
    rec['network'].append(u.path)
    return route.fulfill(status=200,json=dict(ok=True,scan={'ok':True},ingest={'ok':True}) if u.path=='/api/ztpre' else dict(ok=True,pending=True))
   return route.abort()
  if u.path!='/api/state':return route.continue_()
  if not raw:
   response=route.fetch()
   assert response.status==200
   state=response.json()
   assert state['authenticated'] is True
   rec['original']={k:state.get(k) for k in ['sessionRole','dailyPoolRuns']}
   raw.append(json.dumps(state))
  if current=='busy':return route.fulfill(status=503,json=dict(ok=False))
  state=json.loads(raw[0])
  update=effects[current]
  for k in effects['success']:state.pop(k,None)
  state.update(update)
  if rec.get('stage')=='advance':
   for task in state['taskState'].values():task['t']+=30000
  state.update(closeSession=None,marketRecovery={},closeScan=None,localCloseBreadth=None,marketDistribution=None,trading=False)
  state['dashboard'].update(indices=[],sectors=[],mood=None)
  state.update(indices=[],sectors=[])
  return route.fulfill(status=200,json=state)
 p.route('**/*',guard)
 p.on('pageerror',lambda e:rec['errors'].append(e.name))
 p.add_init_script("if(location.pathname==='/'||location.pathname==='/m'){localStorage.setItem('qd_device',"+json.dumps(cfg[role])+");localStorage.setItem('qd_role','"+role+"')}")
 p.clock.set_fixed_time(datetime.fromtimestamp(clock/1000,timezone.utc))
 p.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
 expect(p.locator('#bootStatus')).to_have_count(0,timeout=35000)
 expect(p.locator('#identityName')).to_contain_text('只读' if mobile else '编辑',timeout=15000)
 p.locator('[data-go=opp]:visible').first.click()
 box=p.locator('#scanStatusBox dd')
 expect(box).to_have_count(4)
 def capture(state):
  rows=box.all_inner_texts()[:3]
  rec['states'].append(dict(state=state,rows=rows))
  print(role,state,rows[1][:71],flush=True);save()
 capture(current)
 p.locator('#refreshCapsule').click()
 for current in ['computing','failure','busy','success','empty','stale','missing','success']:
  with p.expect_response(lambda r:urlsplit(r.url).path=='/api/state',timeout=15000):
   p.locator('#refreshNow').click()
  expect(p.locator('#refreshNow')).to_be_enabled(timeout=15000)
  p.wait_for_timeout(140)
  capture(current)
 p.locator('#drawerClose').click()
 for value in ['steady','trend','ztpre']:
  b=p.locator('[data-scan-trigger="'+value+'"]')
  if mobile:expect(b).to_be_disabled()
  else:
   with p.expect_response(lambda r:r.request.method=='POST' and urlsplit(r.url).path in ['/api/steady-up','/api/trend-scan','/api/ztpre']):
    b.click()
   p.wait_for_timeout(120)
   rec['acks'].append(dict(button=value,note=p.locator('#scanTriggerNote').inner_text(),rows=box.all_inner_texts()[:3]))
   save()
 if not mobile:
  p.locator('#refreshCapsule').click()
  for phase in ['duplicate','advance']:
   rec['stage']=phase
   current='success' if phase=='duplicate' else 'failure'
   with p.expect_response(lambda r:urlsplit(r.url).path=='/api/state'):
    p.locator('#refreshNow').click()
   expect(p.locator('#refreshNow')).to_be_enabled(timeout=15000)
   p.wait_for_timeout(130)
   capture(phase)
   rec[phase]=p.locator('#scanTriggerNote').inner_text()
 p.close()
with sync_playwright()as pw:
 browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
 for role in ('edit','view'):exercise(browser,role)
 browser.close()
save()
