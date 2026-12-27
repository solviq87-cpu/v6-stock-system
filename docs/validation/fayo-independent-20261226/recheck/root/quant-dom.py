"""Run by quant.cjs in browser mode. Data on stdin stays in memory."""
import json,sys,shutil
from datetime import datetime,timezone
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright,expect
ctx=json.load(sys.stdin);base=ctx['base'];now=ctx['now'];output=[]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
 for width in [390,1440]:
  mobile=width==390
  p=browser.new_page(viewport={'width':width,'height':900},service_workers='block',has_touch=mobile,is_mobile=mobile,timezone_id='Asia/Shanghai')
  p.set_default_timeout(10500)
  p.clock.set_fixed_time(datetime.fromtimestamp(now/1000,timezone.utc))
  p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(ctx['key'])+");localStorage.setItem('qd_role','edit')")
  errors=[]
  p.on('pageerror',lambda e:errors.append(e.name))
  p.route('**/*',lambda r:r.fallback() if r.request.method=='GET' and r.request.url.startswith(base+'/') and urlsplit(r.request.url).path not in ('/api/test-push','/api/source-all','/api/source') and 'force=1' not in r.request.url else r.abort())
  p.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
  expect(p.locator('#bootStatus')).to_have_count(0,timeout=27000)
  expect(p.locator('#identityName')).to_contain_text('编辑')
  p.locator('[data-go="opp"]:visible').first.click()
  p.wait_for_timeout(320)
  entry={'width':width,'mode':ctx['mode'],'errors':errors}
  def summary():
   return {k:p.locator('#pool'+k).inner_text()[:250] for k in ['Stamp','Src','List']}
  def enter(key,url):
   with p.expect_response(lambda r:urlsplit(r.url).path==url,timeout=12000) as seen:p.locator('[data-pool-key='+key+']:visible').first.click()
   resp=seen.value;payload=resp.json()
   p.wait_for_timeout(250)
   return {'http':resp.status,'endpoint':url,'asOf':payload.get('asOf'),'snapshot':payload.get('snapshotId'),'count':payload.get('count'),'totalStocks':payload.get('totalStocks'),'pageRows':len(payload.get('items',[])),'coverage':payload.get('scanCoverage'),'complete':payload.get('completeForScope'),'screen':summary()}
  entry['matches']=enter('matches','/api/v6/matches')
  entry['quant']=enter('quant','/api/quant-picks')
  def card():
   return p.evaluate("""async()=>{const x=await TianShuAPI.card('C03'),r=x.data?.rows;return {status:x.status,error:x.error?.code,reason:x.error?.message,first:r?.slice(0,3),size:r?.length}}""")
  entry['card']=card()
  for label,ms in [('back',now-1),('expiry',now+600001)]:
   p.clock.set_fixed_time(datetime.fromtimestamp(ms/1000,timezone.utc))
   p.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
   p.wait_for_timeout(180)
   entry[label]=dict(screen=summary(),card=card())
   if label=='back':
    p.clock.set_fixed_time(datetime.fromtimestamp(now/1000,timezone.utc))
    enter('matches','/api/v6/matches')
    entry['refresh']=enter('quant','/api/quant-picks')['screen']['Stamp']
  output.append(entry)
  p.close()
 browser.close()
print(json.dumps(output,ensure_ascii=False))
