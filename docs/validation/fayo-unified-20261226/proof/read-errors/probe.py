"""GET plus simulated pool account risk status authenticated temporary fixture. Keep counts, not private responses."""
from pathlib import Path
from datetime import datetime,timezone
from playwright.sync_api import sync_playwright,expect
from urllib.parse import urlsplit,parse_qs
import json,sys,shutil,time,re
D=Path(__file__).parent
ctx=json.load(sys.stdin);base=ctx['base'];cards=json.loads((D/'registry.json').read_text())['cards']
out={k:ctx[k] for k in ['sha','pageSHA','now']};out.update(start=datetime.now(timezone.utc).isoformat(),scope='Isolated trading-day clock. 600519 from repo five-bar chart, fixture search and synthetic state breadth only. Native adapter readouts, no real trading. Only GET and local pool risk status POST enabled. Requests may include overlapping state reads.',roles={})
target=sys.argv[1]
def save():(D/(target+'.json')).write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
def check(browser,role):
 mobile=role=='view'
 p=browser.new_page(viewport={'width':390 if mobile else 1440,'height':900},service_workers='block',has_touch=mobile,is_mobile=mobile,timezone_id='Asia/Shanghai')
 p.set_default_timeout(20000)
 rec=out['roles'][role]=dict(requestsPrevented=[],clientErrors=[],read={},width=p.viewport_size['width'])
 trace=[]
 mode='real'
 rec['errors']={};rec['protocol']=[]
 def guard(route):
  nonlocal mode
  r=route.request;u=urlsplit(r.url)
  if r.method!='GET' or not r.url.startswith(base+'/') or u.path in {'/api/source','/api/source-all','/api/test-push','/api/release/publish','/api/release/command'} or 'force=1' in u.query:return route.abort()
  if u.path=='/api/mobile-digest':rec['digest']+=1
  if u.path=='/api/state' and mode!='real':
   if mode=='offline':return route.abort('failed')
   if mode=='parse':return route.fulfill(status=200,content_type='application/json',body='{')
   code=200 if mode in ['business','forged'] else int(mode)
   b={'ok':False,'error':'private field from unknown upstream'}
   if mode=='forged':b['code']='UNREACHABLE'
   return route.fulfill(status=code,json=b)
  if u.path in ['/api/quant-picks','/api/holdings','/api/research/deep/capital-policy','/api/research/workspace','/api/paper/ledger']:
   res=route.fetch();v=res.json()
   data={'route':u.path,'http':res.status,'fields':{k:v[k] for k in ['ok','code','readOnly','hidden','status','locked','count','totalScanned','completeForScope'] if k in v and (not isinstance(v[k],str) or re.fullmatch('[A-Za-z_-]{1,45}',v[k]))}}
   if u.path=='/api/quant-picks':data['size']=len(v.get('items',[]))
   rec['protocol'].append(data)
   return route.fulfill(response=res,json=v)
  route.fallback()
 rec['digest']=0
 p.route('**/*',guard)
 p.on('pageerror',lambda e:rec['clientErrors'].append(e.name))
 p.on('response',lambda r:trace.append(r) if r.url.startswith(base+'/api/') else None)
 p.add_init_script("if(location.pathname==='/'||location.pathname==='/m'){localStorage.setItem('qd_device',"+json.dumps(ctx[role])+");localStorage.setItem('qd_role','"+role+"')}")
 p.clock.set_fixed_time(datetime.fromtimestamp(ctx['now']/1000,timezone.utc))
 p.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
 expect(p.locator('#bootStatus')).to_have_count(0,timeout=35000)
 expect(p.locator('#identityName')).to_contain_text('当前会话',timeout=15000)
 expect(p.locator('#identityName')).to_contain_text('只读' if mobile else '编辑')
 rec['entry']=urlsplit(p.url).path
 rec['directory']=p.locator('#cardIndex [data-catalog]').evaluate_all("""els=>els.map(el=>({id:el.dataset.catalog,target:el.dataset.go,anchor:el.dataset.anchor||null,hasTarget:!!document.getElementById('view-'+el.dataset.go),anchorValid:!el.dataset.anchor||!!document.getElementById(el.dataset.anchor),disabled:el.disabled}))""")
 assert len(rec['directory'])==40
 rec['hub']=p.locator('#hubGrid [data-go]').evaluate_all('els=>els.map(el=>el.dataset.go)')
 rec['withoutStock']=p.evaluate("async()=> (await TianShuAPI.card('C24')).error?.code")
 assert rec['withoutStock']=='CONTEXT_MISSING'
 hit=lambda node:node.tap() if mobile else node.click()
 hit(p.locator('#searchBtn'))
 p.locator('#searchInput').fill('600519')
 choose=p.locator('#searchResults [data-stock]').filter(has_text='600519').first
 expect(choose).to_be_visible(timeout=16000)
 p.wait_for_timeout(500)
 with p.expect_response(lambda r:urlsplit(r.url).path=='/api/kline' and 'n' in parse_qs(urlsplit(r.url).query),timeout=25000) as got:hit(choose)
 res=got.value;j=res.json();rec['selection']={'status':res.status,'code':j.get('code'),'bars':len(j.get('rows',[]))}
 assert rec['selection']=={'status':200,'code':'600519','bars':5}
 p.wait_for_timeout(800)
 for k in ['C03','C08','C18','C24','C27']:
  rec['read'][k]=p.evaluate('''async k=>{let x=await TianShuAPI.card(k);return {status:x.status,code:x.error?.code,summary:x.error?.code==='NOT_READY'?x.error.message:undefined,hasRows:!!x.data?.rows?.length,unknown:x.data?.count===null}}''',k)
 for mode in ['business','forged','403','405','429','503','parse','offline']:
  rec['digest']=0
  q=p.evaluate('''async()=>{let x=await TianShuAPI.market();return {status:x.status,code:x.error?.code,echo:JSON.stringify(x.error||{}).includes('private field')}}''')
  q['digest']=rec['digest'];rec['errors'][mode]=q
 mode='real'
 print(role,rec['read'],rec['errors'],flush=True)
 rec['identityRetained']=('只读' if mobile else '编辑') in p.locator('#identityName').inner_text()
 p.close();save()
with sync_playwright()as pw:
 browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
 out.update(browser=browser.version)
 for role in ['edit','view']:check(browser,role)
 browser.close()
out.update(end=datetime.now(timezone.utc).isoformat());save()

if target!='before':
 for role,rec in out['roles'].items():
  assert rec['identityRetained'] and not rec['clientErrors']
  assert rec['read']['C03']['code']=='NOT_READY' and not rec['read']['C03']['hasRows']
  if role=='view':
   assert all(rec['read'][k]['code']=='READ_ONLY' for k in ['C08','C18','C24','C27'])
  for mode,v in rec['errors'].items():
   assert v['digest']==int(mode in ['503','offline']),(mode,v)
   assert not v['echo'],(mode,v)
   if mode in ['503','offline']:assert v['status'] in ['stale','error']
   else:assert v['code']==dict(business='REJECTED',forged='REJECTED',parse='INVALID_RESPONSE',**{'403':'READ_ONLY','429':'RATE_LIMITED','405':'METHOD_NOT_ALLOWED'})[mode],(mode,v)
