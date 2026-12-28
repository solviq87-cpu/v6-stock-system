"""Isolated native owner POSTs and whole response arrays. Receive only ephemeral fixture auth over stdin."""
from pathlib import Path
import json,sys,hashlib,datetime,shutil,socket
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright,expect
if not __debug__:raise RuntimeError('assertions required')
assert [n for _,n in socket.if_nameindex()]==['lo']
sys.path.insert(0,str(Path.cwd()/'scripts'))
from phoenix_pool_dom import pool_tab
cfg=json.load(sys.stdin)
base=cfg['base'];out=Path(sys.argv[1]);key=sys.argv[2]
assert base.startswith('http://127.0.0.1:') and key in ('auction','quant')
case=json.loads((out/(key+'-input.json')).read_text())
api=case['api'];target='/api/'+case['endpoint'];now=case['now']
def digest(value):return hashlib.sha256(json.dumps(value,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()
def differences(a,b,p=''):
 if isinstance(a,dict) and isinstance(b,dict):
  for k in set(a)|set(b):
   if k not in a or k not in b:yield p+'.'+k
   else:yield from differences(a[k],b[k],p+'.'+k)
 elif isinstance(a,list) and isinstance(b,list):
  if len(a)!=len(b):yield p+' length'
  for i,(x,y) in enumerate(zip(a,b)):yield from differences(x,y,p+'['+str(i)+']')
 elif a!=b:yield p
def read(browser,width):
 mobile=width==390
 p=browser.new_page(viewport={'width':width,'height':900},service_workers='block',is_mobile=mobile,has_touch=mobile,timezone_id='Asia/Shanghai')
 p.emulate_media(reduced_motion='reduce');p.set_default_timeout(14000);errors=[];posts=[]
 p.on('pageerror',lambda e:errors.append(e.name))
 def guard(route):
  r=route.request;u=urlsplit(r.url)
  if not r.url.startswith(base+'/') or u.path in ['/api/source','/api/source-all','/api/test-push']:return route.abort()
  if r.method=='POST' and u.path==target:
   assert r.post_data_json=={};posts.append(u.path);return route.continue_()
  if r.method!='GET' or 'force=1' in r.url:return route.abort()
  route.continue_()
 p.route('**/*',guard)
 p.clock.set_fixed_time(datetime.datetime.fromtimestamp(now/1000,datetime.timezone.utc))
 p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(cfg['owner'])+");localStorage.setItem('qd_role','edit')")
 p.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
 expect(p.locator('#bootStatus')).to_have_count(0,timeout=32000)
 expect(p.locator('#identityName')).to_contain_text('所有者')
 def click(locator):
  if mobile:locator.tap()
  else:locator.click()
 click(p.locator('[data-go=opp]:visible').first)
 click(pool_tab(p,key))
 entry=p.locator('#poolDetailEntry a')
 expect(entry).to_have_attribute('href','/nova/index.html#/opportunities/'+key)
 click(entry)
 p.wait_for_url('**/nova/index.html#/opportunities/'+key,wait_until='domcontentloaded')
 b=p.get_by_role('button',name='盘中重算本池',exact=True)
 expect(b).to_be_enabled(timeout=18000)
 with p.expect_response(lambda r:urlsplit(r.url).path==target and r.request.method=='POST',timeout=24000) as awaited:click(b)
 r=awaited.value;assert r.status==200
 data=r.json();items=data['items'];assert len(items)==len(api['items'])
 assert digest(items)==digest(api['items']),list(differences(items,api['items']))[:6]
 for k in ['stockSnapshotAt','stockSnapshotVersion','snapshotDay','board','count','asOf','completeForScope','scanCoverage','auctionEvidence','screening']:
  assert data.get(k)==api.get(k),k
 assert posts==[target]
 receipt=p.locator('[data-pool-receipt='+key+']')
 expect(receipt).to_contain_text('主动重算')
 if not receipt.evaluate('e=>e.open'):receipt.locator('summary').click()
 assert str(len(items))+' 行' in receipt.inner_text()
 cards=p.locator('.fy-stock-card[data-code]')
 expect(cards).to_have_count(len(items))
 def visible():return cards.evaluate_all('els=>els.map(e=>({code:e.dataset.code,text:e.innerText}))')
 score_order=[v['code'] for v in visible()]
 assert score_order==[r['code'] for r in sorted(items,key=lambda v:-v['score'])]
 p.get_by_label('股票池排序',exact=True).select_option('original')
 rows=visible()
 assert [v['code'] for v in rows]==[x['code'] for x in items]
 for row,source in zip(rows,items):
  c=row['code'];s=row['text']
  assert f"{source['price']:.2f}" in s and str(source['score']) in s,(c,s[:195])
  assert source['canTrade'] is False and source['canNotify'] is False and source['quoteUse']=='base-research-only'
  original=source['currentCardObservation']
  assert original['quote'] is None and original['snapshotVersion']==api['stockSnapshotVersion']
  assert original['baseQuote']['price']==source['price']
  if key=='auction':
   opening=p.locator('[data-opening-code="'+c+'"]').inner_text()
   assert f"{source['openingEvidence']['price']:.2f} 元" in opening and '非即时确认' in opening
 width_gap=p.evaluate('document.documentElement.scrollWidth-innerWidth')
 assert not errors and width_gap<=0,(errors,width_gap)
 payload=dict(sha=case['sha'],fixture=True,width=width,browser=browser.version,
   responseMetadata={k:v for k,v in data.items() if k!='items'},entry='/m' if mobile else '/',endpoint=target,status=r.status,
   requestMethod=r.request.method,receipt=receipt.inner_text(),bodySHA256=hashlib.sha256(r.body()).hexdigest(),
   itemsSHA256=digest(items),items=items,scoreOrder=score_order,originalCards=rows,overflow=width_gap,errors=errors)
 assert cfg['owner'] not in json.dumps(payload)
 (out/(key+'-'+str(width)+'.json')).write_text(json.dumps(payload,ensure_ascii=False,indent=1)+'\n')
 receipt.scroll_into_view_if_needed();p.screenshot(path=str(out/(key+'-'+str(width)+'.png')))
 p.close()
 print(key,width,len(items),digest(items),flush=True)
 return digest(items)
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=shutil.which('chromium'),headless=True,args=['--no-sandbox','--disable-background-networking'])
 hashes=[read(browser,w) for w in (1440,390)]
 assert len(set(hashes))==1
 desktop,mobile=[json.loads((out/(key+'-'+str(w)+'.json')).read_text()) for w in (1440,390)]
 changes=sorted(differences(desktop['responseMetadata'],mobile['responseMetadata']))
 print(key,'non-item differences',changes[:8],flush=True)
 assert set(changes)<=({'.snapshotId'} if key=='quant' else set()), changes[:8]
 assert desktop['items']==mobile['items']==api['items']
 browser.close()
 # Only this aggregate is intended for inclusion in the repository.
 summary_path=out/'fd187-205-pool-arrays.json'
 summary=json.loads(summary_path.read_text()) if key=='quant' else {
   'commit':case['sha'],'serverSHA256':case['sourceHash'],'browser':desktop['browser'],
   'scope':'Synthetic local fixture in an isolated loopback network. No live quote, account, disclosure or trading verification.',
   'digest':'SHA-256 of UTF-8 items[] JSON with sorted keys, literal Unicode, no whitespace, original array order.',
   'checks':{}}
 assert summary['commit']==case['sha'] and summary['serverSHA256']==case['sourceHash']
 summary['checks']['FD187' if key=='quant' else 'FD205']=dict(
   endpoint=target,method='POST',inputCount=len(case['input']),displayedCount=len(api['items']),
   viewerDeniedHTTP=case['retiredRoleHTTP'],initialPostItemsSHA256=digest(api['items']),
   browserPosts=[{k:row[k] for k in ('width','entry','status','itemsSHA256','overflow')} for row in (desktop,mobile)],
   sameFullResponseBytes=desktop['bodySHA256']==mobile['bodySHA256'],metadataDifferences=changes,
   browserErrors=len(desktop['errors'])+len(mobile['errors']),matchingOriginalOrder=True,
   canTrade=False,canNotify=False)
 summary_path.write_text(json.dumps(summary,indent=2,ensure_ascii=False)+'\n')
