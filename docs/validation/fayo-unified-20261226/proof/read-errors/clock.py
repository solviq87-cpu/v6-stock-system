import sys,json,shutil
from pathlib import Path
from datetime import datetime,timezone
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright,expect
c=json.load(sys.stdin)
out={k:c[k] for k in ['sourceSha','hashes','cases']}
out.update({'observedAt':datetime.now(timezone.utc).isoformat(),'sessions':[],
'basis':'Isolated local /api/state with controlled breadth and index fields built by the actual server parsers. No live market or external requests.'})
def save():
 (Path(__file__).parent/(sys.argv[1]+'.json')).write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
def run(browser,role):
 mobile=role=='view'
 s={'role':role,'cases':[],'errors':[]};out['sessions'].append(s)
 p=browser.new_page(viewport={'width':390 if mobile else 1280,'height':900},is_mobile=mobile,has_touch=mobile,timezone_id='Asia/Shanghai',service_workers='block')
 p.set_default_timeout(10000)
 first=c['cases'][0];raw=[];case=first
 def route_control(route):
  u=urlsplit(route.request.url)
  if not route.request.url.startswith(c['base']+'/') or route.request.method!='GET' or 'force=1' in u.query or u.path in ['/api/source','/api/source-all','/api/test-push','/api/release/publish','/api/release/command']:return route.abort()
  if u.path!='/api/state':return route.continue_()
  if not raw:
   actual=route.fetch();assert actual.status==200;raw.append(actual.text())
  d=json.loads(raw[0]);name,time,indices,dist,dash=case;
  if indices is None:raise AssertionError('unplanned refresh')
  live=not name.startswith(('closed','afterclose'))
  d.update(trading=live,marketClock=dict(day=c['day'],trading=live,openDay=True),snapshotDay=c['day'],closeSession=None,marketRecovery={},closeScan=None,localCloseBreadth=None,closeInputGap=None,marketFrozen=False,isSnapshot=False,snapshotRetained=False,now=time)
  d['dashboard'].update(mood=None,indices=indices,snapshotDay=c['day'],isSnapshot=False,marketFrozen=False,snapshotRetained=False)
  if dash:d['dashboard'].update(dash)
  d['marketDistribution']=dist if live else None
  if not live:
   d['closeSession']={'day':c['day']};d['marketRecovery']={'coverage':[dist]}
  route.fulfill(status=200,json=d)
 p.route('**/*',route_control)
 p.on('pageerror',lambda e:s['errors'].append(e.name))
 p.add_init_script("if(location.pathname==='/'||location.pathname==='/m'){localStorage.setItem('qd_device',"+json.dumps(c[role])+");localStorage.setItem('qd_role','"+role+"')}")
 p.clock.set_fixed_time(datetime.fromtimestamp(first[1]/1000,timezone.utc))
 p.goto(c['base']+('/m' if mobile else '/'),wait_until='domcontentloaded')
 expect(p.locator('#bootStatus')).to_have_count(0,timeout=35000)
 expect(p.locator('#identityName')).to_contain_text('只读' if mobile else '编辑',timeout=15000)
 p.locator('#refreshCapsule').click()
 p.locator('#pauseBtn').click()
 for i,case in enumerate(c['cases']):
  name,now,indices,dist,dash=case
  p.clock.set_fixed_time(datetime.fromtimestamp(now/1000,timezone.utc))
  if indices is None:p.wait_for_timeout(450)
  elif i:
   with p.expect_response(lambda r:urlsplit(r.url).path=='/api/state',timeout=15000):
    p.locator('#refreshNow').click()
   expect(p.locator('#refreshNow')).to_be_enabled(timeout=15000)
  details=p.evaluate("""()=>Object.fromEntries(['sentPct','sentCounts','sentJudge','sentScope','homeBreadthNote','deskStampC02','pulseTime','degradeNote'].map(id=>[id,document.getElementById(id)?.textContent]))""")
  s['cases'].append(dict(label=name,**details))
  print(role,name,details['sentPct'],details['sentCounts'][-10:],details['sentJudge'])
  save()
 p.close()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=shutil.which('chromium'))
 for role in ('edit','view'):run(b,role)
 b.close()
for s in out['sessions']:
 assert not s['errors']
 expected=['20%','60%','60%','60%','60%','60%','60%','33%','未知','33%','33%','60%','未知','60%','60%','未知']
 for r,n in zip(s['cases'],expected,strict=True):
  assert r['sentPct']==n,(r['label'],r['sentPct'],n)
  if r['label'] in ['risk-both','risk-recover','risk-boundary']:
   assert '独立样本 3 只' in r['sentJudge'] and '今天谨慎' in r['sentJudge'] and '环境风险 未判定' in r['sentCounts']
  if r['label'] in ['risk-rollback','risk-expired','sample-withdrawn']:
   assert '今天谨慎' not in r['sentJudge'] and '环境风险 未判定' in r['sentCounts'],r['label']
  if r['label'] in ['sample','sample-recover','distribution-withdrawn']:
   assert '环境风险 今天谨慎' in r['sentCounts']
  if r['label']=='stale-refresh':assert '盘中报价已过期' in r['degradeNote'] and '10:29:24' in r['pulseTime']
  if r['label']=='older-index-later-distribution':assert '返回了更早的行情快照' in r['degradeNote'] and '10:29:49' in r['pulseTime']
  if r['label']=='fresh-index-older-distribution':assert '10:29:56' in r['pulseTime'] and '10:29:57' in r['sentScope']
