"""Re-read retained application receipts with Chromium. No production, live market or real writes.
Usage from V6_BO in a network-isolated loopback namespace:
 PYTHONPATH=scripts python3 -B /.../opening-browser.py OUTPUT_NEW.json pool183
"""
import datetime as dt,hashlib,json,os,re,socket,subprocess,sys
from pathlib import Path
from urllib.parse import urlsplit
import verify_brief58
from verify_brief58 import main,expect
from verify_momentum200 import replay_at
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from owner import login
assert __debug__ and {n for _,n in socket.if_nameindex()}=={'lo'}
here=Path(verify_brief58.__file__).resolve().parents[2]
series=sys.argv[2]
assert series in ['pool183','quant184','quant186']
auction=series=='pool183'
pool,route=('auction','/api/auction-resonance') if auction else ('quant','/api/quant-picks')
file=here/'docs/validation'/('fayo-1149-'+series+'.json')
old=json.loads(file.read_bytes())
def sha(b):return hashlib.sha256(b).hexdigest()
def digest(obj):return sha(json.dumps(obj,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode())
def msToDay(t):return dt.datetime.fromtimestamp(t/1000,dt.timezone(dt.timedelta(hours=8))).strftime('%Y%m%d')
when=max(t['at'] for t in old['rows'])+1000
assert msToDay(when)=='20261221'
def isolate(launch):return replay_at(launch,when,lambda s:s)
def project():
 if auction:
  return [dict(code=r['code'],price=r['price'],quoteAt=r['quoteAt'],score=r['score'],reasons=r['reasons'],openingEvidence=r['opening']) for r in old['checked']]
 return old['rows'][0]['items']
def verify(browser,base,password,root):
 key=login(browser,base,password);events=root/'wash-events';events.write_text('')
 items=project(); codes=[r['code'] for r in items]
 assert len(set(codes))==len(codes)==(16 if auction else 50)
 report=dict(head=subprocess.check_output(['git','-C',here,'rev-parse','HEAD'],text=True).strip(),file=str(file.relative_to(here)),sha=sha(file.read_bytes()),browser=browser.version,scope='Retained projection only, local disposable editor, local clock for UI. Browser intercepts original reads and recompute clicks, no new market decision.',rows=len(codes),items=digest(items),at=when,runs=[])
 for w in [390,1440]:
  p=browser.new_page(service_workers='block',viewport=dict(width=w,height=920),is_mobile=w<500,has_touch=w<500,timezone_id='Asia/Shanghai')
  p.set_default_timeout(12000)
  calls=[];blocked=[];errors=[]
  def guard(handle):
   req=handle.request; uri=urlsplit(req.url)
   if req.url.startswith(base+'/'):
    if uri.path==route:
     chosen,=[r for r in old['rows'] if r['role']=='edit' and r['width']==w and r['method']==req.method]
     calls.append(req.method)
     return handle.fulfill(json=dict(chosen['data'],items=items))
    if req.method=='GET' or uri.path=='/api/lock/pending-list':return handle.fallback()
   blocked.append([req.method,uri.path]);return handle.abort()
  p.on('pageerror',lambda e:errors.append(e.name))
  p.route('**/*',guard)
  p.clock.set_fixed_time(dt.datetime.fromtimestamp(when/1000,dt.timezone.utc))
  p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
  p.goto(base+('/m' if w<500 else '/'),wait_until='domcontentloaded')
  expect(p.locator('#identityName')).to_contain_text('当前会话',timeout=35000)
  p.locator('[data-go=opp]:visible').first.click()
  from phoenix_pool_dom import pool_tab
  pool_tab(p,pool).click()
  link=p.locator('#poolDetailEntry a'); expect(link).to_have_attribute('href','/nova/index.html#/opportunities/'+pool)
  output=dict(width=w,route=route,entry='/m' if w<500 else '/',errors=errors,blocked=blocked,actions=[])
  for method in ('GET','POST'):
   chosen,=[r for r in old['rows'] if r['role']=='edit' and r['width']==w and r['method']==method]
   with p.expect_response(lambda r:urlsplit(r.url).path==route and r.request.method==method,timeout=28000) as got:
    if method=='GET':link.click()
    else:
     btn=p.get_by_role('button',name='盘中重算本池',exact=True)
     expect(btn).to_be_enabled();btn.click()
   r=got.value;assert r.status==200
   data=r.json();assert data==dict(chosen['data'],items=items)
   panel=p.locator('[data-pool-receipt="'+pool+'"]')
   expect(panel).to_contain_text('主动重算' if method=='POST' else '读取结果')
   if not panel.evaluate('e=>e.open'):panel.locator('summary').click()
   lines=panel.locator('summary,p').all_text_contents()
   actual=p.locator('.fy-stock-card[data-code]').evaluate_all('xs=>xs.filter(x=>x.getClientRects().length).map(x=>x.dataset.code)')
   opener=p.locator('[data-opening-code]').evaluate_all('xs=>xs.map(x=>[x.dataset.openingCode,x.innerText])')
   print(w,method,len(lines),len(actual),len(opener),flush=True)
   assert len(actual)==len(codes) and sorted(actual)==sorted(codes)
   if auction:assert dict(opener)=={x['code']:x['text']for x in old['checked']}
   flags=['范围回退 否','收盘冻结 否','归档缺失 否','保留快照 否','2026-12-21','接口报告数量 '+str(data['count'])+' 只','返回 '+str(len(items))+' 行',data['note']]
   body='\n'.join(lines)
   output['actions'].append(dict(method=method,matched=[x in body for x in flags],lines=len(lines),exactLines=lines==chosen['text'].split('\n\n'),screen=digest(lines),reference=digest(chosen['text'].split('\n\n')),visible=len(actual),opening=len(opener),identities=digest(sorted(actual)),within=p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')))
  output['requestMethods']=calls;assert calls.count('POST')==1
  report['runs'].append(output);p.close()
 assert 'push' not in events.read_text()
 return report
main(verify,isolate)
