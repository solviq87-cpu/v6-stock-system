from pathlib import Path
from datetime import datetime,timezone
from playwright.sync_api import sync_playwright,expect
from urllib.parse import urlsplit
import json,sys,shutil
if not __debug__:raise RuntimeError('assertions required')
D=Path(__file__).parent
ctx=json.load(sys.stdin)
mode,name=sys.argv[1:3]
base=ctx['base'];api=ctx['api']
now=ctx['now']
out={k:ctx[k] for k in ['sha','pageSHA','now','api']}
out.update(scenario=name,fixture=True,roles={},started=datetime.now(timezone.utc).isoformat())
def save():
 (D/(mode+'-'+name+'.json')).write_text(json.dumps(out,ensure_ascii=False,indent=1)+'\n')
def visit(browser,role):
 mobile=role=='view'
 p=browser.new_page(viewport={'width':390 if mobile else 1280,'height':900},service_workers='block',has_touch=mobile,is_mobile=mobile,timezone_id='UTC')
 p.set_default_timeout(18000)
 errors=[]
 info=out['roles'][role]=dict(width=p.viewport_size['width'],errors=errors)
 def guard(r):
  req=r.request
  if req.method!='GET' or not req.url.startswith(base+'/') or urlsplit(req.url).path in ['/api/source','/api/source-all','/api/test-push'] or 'force=1' in req.url:return r.abort()
  r.fallback()
 p.route('**/*',guard)
 p.on('pageerror',lambda e:errors.append(e.name))
 p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(ctx[role])+");localStorage.setItem('qd_role','"+role+"')")
 def clock(ms):
  return p.evaluate("ms=>{window.testQuantNow=ms;document.dispatchEvent(new Event('visibilitychange'));return document.querySelector('#poolStamp').innerText}",ms)
 p.clock.set_fixed_time(datetime.fromtimestamp(now/1000,timezone.utc))
 p.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
 expect(p.locator('#bootStatus')).to_have_count(0,timeout=35000)
 expect(p.locator('#identityName')).to_contain_text('只读' if mobile else '编辑')
 p.locator('[data-go=opp]:visible').first.click()
 p.evaluate("ms=>{window.testQuantNow=ms;Date.now=()=>window.testQuantNow}",now)
 tab=p.locator('#poolTabs [data-pool-key=quant]')
 def select():
  with p.expect_response(lambda r:urlsplit(r.url).path=='/api/quant-picks') as awaited:
   tab.click()
  res=awaited.value
  assert res.status==200
  payload=res.json()
  for k in ('asOf','snapshotId','count','scanCoverage'):
   assert payload[k]==api[k],k
  for i,item in enumerate(api['items']):
   for k,v in item.items():assert payload['items'][i][k]==v,k
  expect(p.locator('#poolStamp')).not_to_have_text('读取中')
  p.wait_for_timeout(200)
 def match_tab():
  with p.expect_response(lambda r:urlsplit(r.url).path=='/api/v6/matches') as got:
   p.locator('#poolTabs [data-pool-key=matches]').click()
  res=got.value
  assert res.status==200
  payload=res.json()
  assert payload['snapshotId']==api['snapshotId'] and payload['asOf']==api['asOf']
  assert payload['scanCoverage']==api['scanCoverage'] and payload['totalStocks']==api['count']
  assert [(x['code'],x['price'],x['quoteAt']) for x in payload['items']]==[(x['code'],x['price'],x['quoteAt']) for x in api['items']]
  expect(p.locator('#poolStamp')).not_to_have_text('读取中')
  p.wait_for_timeout(100)
  view=screen()
  return {k:view[k] for k in ('stamp','empty','label','rows')}
 def card():
  return p.evaluate("""async()=>{const x=await TianShuAPI.card("C03"),y=x.data?.raw?.pool;return {status:x.status,err:x.error?.code,rows:x.data?.rows,count:y?.count,verified:y?.verifiedEmpty,outcome:y?.outcome,match:y?.match,expiry:y?.expiry,idx:y?.idx,sourceAt:x.sourceAt}}""")
 def screen():
  return p.evaluate("""()=>{let t=s=>document.querySelector(s)?.innerText;return {stamp:t('#poolStamp'),cls:document.querySelector('#poolStamp').className,source:t('#poolSrc'),receipt:document.querySelector('[data-pool-receipt=quant]')?.textContent,empty:t('#poolList .state-box'),label:t('#poolList summary'),rows:Array.from(document.querySelectorAll('#poolList .face-quote')).map(e=>({code:e.querySelector('.cd').textContent,price:e.querySelector('.pr').textContent,why:e.querySelector('.why').textContent,foot:e.querySelector('.sf-quote-foot').textContent})),output:document.querySelector('#poolList').childElementCount===0?t('#poolList'):undefined}}""")
 select();info['ui']=screen();info['card']=card()
 print(name,role,'initial',info['ui']['stamp'],info['card']['status'],info['card'].get('count'),flush=True)
 save()
 if name in ['verified','nonempty']:
  clock(now-1500);info['rollbackExisting']=screen();clock(now)
  info['matches']=match_tab()
  clock(now-1500);info['rollbackMatches']=screen()['stamp']
  clock(now);select()
 until=api['scanCoverage']['baseResearchUntil']
 info['boundary']=clock(until)
 clock(until+1);p.wait_for_timeout(150);info['expiry']=screen()
 select();info['reread']=screen();info['rereadCard']=card()
 print(name,role,'deadline',info['boundary'],'expired',info['expiry']['stamp'],'reread',info['reread']['stamp'],info['rereadCard']['status'],flush=True)
 if name in ['verified','nonempty']:
  info['matchesLate']=match_tab()
  clock(now-1500)
  info['matchesFuture']=match_tab()
  select();info['rollback']=screen();info['rollbackCard']=card()
  print(name,role,'rollback',info['rollback']['stamp'],info['rollbackCard']['status'],flush=True)
 if 'matches' in info:
  print(name,role,'matches',info['matches']['stamp'],info['matchesLate']['stamp'],info['matchesFuture']['stamp'],info['rollbackMatches'],flush=True)
 save();p.close()
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
 out['browser']=browser.version
 for role in ['edit','view']:visit(browser,role)
 browser.close()
out.update(ended=datetime.now(timezone.utc).isoformat())
save()
